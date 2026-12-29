"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameplay, hudCore } = require("../native_hud_fixture.js");

const feature = "ql_crosshair_stats";

function fixture() {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    root.AddClass("joined_team");
    const core = hudCore($, root);
    const parent = gameplay($, root);
    const add = (owner, id, ...classes) => {
        const panel = $.CreatePanel("Panel", owner, id);
        for (const name of classes) panel.AddClass(name);
        return panel;
    };
    const label = (owner, name, text) => {
        const panel = $.CreatePanel("Label", owner, "");
        panel.AddClass(name);
        panel.text = text;
        return panel;
    };
    const overlay = () => parent.FindChild("QOLCrosshairStatsOverlay");
    const row = key => overlay()?.FindChild("QOLCrosshairStatRow_" + key);
    const value = key => {
        const target = row(key);
        if (!target || target.BHasClass("qol-hidden") || overlay().BHasClass("qol-hidden")) return null;
        return target.FindChild(target.id + "_value").text;
    };
    const advance = (ms = 150) => {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
    };
    ConfigStore.loadFromFlat({
        ENABLE_CROSSHAIR_STATS: 1, CROSSHAIR_STATS_SHOW_BUFFS: 1, CROSSHAIR_STATS_SHOW_DEBUFFS: 1,
        CROSSHAIR_STATS_SHOW_FIRERATE: 1, CROSSHAIR_STATS_SHOW_CLIPSIZE: 1, CROSSHAIR_STATS_SHOW_SPIRIT: 1
    });
    return { core, root, add, label, overlay, row, value, advance, ConfigStore, FeatureRegistry, QOL };
}

test("crosshair stats read late direct labels, update live values and retire with the feature", () => {
    const { core, root, add, label, overlay, row, value, advance, ConfigStore, FeatureRegistry } = fixture();
    FeatureRegistry.enable(feature);
    const source = add(core, "hudActivePlayerStats");
    const column = add(add(source, "StatList"), "WeaponColumn");
    const fire = add(column, "fireRateContainer", "shouldShow");
    label(add(fire, "casterList"), "statNumber", "wrong");
    advance(1200);
    assert.ok(!overlay());
    const body = add(fire, "", "miniModifierCore");
    label(body, "statPostfix", "%");
    advance(1200);
    assert.ok(!overlay());
    const number = label(body, "statNumber", "<b>+12</b>");
    advance(1200);
    assert.equal(value("fireRate"), "+12%");
    number.text = "-7";
    advance();
    assert.equal(value("fireRate"), "-7%");
    assert.equal(row("fireRate").BHasClass("isDebuff"), true);
    ConfigStore.set(feature, "CROSSHAIR_STATS_SHOW_DEBUFFS", 0);
    advance();
    assert.equal(value("fireRate"), null);
    number.text = "+6";
    advance();
    assert.equal(value("fireRate"), "+6%");
    root.AddClass("gShopOpen");
    advance();
    assert.equal(overlay().BHasClass("qol-hidden"), true);
    root.RemoveClass("gShopOpen");
    advance();
    assert.equal(value("fireRate"), "+6%");
    FeatureRegistry.disable(feature);
    advance(1200);
    assert.ok(!overlay());
    FeatureRegistry.enable(feature);
    advance();
    assert.equal(value("fireRate"), "+6%");
});

