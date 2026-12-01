"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { parseStyle } = require("../scripts/trace_style_sources");
const { readStyleSource } = require("./helpers/style_source");
const { engine } = require("./helpers/settings_style_model");
const load = require("./load_settings_environment");

test("Testing Tools controls the visibility of the native hideout practice menu", () => {
    const { hud, global: g, doc, clock, list } = load();
    const core = hud.root.addChild(doc.create("Panel", { classes: ["HudCore"] }));
    const panel = core.addChild(doc.create("CitadelHudHeroTesting", {
        id: "hud_hero_testing", classes: ["hud_hero_testing_root"]
    }));
    const rules = ["panorama/styles/base/hero_testing_menu.css", "panorama/styles/hero_testing_menu.css"]
        .flatMap(file => parseStyle(readStyleSource(file), file).rules)
        .filter(rule => rule.selector.includes(".hud_hero_testing_root"))
        .map(rule => ({ selectors: [rule.selector], ds: rule.declarations.filter(d => d.property === "visibility") }));
    // Only the source cascade is modeled here.
    const evaluate = engine(rules);
    const visibility = () => new Map(JSON.parse(evaluate(panel, new Set()))).get("visibility");

    hud.root.AddClass("connectedToHideout");
    hud.root.AddClass("connectedToHeroTesting");
    g.QOL.ui.configTab.render(list);
    const [row, duplicate] = list.FindChildrenWithClassTraverse("SettingRow_ENABLE_HIDE_TESTING_TOOLS");
    assert.equal(duplicate, undefined);
    assert.equal(row.FindChildrenWithClassTraverse("SettingLabel")[0].text, "Testing Tools");
    const button = row.FindChildrenWithClassTraverse("SwitchButton")[0];
    assert.equal(button.GetParent().BHasClass("ToggleOn"), true);
    assert.equal(visibility(), "visibility=visible");

    button.activate();
    clock.advance(1200);
    assert.equal(visibility(), "visibility=collapse");
    hud.root.RemoveClass("connectedToHideout");
    assert.equal(visibility(), "visibility=visible", "standalone hero testing retains its native visibility");

    hud.root.AddClass("connectedToHideout");
    button.activate();
    clock.advance(1200);
    assert.equal(visibility(), "visibility=visible");
    hud.root.AddClass("InHideout");
    assert.equal(visibility(), "visibility=collapse", "the main hideout room retains its native visibility");

    g.gSearchCollectMode = true;
    g.gSearchCollectState = { sections: [] };
    g.QOL.ui.configTab.render(list);
    const rows = g.gSearchCollectState.sections.flatMap(section => section.rows);
    assert.deepEqual(Array.from(rows.filter(item => item.configId?.includes("TESTING_TOOLS")), item => item.label), ["Testing Tools"]);
    assert.deepEqual(clock.errors, []);
});

test("older settings keep hideout visibility without restoring the force-show setting", () => {
    const { global: g } = load();
    const oldConfig = { ENABLE_HIDE_TESTING_TOOLS: 1, ENABLE_FORCE_TESTING_TOOLS: 1 };
    const restored = g.QOL.parseStoredConfig(g.WrapConfigForStorage(oldConfig));
    assert.equal(restored.ENABLE_HIDE_TESTING_TOOLS, 1);
    assert.equal(Object.hasOwn(restored, "ENABLE_FORCE_TESTING_TOOLS"), false);

    const oldCode = "[QOL-4-1-1]:UQHvA1h2wbsOMATMBSFaAaEB0AGUAQCNBEABBQktAQW5AYIBAQHxXXKQ";
    const payload = g.QOL.persistence.fromBase64Url(oldCode.split(":")[1]);
    assert.equal(g.QOL.settingsCode.deserialize(payload).ENABLE_FORCE_TESTING_TOOLS, 1);
    const imported = g.QOL.ui.modal.tryApplyImportStringWithDiagnostics(oldCode);
    assert.equal(imported.ok, true);
    assert.equal(imported.candidateConfig.ENABLE_HIDE_TESTING_TOOLS, 1);
    assert.equal(Object.hasOwn(imported.candidateConfig, "ENABLE_FORCE_TESTING_TOOLS"), false);
    const exported = g.QOL.ui.configTab.getCurrentExportSettingsString(imported.candidateConfig);
    const roundTrip = g.QOL.ui.modal.tryApplyImportStringWithDiagnostics(exported);
    assert.equal(roundTrip.ok, true);
    assert.equal(roundTrip.candidateConfig.ENABLE_HIDE_TESTING_TOOLS, 1);
});
