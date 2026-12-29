"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

function mountOptimizationHud($, root) {
    const core = $.CreatePanel("Panel", root, "");
    core.AddClass("HudCore");
    $.CreatePanel("Panel", core, "QOLRateNull");
    const gameplay = $.CreatePanel("Panel", core, "gameplay_hud");
    const clamp = $.CreatePanel("Panel", gameplay, "");
    clamp.AddClass("clamp_width");
    const srcMap = $.CreatePanel("Panel", clamp, "QOLRateSrc_map");
    $.CreatePanel("Panel", srcMap, "minimap_persp");
    const mirMap = $.CreatePanel("Image", clamp, "QOLRateMir_map");

    const srcTop = $.CreatePanel("Panel", core, "QOLRateSrc_top");
    $.CreatePanel("CitadelHudTopBar", srcTop, "TopBar");
    const mirTop = $.CreatePanel("Image", core, "QOLRateMir_top");

    const statsHolder = $.CreatePanel("Panel", core, "hudActivePlayerStats");

    const srcLow = $.CreatePanel("Panel", core, "QOLRateSrc_low");
    const statsMods = $.CreatePanel("Panel", srcLow, "StatsAndModsContainer");
    const lowerLeft = $.CreatePanel("Panel", statsMods, "LowerLeft");
    const quickbuy = $.CreatePanel("Panel", lowerLeft, "CitadelHudQuickbuy");
    const mirLow = $.CreatePanel("Image", core, "QOLRateMir_low");

    return { core, srcMap, mirMap, srcTop, mirTop, srcLow, mirLow, statsHolder, quickbuy };
}

test("ql_optimization mounts native stats immediately when disabled and keeps rate mirrors collapsed", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    QOL.core.FeatureRegistry.disable("ql_optimization");
    const { mirTop, mirLow, mirMap, statsHolder } = mountOptimizationHud($, root);

    QOL.core.ConfigStore.loadFromFlat({ ENABLE_HUD_RATE_LIMIT: 0, ENABLE_LAZY_STATS_PANEL: 0 });
    QOL.core.FeatureRegistry.enable("ql_optimization");

    assert.equal(statsHolder.GetChildCount(), 1);
    assert.equal(statsHolder.GetChild(0).paneltype, "CitadelHudActivePlayerStats");
    assert.equal(mirTop.style.visibility, "collapse");
    assert.equal(mirLow.style.visibility, "collapse");
    assert.equal(mirMap.style.visibility, "collapse");

    QOL.core.FeatureRegistry.disable("ql_optimization");
    assert.deepEqual(clock.errors, []);
});

test("ql_optimization holds rate blocks, pauses during Customize, and lazily manages stats panel", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    QOL.core.FeatureRegistry.disable("ql_optimization");
    const { srcTop, mirTop, srcLow, mirLow, statsHolder, quickbuy } = mountOptimizationHud($, root);

    const commands = [];
    const origDispatch = $.DispatchEvent;
    $.DispatchEvent = (ev, arg1) => {
        if (ev === "CitadelConCommand") commands.push(arg1);
        return origDispatch(ev, arg1);
    };

    QOL.core.ConfigStore.loadFromFlat({
        ENABLE_HUD_RATE_LIMIT: 1,
        HUD_RATE_TOP_BAR: 1,
        HUD_RATE_LOWER_HUD: 1,
        HUD_RATE_MINIMAP: 2,
        ENABLE_LAZY_STATS_PANEL: 1
    });
    QOL.core.FeatureRegistry.enable("ql_optimization");

    // Rate limit should hold blocks and disable panorama occlusion once.
    assert.equal(srcTop.style.opacity, "0.01");
    assert.equal(mirTop.style.visibility, "visible");
    assert.ok(commands.includes("panorama_panel_occlusion 0"));

    // Quickbuy ShowQueue forces lower HUD passthrough to stock rendering.
    quickbuy.AddClass("ShowQueue");
    clock.advance(60);
    assert.equal(srcLow.style.opacity, "1.0");
    assert.equal(mirLow.style.visibility, "collapse");
    quickbuy.RemoveClass("ShowQueue");

    // Customize mode forces passthrough on all blocks.
    root.AddClass("QOLCustomizeActive");
    clock.advance(60);
    assert.equal(srcTop.style.opacity, "1.0");
    assert.equal(mirTop.style.visibility, "collapse");
    root.RemoveClass("QOLCustomizeActive");

    // Lazy stats panel: only FX holder exists until Shop/Scoreboard/Detail opens.
    assert.ok(statsHolder.FindChild("QOLStatsFxKeep"));
    const findStats = () => {
        for (let i = 0; i < statsHolder.GetChildCount(); i++) {
            if (statsHolder.GetChild(i).paneltype === "CitadelHudActivePlayerStats") return statsHolder.GetChild(i);
        }
        return null;
    };
    assert.equal(findStats(), null);

    root.AddClass("gScoreboardOpen");
    QOL.core.EventBus.emit("engine:scoreboard_toggle");
    assert.ok(findStats(), "real CitadelHudActivePlayerStats should mount on scoreboard open");

    // Closing scoreboard schedules unload after 20s.
    root.RemoveClass("gScoreboardOpen");
    QOL.core.EventBus.emit("engine:scoreboard_toggle");
    clock.advance(10000);
    assert.ok(findStats(), "stats panel should stay alive before 20s grace period");
    clock.advance(11000);
    assert.equal(findStats(), null, "stats panel should unload after 20s grace period");

    QOL.core.FeatureRegistry.disable("ql_optimization");
    assert.equal(srcTop.style.opacity, "1.0");
    assert.equal(mirTop.style.visibility, "collapse");
    assert.ok(findStats(), "disabling ql_optimization should restore native stats panel");
    assert.deepEqual(clock.errors, []);
});
