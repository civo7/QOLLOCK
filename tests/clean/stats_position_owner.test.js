"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { hudCore, lowerLeft } = require("../native_hud_fixture.js");

const feature = "ql_stats_position";

const appearance = panel => [panel.style.x, panel.style.y, panel.style.opacity];
const hidden = ["27px", "7px", "0"];
const positioned = ["27px", "7px", undefined];
const cleared = [undefined, undefined, undefined];

function fixture({ legacyPrimary = false, activeOnly = false } = {}) {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    function withContent(owner, id, size) {
        const content = $.CreatePanel("Panel", owner, id);
        content.actuallayoutwidth = size;
        content.actuallayoutheight = size;
        return owner;
    }
    const mountActive = () => withContent(
        $.CreatePanel("CitadelHudActivePlayerStats", hudCore($, root), "hudActivePlayerStats"), "StatList", 100);
    const mountLegacy = () => withContent(
        $.CreatePanel("CitadelHudPlayerStats", lowerLeft($, root), "hudPlayerStats"), "HudStatBlock", legacyPrimary ? 100 : 0);
    const retired = $.CreatePanel("Panel", root, "Retired");
    const active = mountActive();
    const legacy = activeOnly ? null : mountLegacy();
    ConfigStore.set(feature, "ENABLE_STATS_POSITION", 1);
    ConfigStore.set(feature, "STATS_POSITION_X_OFFSET", 27);
    ConfigStore.set(feature, "STATS_POSITION_Y_OFFSET", -7);
    ConfigStore.set(feature, "STATS_POSITION_HIDE_NORMAL", 1);
    FeatureRegistry.enable(feature);
    assert.deepEqual(appearance(active), legacyPrimary ? positioned : hidden);
    if (legacy) assert.deepEqual(appearance(legacy), legacyPrimary ? hidden : positioned);
    return { sandbox, clock, ConfigStore, FeatureRegistry, retired, active, legacy, mountActive, mountLegacy };
}

test("stats offsets follow both live replacements on game-state change without dropping the attached sibling", () => {
    const { sandbox, ConfigStore, FeatureRegistry, retired, active, legacy, mountActive, mountLegacy } = fixture();
    active.SetParent(retired);
    const nextActive = mountActive();
    sandbox.dispatch("CitadelGameStateChanged");
    assert.ok(active.IsValid());
    assert.equal(active.style.x, undefined);
    assert.deepEqual([nextActive.style.x, legacy.style.x], ["27px", "27px"]);

    legacy.GetParent().GetParent().SetParent(retired);
    const nextLegacy = mountLegacy();
    sandbox.dispatch("CitadelGameStateChanged");
    assert.ok(legacy.IsValid());
    assert.equal(legacy.style.x, undefined);
    assert.deepEqual([nextActive.style.x, nextLegacy.style.x], ["27px", "27px"]);

    ConfigStore.set(feature, "STATS_POSITION_X_OFFSET", 39);
    assert.deepEqual([active.style.x, legacy.style.x], [undefined, undefined]);
    assert.deepEqual([nextActive.style.x, nextLegacy.style.x], ["39px", "39px"]);
    FeatureRegistry.disable(feature);
    assert.deepEqual([nextActive.style.x, nextLegacy.style.x], [undefined, undefined]);
    FeatureRegistry.enable(feature);
    assert.deepEqual([nextActive.style.x, nextLegacy.style.x], ["39px", "39px"]);
});

