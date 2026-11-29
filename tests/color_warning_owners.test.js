"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");
const { hudCore, topbarHealthSlot } = require("./native_hud_fixture");

function setup(config) {
    const env = createHud({ inHideout: false });
    env.assertLoaded();
    const { QOL: Q, $ } = env.sandbox.global;
    Q.core.App.shutdown();
    const defaults = env.sandbox.evalJson("QOL.buildDefaultConfig()");
    for (const key of Object.keys(defaults)) if (/^ENABLE_(?:COLORED_HEALTHBAR|COLOR_WARNING_|ENEMY_COLORED|ALLY_COLORED|TOPBAR_(?:ENEMY|ALLY)_HP_WARNING)/.test(key)) defaults[key] = 0;
    Q.core.ConfigAdapter.loadFromFlat({ ...defaults, ...config });
    const feature = Q.core.FeatureRegistry.getManifest("ql_color_warnings").create({ events: Q.core.EventBus,
        id: "ql_color_warnings", config: { view: () => Q.core.ConfigStore.view("ql_color_warnings") }
    });
    return { ...env, Q, $, feature };
}

function selfHealth(env, current = 700, total = 1000, geometry = true) {
    const core = env.root.Children().find(panel => panel.BHasClass("HudCore")) || env.$.CreatePanel("Panel", env.root, "");
    core.AddClass("HudCore");
    const gameplay = core.FindChild("gameplay_hud") || env.$.CreatePanel("Panel", core, "gameplay_hud");
    const container = env.$.CreatePanel("Panel", gameplay, "health_and_abilities_container");
    const canvas = geometry ? env.$.CreatePanel("Panel", container, "QOLHealthbarGeometry") : container;
    const content = env.$.CreatePanel("Panel", canvas, "HealthBarContent");
    const regen = env.$.CreatePanel("Panel", geometry ? canvas : content, "HealthRegenAndTotal");
    const group = env.$.CreatePanel("Panel", regen, ""); group.AddClass("healthContainer");
    const currentLabel = env.$.CreatePanel("Label", group, "CurrentHealth");
    currentLabel.AddClass("currentHealthLabel");
    currentLabel.text = String(current);
    const totalLabel = env.$.CreatePanel("Label", group, "TotalHealth");
    totalLabel.AddClass("totalHealthLabel");
    totalLabel.text = String(total);
    const bars = env.$.CreatePanel("CitadelHudHealth", content, "hud_health_bars");
    const line = env.$.CreatePanel("Panel", bars, ""); line.AddClass("health_bar_line");
    const border = env.$.CreatePanel("Panel", line, ""); border.AddClass("health_bar_border");
    const bar = env.$.CreatePanel("ProgressBarWithMiddle", border, "health_bar");
    const fill = env.$.CreatePanel("Panel", bar, "health_bar_Left"); fill.AddClass("ProgressBarLeft");
    return { container, canvas, content, regen, group, currentLabel, totalLabel, bars, bar, fill };
}

for (const geometry of [true, false]) test(`self warnings follow current ${geometry ? "geometry" : "captured"} health owners through gaps`, () => {
    const env = setup({ ENABLE_COLOR_WARNING_75: 1 }), self = selfHealth(env, 700, 1000, geometry);
    env.feature.onEnable();
    assert.equal(self.currentLabel.style.color, "rgb(255, 240, 120)");
    const retired = env.$.CreatePanel("Panel", self.regen, "RetiredNumbers");
    self.group.SetParent(retired);
    env.clock.advance(300);
    assert.equal(self.currentLabel.style.color, undefined, "a living number group outside the native direct owner is released");
    assert.equal(self.fill.style.washColor, undefined, "missing current numbers cannot reuse retired labels");
    const group = env.$.CreatePanel("Panel", self.regen, ""); group.AddClass("healthContainer");
    const current = env.$.CreatePanel("Label", group, ""); current.AddClass("currentHealthLabel"); current.text = "900";
    const maximum = env.$.CreatePanel("Label", group, ""); maximum.AddClass("totalHealthLabel"); maximum.text = "/ 1000";
    env.clock.advance(300);
    assert.equal(current.style.color, "rgb(255, 255, 255)");
    assert.equal(self.fill.style.washColor, "rgb(255, 255, 255)");
    self.fill.SetParent(retired);
    const fill = env.$.CreatePanel("Panel", self.bar, "health_bar_Left"); fill.AddClass("ProgressBarLeft");
    env.clock.advance(300);
    assert.equal(self.fill.style.washColor, undefined);
    assert.equal(fill.style.washColor, "rgb(255, 255, 255)");
    env.feature.onDisable();
    assert.equal(current.style.color, undefined); assert.equal(fill.style.washColor, undefined);
    assert.deepEqual(env.clock.errors, []);
});

