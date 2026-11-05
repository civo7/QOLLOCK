"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { cleanStylesheet, verifyCleanup, collectNativeValues } = require("../scripts/cleanup_settings_css");
const { parseStyle } = require("../scripts/trace_style_sources");

const declarations = css => parseStyle(css, "fixture").rules.map(rule => [rule.selector,
    rule.declarations.map(({ property, value }) => `${property}: ${value}`)]);

test("cleanup removes repeated writes while retaining an intervening competing selector", () => {
    const before = ".A { color: red; width: 10px; } .B { color: blue; } .A { color: red; }";
    const result = cleanStylesheet(before);
    assert.deepEqual(declarations(result.css), [
        [".A", ["width: 10px"]], [".B", ["color: blue"]], [".A", ["color: red"]]
    ]);
    assert.equal(result.removals.length, 1);
    assert.equal(verifyCleanup(before, result.css).removedDeclarations, 1);
    assert.equal(cleanStylesheet(result.css).css, result.css);
});

test("cleanup retains unknown fallback values and never changes importance", () => {
    for (const [first, last] of [["red", "unsupported()"], ["red !important", "red"], ["red", "red !important"]]) {
        const before = `.A { color: ${first}; } .A { color: ${last}; }`;
        assert.equal(cleanStylesheet(before).css, before);
    }
    const before = ".A { color: red; color: unsupported(); } .A { color: red; }";
    assert.equal(cleanStylesheet(before).css, before, "fallback chains are opaque");
});

test("cleanup preserves grouped selectors unless every exact branch has a witness", () => {
    const partial = ".A, .B { color: red; } .A { color: red; }";
    assert.equal(cleanStylesheet(partial).css, partial);
    const complete = partial + " .B { color: red; }";
    const result = cleanStylesheet(complete);
    assert.deepEqual(declarations(result.css), [[".A", ["color: red"]], [".B", ["color: red"]]]);
    assert.equal(verifyCleanup(complete, result.css).removedDeclarations, 1);
    assert.equal(cleanStylesheet(".A { color: red; } .A:hover { color: red; }").removals.length, 0);
});

test("a different selector group cannot hide an invalid native selector branch in a witness", () => {
    const before = ".A { color: red; } .A, :unknown-native-selector { color: red; }";
    assert.equal(cleanStylesheet(before).css, before);
    assert.throws(() => verifyCleanup(before, ".A, :unknown-native-selector { color: red; }"), /witness/);
    const exactGroup = ".A, .B { color: red; } .A, .B { color: red; }";
    assert.deepEqual(declarations(cleanStylesheet(exactGroup).css), [[".A, .B", ["color: red"]]]);
});

test("cleanup treats imports, keyframes and unknown at-rules as opaque barriers", () => {
    for (const barrier of ['@import url("s2r://style.vcss_c");', "@keyframes 'p' { 0% { opacity: 0; } }",
        "@unknown x { .A { color: red; } }"]) {
        const before = `.A { color: red; } ${barrier} .A { color: red; }`;
        assert.equal(cleanStylesheet(before).css, before);
        assert.throws(() => verifyCleanup(before, `${barrier} .A { color: red; }`), /witness|barrier/);
    }
});

test("cleanup understands comments, escapes, functions and quoted delimiters without rewriting resources", () => {
    const resource = 'url("s2r://some/escaped\\\";{},.vtex")';
    const before = `/* .wrong { color: x; } */ .A:not(.X,.Y), .B { background-image: ${resource}; }
        .A:not(.X,.Y) { background-image: ${resource}; } .B { background-image: ${resource}; }`;
    const result = cleanStylesheet(before);
    assert.equal(result.removals.length, 1);
    assert.equal(verifyCleanup(before, result.css).removedDeclarations, 1);
    assert.ok(result.css.includes(resource));
    const escaped = ".A\\,B { color: red; } .A\\,B { color: red; }";
    assert.equal(cleanStylesheet(escaped).css, escaped, "escaped selectors are outside the cleanup contract");
});

