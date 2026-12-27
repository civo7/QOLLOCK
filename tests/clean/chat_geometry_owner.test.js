"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { hudCore } = require("../native_hud_fixture.js");

const feature = "ql_chat_geometry";

function fixture() {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry, EventBus } = QOL.core;
    const mount = () => $.CreatePanel("CitadelChat", hudCore($, root), "Chat");
    const retired = $.CreatePanel("Panel", root, "Retired");
    const chat = mount();
    ConfigStore.set(feature, "CHAT_X_OFFSET", 27);
    FeatureRegistry.enable(feature);
    assert.equal(chat.style.x, "27px");
    return { chat, retired, mount, ConfigStore, FeatureRegistry, EventBus, clock };
}

test("scoreboard toggle transfers chat geometry from a live reparented Chat", () => {
    const { chat, retired, mount, ConfigStore, FeatureRegistry, EventBus } = fixture();
    chat.SetParent(retired);
    const next = mount();
    EventBus.emit("engine:scoreboard_toggle");
    assert.ok(chat.IsValid());
    assert.equal(chat.style.x, undefined);
    assert.equal(next.style.x, "27px");

    ConfigStore.set(feature, "CHAT_X_OFFSET", 39);
    assert.equal(chat.style.x, undefined);
    assert.equal(next.style.x, "39px");
    FeatureRegistry.disable(feature);
    assert.equal(next.style.x, undefined);
    FeatureRegistry.enable(feature);
    assert.equal(next.style.x, "39px");
    assert.equal(chat.style.x, undefined);
});

test("game-state change releases a moved HudCore and retries only the current chat owner", () => {
    const { chat, retired, mount, EventBus, clock, FeatureRegistry } = fixture();
    EventBus.emit("engine:game_state_changed");
    assert.equal(chat.style.x, "27px");

    chat.GetParent().SetParent(retired);
    EventBus.emit("engine:game_state_changed");
    assert.ok(chat.IsValid());
    assert.equal(chat.style.x, undefined);
    const next = mount();
    EventBus.emit("engine:scoreboard_toggle");
    clock.advance(499);
    assert.equal(next.style.x, undefined);
    clock.advance(1);
    assert.equal(next.style.x, "27px");
    assert.equal(chat.style.x, undefined);
    assert.equal(clock.errors.length, 0);
    assert.equal(FeatureRegistry.getErrorCounts()[feature] || 0, 0);
});

test("chat geometry follows the current sibling on a settings update", () => {
    const { chat, mount, ConfigStore } = fixture();
    const next = mount();
    chat.GetParent().MoveChildBefore(next, chat);
    ConfigStore.set(feature, "CHAT_X_OFFSET", 36);
    assert.equal(chat.style.x, undefined);
    assert.equal(next.style.x, "36px");
});
