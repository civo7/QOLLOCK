"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { inspect } = require("../scripts/trace_style_sources");
const tool = path.resolve(__dirname, "../scripts/trace_style_sources.js");

test("CLI searches production routes, includes base rules on request", () => {
    const result = spawnSync(process.execPath, [tool, ".hud_hero_testing_root", "--property", "y", "--layout", "panorama/layout/hud.xml", "--json"], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.ok(report.matches.some(match => match.file === "panorama/styles/features/ql_feat_native_hero_testing_menu.css" &&
        match.selectedLayoutRoute === false && match.routes.some(route => route.entry === "panorama/styles/hero_testing_menu.css")));
    assert.equal(report.coverage.omittedBranches, 0);
    const native = inspect({ token: ".weapon_ammo", property: "color", includeBase: true });
    assert.ok(native.matches.some(match => match.selector.includes(".nurse_needles") && match.declarations.some(item => item.value === "#80ffd7")));
});
