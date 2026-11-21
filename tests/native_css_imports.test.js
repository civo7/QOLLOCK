"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { originPanoramaPaths } = require("../scripts/check_native_css_imports.js");

test("resolves shared Panorama styles from citadel and core game content", () => {
    assert.deepEqual(originPanoramaPaths("styles/split_label.css"), [
        "game/citadel/pak01_dir/panorama/styles/split_label.css",
        "game/core/pak01_dir/panorama/styles/split_label.css"
    ]);
});
