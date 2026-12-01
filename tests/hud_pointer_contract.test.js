"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// XML input contracts only: the simulator does not model native hit testing.
function tag(file, selector) {
    const xml = fs.readFileSync(path.join(__dirname, "../panorama/layout", file + ".xml"), "utf8")
        .replace(/<!--[\s\S]*?-->/g, "");
    const result = xml.match(selector);
    assert.ok(result, file + ": missing panel declaration");
    return result[0];
}

test("placement wrappers pass empty space through without disabling native tooltip children", () => {
    for (const [file, selector] of [
        ["hud_gold_and_ap_container", /<CitadelHudSoulAPContainer\b[^>]*>/],
        ["hud_gold_and_ap_container", /<Panel\b[^>]*id="PlayerLevelContainer"[^>]*>/],
        ["hud_gold_and_ap_container", /<Panel\b[^>]*id="hudGoldContainer"[^>]*>/],
        ["hud", /<CitadelHudPlayerStats\b[^>]*id="hudPlayerStats"[^>]*>/],
        ["hud_health_container", /<Panel\b[^>]*id="HealthBarContent"[^>]*>/],
        ["hud_health_container", /<Panel\b[^>]*id="MinecraftHeartsRoot"[^>]*>/]
    ]) {
        const panel = tag(file, selector);
        assert.match(panel, /\bhittest="false"/, panel);
        assert.doesNotMatch(panel, /\bhittestchildren="false"/, "native descendants remain interactive: " + panel);
    }
    const currency = tag("hud_gold_and_ap_container", /<Panel\b[^>]*id="CurrentGoldAmount"[^>]*>/);
    assert.doesNotMatch(currency, /\bhittest="false"/);
    assert.match(currency, /onmouseover="UIShowTextTooltip\(/);
    assert.match(currency, /onmouseout="UIHideTextTooltip\(\)"/);
    assert.doesNotMatch(tag("hud_gold_and_ap_container", /<CitadelPlayerLevel\b[^>]*>/), /\bhittest(?:children)?="false"/);
});

test("display-only HUD areas exclude their full descendant trees from pointer input", () => {
    for (const [file, ids] of [
        ["hud_gold_and_ap_container", ["ToNextPanel", "LevelAmount"]],
        ["hud", ["APContainer", "minimap_location", "minimap_hints", "MinimapRevealNotif"]],
        ["hud_health_container", ["HealthRegenAndTotal", "MinecraftArmorHeartsContainer", "MinecraftShieldHeartsContainer",
            "MinecraftHeartsContainer", "MinecraftXPBarContainer", "MinecraftHotbarContainer"]],
        ["citadel_hud_top_bar", ["GradientBacker", "BuffHUD", "RejuvHUD", "RejuvBuff", "Buff", "Rejuv"]]
    ]) for (const id of ids) {
        const panel = tag(file, new RegExp('<Panel\\b[^>]*id="' + id + '"[^>]*>'));
        assert.match(panel, /\bhittest="false"/, panel);
        assert.match(panel, /\bhittestchildren="false"/, "decorative children must also pass input through: " + panel);
    }
    for (const cls of ["hudItemGoldContainer", "hudDeathGoldContainer"]) {
        const panel = tag("hud_gold_and_ap_container", new RegExp('<Panel\\b[^>]*class="' + cls + '"[^>]*>'));
        assert.match(panel, /\bhittest="false"/);
        assert.match(panel, /\bhittestchildren="false"/);
    }
});
