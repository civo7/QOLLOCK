"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { readStyleSource } = require("./helpers/style_source");
const { scanDirectory } = require("../tools/panorama/validate_styles.cjs");
const { checkStyleWrappers } = require("../tools/panorama/style_wrappers.cjs");
const { canonicalStyleResource, parseCssImports } = require("../tools/panorama/style_resources.cjs");
const directory = path.resolve(__dirname, "../panorama/styles");

test("native stylesheet extensions keep declarations in reachable context features", () => {
    const { files } = scanDirectory(directory);
    const fullReplacements = ["citadel_db_page_training.css", "objectives_map.css"];
    assert.deepEqual(checkStyleWrappers(directory, files, { fullReplacements }), []);
    for (const file of files) {
        const relative = path.relative(directory, file).split(path.sep).join("/");
        if (relative.startsWith("base/") || relative.startsWith("features/")) continue;
        const imports = parseCssImports(fs.readFileSync(file, "utf8")).map(canonicalStyleResource).filter(Boolean);
        if (!imports.some(resource => resource.startsWith("base/"))) continue;
        for (const resource of imports.filter(name => name.startsWith("features/ql_feat_native_"))) {
            const feature = fs.readFileSync(path.join(directory, `${resource}.css`), "utf8");
            assert.doesNotMatch(feature, /styles\/base\//, `${relative}: extension does not reload a native baseline`);
        }
        // Missing or cyclic context imports must fail the same reader used by
        // the existing appearance regressions, rather than silently skip rules.
        assert.doesNotThrow(() => readStyleSource(`panorama/styles/${relative}`));
    }
});