function topbarHealth(env, kind = "enemy", current = 500, total = 1000, ownerRoot = null) {
    const core = hudCore(env.$, env.root);
    const top = ownerRoot || core.FindChild("TopBar") || env.$.CreatePanel("CitadelHudTopBar", core, "TopBar");
    return topbarHealthSlot(env.$, top, kind, `rect(${100 - current / total * 100}%, 100%, 100%, 0%)`);
}

test("warning channels keep their existing palette and release only their owned properties", () => {
    const env = setup({ ENABLE_COLOR_WARNING_75: 1, ENABLE_TOPBAR_ENEMY_HP_WARNING_65: 1, ENABLE_TOPBAR_ALLY_HP_WARNING_75: 1 });
    const self = selfHealth(env), enemy = topbarHealth(env), ally = topbarHealth(env, "friend", 700);
    enemy.fill.style.opacity = "0.42";
    self.currentLabel.style.fontSize = "37px";
    env.feature.onEnable();
    assert.equal(self.fill.style.washColor, "rgb(255, 240, 120)");
    assert.equal(self.fill.style.backgroundColor, "#FFEFD7");
    assert.equal(self.currentLabel.style.color, "rgb(255, 240, 120)");
    assert.equal(self.bars.style.washColor, undefined, "a container wash would composite and clip rotated/scaled descendants");
    assert.equal(self.bar.style.washColor, undefined, "fill tint must not composite the whole progress owner");
    assert.equal(self.currentLabel.style.washColor, undefined, "text color is applied once");
    assert.equal(enemy.fill.style.backgroundColor, "rgb(255, 123, 0)");
    assert.equal(ally.fill.style.backgroundColor, "rgb(255, 240, 120)");
    env.feature.onDisable();
    assert.equal(self.fill.style.washColor, undefined);
    assert.equal(self.fill.style.backgroundColor, undefined);
    assert.equal(self.currentLabel.style.color, undefined);
    assert.equal(enemy.fill.style.backgroundColor, undefined, "return to native CSS rather than hardcoding a color");
    assert.equal(ally.fill.style.backgroundColor, undefined);
    assert.equal(enemy.fill.style.opacity, "0.42");
    assert.equal(self.currentLabel.style.fontSize, "37px");
    assert.deepEqual(env.clock.errors, []);
});