test("crosshair stats rebind replaced sources on game-state change without periodic parent walks", () => {
    const { core, root, add, label, value, advance, FeatureRegistry, QOL } = fixture();
    const retired = add(root, "Retired");
    const source = add(core, "hudActivePlayerStats");
    const list = add(source, "StatList");
    const column = add(list, "WeaponColumn");
    const fire = add(column, "fireRateContainer", "shouldShow");
    const body = add(fire, "", "miniModifierCore");
    const number = label(body, "statNumber", "3");
    FeatureRegistry.enable(feature);
    advance(1200);
    assert.equal(value("fireRate"), "3");
    const postfix = label(body, "statPostfix", "%");
    advance(1200);
    assert.equal(value("fireRate"), "3%");
    postfix.SetParent(retired);
    label(body, "statPostfix", "x");
    QOL.core.EventBus.emit("engine:game_state_changed");
    advance();
    assert.equal(value("fireRate"), "3x");
    number.DeleteAsync(0);
    advance();
    assert.equal(value("fireRate"), null);
    label(body, "statNumber", "8");
    advance(1200);
    assert.equal(value("fireRate"), "8x");
    for (const panel of [body, fire, column, list, source]) {
        const owner = panel.GetParent();
        panel.SetParent(retired);
        QOL.core.EventBus.emit("engine:game_state_changed");
        advance();
        assert.equal(value("fireRate"), null, panel.id || "miniModifierCore");
        panel.SetParent(owner);
        QOL.core.EventBus.emit("engine:game_state_changed");
        advance();
        assert.equal(value("fireRate"), "8x");
    }
    const other = add(core, "hudActivePlayerStats");
    const next = add(add(other, "StatList"), "WeaponColumn");
    label(add(add(next, "clipSizeContainer", "shouldShow"), "", "miniModifierCore"), "statNumber", "24");
    core.MoveChildBefore(other, source);
    QOL.core.EventBus.emit("engine:game_state_changed");
    advance();
    assert.equal(value("fireRate"), null);
    assert.equal(value("clipSize"), "24");
});

for (const damage of ["deleted", "moved"]) {
    test(`crosshair stats repair ${damage} output in place without dropping sibling modifiers`, () => {
        const { core, root, add, label, overlay, row, value, advance, FeatureRegistry } = fixture();
        const retired = add(root, "Retired");
        const source = add(core, "hudActivePlayerStats");
        const column = add(add(source, "StatList"), "WeaponColumn");
        const modifier = id => add(add(column, id, "shouldShow"), "", "miniModifierCore");
        label(modifier("fireRateContainer"), "statNumber", "9");
        const clip = label(modifier("clipSizeContainer"), "statNumber", "24");
        FeatureRegistry.enable(feature);
        advance(1200);
        assert.equal(value("fireRate"), "9");
        assert.equal(value("clipSize"), "24");
        const parent = overlay().GetParent();
        const margin = overlay().style.marginLeft;
        assert.ok(margin);
        const rate = () => row("fireRate");
        const sibling = row("clipSize");
        const icon = () => rate().FindChild(rate().id + "_icon");
        const number = () => rate().FindChild(rate().id + "_value");
        for (const target of [rate, icon, number, overlay]) {
            const old = target();
            if (damage === "deleted") old.DeleteAsync(0);
            else old.SetParent(retired);
            clip.text = String(Number(clip.text) + 1);
            advance();
            assert.equal(value("clipSize"), clip.text);
            if (target !== overlay) assert.ok(row("clipSize") === sibling);
            assert.equal(value("fireRate"), "9");
            assert.equal(old.IsValid(), false);
            assert.equal(overlay().style.marginLeft, margin);
            assert.equal(icon().BHasClass("FireRate"), true);
            assert.equal(number().BHasClass("QOLCrosshairStatValue"), true);
            assert.deepEqual(rate().Children().map(p => p.id), [icon().id, number().id]);
            assert.deepEqual(overlay().Children().filter(p => !p.BHasClass("qol-hidden")).map(p => p.id),
                [rate().id, row("clipSize").id]);
            assert.equal(parent.Children().filter(p => p.id === overlay().id).length, 1);
        }
        FeatureRegistry.disable(feature);
        advance(1200);
        assert.ok(!overlay());
        assert.equal(retired.GetChildCount(), 0);
    });
}

test("crosshair deltas require the native flag and the current direct delta label", () => {
    const { core, add, label, value, advance, FeatureRegistry } = fixture();
    const source = add(core, "hudActivePlayerStats");
    const stats = add(add(source, "HudStatBlock"), "CoreStats");
    const spirit = add(add(stats, "Spirit"), "spiritContainer", "shouldShow");
    label(spirit, "max_label", "MAX");
    FeatureRegistry.enable(feature);
    advance(1200);
    assert.equal(value("spirit"), null);
    const body = add(spirit, "", "miniModifierCore");
    label(body, "statNumber", "44");
    const delta = label(body, "statNumberDelta", "6");
    advance(1200);
    assert.equal(value("spirit"), null);
    spirit.AddClass("has_delta");
    advance();
    assert.equal(value("spirit"), "+6");
    delta.DeleteAsync(0);
    label(body, "statNumberDelta", "-4");
    advance();
    assert.equal(value("spirit"), "-4");
    spirit.RemoveClass("shouldShow");
    advance();
    assert.equal(value("spirit"), null);
});

