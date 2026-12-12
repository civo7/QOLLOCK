"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { hudCore, lowerLeft } = require("../native_hud_fixture.js");

const feature = "ql_show_build_id";

function fixture() {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, EventBus, FeatureRegistry } = QOL.core;
    const lower = lowerLeft($, root);
    const builds = $.CreatePanel("CitadelHudHeroBuilds", hudCore($, root), "CitadelHudHeroBuilds");
    const addSource = text => {
        const info = $.CreatePanel("Panel", builds, "SelectedBuildInfo");
        const title = $.CreatePanel("Label", info, "SelectedBuildInfoTitle");
        title.text = text;
        return title;
    };
    const source = addSource("12345 - Test Build");
    ConfigStore.loadFromFlat({ ENABLE_SHOW_BUILD_ID: 1, ENABLE_SHOW_BUILD_ID_TITLE: 0 });
    FeatureRegistry.enable(feature);
    const overlay = () => lower.FindChild("selected_build_info");
    const label = () => overlay()?.FindChild("build_info");
    const refresh = () => {
        EventBus.emit("engine:shop_opened");
        clock.advance(200);
        assert.equal(clock.errors.length, 0);
    };
    assert.equal(label().text, "Public Build: 12345");
    return { $, root, clock, lower, source, addSource, overlay, label, refresh, FeatureRegistry };
}

test("the replacement build label gets the unchanged selection once", () => {
    const { clock, source, overlay, label, refresh } = fixture();
    const parent = overlay();
    const first = label();
    first.DeleteAsync(0);
    clock.advance(10);
    refresh();
    const next = label();
    assert.equal(overlay(), parent);
    assert.notEqual(next, first);
    assert.equal(next.text, "Public Build: 12345");
    assert.equal(next.html, false);

    const initial = next.text;
    const writes = [];
    Object.defineProperty(next, "text", {
        get: () => writes.at(-1) ?? initial,
        set: value => { writes.push(value); }
    });
    refresh();
    assert.equal(label(), next);
    assert.deepEqual(writes, []);
    source.text = "67890 - Another Build";
    refresh();
    assert.deepEqual(writes, ["Public Build: 67890"]);
});

test("moved build outputs are retired and rebuilt under LowerLeft, then released on disable", () => {
    const { root, overlay, label, refresh, FeatureRegistry } = fixture();
    for (const output of [label, overlay]) {
        const moved = output();
        moved.SetParent(root);
        refresh();
        assert.equal(moved.IsValid(), false);
        assert.equal(label().text, "Public Build: 12345");
    }
    FeatureRegistry.disable(feature);
    refresh();
    assert.ok(!overlay());
    FeatureRegistry.enable(feature);
    assert.equal(label().text, "Public Build: 12345");
});

test("missing build metadata hides the current overlay and retires a detached label", () => {
    const { root, source, overlay, label, refresh } = fixture();
    const panel = overlay();
    const first = label();
    source.text = "";
    refresh();
    assert.equal(overlay(), panel);
    assert.equal(label(), first);
    assert.equal(panel.style.visibility, "collapse");

    first.SetParent(root);
    refresh();
    assert.equal(first.IsValid(), false);
    assert.equal(overlay(), panel);
    assert.ok(!label());
    source.text = "12345 - Test Build";
    refresh();
    assert.equal(label().text, "Public Build: 12345");
    assert.equal(panel.style.visibility, "visible");
});

test("shop events read the current build even if the previous source is still live", () => {
    const { root, source, addSource, label, refresh } = fixture();
    const first = label();
    source.GetParent().SetParent(root);
    source.text = "77777 - Retired Build";
    addSource("67890 - Current Build");
    refresh();
    assert.ok(source.IsValid());
    assert.equal(label(), first);
    assert.equal(first.text, "Public Build: 67890");
});

test("a live retired stats branch loses the readout even when the selection is unchanged", () => {
    const { $, root, lower, overlay, refresh } = fixture();
    const old = overlay();
    lower.GetParent().SetParent(root);
    const current = lowerLeft($, root);
    refresh();
    assert.ok(lower.IsValid());
    assert.equal(old.IsValid(), false);
    assert.equal(current.FindChild("selected_build_info")?.FindChild("build_info")?.text, "Public Build: 12345");
});

test("a missing build source does not keep a retired readout alive while waiting for replacement", () => {
    const { $, root, clock, lower, source, addSource, overlay, refresh } = fixture();
    const old = overlay();
    lower.GetParent().SetParent(root);
    source.GetParent().SetParent(root);
    const current = lowerLeft($, root);
    refresh();
    assert.equal(old.IsValid(), false);
    assert.ok(!current.FindChild("selected_build_info"));
    addSource("67890 - Late Build");
    clock.advance(1600);
    assert.equal(clock.errors.length, 0);
    assert.equal(current.FindChild("selected_build_info")?.FindChild("build_info")?.text, "Public Build: 67890");
});