for (const primary of ["active", "legacy"]) {
    test(`late ${primary} stats recover offsets and visibility at the original retry deadline`, () => {
        const legacyPrimary = primary === "legacy";
        const { sandbox, clock, FeatureRegistry, retired, active, legacy, mountActive, mountLegacy } = fixture({ legacyPrimary });
        const old = legacyPrimary ? legacy : active;
        const sibling = legacyPrimary ? active : legacy;
        const branch = legacyPrimary ? legacy.GetParent().GetParent() : active;
        branch.SetParent(retired);
        sandbox.dispatch("CitadelGameStateChanged");
        assert.ok(old.IsValid());
        assert.deepEqual(appearance(old), cleared);
        assert.deepEqual(appearance(sibling), hidden);

        clock.advance(250);
        const replacement = legacyPrimary ? mountLegacy() : mountActive();
        sandbox.dispatch("CitadelScoreboardToggle");
        clock.advance(499);
        assert.deepEqual(appearance(replacement), cleared);
        assert.deepEqual(appearance(sibling), hidden);
        clock.advance(1);
        assert.deepEqual(appearance(replacement), hidden);
        assert.deepEqual(appearance(sibling), positioned);
        assert.deepEqual(appearance(old), cleared);
        assert.equal(clock.errors.length, 0);
        assert.equal(FeatureRegistry.getErrorTotals()[feature] || 0, 0);
    });

    test(`a scoreboard miss cannot postpone ${primary} stats past the second loss retry`, () => {
        const legacyPrimary = primary === "legacy";
        const { sandbox, clock, retired, active, legacy, mountActive, mountLegacy } = fixture({ legacyPrimary });
        const first = legacyPrimary ? legacy : active;
        const second = legacyPrimary ? active : legacy;
        first.SetParent(retired);
        sandbox.dispatch("CitadelGameStateChanged");
        clock.advance(250);
        second.SetParent(retired);
        sandbox.dispatch("CitadelGameStateChanged");
        clock.advance(550);
        sandbox.dispatch("CitadelScoreboardToggle");
        clock.advance(100);
        const nextActive = mountActive();
        const nextLegacy = mountLegacy();
        clock.advance(100);
        assert.deepEqual(appearance(nextActive), legacyPrimary ? positioned : hidden);
        assert.deepEqual(appearance(nextLegacy), legacyPrimary ? hidden : positioned);
        assert.equal(clock.errors.length, 0);
    });
}

for (const initial of ["single", "both"]) {
    test(`stats stay event-driven with a persistent missing owner (initial: ${initial})`, () => {
        const { sandbox, clock, active, legacy, retired, mountLegacy } = fixture({ activeOnly: initial === "single" });
        if (legacy) {
            legacy.GetParent().GetParent().SetParent(retired);
            sandbox.dispatch("CitadelGameStateChanged");
            clock.advance(750);
        }
        for (let i = 0; i < 5; i++) {
            clock.advance(1000);
            sandbox.dispatch("CitadelScoreboardToggle");
        }
        const replacement = mountLegacy();
        clock.advance(3000);
        assert.deepEqual(appearance(replacement), cleared);
        assert.deepEqual(appearance(active), hidden);
        sandbox.dispatch("CitadelScoreboardToggle");
        assert.deepEqual(appearance(replacement), positioned);
        assert.equal(clock.errors.length, 0);
    });
}

test("a second stats loss during recovery respects the later owner's backoff", () => {
    const { sandbox, clock, retired, active, legacy, mountActive, mountLegacy } = fixture();
    active.SetParent(retired);
    sandbox.dispatch("CitadelGameStateChanged");
    clock.advance(250);
    legacy.GetParent().GetParent().SetParent(retired);
    sandbox.dispatch("CitadelGameStateChanged");
    const nextActive = mountActive();
    const nextLegacy = mountLegacy();
    clock.advance(750);
    assert.deepEqual(appearance(nextActive), hidden);
    assert.deepEqual(appearance(nextLegacy), positioned);
    assert.equal(clock.errors.length, 0);
});

test("missing stats owners recover together on the first scheduled retry", () => {
    const { sandbox, clock, FeatureRegistry, retired, active, legacy, mountActive, mountLegacy } = fixture();
    active.GetParent().SetParent(retired);
    sandbox.dispatch("CitadelGameStateChanged");
    assert.deepEqual([active.style.x, legacy.style.x], [undefined, undefined]);
    const nextActive = mountActive();
    const nextLegacy = mountLegacy();
    sandbox.dispatch("CitadelScoreboardToggle");
    clock.advance(749);
    assert.deepEqual([nextActive.style.x, nextLegacy.style.x], [undefined, undefined]);
    clock.advance(1);
    assert.deepEqual([nextActive.style.x, nextLegacy.style.x], ["27px", "27px"]);
    assert.equal(clock.errors.length, 0);
    assert.equal(FeatureRegistry.getErrorCounts()[feature] || 0, 0);
});