test("cleanup preserves shorthand order and cannot use a longhand as a shorthand witness", () => {
    const before = ".A { padding: 2px; } .B { padding-left: 8px; } .A { padding-left: 2px; }";
    assert.equal(cleanStylesheet(before).css, before);
    const complete = before + " .A { padding: 2px; }";
    assert.deepEqual(declarations(cleanStylesheet(complete).css), [
        [".B", ["padding-left: 8px"]], [".A", ["padding-left: 2px"]], [".A", ["padding: 2px"]]
    ]);
});

test("different values need concrete native evidence for both property/value pairs", () => {
    const before = ".A { width: 10px; } .A { width: 20px; }";
    const nativeValues = new Map([["width\0" + "10px", "native.css:1"], ["width\0" + "20px", "native.css:5"]]);
    assert.equal(cleanStylesheet(before).css, before);
    const result = cleanStylesheet(before, nativeValues);
    assert.deepEqual(declarations(result.css), [[".A", ["width: 20px"]]]);
    assert.equal(verifyCleanup(before, result.css, nativeValues).removedDeclarations, 1);
    assert.throws(() => verifyCleanup(before, result.css), /witness/);
    assert.equal(cleanStylesheet(before, new Map([["width\0" + "20px", "native.css:5"]])).css, before);
});

test("native evidence cannot promote context-dependent tokens or resources to literal witnesses", () => {
    for (const [property, oldValue, newValue] of [["color", "red", "accent"],
        ["background-image", "none", 'url("relative.vtex")'], ["width", "10px", "calc(20px)"]]) {
        const before = `.A { ${property}: ${oldValue}; } .A { ${property}: ${newValue}; }`;
        const evidence = new Map([[`${property}\0${oldValue}`, "native:1"], [`${property}\0${newValue}`, "native:2"]]);
        assert.equal(cleanStylesheet(before, evidence).css, before);
        assert.throws(() => verifyCleanup(before, `.A { ${property}: ${newValue}; }`, evidence), /witness/);
    }
});

test("native collection excludes repeated-property fallbacks and dependent values", t => {
    const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), "qollock-native-css-"));
    const file = path.join(folder, "native.css");
    t.after(() => { fs.unlinkSync(file); fs.rmdirSync(folder); });
    fs.writeFileSync(file, ".A { color: red; color: accent; } .B { width: 10px; } .C { color: accent; }");
    const evidence = collectNativeValues(folder);
    assert.equal(evidence.has("color\0red"), false);
    assert.equal(evidence.has("color\0accent"), false);
    assert.equal(evidence.has("width\0" + "10px"), true);
});

test("independent verifier rejects unexplained removals, altered values, priorities, groups and order", () => {
    const before = ".A { color: red; width: 10px; } .B { height: 5px; } .A { color: red; }";
    for (const after of [
        ".B { height: 5px; } .A { color: red; }",
        ".A { color: red; width: 10px; } .B { height: 5px; }",
        ".A { width: 20px; } .B { height: 5px; } .A { color: red; }",
        ".A { width: 10px; } .B { height: 5px; } .A { color: red !important; }",
        ".B { height: 5px; } .A { color: red; width: 10px; }",
        ".A, .C { width: 10px; } .B { height: 5px; } .A { color: red; }"
    ]) assert.throws(() => verifyCleanup(before, after), /witness|changed|order|match/);
    assert.throws(() => verifyCleanup(".A, .B { color: red; }", ".A { color: red; }"), /changed|match/i);
});

test("malformed input refuses cleanup and at-rule payload changes fail verification", () => {
    for (const source of [".A { color: red;", ".A { nonsense; }", '.A { color: "red; }']) {
        assert.throws(() => cleanStylesheet(source), /source|declaration|parse/i);
    }
    const before = "@keyframes 'p' { 0% { opacity: 0; } } .A { color: red; }";
    assert.throws(() => verifyCleanup(before, before.replace("opacity: 0", "opacity: 1")), /barrier|at-rule/);
});
