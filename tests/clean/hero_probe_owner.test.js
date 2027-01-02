"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameplay, crosshair, matchClock, pregameHeroOwner, rosterPlayer } = require("../native_hud_fixture.js");

function reveal($, owner, hero) {
    const abilities = $.CreatePanel("CitadelHeroAbilities", owner, "HeroAbilities");
    abilities.AddClass("ShowingHero");
    abilities.AddClass("hero_" + hero);
    return abilities;
}

function pregame($, root, hero) {
    root.AddClass("GameStatePreGame");
    reveal($, pregameHeroOwner($, root), hero);
    return root.Children().find(panel => panel.BHasClass("HudTakeovers"));
}

function pawn($, root, hero) {
    const panel = crosshair($, root);
    panel.AddClass("hero_" + hero);
    return panel;
}

function topBar($, root, hero, id) {
    const top = matchClock($, root).GetParent().GetParent();
    rosterPlayer($, top, hero, id).panel.AddClass("LocalPlayer");
    return top;
}

function fgHud() {
    const { sandbox, root, clock } = bootHud({ startMs: 6500 });
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    root.AddClass("joined_team");
    FeatureRegistry.disable("ql_healthbar");
    const add = (parent, id) => $.CreatePanel("Panel", parent, id);
    const health = add(gameplay($, root), "health_and_abilities_container");
    const content = add(add(health, "QOLHealthbarGeometry"), "HealthBarContent");
    const line = add(add(content, "hud_health_bars"), "");
    line.AddClass("health_bar_line");
    const border = add(line, "");
    border.AddClass("health_bar_border");

    const images = [];
    const create = $.CreatePanel;
    $.CreatePanel = (...args) => {
        const panel = create(...args);
        if (panel.id === "QOLFGPortrait") panel.SetImage = path => images.push(path);
        return panel;
    };

    function enableFG() {
        ConfigStore.set("ql_healthbar", "HEALTHBAR_TYPE", 2);
        FeatureRegistry.enable("ql_healthbar");
    }
    return { $, QOL, root, clock, border, images, enableFG, add };
}

for (const source of [pregame, pawn, topBar]) {
    test(`FG switches portraits when the live ${source.name} branch is replaced`, () => {
        const { $, QOL, root, clock, border, images, enableFG, add } = fgHud();
        const previous = source($, root, "bebop", 15);
        enableFG();
        clock.advance(1500);
        const portrait = border.FindChild("QOLFGPortrait");
        assert.ok(portrait?.visible);
        assert.deepEqual(images, ["s2r://panorama/images/heroes/bebop_sm_psd.vtex"]);

        previous.SetParent(add(root, "Retired"));
        source($, root, "haze", 13);
        QOL.core.EventBus.emit("engine:game_state_changed");
        clock.advance(14000);
        assert.equal(clock.errors.length, 0);
        assert.ok(previous.IsValid());
        assert.ok(portrait.visible && border.FindChild("QOLFGPortrait") === portrait);
        assert.deepEqual(images, [
            "s2r://panorama/images/heroes/bebop_sm_psd.vtex",
            "s2r://panorama/images/heroes/haze_sm_psd.vtex"
        ]);
    });
}

test("FG never paints a retired TopBar from another feature's fresh roster snapshot", () => {
    const { $, QOL, root, clock, border, images, enableFG, add } = fgHud();
    const previous = topBar($, root, "bebop", 15);
    QOL.core.ConfigStore.set("ql_ult_cooldowns", "ENABLE_ULT_COOLDOWNS", 1);
    QOL.core.FeatureRegistry.enable("ql_ult_cooldowns");
    clock.advance(300);
    previous.SetParent(add(root, "Retired"));
    topBar($, root, "haze", 13);
    QOL.core.EventBus.emit("engine:game_state_changed");

    enableFG();
    assert.ok(previous.IsValid());
    assert.ok(border.FindChild("QOLFGPortrait")?.visible);
    assert.deepEqual(images, ["s2r://panorama/images/heroes/haze_sm_psd.vtex"]);
    clock.advance(6000);
    assert.equal(clock.errors.length, 0);
    assert.deepEqual(images, ["s2r://panorama/images/heroes/haze_sm_psd.vtex"]);
});

