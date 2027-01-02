"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { snippetBodies, singleRoot } = require("../../tools/panorama/snippet_shape.cjs");

const LAYOUT_DIR = path.resolve(__dirname, "..", "..", "panorama", "layout");

function walkXml(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkXml(full, out);
        else if (entry.isFile() && entry.name.endsWith(".xml")) out.push(full);
    }
    return out;
}

test("every Panorama <snippet> in panorama/layout has exactly one top-level panel (CSDK requirement)", () => {
    const files = walkXml(LAYOUT_DIR);
    assert.ok(files.length > 0, "expected layout XML files");
    let checked = 0;
    for (const file of files) {
        const raw = fs.readFileSync(file, "utf8");
        for (const snippet of snippetBodies(raw)) {
            checked++;
            assert.doesNotThrow(
                () => singleRoot(snippet.body),
                `Invalid snippet "${snippet.name}" in ${path.relative(LAYOUT_DIR, file)}:${snippet.line}`
            );
        }
    }
    assert.ok(checked > 0, "expected at least one <snippet> in panorama/layout");
});

test("snippet_shape rejects multi-root snippets that fail resourcecompiler.exe", () => {
    const bad = '<snippets><snippet name="Bad"><Panel id="a"/><Panel id="b"/></snippet></snippets>';
    const [snip] = snippetBodies(bad);
    assert.throws(() => singleRoot(snip.body), /Expected single panel child/);
});
