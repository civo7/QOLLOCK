"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseStyle } = require("../../tools/panorama/trace_style_sources.cjs");
const { bootHud } = require("../clean/_harness.js");

const file = path.resolve(__dirname, "../../panorama/styles/features/ql_feat_native_hud_health.css");
const { rules } = parseStyle(fs.readFileSync(file, "utf8"), file);

function klutz(selector) {
    const matches = rules.filter(rule => rule.selector.split(",").some(s => s.trim() === ".klutz_healthbar_active " + selector));
    return Object.fromEntries(matches.flatMap(rule => rule.declarations.map(d => [d.property, d.value])));
}

test("Klutz aligns barrier and armor with the health fill, without another opaque background", () => {
    const health = klutz("#health_bar");
    for (const id of ["#shield_bar_2", "#ratking_armor_bar"]) {
        const overlay = klutz(id);
        for (const key of ["width", "height", "margin", "opacity-mask"]) {
            assert.ok(health[key], key);
            assert.equal(overlay[key], health[key], id + " " + key);
        }
        assert.equal(overlay["background-color"], undefined);
    }
});

test("Klutz keeps the Rejuvenator upright and releases its styling in other modes", () => {
    const env = bootHud();
    const { ConfigStore, FeatureRegistry } = env.sandbox.global.QOL.core;
    FeatureRegistry.enable("ql_healthbar");
    for (const mode of [3, 0, 1, 2, 4, 5, 3]) {
        ConfigStore.set("ql_healthbar", "HEALTHBAR_TYPE", mode);
        env.clock.advance(150);
        assert.equal(env.doc.root.BHasClass("klutz_healthbar_active"), mode === 3);
    }
    const rotation = selector => Number(/^rotateZ\((-?\d+)deg\)$/.exec(klutz(selector).transform)?.[1]);
    assert.equal((rotation(".bars_container") + rotation("#RejuvenatorContainer")) % 360, 0);
});