test("steady warning colors avoid RGB formatting while threshold changes and pulses remain live", () => {
    const env = setup({ ENABLE_COLOR_WARNING_75: 1, ENABLE_TOPBAR_ENEMY_HP_WARNING_65: 1 });
    const self = selfHealth(env), enemy = topbarHealth(env);
    env.feature.onEnable();
    const format = env.Q.utils.ToRgbString;
    let formats = 0;
    env.Q.utils.ToRgbString = rgb => { formats++; return format(rgb); };
    const core = self.container.GetParent().GetParent(), find = core.FindChild;
    let ownerLookups = 0;
    core.FindChild = function (id) {
        if (id === "gameplay_hud" || id === "TopBar") ownerLookups++;
        return find.call(this, id);
    };
    env.clock.advance(1000);
    assert.equal(formats, 0, "fixed colors are prepared once instead of formatted for every panel and tick");
    assert.ok(ownerLookups > 0 && ownerLookups <= 4, "attached owners rediscover ordering independently of live health sampling");
    self.currentLabel.text = "900"; enemy.fill.style.clip = "rect(10%,100%,100%,0%)";
    env.clock.advance(300);
    assert.equal(self.fill.style.washColor, "rgb(255, 255, 255)");
    assert.equal(enemy.fill.style.backgroundColor, "rgb(255, 86, 86)");
    env.Q.core.ConfigStore.set("ql_color_warnings", "ENABLE_TOPBAR_ENEMY_HP_WARNING_25", true);
    enemy.fill.style.clip = "rect(80%,100%,100%,0%)";
    env.feature.onSettingsChanged();
    const initial = enemy.fill.style.backgroundColor;
    env.clock.advance(300);
    assert.notEqual(enemy.fill.style.backgroundColor, initial);
    assert.ok(formats > 0, "only live pulse interpolation needs RGB formatting");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("switching off self warnings clears its styles while the enemy observer remains enabled", () => {
    const env = setup({ ENABLE_COLOR_WARNING_75: 1, ENABLE_ENEMY_COLORED_HEALTHBAR: 1 });
    const self = selfHealth(env), enemy = topbarHealth(env);
    env.feature.onEnable();
    env.Q.core.ConfigStore.set("ql_color_warnings", "ENABLE_COLOR_WARNING_75", false);
    env.feature.onSettingsChanged();
    assert.equal(self.bars.style.washColor, undefined);
    assert.equal(self.currentLabel.style.color, undefined);
    assert.equal(enemy.fill.style.backgroundColor, "rgb(255, 86, 86)");
    env.feature.onDisable();
});

test("self warnings rebind a living health-container replacement and restore retired native panels", () => {
    const env = setup({ ENABLE_COLOR_WARNING_75: 1 });
    const original = selfHealth(env);
    env.feature.onEnable();
    original.container.SetParent(env.$.CreatePanel("Panel", null, "RetiredHealthHUD"));
    const replacement = selfHealth(env, 900);
    env.clock.advance(300);
    assert.equal(original.container.IsValid(), true);
    assert.equal(original.fill.style.washColor, undefined);
    assert.equal(original.currentLabel.style.color, undefined);
    assert.equal(replacement.fill.style.washColor, "rgb(255, 255, 255)");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("top-bar discovery finds added native slots and replaces a living fill without inheriting its style signature", () => {
    const env = setup({ ENABLE_TOPBAR_ENEMY_HP_WARNING_65: 1 });
    const original = topbarHealth(env);
    env.feature.onEnable();
    const added = topbarHealth(env);
    env.clock.advance(1500);
    assert.equal(added.fill.style.backgroundColor, "rgb(255, 123, 0)", "living old slots cannot suppress discovery of new slots");
    original.fill.SetParent(env.$.CreatePanel("Panel", null, "RetiredHealthFill"));
    const replacement = env.$.CreatePanel("Panel", original.parent, "HealthBar_Fill");
    replacement.style.clip = original.fill.style.clip;
    env.clock.advance(300);
    assert.equal(original.fill.style.backgroundColor, undefined);
    assert.equal(replacement.style.backgroundColor, "rgb(255, 123, 0)");
    env.feature.onDisable();
    assert.equal(replacement.style.backgroundColor, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("reusing a native health slot across team changes has one presentation owner", () => {
    const env = setup({ ENABLE_ENEMY_COLORED_HEALTHBAR: 1, ENABLE_ALLY_COLORED_HEALTHBAR: 1 });
    const slot = topbarHealth(env, "friend");
    env.feature.onEnable();
    assert.equal(slot.fill.style.backgroundColor, "rgb(255, 255, 255)");
    slot.team.RemoveClass("friend");
    slot.team.AddClass("enemy");
    env.clock.advance(300);
    assert.equal(slot.fill.style.backgroundColor, "rgb(255, 86, 86)");
    env.feature.onDisable();
});

test("a living native panel recycled out of its health-bar role releases its warning immediately", () => {
    const env = setup({ ENABLE_TOPBAR_ENEMY_HP_WARNING_65: 1 });
    const slot = topbarHealth(env);
    env.feature.onEnable();
    assert.equal(slot.fill.style.backgroundColor, "rgb(255, 123, 0)");
    slot.parent.id = "RetiredContents";
    env.clock.advance(300);
    assert.equal(slot.fill.style.backgroundColor, undefined);
    env.feature.onDisable();
});

test("failed native color writes retry and missing health data releases stale self warnings", () => {
    const env = setup({ ENABLE_COLOR_WARNING_75: 1, ENABLE_ENEMY_COLORED_HEALTHBAR: 1 });
    const self = selfHealth(env), enemy = topbarHealth(env);
    let color, attempts = 0;
    Object.defineProperty(enemy.fill.style, "backgroundColor", {
        configurable: true, get: () => color,
        set(value) { attempts++; if (attempts === 1) throw new Error("native style temporarily unavailable"); color = value; }
    });
    env.feature.onEnable();
    assert.equal(color, undefined);
    self.currentLabel.text = "";
    self.totalLabel.text = "";
    env.clock.advance(300);
    assert.equal(color, "rgb(255, 86, 86)");
    assert.ok(attempts >= 2);
    assert.equal(self.currentLabel.style.color, undefined);
    assert.equal(self.fill.style.washColor, undefined);
    self.bar.value = 900; self.bar.max = 1000;
    env.clock.advance(300);
    assert.equal(self.fill.style.washColor, "rgb(255, 255, 255)", "native progress remains a fallback when number text is unavailable");
    delete self.bar.max;
    env.clock.advance(300);
    assert.equal(self.fill.style.washColor, undefined);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("low-health pulses share a phase within each team and ignore the full-size mask geometry", () => {
    const env = setup({ ENABLE_TOPBAR_ENEMY_HP_WARNING_25: 1 });
    const first = topbarHealth(env, "enemy", 200), second = topbarHealth(env, "enemy", 200);
    second.parent.actuallayoutheight = second.fill.actuallayoutheight = 100;
    env.feature.onEnable();
    const initial = first.fill.style.backgroundColor;
    assert.equal(initial, second.fill.style.backgroundColor);
    env.clock.advance(300);
    assert.notEqual(first.fill.style.backgroundColor, initial);
    assert.equal(first.fill.style.backgroundColor, second.fill.style.backgroundColor);
    env.feature.onDisable();
});

test("native health-bar discovery backs off while sources are missing", () => {
    const env = setup({ ENABLE_ENEMY_COLORED_HEALTHBAR: 1 });
    const traverse = env.root.FindChildrenWithClassTraverse.bind(env.root);
    let searches = 0;
    env.root.FindChildrenWithClassTraverse = name => { if (name === "ProgressBarLeft") searches++; return traverse(name); };
    env.feature.onEnable();
    env.clock.advance(5000);
    assert.equal(searches, 0, "a missing TopBar never triggers a whole-HUD search");
    const slot = topbarHealth(env);
    env.clock.advance(2200);
    assert.equal(slot.fill.style.backgroundColor, "rgb(255, 86, 86)");
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("top-bar warnings discover within the current TopBar and retire a living old roster", () => {
    const env = setup({ ENABLE_ENEMY_COLORED_HEALTHBAR: 1 });
    const core = env.$.CreatePanel("Panel", env.root, ""); core.AddClass("HudCore");
    const top = env.$.CreatePanel("Panel", core, "TopBar");
    const unrelated = topbarHealth(env, "enemy", 500, 1000, env.root), original = topbarHealth(env);
    const enumerate = env.root.FindChildrenWithClassTraverse;
    let wholeHudScans = 0;
    env.root.FindChildrenWithClassTraverse = name => { wholeHudScans++; return enumerate.call(env.root, name); };
    env.feature.onEnable(); env.clock.advance(1500);
    assert.equal(original.fill.style.backgroundColor, "rgb(255, 86, 86)");
    assert.equal(unrelated.fill.style.backgroundColor, undefined, "another component's health fill is not a roster slot");
    assert.equal(wholeHudScans, 0, "known TopBar ownership avoids HUD-wide class enumeration");
    top.SetParent(env.$.CreatePanel("Panel", null, "RetiredTopBar"));
    env.clock.advance(350);
    assert.equal(original.fill.style.backgroundColor, undefined);
    assert.equal(unrelated.fill.style.backgroundColor, undefined);
    assert.equal(wholeHudScans, 0);
    const next = env.$.CreatePanel("Panel", core, "TopBar"), replacement = topbarHealth(env);
    assert.equal(replacement.roster.GetParent().GetParent().GetParent().GetParent(), next);
    env.clock.advance(300);
    assert.equal(original.fill.style.backgroundColor, undefined);
    assert.equal(replacement.fill.style.backgroundColor, "rgb(255, 86, 86)");
    env.feature.onDisable();
    assert.equal(replacement.fill.style.backgroundColor, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("top-bar warning ticks read native clips without rediscovering stable slots", () => {
    const env = setup({ ENABLE_TOPBAR_ENEMY_HP_WARNING_65: 1 });
    const slot = topbarHealth(env);
    let lookups = 0, samples = 0, clip = "rect(41.095890%, 100.0%, 100.0%, 0.0%)";
    Object.defineProperty(slot.fill.style, "clip", { configurable: true, get() { samples++; return clip; } });
    env.feature.onEnable();
    const find = slot.parent.FindChild;
    slot.parent.FindChild = function (id) { lookups++; return find.call(this, id); };
    env.clock.advance(1000);
    assert.ok(samples >= 5);
    assert.equal(lookups, 0);
    assert.equal(slot.fill.style.backgroundColor, "rgb(255, 123, 0)");
    clip = "rect(0%, 100%, 100%, 0%)"; env.clock.advance(300);
    assert.equal(slot.fill.style.backgroundColor, "rgb(255, 86, 86)");
    env.feature.onDisable();
    assert.equal(slot.fill.style.backgroundColor, undefined);
    assert.deepEqual(env.clock.errors, []);
});

test("top-bar color uses the inclusive clip thresholds and releases unreadable or ambiguous input", () => {
    const env = setup({ ENABLE_TOPBAR_ALLY_HP_WARNING_25: 1, ENABLE_TOPBAR_ALLY_HP_WARNING_65: 1, ENABLE_TOPBAR_ALLY_HP_WARNING_75: 1 });
    const { fill, team } = topbarHealth(env, "friend");
    env.feature.onEnable();
    for (const [top, color] of [[0, "255, 255, 255"], [25, "255, 240, 120"], [35, "255, 177, 0"]]) {
        fill.style.clip = `rect(${top}%, 100%, 100%, 0%)`;
        env.clock.advance(300);
        assert.equal(fill.style.backgroundColor, `rgb(${color})`);
    }
    fill.style.clip = "rect(75%, 100%, 100%, 0%)"; env.clock.advance(300);
    const low = fill.style.backgroundColor; env.clock.advance(300);
    assert.notEqual(fill.style.backgroundColor, low);
    for (const clip of ["none", "rect(20px, 100%, 100%, 0%)", "rect(79%, 100%, 90%, 0%)", "rect(101%, 100%, 100%, 0%)"]) {
        fill.style.clip = clip; env.clock.advance(300);
        assert.equal(fill.style.backgroundColor, undefined);
        assert.equal(fill.style.clip, clip);
    }
    fill.style.clip = "rect(41.095890%, 100.0%, 100.0%, 0.0%)"; env.clock.advance(300);
    assert.equal(fill.style.backgroundColor, "rgb(255, 177, 0)");
    team.AddClass("enemy"); env.clock.advance(300);
    assert.equal(fill.style.backgroundColor, undefined);
    team.RemoveClass("enemy"); env.clock.advance(300);
    assert.equal(fill.style.backgroundColor, "rgb(255, 177, 0)");
    env.feature.onDisable(); assert.deepEqual(env.clock.errors, []);
});

test("top-bar warnings fall back to the native style attribute when style.clip is empty", () => {
    const env = setup({ ENABLE_TOPBAR_ALLY_HP_WARNING_65: 1 });
    const slot = topbarHealth(env, "friend", 1000, 1000);
    slot.fill.style.clip = "";
    slot.fill.SetAttributeString("style", "clip: rect( 60.599010%, 100.0%, 100.0%, 0.0% );");
    env.feature.onEnable();
    assert.equal(slot.fill.style.backgroundColor, "rgb(255, 177, 0)");
    slot.fill.SetAttributeString("style", "clip: rect( 30.0%, 100.0%, 100.0%, 0.0% );");
    env.clock.advance(300);
    assert.equal(slot.fill.style.backgroundColor, "rgb(255, 255, 255)");
    slot.fill.SetAttributeString("style", "clip: none;");
    env.clock.advance(300);
    assert.equal(slot.fill.style.backgroundColor, undefined);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("ql_color_warnings manifest test() verifies live top-bar roster fill without throwing", () => {
    const env = setup({ ENABLE_TOPBAR_ENEMY_HP_WARNING_65: 1 });
    const manifest = env.Q.core.FeatureRegistry.getManifest("ql_color_warnings");
    assert.equal(manifest.test(), null);
    topbarHealth(env, "enemy", 500, 1000);
    const result = manifest.test();
    assert.equal(result?.passed, true);
    assert.deepEqual(env.clock.errors, []);
});
