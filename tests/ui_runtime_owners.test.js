"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");

function setup(id, config = {}) {
    const env = createHud({ inHideout: false });
    env.assertLoaded();
    const { QOL: Q, $ } = env.sandbox.global;
    Q.core.App.shutdown();
    Q.core.ConfigAdapter.loadFromFlat({ ...env.sandbox.evalJson("QOL.buildDefaultConfig()"), ...config });
    const feature = Q.core.FeatureRegistry.getManifest(id).create({ events: Q.core.EventBus,
        id, config: { view: () => Q.core.ConfigStore.view(id) }
    });
    const popups = $.CreatePanel("PopupManager", env.root, "PopupManager");
    return { ...env, Q, $, feature, popups };
}

test("party lane selection rebinds a living dropdown before its old selected retry expires", () => {
    const env = setup("ql_lane_with_party", { ENABLE_LANE_WITH_PARTY: 1 });
    const makeSelector = () => {
        const selector = env.$.CreatePanel("DropDown", env.popups, "LanePreferenceSelector");
        const option = env.$.CreatePanel("Label", selector, "lanepreference_1");
        selector.AddOption(option);
        return { selector, option };
    };
    const original = makeSelector();
    env.feature.onEnable();
    env.clock.advance(600);
    assert.equal(original.selector.GetSelected(), original.option);

    const detached = env.$.CreatePanel("Panel", null, "RetiredLaneUI");
    original.selector.SetParent(detached);
    const replacement = makeSelector();
    env.clock.advance(600);
    assert.equal(original.selector.IsValid(), true, "the old panel is still a living handle");
    assert.equal(replacement.selector.GetSelected(), replacement.option, "replacement cannot inherit the old retry deadline");

    env.feature.onDisable();
    replacement.selector.SetSelected("missing");
    env.clock.advance(6000);
    assert.equal(replacement.selector.GetSelected(), null, "disable retires all selection callbacks");
    assert.deepEqual(env.clock.errors, []);
});

test("party lane selection discovers late native options and accepts settings changes immediately", () => {
    const env = setup("ql_lane_with_party", { ENABLE_LANE_WITH_PARTY: 1 });
    const selector = env.$.CreatePanel("DropDown", env.popups, "LanePreferenceSelector");
    const otherPopup = env.$.CreatePanel("Panel", env.popups, "OtherPopup");
    const decoy = env.$.CreatePanel("Label", otherPopup, "lanepreference_1");
    let foreignActivations = 0;
    decoy.SetPanelEvent("onactivate", () => foreignActivations++);
    env.feature.onEnable();
    env.clock.advance(600);
    assert.equal(selector.GetSelected(), null);
    assert.equal(foreignActivations, 0, "an option from another popup cannot submit a lane choice");
    const option = env.$.CreatePanel("Label", selector, "lanepreference_1");
    selector.AddOption(option);
    const menu = env.$.CreatePanel("Panel", env.popups, "NativeDropdownMenu");
    option.SetParent(menu);
    env.clock.advance(3000);
    assert.equal(selector.GetSelected(), option, "the registered option can be moved outside the selector");

    env.Q.core.ConfigStore.set("ql_lane_with_party", "ENABLE_LANE_WITH_PARTY", false);
    env.feature.onSettingsChanged();
    selector.SetSelected("missing");
    env.clock.advance(6000);
    assert.equal(selector.GetSelected(), null);
    env.Q.core.ConfigStore.set("ql_lane_with_party", "ENABLE_LANE_WITH_PARTY", true);
    env.feature.onSettingsChanged();
    assert.equal(selector.GetSelected(), option);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("party lane discovery stays in the native popup owner and follows a late replacement", () => {
    const env = setup("ql_lane_with_party", { ENABLE_LANE_WITH_PARTY: 1 });
    const traverse = env.root.FindChildTraverse;
    let globalSearches = 0;
    env.root.FindChildTraverse = function (id) {
        if (id === "LanePreferenceSelector" || id === "lanepreference_1") globalSearches++;
        return traverse.call(this, id);
    };
    const decoy = env.$.CreatePanel("DropDown", env.root, "LanePreferenceSelector");
    const decoyOption = env.$.CreatePanel("Label", decoy, "lanepreference_1");
    decoy.AddOption(decoyOption);
    env.feature.onEnable(); env.clock.advance(6000);
    assert.equal(globalSearches, 0, "a missing popup must never trigger a full-HUD search");
    assert.equal(decoy.GetSelected(), null, "a selector outside the popup owner is not the party control");
    env.popups.SetParent(env.$.CreatePanel("Panel", null, "RetiredPopups"));
    const popups = env.$.CreatePanel("PopupManager", env.root, "PopupManager");
    const selector = env.$.CreatePanel("DropDown", popups, "LanePreferenceSelector");
    const option = env.$.CreatePanel("Label", selector, "lanepreference_1"); selector.AddOption(option);
    env.clock.advance(600);
    assert.equal(selector.GetSelected(), option, "a new popup owner bypasses the previous missing deadline");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("UI metadata lifecycle preserves classes projected from the accepted whole HUD config", () => {
    const env = setup("ql_ui_controls", { SUPPORT_4_3: 1, ENABLE_CENTER_ESC: 1, ENABLE_HIDE_AMMO_ALL: 1 });
    env.feature.onEnable();
    env.feature.onDisable();
    for (const name of ["support_4_3_active", "center_esc_active", "hide_current_ammo_active"]) {
        assert.equal(env.root.BHasClass(name), true, `${name} belongs to the shared accepted-config projector`);
    }
    env.Q.core.ConfigStore.set("ql_ui_controls", "ENABLE_CENTER_ESC", false);
    env.feature.onSettingsChanged();
    assert.equal(env.root.BHasClass("center_esc_active"), false);
    assert.equal(env.root.BHasClass("support_4_3_active"), true);
});
