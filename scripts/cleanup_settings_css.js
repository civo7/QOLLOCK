"use strict";

// Conservative source pruning, not a Panorama cascade or rendering engine.
const fs = require("node:fs");
const path = require("node:path");
const { scanSource } = require("./validate_panorama_styles");
const { parseStyle } = require("./trace_style_sources");

function maskComments(source) {
    return source.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\//g,
        token => token.startsWith("/*") ? token.replace(/[^\r\n]/g, " ") : token);
}

// Delimiters inside strings, comments, functions and attributes are not syntax.
function delimiters(source) {
    const result = [];
    let quote = null, parentheses = 0, brackets = 0;
    for (let index = 0; index < source.length; index++) {
        const token = source[index];
        if (token === "\\") { index++; continue; }
        if (quote) { if (token === quote) quote = null; continue; }
        if (token === "\"" || token === "'") { quote = token; continue; }
        if (token === "(") parentheses++;
        else if (token === ")") parentheses--;
        else if (token === "[") brackets++;
        else if (token === "]") brackets--;
        else if (!parentheses && !brackets && "{};,".includes(token)) result.push({ index, token });
    }
    return result;
}

function selectors(header) {
    const cuts = delimiters(header).filter(item => item.token === ",").map(item => item.index);
    let start = 0;
    return [...cuts, header.length].map(end => {
        const selector = header.slice(start, end).trim();
        start = end + 1;
        return selector;
    });
}

function parts(source) {
    const errors = scanSource(source);
    if (errors.length) throw new Error(`Invalid stylesheet source: ${JSON.stringify(errors)}`);
    const clean = maskComments(source), nodes = [], lineStarts = [0];
    for (let index = 0; index < source.length; index++) if (source[index] === "\n") lineStarts.push(index + 1);
    const lineAt = offset => {
        let low = 0, high = lineStarts.length;
        while (low < high) {
            const middle = (low + high) >>> 1;
            if (lineStarts[middle] <= offset) low = middle + 1;
            else high = middle;
        }
        return low;
    };
    let start = 0, opening = -1, depth = 0;
    for (const { index, token } of delimiters(clean)) {
        if (token === "{") {
            if (depth++ === 0) opening = index;
        } else if (token === "}" && --depth === 0) {
            nodes.push({ start, end: index + 1, opening });
            start = index + 1;
        } else if (token === ";" && depth === 0) {
            nodes.push({ start, end: index + 1, opening: -1 });
            start = index + 1;
        }
    }
    if (clean.slice(start).trim()) throw new Error("Unparsed stylesheet source tail");
    for (const node of nodes) {
        const headerEnd = node.opening < 0 ? node.end : node.opening;
        node.header = clean.slice(node.start, headerEnd).trim();
        node.raw = source.slice(node.start, node.end);
        node.barrier = node.header.startsWith("@") || node.header.includes("\\") || node.opening < 0;
        node.declarations = [];
        if (node.barrier) continue;
        node.selectors = selectors(node.header);
        const bodyStart = node.opening + 1, bodyEnd = node.end - 1;
        const body = clean.slice(bodyStart, bodyEnd);
        const cuts = delimiters(body);
        if (cuts.some(item => item.token === "{" || item.token === "}")) throw new Error("Nested declaration source is unsupported");
        let declarationStart = 0;
        for (const end of [...cuts.filter(item => item.token === ";").map(item => item.index), body.length]) {
            const text = body.slice(declarationStart, end).trim();
            if (text) {
                const match = /^([\w-]+)\s*:\s*([\s\S]+)$/.exec(text);
                if (!match) throw new Error(`Unparsed declaration: ${text}`);
                const actualStart = bodyStart + declarationStart;
                node.declarations.push({ property: match[1], value: match[2].trim(),
                    start: actualStart, end: bodyStart + end + (end < body.length ? 1 : 0),
                    line: lineAt(actualStart + body.slice(declarationStart, end).search(/\S/)) });
            }
            declarationStart = end + 1;
        }
        node.fallback = new Set(node.declarations.map(item => item.property)).size !== node.declarations.length;
    }
    return nodes;
}

