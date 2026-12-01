"use strict";

const fs = require("node:fs");
const path = require("node:path");
const espree = require("espree");
const { analyze } = require("eslint-scope");
const { REPO_ROOT, parseLayoutScriptSource, stripXmlComments } = require("./simulator/layout");

const native = new Map([
    ["FindChild", "direct"], ["FindChildInLayoutFile", "layout"], ["FindChildTraverse", "descendants"],
    ["FindChildrenWithClassTraverse", "descendants"], ["Children", "enumeration"],
    ["GetChild", "enumeration"], ["GetChildCount", "enumeration"]
]);
const helpers = new Map([
    ["findChild", ["direct", 1]], ["findChildByClass", ["direct", 1]],
    ["findTraverse", ["descendants", 1]], ["FindPanelsByClass", ["descendants", 1]],
    ["FindFirstPanelByClass", ["descendants", 1]], ["findByClass", ["descendants", 1]],
    ["resolveCachedPanel", ["descendants", 2]], ["readTextDeep", ["descendants", null]],
    ["findRoot", ["root", null]], ["getRoot", ["root", null]], ["findHud", ["root", null]]
]);
const contextRoots = new Set(["GetContextPanel", "GetRootPanel"]);
const empty = node => !node || (node.type === "Literal" && (node.value === null || node.value === false)) ||
    (node.type === "Identifier" && node.name === "undefined") || (node.type === "ArrayExpression" && !node.elements.length);
const unwrap = node => node?.type === "ChainExpression" ? node.expression : node;
const property = node => node?.type === "MemberExpression" ? (node.computed ? node.property.value : node.property.name) : null;
const ownName = node => node?.type === "Identifier" ? node.name : property(node);
const isFunction = node => /^(?:ArrowFunctionExpression|FunctionExpression|FunctionDeclaration)$/.test(node.type);
const isChoice = node => (node.type === "LogicalExpression" || node.type === "AssignmentExpression") &&
    ["||", "??", "||=", "??="].includes(node.operator);