test("FG never falls back to the local player when the spectator row is replaced", () => {
    const { $, QOL, root, clock, border, images, enableFG, add } = fgHud();
    const top = topBar($, root, "bebop", 15);
    const previous = rosterPlayer($, top, "kelvin", 12).panel;
    previous.AddClass("SpectatorTarget");
    QOL.core.ConfigStore.set("ql_ult_cooldowns", "ENABLE_ULT_COOLDOWNS", 1);
    QOL.core.FeatureRegistry.enable("ql_ult_cooldowns");
    clock.advance(300);

    previous.SetParent(add(root, "Retired"));
    const next = rosterPlayer($, top, "haze", 13).panel;
    next.AddClass("SpectatorTarget");
    enableFG();

    assert.ok(previous.IsValid());
    assert.ok(border.FindChild("QOLFGPortrait")?.visible);
    assert.deepEqual(images, ["s2r://panorama/images/heroes/haze_sm_psd.vtex"]);
    clock.advance(6000);
    assert.equal(clock.errors.length, 0);
    assert.deepEqual(images, ["s2r://panorama/images/heroes/haze_sm_psd.vtex"]);
});

test("top-bar evidence refreshes a living team that left the teams container", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const top = topBar($, root, "bebop", 15);
    const teams = top.FindChild("TeamsContainer");
    const previous = teams.FindChild("TeamFriendly");
    const reader = QOL.core.heroProbe.createReader();
    assert.equal(reader.readHeroFromTopBar(root), "hero_bebop");
    previous.SetParent($.CreatePanel("Panel", root, "Retired"));
    topBar($, root, "haze", 13);
    QOL.core.EventBus.emit("engine:game_state_changed");
    assert.ok(previous.IsValid());
    assert.equal(reader.readHeroFromTopBar(root), "hero_haze");
});

test("pregame follows a live HeroAbilities replacement on game-state change", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    root.AddClass("GameStatePreGame");
    const info = pregameHeroOwner($, root);
    const old = reveal($, info, "bebop");
    const reader = QOL.core.heroProbe.createReader();
    assert.equal(reader.readHeroFromPregame(root), "hero_bebop");
    old.SetParent($.CreatePanel("Panel", root, "Retired"));
    reveal($, info, "haze");
    QOL.core.EventBus.emit("engine:game_state_changed");
    assert.equal(reader.readHeroFromPregame(root), "hero_haze");
});

function dash($, owner, heroClass) {
    const panel = $.CreatePanel("Citadel_AbilityHUDElement_Dash", owner, "dash");
    panel.AddClass("citadel_ability_dash");
    panel.AddClass(heroClass);
    return panel;
}

test("crosshair requires the live dash class and agreement across direct sources", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const owner = crosshair($, root);
    const first = dash($, owner, "bebop");
    const read = () => QOL.core.heroProbe.readHeroFromCrosshair(root);
    assert.equal(read(), "hero_bebop");
    first.RemoveClass("citadel_ability_dash");
    assert.equal(read(), "");
    first.AddClass("citadel_ability_dash");
    owner.AddClass("hero_haze");
    assert.equal(read(), "");
    owner.RemoveClass("hero_haze");
    const second = dash($, owner, "hero_haze");
    assert.equal(read(), "");
    second.RemoveClass("hero_haze");
    second.AddClass("hero_bebop");
    assert.equal(read(), "hero_bebop");
});

test("crosshair follows a living dash replacement without a child-count change", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const owner = crosshair($, root);
    const old = dash($, owner, "hero_bebop");
    const reader = QOL.core.heroProbe.createReader();
    assert.equal(reader.readHeroFromCrosshair(root), "hero_bebop");
    old.SetParent($.CreatePanel("Panel", root, "Retired"));
    dash($, owner, "hero_haze");
    assert.equal(reader.readHeroFromCrosshair(root), "hero_haze");
});

test("crosshair rebinds a moved nested hint and rejects a conflicting direct dash", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const owner = crosshair($, root);
    const branch = $.CreatePanel("Panel", owner, "Wrapper");
    const previous = dash($, branch, "hero_bebop");
    const read = () => QOL.core.heroProbe.readHeroFromCrosshair(root);
    assert.equal(read(), "hero_bebop");
    previous.SetParent($.CreatePanel("Panel", root, "Retired"));
    dash($, branch, "hero_haze");
    assert.equal(read(), "hero_haze");
    const direct = dash($, owner, "bebop");
    assert.equal(read(), "");
    direct.RemoveClass("citadel_ability_dash");
    assert.equal(read(), "hero_haze");
});

