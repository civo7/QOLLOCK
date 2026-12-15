"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness");

test("activate sends one explicit target and source, even when dispatch rejects the request", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const button = $.CreatePanel("Button", root, "OwnedButton");
    const calls = [];
    const dispatch = $.DispatchEvent;
    $.RegisterEventHandler("Activated", button, (target, source) => {
        assert.equal(target === button, true);
        assert.equal(source, "mouse");
        calls.push("handler");
    });
    $.DispatchEvent = (name, ...args) => {
        if (name !== "Activated") return dispatch(name, ...args);
        calls.push(args.length);
        if (args.length !== 2 || args[1] !== "mouse") throw new Error("Source2 payload contract");
        if (calls.length > 2) throw new Error("Rejected activation");
        return dispatch(name, ...args);
    };
    assert.equal(QOL.core.panel.activate(button), true);
    assert.equal(QOL.core.panel.activate(button), false);
    assert.deepEqual(calls, [2, "handler", 2], "a failed activation must not fall back to a panel in the payload slot");
});

test("party lane preference activates the dropdown and option once without an untyped third action", () => {
    const { sandbox, root, clock, doc } = bootHud({ inHideout: true });
    const { $, QOL } = sandbox.global;
    const popups = $.CreatePanel("Panel", root, "PopupManager");
    const selector = $.CreatePanel("DropDown", popups, "LanePreferenceSelector");
    const balanced = $.CreatePanel("Label", selector, "lanepreference_0");
    const party = $.CreatePanel("Label", selector, "lanepreference_1");
    selector.AddOption(balanced);
    selector.AddOption(party);
    selector.SetSelected(balanced.id);
    const dispatch = $.DispatchEvent;
    const delivered = [];
    const attempts = [];
    $.RegisterEventHandler("Activated", selector, () => { delivered.push("selector"); });
    $.RegisterEventHandler("Activated", party, () => { delivered.push("party"); });
    $.DispatchEvent = (name, ...args) => {
        if (name === "Activated") {
            attempts.push(args.length);
            if (args.length !== 2 || args[1] !== "mouse") throw new Error("Source2 payload contract");
        }
        return dispatch(name, ...args);
    };
    const id = "ql_lane_with_party";
    const instance = QOL.core.FeatureRegistry.getManifest(id).create({
        id, events: QOL.core.EventBus, config: { view: () => ({ ENABLE_LANE_WITH_PARTY: 1 }) }
    });
    instance.onEnable();
    clock.advance(1000);
    assert.equal(selector.GetSelected() === party, true);
    assert.deepEqual(delivered, ["selector", "party"]);
    assert.deepEqual(attempts, [2, 2]);
    assert.deepEqual(doc.eventErrors, []);
    instance.onDisable();
});