function scanSource(text, file = "fixture.js") {
    const parseOptions = { ecmaVersion: 2024, sourceType: "script", range: true, loc: true };
    const ast = espree.parse(text, parseOptions);
    const scopes = analyze(ast, { ...parseOptions, optimistic: true, ignoreEval: true });
    const refs = new Map(scopes.scopes.flatMap(scope => scope.references.map(ref => [ref.identifier, ref.resolved])));
    const source = node => node ? text.slice(...node.range).replace(/\s+/g, " ") : "<implicit>";
    const functions = [], sites = [], findings = [], searchesByFunction = new Map();

    function definitions(node) {
        const variable = refs.get(node);
        if (!variable || variable.defs.length !== 1) return [];
        return variable.references.filter(ref => ref.isWrite() && ref.writeExpr && ref.identifier.range[0] < node.range[0])
            .map(ref => unwrap(ref.writeExpr));
    }
    function alias(node) {
        const values = definitions(node);
        return values.length === 1 ? values[0] : null;
    }
    function lookup(node) {
        node = unwrap(node);
        if (node?.type !== "CallExpression") return null;
        let callee = unwrap(node.callee);
        for (let i = 0; callee?.type === "Identifier" && i < 6; i++) {
            const next = alias(callee);
            if (!next) break;
            callee = next;
        }
        const name = ownName(callee);
        if (contextRoots.has(name)) return { method: name, kind: "root" };
        if (native.has(name)) return { method: name, kind: native.get(name), root: callee.object, target: node.arguments[0] };
        if (helpers.has(name)) {
            const [kind, index] = helpers.get(name);
            return { method: name, kind, root: node.arguments[0], target: node.arguments[index] };
        }
        if (name === "resolve") {
            const resolver = unwrap(alias(callee.object));
            if (resolver?.type === "CallExpression" && ownName(resolver.callee) === "createIdResolver") {
                const direct = resolver.arguments[1]?.properties?.some(prop => !prop.computed &&
                    (prop.key?.name || prop.key?.value) === "ownerPath");
                return { method: "createIdResolver.resolve", kind: direct ? "breadcrumbs" : "descendants",
                    root: node.arguments[0], target: resolver.arguments[0] };
            }
        }
        return null;
    }
    function roots(input, seen = new Set()) {
        const node = unwrap(input);
        if (empty(node) || seen.has(node) || seen.size >= 8) return [];
        const next = new Set(seen).add(node);
        if (node.type === "LogicalExpression" && node.operator === "&&") return roots(node.right, next);
        if (isChoice(node)) return [...roots(node.left, next), ...roots(node.right, next)];
        if (node.type === "ConditionalExpression") return [...roots(node.consequent, next), ...roots(node.alternate, next)];
        const values = definitions(node);
        if (values.length) return [...new Set(values.flatMap(value => roots(value, next)))];
        return [node];
    }
    function panelLike(node) {
        return roots(node).some(value => lookup(value) ||
            /(?:Root|Hud|Scope|Owner|Parent|Container|Panel|Context|Gameplay)$/i.test(ownName(value) || "") ||
            (value.type === "CallExpression" && /(?:resolve|find|discover|owner|panel|root)/i.test(ownName(value.callee) || "")));
    }
    function location(node, current) {
        return { file, line: node.loc.start.line, column: node.loc.start.column + 1, function: current?.name || "<script>" };
    }
    function addFinding(node, current, kind, details) {
        findings.push({ ...location(node, current), kind, ...details });
    }
    function visit(node, parent, current) {
        if (!node?.type) return;
        if (isFunction(node)) {
            const name = node.id?.name || (parent?.type === "VariableDeclarator" ? parent.id.name : parent?.key?.name) ||
                "<anonymous>";
            current = { name, line: node.loc.start.line, column: node.loc.start.column + 1 };
            functions.push(current);
        }
        const search = lookup(node);
        if (search && node.type === "CallExpression") {
            const { method, kind, root, target } = search;
            const candidates = roots(root);
            const site = { ...location(node, current), method, kind, root: source(root), target: source(target),
                possibleRoots: [...new Set(candidates.map(source))] };
            sites.push(site);
            if (site.possibleRoots.length > 1 && ["descendants", "enumeration", "layout"].includes(kind)) {
                addFinding(node, current, "search-with-alternate-roots", { method, target: site.target, roots: site.possibleRoots });
            }
            if (kind === "descendants") {
                if (candidates.some(value => lookup(value)?.kind === "root" ||
                    /^(?:_?(?:root|hud|doc|context)(?:Root|Panel)?|windowRoot)$/i.test(ownName(value) || ""))) {
                    addFinding(node, current, "possible-root-wide-search", { method, target: site.target, roots: site.possibleRoots });
                }
                if (candidates.some(value => value.type === "MemberExpression" && value.computed &&
                    value.property.type !== "Literal" && /roots$/i.test(ownName(value.object) || ""))) {
                    addFinding(node, current, "search-from-indexed-roots", { method, target: site.target, roots: site.possibleRoots });
                }
            }
            if (["descendants", "layout", "direct", "breadcrumbs"].includes(kind) && target) {
                if (!searchesByFunction.has(current)) searchesByFunction.set(current, []);
                searchesByFunction.get(current).push({ node, site });
            }
        }
        const alternatives = isChoice(node) ? [node.left, node.right] :
            node.type === "ConditionalExpression" ? [node.consequent, node.alternate] : [];
        if (alternatives.length && alternatives.every(panelLike) &&
            alternatives.some(branch => roots(branch).some(value => lookup(value)))) {
            addFinding(node, current, "panel-fallback", { branches: alternatives.map(source) });
        }
        for (const value of Object.values(node)) {
            if (Array.isArray(value)) value.forEach(child => visit(child, node, current));
            else visit(value, node, current);
        }
    }
    visit(ast, null, null);
    for (const [current, searches] of searchesByFunction) {
        const byTarget = Map.groupBy(searches, ({ site }) => site.target);
        for (const [target, matches] of byTarget) {
            const roots = [...new Set(matches.map(({ site }) => site.root))];
            if (roots.length < 2 || !matches.some(({ site }) => ["descendants", "layout"].includes(site.kind))) continue;
            addFinding(matches[0].node, current, "target-searched-from-multiple-roots", {
                target, roots, sites: matches.map(({ site }) => site.line)
            });
        }
    }
    return { functions, sites, findings: findings.sort((a, b) => a.line - b.line || a.column - b.column) };
}