test("crosshair wakes a settled nested search when a direct branch is replaced", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const owner = crosshair($, root);
    const charges = $.CreatePanel("Citadel_AbilityHUDElement_Dash", owner, "dash");
    charges.AddClass("ability_element_charges");
    const progress = $.CreatePanel("Panel", owner, "progress");
    const reader = QOL.core.heroProbe.createReader();
    assert.equal(reader.readHeroFromCrosshair(root), "");
    clock.advance(1500);
    assert.equal(reader.readHeroFromCrosshair(root), "");
    progress.SetParent($.CreatePanel("Panel", root, "Retired"));
    dash($, $.CreatePanel("Panel", owner, "progress"), "hero_haze");
    clock.advance(1500);
    assert.equal(clock.errors.length, 0);
    assert.ok(progress.IsValid());
    assert.equal(reader.readHeroFromCrosshair(root), "hero_haze");
});

test("a settled native charge panel still discovers late nested hints and drops expired roles", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const charges = $.CreatePanel("Citadel_AbilityHUDElement_Dash", crosshair($, root), "dash");
    charges.AddClass("ability_element_charges");
    charges.AddClass("hero_bebop");
    const read = () => QOL.core.heroProbe.readHeroFromCrosshair(root);
    assert.equal(read(), "");
    clock.advance(1500);
    assert.equal(read(), "");
    clock.advance(1500);
    assert.equal(read(), "");
    const late = dash($, charges, "hero_haze");
    clock.advance(5000);
    assert.equal(clock.errors.length, 0);
    assert.equal(read(), "hero_haze");
    late.RemoveClass("citadel_ability_dash");
    assert.equal(read(), "");
});

test("top-bar evidence never carries over to another HUD or a loading root", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const nextHud = $.CreatePanel("CitadelHud", null, "Hud");
    topBar($, root, "bebop", 15);
    topBar($, nextHud, "haze", 13);
    const reader = QOL.core.heroProbe.createReader();
    assert.equal(reader.readHeroFromTopBar(root), "hero_bebop");
    assert.equal(reader.readHeroFromTopBar(nextHud), "hero_haze");
    assert.equal(reader.readHeroFromTopBar($.CreatePanel("Panel", null, "Loading")), "");
});

test("top-bar evidence follows live selection, empty cards, ambiguity and badge changes", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const top = matchClock($, root).GetParent().GetParent();
    const local = rosterPlayer($, top, "bebop", 15);
    const other = rosterPlayer($, top, "haze", 13);
    local.panel.AddClass("LocalPlayer");
    const reader = QOL.core.heroProbe.createReader();
    const read = () => reader.readHeroFromTopBar(root);
    assert.equal(read(), "hero_bebop");
    local.panel.AddClass("Empty");
    assert.equal(read(), "");
    local.panel.RemoveClass("Empty");
    other.panel.AddClass("LocalPlayer");
    assert.equal(read(), "");
    other.panel.AddClass("SpectatorTarget");
    assert.equal(read(), "hero_haze");
    local.panel.AddClass("SpectatorTarget");
    assert.equal(read(), "");
    other.panel.RemoveClass("SpectatorTarget");
    local.badge.heroid = 13;
    assert.equal(read(), "hero_haze");
    local.badge.heroid = 0;
    assert.equal(read(), "");
});

for (const part of ["player", "details"]) {
    test(`top-bar evidence rejects detached ${part} before the roster refresh`, () => {
        const { sandbox, root } = bootHud();
        const { $, QOL } = sandbox.global;
        const top = matchClock($, root).GetParent().GetParent();
        const { panel } = rosterPlayer($, top, "bebop", 15);
        panel.AddClass("LocalPlayer");
        const reader = QOL.core.heroProbe.createReader();
        assert.equal(reader.readHeroFromTopBar(root), "hero_bebop");
        const moved = part === "player" ? panel : panel.FindChild("PlayerDetailsContainer");
        const parent = moved.GetParent();
        moved.SetParent($.CreatePanel("Panel", root, "Retired"));
        assert.equal(reader.readHeroFromTopBar(root), "");
        moved.SetParent(parent);
        assert.equal(reader.readHeroFromTopBar(root), "hero_bebop");
    });
}

test("top-bar evidence ignores a misplaced badge even on the selected player", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const top = matchClock($, root).GetParent().GetParent();
    const local = rosterPlayer($, top, "bebop", 15);
    local.panel.AddClass("LocalPlayer");
    const decoy = $.CreatePanel("Panel", local.panel, "Decoy");
    $.CreatePanel("CitadelHeroBadge", decoy, "HeroBadge").heroid = 13;
    local.panel.MoveChildBefore(decoy, local.panel.FindChild("PlayerDetailsContainer"));
    const reader = QOL.core.heroProbe.createReader();
    assert.equal(reader.readHeroFromTopBar(root), "hero_bebop");
    local.badge.SetParent(local.panel);
    assert.equal(reader.readHeroFromTopBar(root), "");
});
