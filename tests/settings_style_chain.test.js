"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { readStyleSource } = require("./helpers/style_source");
const { parseStyle } = require("../scripts/trace_style_sources");

function fixture(t, files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "qollock-style-chain-"));
    const styles = path.join(root, "panorama/styles");
    fs.mkdirSync(path.join(styles, "settings"), { recursive: true });
    for (const [name, source] of Object.entries(files)) fs.writeFileSync(path.join(styles, name), source);
    t.after(() => {
        for (const name of Object.keys(files)) fs.unlinkSync(path.join(styles, name));
        fs.rmdirSync(path.join(styles, "settings"));
        fs.rmdirSync(styles);
        fs.rmdirSync(path.join(root, "panorama"));
        fs.rmdirSync(root);
    });
    return root;
}

test("style source reader expands settings imports in source order without deduplicating occurrences", t => {
    const root = fixture(t, {
        "entry.css": '@import url("s2r://panorama/styles/settings/a.vcss_c");\n.Middle { color: green; }\n@import url("s2r://panorama/styles/settings/a.vcss_c");',
        "settings/a.css": '.A { color: red; }\n@import url("s2r://panorama/styles/settings/b.vcss_c");',
        "settings/b.css": ".B { color: blue; }"
    });
    const source = readStyleSource("panorama/styles/entry.css", [], root);
    const rules = parseStyle(source, "expanded").rules;
    assert.deepEqual(rules.map(rule => rule.selector), [".A", ".B", ".Middle", ".A", ".B"]);
});

test("style source reader refuses cycles and missing settings imports", t => {
    const root = fixture(t, {
        "entry.css": '@import url("s2r://panorama/styles/settings/a.vcss_c");',
        "settings/a.css": '@import url("s2r://panorama/styles/settings/b.vcss_c");',
        "settings/b.css": '@import url("s2r://panorama/styles/settings/a.vcss_c");'
    });
    assert.throws(() => readStyleSource("panorama/styles/entry.css", [], root), /Cyclic/);
    fs.writeFileSync(path.join(root, "panorama/styles/settings/b.css"),
        '@import url("s2r://panorama/styles/settings/missing.vcss_c");');
    assert.throws(() => readStyleSource("panorama/styles/entry.css", [], root), /ENOENT/);
});

test("settings keep one public stylesheet entry and ordered resource dependencies", () => {
    const repoRoot = path.resolve(__dirname, "..");
    const entry = fs.readFileSync(path.join(repoRoot, "panorama/styles/ql_settings.css"), "utf8");
    const parsed = parseStyle(entry, "entry");
    assert.equal(parsed.rules.length, 0, "the entry owns imports; component rules belong to its fragments");
    const parts = parsed.imports.filter(item => item.resource.includes("/styles/settings/"));
    assert.ok(parts.length > 1, "component styling must be reachable through the entry");
    assert.equal(new Set(parts.map(item => item.resource)).size, parts.length, "fragments are loaded once");
    const expanded = readStyleSource("panorama/styles/ql_settings.css");
    const icons = expanded.indexOf("styles/ability_property_icons.vcss_c");
    const crosshair = expanded.indexOf("styles/features/ql_feat_crosshair_stats.vcss_c");
    assert.ok(expanded.indexOf(".QOLCustomizeOverlay") < icons && icons < crosshair);
    assert.equal((expanded.match(/styles\/ability_property_icons\.vcss_c/g) || []).length, 1);
    assert.equal((expanded.match(/styles\/features\/ql_feat_crosshair_stats\.vcss_c/g) || []).length, 1);
    for (const item of parts) {
        const relative = item.resource.replace("s2r://", "").replace(/\.vcss_c$/, ".css");
        const source = fs.readFileSync(path.join(repoRoot, relative), "utf8");
        assert.doesNotMatch(source, /@define\b/, "fragments do not introduce file-local token dependencies");
        for (const match of source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)) {
            assert.ok(match[1].startsWith("s2r://"), "moving a fragment must not change resource resolution");
        }
    }
    const layout = fs.readFileSync(path.join(repoRoot, "panorama/layout/hud_escape_menu.xml"), "utf8");
    assert.match(layout, /styles\/ql_settings\.vcss_c/);
    assert.doesNotMatch(layout, /styles\/settings\//, "contexts load the public entry rather than private fragments");
});