function files(directory, extension) {
    return fs.readdirSync(directory, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile() && entry.name.endsWith(extension))
        .map(entry => path.join(entry.parentPath, entry.name)).sort();
}

function auditRepository() {
    const relative = file => path.relative(REPO_ROOT, file).replace(/\\/g, "/");
    const contexts = new Map();
    for (const layout of files(path.join(REPO_ROOT, "panorama/layout"), ".xml")) {
        const raw = fs.readFileSync(layout, "utf8");
        if (!/<scripts>/.test(stripXmlComments(raw))) continue;
        for (const entry of parseLayoutScriptSource(raw, layout).scripts) {
            if (!contexts.has(entry.absPath)) contexts.set(entry.absPath, []);
            contexts.get(entry.absPath).push(relative(layout));
        }
    }
    const scripts = files(path.join(REPO_ROOT, "panorama/scripts"), ".js").map(file => {
        const name = relative(file);
        try {
            return { file: name, layouts: contexts.get(file) || [], ...scanSource(fs.readFileSync(file, "utf8"), name) };
        } catch (error) { throw new Error(name + ": " + error.message, { cause: error }); }
    });
    return {
        scope: "Static Panorama JavaScript inventory. Findings require ownership evidence and caller review.",
        summary: {
            scripts: scripts.length, includedScripts: scripts.filter(script => script.layouts.length).length,
            functions: scripts.reduce((sum, script) => sum + script.functions.length, 0),
            searches: scripts.reduce((sum, script) => sum + script.sites.length, 0),
            findings: scripts.reduce((sum, script) => sum + script.findings.length, 0)
        },
        scripts
    };
}

function main(args) {
    let filter = null;
    const flags = new Set();
    for (let i = 0; i < args.length; i++) {
        const arg = args[i];
        if (arg === "--json" || arg === "--sites") flags.add(arg);
        else if (arg === "--file" && args[i + 1] && !args[i + 1].startsWith("--")) filter = args[++i];
        else throw new Error("usage: node scripts/audit_panel_searches.js [--json|--sites] [--file <path substring>]");
    }
    const report = auditRepository();
    if (filter) {
        report.scripts = report.scripts.filter(script => script.file.includes(filter.replace(/\\/g, "/")));
        if (!report.scripts.length) throw new Error("no Panorama scripts matched " + filter);
        report.fileFilter = filter;
    }
    if (flags.has("--json")) {
        process.stdout.write(JSON.stringify(report, null, 2) + "\n");
        return;
    }
    console.log(report.scope);
    console.log(JSON.stringify(report.summary));
    for (const script of report.scripts) for (const row of flags.has("--sites") ? script.sites : script.findings) {
        const { file, line, column, function: name, kind, ...details } = row;
        const context = script.layouts.length ? "" : " [no XML include found]";
        console.log(`${file}:${line}:${column} ${name} ${kind}${context} ${JSON.stringify(details)}`);
    }
}

module.exports = { scanSource, auditRepository };
if (require.main === module) {
    try { main(process.argv.slice(2)); }
    catch (error) { console.error("[panel search audit] " + error.message); process.exitCode = 2; }
}
