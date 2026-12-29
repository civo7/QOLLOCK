"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { hudCore } = require("../native_hud_fixture.js");

const feature = "ql_chat_images";
const url = "https://i.postimg.cc/test/preview.png";

function fixture() {
    const { sandbox, root, doc, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    const add = (parent, id, ...classes) => parent.addChild(doc.create("Panel", { id, classes }));
    const retired = add(root, "Retired");
    const core = hudCore($, root);
    const wrapper = add(add(add(core, "Chat"), "ChatLinesArea"), "", "ChatLinesWrapper");
    const teams = add(add(core, "TopBar"), "", "ChatContainer");

    function message(container, text) {
        const row = add(container, "", "ChatMessage");
        const bottom = container.id === "ChatMessages";
        const contents = add(bottom ? add(row, "", "MessageBody") : row, "MessageContents");
        const host = bottom ? add(contents, "", "Text")
            : add(add(add(contents, "", "ChatBubble"), "", "TextContainer"), "", "MessageWrapper");
        const label = $.CreatePanel("Label", host, bottom ? "" : "MessageText");
        label.text = text;
        label.style.visibility = "visible";
        return { row, label, images: () => host.Children().filter(child => child.id.startsWith("InjectedChatImage_")) };
    }

    function lane(team) {
        const container = team ? add(add(teams, team), "Messages") : add(wrapper, "ChatMessages");
        return { container, link: message(container, url), plain: message(container, "hello") };
    }

    const bottom = lane(), first = lane("Team1Chat"), second = lane("Team2Chat");
    const advance = ms => {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
        assert.equal(FeatureRegistry.getErrorCounts()[feature] || 0, 0);
    };
    ConfigStore.loadFromFlat({ ENABLE_IMAGES_IN_CHAT: 1 });
    FeatureRegistry.enable(feature);
    advance(1600);
    return { retired, bottom, first, second, lane, advance, FeatureRegistry, EventBus: QOL.core.EventBus };
}

function preview(message, shown) {
    assert.equal(message.label.IsValid(), true);
    assert.equal(message.label.style.visibility, shown ? "collapse" : "visible");
    const images = message.images();
    assert.equal(images.length, shown ? 1 : 0);
    return images[0];
}

test("chat previews transfer to an identical replacement on game-state change without disturbing either team", () => {
    const { retired, bottom, first, second, lane, advance, EventBus } = fixture();
    const one = preview(first.link, true), two = preview(second.link, true);
    preview(bottom.link, true);
    preview(bottom.plain, false);
    bottom.container.SetParent(retired);
    const next = lane();
    EventBus.emit("engine:game_state_changed");
    advance(600);
    preview(bottom.link, false);
    preview(next.link, true);
    preview(next.plain, false);
    assert.equal(preview(first.link, true), one);
    assert.equal(preview(second.link, true), two);
});

test("a missing team releases its live rows on game-state change, recovers late and cleans up on disable", () => {
    const { retired, bottom, first, second, lane, advance, FeatureRegistry, EventBus } = fixture();
    const other = preview(second.link, true);
    preview(first.link, true);
    first.container.GetParent().SetParent(retired);
    EventBus.emit("engine:game_state_changed");
    advance(600);
    preview(first.link, false);
    const next = lane("Team1Chat");
    advance(2500);
    preview(next.link, true);
    assert.equal(preview(second.link, true), other);
    FeatureRegistry.disable(feature);
    advance(3000);
    for (const source of [first, next, second, bottom]) preview(source.link, false);
    FeatureRegistry.enable(feature);
    advance(1600);
    preview(first.link, false);
    for (const source of [next, second, bottom]) preview(source.link, true);
});

test("a destroyed chat host is checked immediately, then misses back off until recovery", () => {
    const { bottom, lane, advance } = fixture();
    const wrapper = bottom.container.GetParent();
    const findChild = wrapper.FindChild.bind(wrapper);
    let lookups = 0;
    wrapper.FindChild = id => {
        if (id === "ChatMessages") lookups++;
        return findChild(id);
    };

    advance(1000); // Past renewal: the next poll must bypass the fresh deadline.
    bottom.container.DeleteAsync(0);
    advance(600);
    assert.equal(lookups, 1);
    advance(1000);
    assert.equal(lookups, 1);
    const next = lane();
    preview(next.link, false);
    advance(1500);
    assert.equal(lookups, 2);
    preview(next.link, true);
});

test("reused and retired chat rows restore the label when the preview no longer belongs", () => {
    const { retired, bottom, advance } = fixture();
    const moved = preview(bottom.link, true);
    moved.SetParent(retired);
    advance(600);
    assert.equal(moved.IsValid(), false);
    preview(bottom.link, true);
    bottom.link.label.text = url + "?query";
    bottom.plain.label.text = url;
    advance(3000);
    preview(bottom.link, false);
    preview(bottom.plain, true);
    bottom.plain.row.SetParent(retired);
    advance(600);
    preview(bottom.plain, false);
});

test("the chat source check ignores live message hosts outside their owners", () => {
    const { retired, bottom, first, second, FeatureRegistry } = fixture();
    const manifest = FeatureRegistry.getManifest(feature);
    assert.equal(manifest.test().passed, true);
    for (const source of [bottom, first, second]) source.container.SetParent(retired);
    assert.equal(manifest.test(), null);
});