function importance(value) { return /!important\s*$/.test(value); }
function nativeKey(declaration) { return `${declaration.property}\0${declaration.value}`; }
// Filter already observed exact native pairs, never infer new accepted values.
// No @define identifiers, font/resource names, URLs or contextual expressions.
function isLiteral(value) {
    const tokens = value.replace(/#[\da-fA-F]+\b/g, "").match(/[a-zA-Z_][\w-]*/g) || [];
    const keywords = new Set(["px", "s", "ms", "deg", "rgb", "rgba", "gradient", "linear", "radial",
        "from", "to", "color-stop", "fill", "inset", "transparent", "black", "white", "red", "green", "blue",
        "solid", "none", "normal", "center", "left", "right", "top", "bottom", "down", "up",
        "fit-children", "fill-parent-flow", "squish", "scroll", "visible", "collapse", "true", "false"]);
    return !/["'\\]/.test(value) && tokens.every(token => keywords.has(token));
}
function permits(earlier, later, nativeValues) {
    return earlier.property === later.property && importance(earlier.value) === importance(later.value) &&
        (earlier.value === later.value || (!importance(earlier.value) && isLiteral(earlier.value) && isLiteral(later.value) &&
            nativeValues.has(nativeKey(earlier)) && nativeValues.has(nativeKey(later))));
}

function cleanStylesheet(source, nativeValues = new Map()) {
    const nodes = parts(source), future = new Map(), edits = [], removals = [];
    for (const node of [...nodes].reverse()) {
        if (node.barrier || node.fallback) { future.clear(); continue; }
        const removed = [];
        for (const declaration of node.declarations) {
            const witnesses = node.selectors.map(selector =>
                (future.get(`${selector}\0${declaration.property}`) || []).find(item =>
                    (item.selectorCount === 1 || item.header === node.header) && permits(declaration, item, nativeValues)));
            if (witnesses.every(Boolean)) {
                removed.push(declaration);
                removals.push({ line: declaration.line, selectors: node.selectors, property: declaration.property,
                    value: declaration.value, witnesses: witnesses.map(item => ({ line: item.line, value: item.value,
                        nativeSource: nativeValues.get(nativeKey(item)) || null })) });
            }
        }
        if (removed.length && removed.length === node.declarations.length) {
            // Keep leading comments; only the empty rule itself disappears.
            const offset = maskComments(source.slice(node.start, node.opening)).search(/\S/);
            edits.push({ start: node.start + offset, end: node.end });
        } else for (const declaration of removed) edits.push(declaration);
        for (const declaration of node.declarations.filter(item => !removed.includes(item))) {
            for (const selector of node.selectors) {
                const key = `${selector}\0${declaration.property}`;
                if (!future.has(key)) future.set(key, []);
                future.get(key).push({ ...declaration, header: node.header, selectorCount: node.selectors.length });
            }
        }
    }
    let css = source;
    for (const edit of edits.sort((a, b) => b.start - a.start)) css = css.slice(0, edit.start) + css.slice(edit.end);
    verifyCleanup(source, css, nativeValues);
    return { css, removals };
}

function declarationMap(original, surviving) {
    const kept = new Set();
    let cursor = original.length - 1;
    for (let index = surviving.length - 1; index >= 0; index--) {
        const wanted = surviving[index];
        while (cursor >= 0 && (original[cursor].property !== wanted.property || original[cursor].value !== wanted.value)) cursor--;
        if (cursor < 0) return null;
        kept.add(cursor--);
    }
    return kept;
}

// Independent declaration parser and complete before/after alignment. The
// optimizer's proposed edits/report are deliberately not inputs to this proof.
function verifyCleanup(before, after, nativeValues = new Map()) {
    const segment = source => {
        const groups = [""];
        const barriers = [];
        for (const node of parts(source)) {
            if (node.barrier || node.fallback) {
                barriers.push(maskComments(node.raw).trim());
                groups.push("");
            } else groups[groups.length - 1] += node.raw;
        }
        return { groups, barriers };
    };
    const original = segment(before), final = segment(after);
    if (JSON.stringify(original.barriers) !== JSON.stringify(final.barriers)) throw new Error("Changed at-rule or opaque barrier");
    let removedDeclarations = 0;
    for (let group = 0; group < original.groups.length; group++) {
        const oldRules = parseStyle(original.groups[group], "before").rules;
        const newRules = parseStyle(final.groups[group], "after").rules;
        const aligned = new Map();
        let cursor = oldRules.length - 1;
        for (const rule of [...newRules].reverse()) {
            let kept = null;
            while (cursor >= 0) {
                const candidate = oldRules[cursor];
                kept = candidate.selector === rule.selector ? declarationMap(candidate.declarations, rule.declarations) : null;
                if (kept) break;
                cursor--;
            }
            if (cursor < 0) throw new Error(`Changed rule/value/priority or source order: ${rule.selector}`);
            aligned.set(cursor--, { rule, kept });
        }
        for (let index = 0; index < oldRules.length; index++) {
            const oldRule = oldRules[index], survivor = aligned.get(index);
            for (let declarationIndex = 0; declarationIndex < oldRule.declarations.length; declarationIndex++) {
                if (survivor?.kept.has(declarationIndex)) continue;
                const declaration = oldRule.declarations[declarationIndex];
                for (const selector of selectors(oldRule.selector)) {
                    const witness = [...aligned].some(([laterIndex, item]) => laterIndex > index &&
                        (selectors(item.rule.selector).length === 1 || item.rule.selector === oldRule.selector) &&
                        selectors(item.rule.selector).includes(selector) &&
                        item.rule.declarations.some(later => permits(declaration, later, nativeValues)));
                    if (!witness) throw new Error(`No surviving later witness: ${selector} / ${declaration.property}`);
                }
                removedDeclarations++;
            }
        }
    }
    return { removedDeclarations };
}

function collectNativeValues(directory) {
    const values = new Map();
    const visit = folder => {
        for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
            const file = path.join(folder, entry.name);
            if (entry.isDirectory()) visit(file);
            else if (entry.name.endsWith(".css")) {
                const parsed = parseStyle(fs.readFileSync(file, "utf8"), file);
                if (parsed.unsupported.length) continue;
                for (const rule of parsed.rules) {
                    if (new Set(rule.declarations.map(item => item.property)).size !== rule.declarations.length) continue;
                    for (const declaration of rule.declarations) {
                        if (!importance(declaration.value) && isLiteral(declaration.value)) {
                            values.set(nativeKey(declaration), `${file}:${declaration.line}`);
                        }
                    }
                }
            }
        }
    };
    visit(directory);
    return values;
}

function main(args) {
    const options = new Map();
    for (let index = 0; index < args.length; index++) {
        const option = args[index];
        if (option === "--write") options.set(option, true);
        else if (["--file", "--native-root"].includes(option) && args[index + 1] && !args[index + 1].startsWith("--")) {
            options.set(option, args[++index]);
        } else throw new Error(`Unknown or incomplete option: ${option}`);
    }
    const sourceFile = options.has("--file") ? path.resolve(options.get("--file")) :
        path.resolve(__dirname, "../panorama/styles/ql_settings.css");
    const nativeValues = options.has("--native-root") ? collectNativeValues(options.get("--native-root")) : new Map();
    const source = fs.readFileSync(sourceFile, "utf8");
    const result = cleanStylesheet(source, nativeValues);
    console.log(JSON.stringify({ removedDeclarations: result.removals.length,
        beforeBytes: Buffer.byteLength(source), afterBytes: Buffer.byteLength(result.css), removals: result.removals }, null, 2));
    if (options.has("--write")) fs.writeFileSync(sourceFile, result.css);
}

if (require.main === module) main(process.argv.slice(2));
module.exports = { cleanStylesheet, verifyCleanup, collectNativeValues };
