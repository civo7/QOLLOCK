"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const load = require("./load_settings_environment");
const { parseStyle } = require("../scripts/trace_style_sources");
const { readStyleSource } = require("./helpers/style_source");
const { engine } = require("./helpers/settings_style_model");
const snapshots = require("./fixtures/settings_cascade_snapshots.json");

// Recorded from the pre-consolidation stylesheet at 3f68f414, using production
// widget factories. These are source cascade expectations, not native rendering.
test("settings widgets preserve theme paint and independent parent/subject hover", () => {
    const env = load();
    const g = env.global;
    const rules = parseStyle(readStyleSource("panorama/styles/ql_settings.css"), "settings").rules;
    const evaluate = engine(rules.map(rule => ({
        selectors: rule.selector.split(",").map(selector => selector.trim()),
        ds: rule.declarations
    })));
    g.QOL.ui.window.setOpen(true);
    env.clock.advance(500);
    let currentTheme = -1;
    let currentTab = "";
    for (const sample of snapshots) {
        if (currentTheme !== sample.theme) {
            currentTheme = sample.theme;
            g.MOD_CONFIG.SETTINGS_THEME = currentTheme;
            g.ApplySettingsThemeClasses(env.em.FindChildTraverse("SettingsWindow"));
            currentTab = "";
        }
        if (currentTab !== sample.tab) {
            currentTab = sample.tab;
            g.currentTab = currentTab;
            g.QOL.ui.window.renderTab(currentTab, env.list);
            env.clock.advance(500);
        }
        const panel = env.em.FindChildrenWithClassTraverse(sample.role)[0];
        assert.ok(panel, `${sample.tab}: ${sample.role}`);
        const states = new Map();
        if (sample.mode === "subject-hover") states.set(panel._uid, new Set(["hover"]));
        if (sample.mode === "parent-hover") states.set(panel._parent._uid, new Set(["hover"]));
        const actual = Object.fromEntries(JSON.parse(evaluate(panel, states)));
        for (const [property, expected] of Object.entries(sample.values)) {
            assert.equal(actual[property], expected,
                `theme ${sample.theme}, ${sample.tab}, ${sample.role}, ${sample.mode}, ${property}`);
        }
    }
    assert.deepEqual(env.doc.eventErrors, []);
    assert.deepEqual(env.clock.errors, []);
});