test("Customize preview wakes inactive stat rows when both modifier types are hidden", () => {
    const { QOL, root, overlay, value, ConfigStore, FeatureRegistry } = fixture();
    ConfigStore.set(feature, "CROSSHAIR_STATS_SHOW_BUFFS", 0);
    ConfigStore.set(feature, "CROSSHAIR_STATS_SHOW_DEBUFFS", 0);
    FeatureRegistry.enable(feature);
    assert.ok(!overlay());

    const preview = QOL.presentation.preview;
    const persistence = QOL.core.persistence;
    root.AddClass("QOLCustomizeActive");
    root.SetAttributeString("QOL_CUSTOMIZE_LEASE", "999999");
    root.SetAttributeString("QOL_CUSTOMIZE_DRAFT", JSON.stringify({
        token: "active-stats-test", stamp: persistence.getConfigChangeStamp(persistence.getUIRoot()),
        values: {}, sample: "activeStats"
    }));
    assert.equal(preview.commit(preview.consume(root, {})), true);
    assert.equal(value("fireRate"), "--");
    preview.reset(root);
    assert.equal(value("fireRate"), null);
});

test("a moved overlay label is repaired even when the native modifier value is unchanged", () => {
    const { core, root, add, label, row, value, advance, FeatureRegistry } = fixture();
    const source = add(core, "hudActivePlayerStats");
    const column = add(add(source, "StatList"), "WeaponColumn");
    const fire = add(column, "fireRateContainer", "shouldShow");
    const body = add(fire, "", "miniModifierCore");
    label(body, "statNumber", "+12");
    label(body, "statPostfix", "%");
    FeatureRegistry.enable(feature);
    advance(1200);
    const originalRow = row("fireRate");
    const previous = originalRow.FindChild(originalRow.id + "_value");
    previous.SetParent(add(root, "Retired"));
    advance(750);
    assert.equal(row("fireRate"), originalRow);
    assert.equal(value("fireRate"), "+12%");
    assert.equal(previous.IsValid(), false);
});

test("crosshair stats reuse applied styles and keep native polarity precedence", () => {
    const { core, add, label, overlay, row, advance, ConfigStore, FeatureRegistry, QOL } = fixture();
    const column = add(add(add(core, "hudActivePlayerStats"), "StatList"), "WeaponColumn");
    const fire = add(column, "fireRateContainer", "shouldShow");
    const body = add(fire, "", "miniModifierCore");
    const number = label(body, "statNumber", "+12");
    label(body, "statPostfix", "%");
    const sync = QOL.core.panel.syncStyles;
    let attempts = 0;
    QOL.core.panel.syncStyles = (panel, ...args) => {
        if (panel.id === "QOLCrosshairStatsOverlay" && ++attempts === 1) return { changed: true, sig: null };
        return sync(panel, ...args);
    };
    FeatureRegistry.enable(feature);
    advance(1800);
    assert.equal(attempts, 2, "retry a failed style application only");
    number.text = "-3";
    fire.AddClass("IsPositive");
    advance();
    assert.ok(row("fireRate").BHasClass("isBuff"));
    fire.AddClass("isNegative");
    advance();
    assert.ok(row("fireRate").BHasClass("isDebuff"));
    assert.equal(attempts, 2);
    ConfigStore.set(feature, "CROSSHAIR_STATS_X_OFFSET", 22);
    advance();
    assert.equal(overlay().style.x, "22px");
    assert.equal(attempts, 3);
    overlay().DeleteAsync(0);
    advance(450);
    assert.equal(overlay().style.x, "22px");
    assert.equal(attempts, 4);
    FeatureRegistry.disable(feature);
});
