"use strict";

function hudCore($, hud) {
    const existing = hud.Children().find(panel => panel.BHasClass("HudCore"));
    if (existing) return existing;
    const core = $.CreatePanel("Panel", hud, "");
    core.AddClass("HudCore");
    return core;
}

function gameClock($, topBar) {
    const clock = $.CreatePanel("Panel", topBar, "");
    clock.AddClass("GameClock");
    return $.CreatePanel("Label", clock, "GameTime");
}

function matchClock($, hud) {
    const core = hudCore($, hud);
    return gameClock($, core.FindChild("TopBar") || $.CreatePanel("CitadelHudTopBar", core, "TopBar"));
}

function minimapOwner($, gameplay) {
    const existing = gameplay.Children().find(panel => panel.BHasClass("clamp_width"));
    if (existing) return existing;
    const owner = $.CreatePanel("Panel", gameplay, "");
    owner.AddClass("clamp_width");
    return owner;
}

function child($, parent, id) {
    return parent.FindChild(id) || $.CreatePanel("Panel", parent, id);
}

function gameplay($, hud) {
    return child($, hudCore($, hud), "gameplay_hud");
}

function crosshair($, hud) {
    return child($, child($, gameplay($, hud), "gameplay_hud_alive"), "crosshair");
}

function lowerLeft($, hud) {
    return child($, child($, hudCore($, hud), "StatsAndModsContainer"), "LowerLeft");
}

function minimapHost($, hud) {
    return child($, minimapOwner($, gameplay($, hud)), "minimap_persp");
}

function topbarHealthSlot($, top, kind, clip) {
    const teams = child($, top, "TeamsContainer");
    const team = child($, teams, kind === "enemy" ? "TeamEnemy" : "TeamFriendly");
    team.AddClass(kind);
    const roster = child($, child($, team, "PlayerContents"), "PlayersContainer");
    const slot = $.CreatePanel("CitadelHudTopBarPlayer", roster, "");
    const hero = child($, child($, slot, "PlayerDetailsContainer"), "HeroContents");
    const inner = $.CreatePanel("Panel", hero, ""); inner.AddClass("HeroInnerContent");
    const owner = child($, inner, "HealthBar");
    const parent = child($, owner, "HealthBar_Contents");
    const fill = child($, parent, "HealthBar_Fill");
    fill.style.clip = clip;
    return { team, roster, slot, owner, parent, fill };
}

function rosterPlayer($, topBar, name, heroId) {
    const team = child($, child($, topBar, "TeamsContainer"), "TeamFriendly");
    const players = child($, child($, team, "PlayerContents"), "PlayersContainer");
    const panel = $.CreatePanel("CitadelHudTopBarPlayer", players, "");
    const image = child($, child($, child($, panel, "PlayerDetailsContainer"), "HeroContents"), "HeroImageArea");
    const icon = $.CreatePanel("Panel", image, "");
    icon.AddClass("HeroIconContainer");
    const badge = $.CreatePanel("CitadelHeroBadge", icon, "HeroBadge");
    badge.heroid = heroId;
    const label = $.CreatePanel("Label", panel, "");
    label.AddClass("HeroNameHidden");
    label.text = name;
    return { panel, badge, label };
}

function pregameHeroOwner($, hud) {
    const withClass = (parent, name) => {
        const panel = $.CreatePanel("Panel", parent, "");
        panel.AddClass(name);
        return panel;
    };
    const pregame = child($, withClass(hud, "HudTakeovers"), "Pregame");
    return withClass(withClass(child($, pregame, "PregameSimple"), "HeroDetails"), "HeroInfo");
}

function nativeHealthLabels($, canvas, current, total) {
    const numbers = child($, canvas, "HealthRegenAndTotal");
    const group = $.CreatePanel("Panel", numbers, "");
    group.AddClass("healthContainer");
    for (const [name, text] of [["currentHealthLabel", current], ["totalHealthLabel", total]]) {
        const label = $.CreatePanel("Label", group, "");
        label.AddClass(name);
        label.text = text;
    }
}

module.exports = { topbarHealthSlot, hudCore, gameClock, matchClock, gameplay, crosshair, lowerLeft, minimapOwner, minimapHost, rosterPlayer, pregameHeroOwner, nativeHealthLabels };
