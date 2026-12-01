"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { scanDirectory } = require("../scripts/validate_panorama_styles.js");

test("all shipped styles pass the lexical gate, including imported native base styles", () => {
    const result = scanDirectory(path.join(__dirname, "..", "panorama", "styles"));
    assert.ok(result.files.some(file => file.endsWith(path.join("base", "citadel_base_styles.css"))));
    assert.deepEqual(result.issues, []);
});
