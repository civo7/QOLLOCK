"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

function mountMinimapAndTopBar($, root) {
    const core = $.CreatePanel("Panel", root, "");
    core.AddClass("HudCore");
    const gameplay = $.CreatePanel("Panel", core, "gameplay_hud");
    const clamp = $.CreatePanel("Panel", gameplay, "");
    clamp.AddClass("clamp_width");
    const persp = $.CreatePanel("Panel", clamp, "minimap_persp");
    const container = $.CreatePanel("Panel", persp, "minimap_container");
    const host = $.CreatePanel("Panel", container, "HudMinimapContainer");
    const minimap = $.CreatePanel("Panel", host, "hud_minimap");

    const topBar = $.CreatePanel("Panel", core, "TopBar");
    const teams = $.CreatePanel("Panel", topBar, "TeamsContainer");
    const enemyTeam = $.CreatePanel("Panel", teams, "TeamEnemy");
    const enemyContents = $.CreatePanel("Panel", enemyTeam, "PlayerContents");
    const enemyPlayers = $.CreatePanel("Panel", enemyContents, "PlayersContainer");
    return { minimap, enemyPlayers };
}

function addHero($, enemyPlayers, minimap, entity, missingPct) {
    const slot = $.CreatePanel("CitadelHudTopBarPlayer", enemyPlayers, "");
    slot.AddClass("HealthVisible");
    const details = $.CreatePanel("Panel", slot, "PlayerDetailsContainer");
    const hero = $.CreatePanel("Panel", details, "HeroContents");
    hero.SetAttributeInt("PingableEntity", entity);
    const inner = $.CreatePanel("Panel", hero, "");
    inner.AddClass("HeroInnerContent");
    const bar = $.CreatePanel("Panel", inner, "HealthBar");
    const contents = $.CreatePanel("Panel", bar, "HealthBar_Contents");
    const fill = $.CreatePanel("Panel", contents, "HealthBar_Fill");
    fill.style.clip = `rect(${missingPct}%, 100%, 100%, 0%)`;

    const marker = $.CreatePanel("Panel", minimap, "");
    marker.AddClass("map_button");
    marker.AddClass("player");
    marker.AddClass("enemy");
    const hover = $.CreatePanel("Panel", marker, "HoverPanel");
    hover.SetAttributeInt("PingableEntity", entity);
    return { slot, hero, fill, marker, hover };
}

test("minimap hero health renders bar/ring/colored bar and performs zero GetParent calls on steady ticks", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { minimap, enemyPlayers } = mountMinimapAndTopBar($, root);
    const enemy = addHero($, enemyPlayers, minimap, 42, 30); // 70% remaining

    QOL.core.ConfigStore.loadFromFlat({ ENABLE_MINIMAP_HERO_HEALTH: 1, MINIMAP_HERO_HEALTH_STYLE: 0 });
    QOL.core.FeatureRegistry.enable("ql_minimap_hero_health");

    const bar = enemy.marker.FindChild("QOLMinimapHeroHealthBar");
    assert.ok(bar, "default bar indicator should be created");
    assert.equal(enemy.marker.BHasClass("QOLMinimapHeroHealthHost"), true);
    const fill = bar.FindChild("QOLMinimapHeroHealthBarTrack").FindChild("QOLMinimapHeroHealthBarFill");
    assert.equal(fill.style.clip, "rect(0%, 70%, 100%, 0%)");

    // Steady ticks must not walk GetParent or re-enumerate minimap markers when all heroes are paired.
    let parentReads = 0;
    for (const panel of [enemy.slot, enemy.hero, enemy.fill, enemy.marker, enemy.hover, bar, fill]) {
        const orig = panel.GetParent.bind(panel);
        panel.GetParent = () => { parentReads++; return orig(); };
    }
    enemy.fill.style.clip = "rect(62%, 100%, 100%, 0%)"; // 38% -> rounds to 40%
    clock.advance(6000);
    assert.equal(fill.style.clip, "rect(0%, 40%, 100%, 0%)");
    assert.equal(parentReads, 0);

    // Switch style to Ring (1) and verify radial clip + band class.
    QOL.core.ConfigStore.set("ql_minimap_hero_health", "MINIMAP_HERO_HEALTH_STYLE", 1);
    const ring = enemy.marker.FindChild("QOLMinimapHeroHealthRing");
    assert.ok(ring, "ring indicator should replace bar");
    assert.equal(ring.BHasClass("QOLHealthMid"), true);
    assert.equal(ring.style.clip, "radial(50% 50%, 0deg, 144.0deg)");

    // Entity reassignment drops stale indicator cleanly.
    enemy.hover.SetAttributeInt("PingableEntity", 99);
    clock.advance(600);
    assert.equal(enemy.marker.FindChild("QOLMinimapHeroHealthRing"), null);
    assert.equal(enemy.marker.BHasClass("QOLMinimapHeroHealthHost"), false);

    QOL.core.FeatureRegistry.disable("ql_minimap_hero_health");
    assert.deepEqual(clock.errors, []);
});
