"use strict";

const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud, bootSettings } = require("./_harness.js");

function mountOptimizationHud($, root) {
    $.CreatePanel("Panel", root, "QOLRateNull");
    const core = $.CreatePanel("Panel", root, "");
    core.AddClass("HudCore");
    const gameplay = $.CreatePanel("Panel", core, "gameplay_hud");
    const clamp = $.CreatePanel("Panel", gameplay, "");
    clamp.AddClass("clamp_width");
    const srcMap = $.CreatePanel("Panel", clamp, "QOLRateSrc_map");
    $.CreatePanel("Panel", srcMap, "minimap_persp");
    $.CreatePanel("CitadelZiplineBoostIcon", srcMap, "ZiplineBoostIcon");
    $.CreatePanel("CitadelHudModifiers", srcMap, "hud_aura_modifiers");
    const mirMap = $.CreatePanel("Image", clamp, "QOLRateMir_map");

    const srcTop = $.CreatePanel("Panel", core, "QOLRateSrc_top");
    const topBar = $.CreatePanel("CitadelHudTopBar", srcTop, "TopBar");
    const mirTop = $.CreatePanel("Image", core, "QOLRateMir_top");

    $.CreatePanel("CitadelHudHeroShop", core, "CitadelHudHeroShop");
    const activeStats = $.CreatePanel("CitadelHudActivePlayerStats", core, "hudActivePlayerStats");
    $.CreatePanel("Panel", activeStats, "StatList");
    $.CreatePanel("Panel", activeStats, "HudStatBlock");
    $.CreatePanel("CitadelHudDamageReport", core, "CitadelHudDamageReport");

    const srcLow = $.CreatePanel("Panel", core, "QOLRateSrc_low");
    $.CreatePanel("HudDataFeed", srcLow, "DataFeed");
    const statsMods = $.CreatePanel("Panel", srcLow, "StatsAndModsContainer");
    const lowerLeft = $.CreatePanel("Panel", statsMods, "LowerLeft");
    const quickbuy = $.CreatePanel("CitadelHudQuickbuy", lowerLeft, "CitadelHudQuickbuy");
    const abilities = $.CreatePanel("Panel", srcLow, "AbilitiesContainer");
    $.CreatePanel("ActiveAbilitiesMenu", abilities, "ActiveAbilitiesMenu");
    const mirLow = $.CreatePanel("Image", core, "QOLRateMir_low");

    return { core, clamp, srcMap, mirMap, srcTop, topBar, mirTop, srcLow, mirLow, activeStats, quickbuy };
}

test("hud.xml preserves native hudActivePlayerStats and transparent QOLRateSrc wrappers", () => {
    const hudXml = fs.readFileSync(path.join(__dirname, "../../panorama/layout/hud.xml"), "utf8");
    assert.match(hudXml, /<CitadelHudActivePlayerStats\s+id="hudActivePlayerStats"\s*\/>/);
    assert.doesNotMatch(hudXml, /<Panel\s+id="hudActivePlayerStats"/);
    assert.match(hudXml, /<CitadelHud[^>]*>\s*<Panel\s+id="QOLRateNull"/);

    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const P = QOL.core.panel;
    const { core, clamp } = mountOptimizationHud($, root);

    // Wrapped children must remain transparently reachable via P.findChild and QOL.presentation.findPath.
    assert.equal(P.findChild(core, "TopBar")?.id, "TopBar");
    assert.equal(P.findChild(core, "StatsAndModsContainer")?.id, "StatsAndModsContainer");
    assert.equal(P.findChild(core, "AbilitiesContainer")?.id, "AbilitiesContainer");
    assert.equal(P.findChild(core, "DataFeed")?.id, "DataFeed");
    assert.equal(P.findChild(clamp, "minimap_persp")?.id, "minimap_persp");
    assert.equal(P.findChild(clamp, "hud_aura_modifiers")?.id, "hud_aura_modifiers");
    assert.equal(P.findChild(clamp, "ZiplineBoostIcon")?.id, "ZiplineBoostIcon");

    const stats = P.findChild(core, "hudActivePlayerStats");
    assert.equal(stats?.paneltype, "CitadelHudActivePlayerStats");
    assert.equal(P.findChild(stats, "StatList")?.id, "StatList");
    assert.equal(P.findChild(stats, "HudStatBlock")?.id, "HudStatBlock");

    // Customize paths referencing TopBar and hudActivePlayerStats must resolve cleanly.
    const topResolved = QOL.presentation.findPath(root, [{ className: "HudCore" }, "TopBar"]);
    assert.equal(topResolved?.id, "TopBar");
    const statListResolved = QOL.presentation.findPath(root, [{ className: "HudCore" }, "hudActivePlayerStats", "StatList"]);
    assert.equal(statListResolved?.id, "StatList");
    assert.deepEqual(clock.errors, []);
});

test("ql_optimization leaves native stats untouched and mirrors collapsed when disabled", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    QOL.core.FeatureRegistry.disable("ql_optimization");
    const { core, mirTop, mirLow, mirMap, activeStats } = mountOptimizationHud($, root);

    const commands = [];
    const origDispatch = $.DispatchEvent;
    $.DispatchEvent = (ev, arg1) => {
        if (ev === "CitadelConCommand") commands.push(arg1);
        return origDispatch(ev, arg1);
    };

    QOL.core.ConfigStore.loadFromFlat({ ENABLE_HUD_RATE_LIMIT: 0, ENABLE_LAZY_STATS_PANEL: 0 });
    QOL.core.FeatureRegistry.enable("ql_optimization");

    assert.equal(QOL.core.panel.findChild(core, "hudActivePlayerStats"), activeStats);
    assert.equal(QOL.core.panel.findChild(core, "QOLStatsFxKeep"), null);
    assert.equal(mirTop.style.visibility, "collapse");
    assert.equal(mirLow.style.visibility, "collapse");
    assert.equal(mirMap.style.visibility, "collapse");
    assert.deepEqual(commands, []);

    QOL.core.FeatureRegistry.disable("ql_optimization");
    assert.deepEqual(clock.errors, []);
});

test("ql_optimization holds rate blocks, clears late blur, restores occlusion, and never deletes native stats", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    QOL.core.FeatureRegistry.disable("ql_optimization");
    const { core, srcTop, topBar, mirTop, srcLow, mirLow, mirMap, activeStats, quickbuy } = mountOptimizationHud($, root);

    const commands = [];
    const origDispatch = $.DispatchEvent;
    $.DispatchEvent = (ev, arg1) => {
        if (ev === "CitadelConCommand") commands.push(arg1);
        return origDispatch(ev, arg1);
    };

    QOL.core.ConfigStore.loadFromFlat({
        ENABLE_HUD_RATE_LIMIT: 1,
        HUD_RATE_TOP_BAR: 1,
        HUD_RATE_LOWER_HUD: 2,
        HUD_RATE_MINIMAP: 3,
        ENABLE_LAZY_STATS_PANEL: 1
    });
    QOL.core.FeatureRegistry.enable("ql_optimization");

    // Rate limit should hold all 3 blocks (15/30/60 Hz), disable blur gates, and turn off occlusion.
    assert.equal(srcTop.style.opacity, "0.01");
    assert.equal(mirTop.style.visibility, "visible");
    assert.equal(mirLow.style.visibility, "visible");
    assert.equal(mirMap.style.visibility, "visible");
    assert.equal(root.BHasClass("qol_rate_limit_map"), true);
    assert.equal(srcTop.BHasClass("qol_rate_limit_top"), true);
    assert.equal(topBar.BHasClass("qol_rate_limit_top"), true);
    assert.equal(srcLow.BHasClass("qol_rate_limit_low"), true);
    assert.equal(quickbuy.BHasClass("qol_rate_limit_low"), true);
    assert.ok(commands.includes("panorama_panel_occlusion 0"));

    // Late-mounted ObjectivesMap must receive .qol_rate_limit_top so objectives_map.css suppresses
    // .ObjectiveCtn world-blur only while rate limiting is active (no inline worldBlur clearing).
    const objMap = $.CreatePanel("Panel", topBar, "ObjectivesMap");
    const objCtn = $.CreatePanel("Panel", objMap, "");
    objCtn.AddClass("ObjectiveCtn");
    clock.advance(300);
    assert.equal(objMap.BHasClass("qol_rate_limit_top"), true);
    assert.equal(objCtn.style.worldBlur, undefined);

    const objCss = fs.readFileSync(path.join(__dirname, "../../panorama/styles/objectives_map.css"), "utf8");
    assert.match(objCss, /#ObjectivesMap\.qol_rate_limit_top\s+\.ObjectiveCtn\s*\{[^}]*world-blur:\s*none;/s);
    const optCss = fs.readFileSync(path.join(__dirname, "../../panorama/styles/features/ql_feat_optimization.css"), "utf8");
    assert.doesNotMatch(optCss, /z-index\s*:/);

    // Quickbuy ShowQueue forces lower HUD passthrough to stock rendering.
    quickbuy.AddClass("ShowQueue");
    clock.advance(70);
    assert.equal(srcLow.style.opacity, "1.0");
    assert.equal(mirLow.style.visibility, "collapse");
    quickbuy.RemoveClass("ShowQueue");

    // Escape menu / Hideout forces immediate passthrough on event without waiting for next timer.
    root.AddClass("ShowEscapeMenu");
    QOL.core.EventBus.emit("engine:escape_menu_toggled");
    assert.equal(srcTop.style.opacity, "1.0");
    assert.equal(mirTop.style.visibility, "collapse");
    root.RemoveClass("ShowEscapeMenu");
    QOL.core.EventBus.emit("engine:escape_menu_toggled");
    assert.equal(srcTop.style.opacity, "0.01");
    assert.equal(mirTop.style.visibility, "visible");

    // Regression: legacy ENABLE_LAZY_STATS_PANEL=1 must never DeleteAsync native #hudActivePlayerStats
    // (C++ CCitadelHud caches it at +0x2C0 and crashes with 0xC0000005 if deleted at runtime).
    clock.advance(25000);
    assert.equal(QOL.core.panel.findChild(core, "hudActivePlayerStats"), activeStats);
    assert.equal(QOL.core.panel.findChild(core, "QOLStatsFxKeep"), null);

    // Disabling ql_optimization restores occlusion, blurs, and mirrors.
    QOL.core.FeatureRegistry.disable("ql_optimization");
    clock.advance(1);
    assert.equal(srcTop.style.opacity, "1.0");
    assert.equal(mirTop.style.visibility, "collapse");
    assert.equal(objMap.BHasClass("qol_rate_limit_top"), false);
    assert.equal(srcTop.BHasClass("qol_rate_limit_top"), false);
    assert.equal(srcLow.BHasClass("qol_rate_limit_low"), false);
    assert.ok(commands.includes("panorama_panel_occlusion 1"));
    assert.deepEqual(clock.errors, []);
});

test("ql_optimization refuses to hold QOLRateSrc_top before TopBar mounts and recovers once mounted", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    QOL.core.FeatureRegistry.disable("ql_optimization");

    $.CreatePanel("Panel", root, "QOLRateNull");
    const core = $.CreatePanel("Panel", root, "");
    core.AddClass("HudCore");
    const srcTop = $.CreatePanel("Panel", core, "QOLRateSrc_top");
    const mirTop = $.CreatePanel("Image", core, "QOLRateMir_top");

    QOL.core.ConfigStore.loadFromFlat({
        ENABLE_HUD_RATE_LIMIT: 1,
        HUD_RATE_TOP_BAR: 2,
        HUD_RATE_LOWER_HUD: 0,
        HUD_RATE_MINIMAP: 0
    });
    QOL.core.FeatureRegistry.enable("ql_optimization");

    // TopBar not mounted yet: must NOT hold source or show blank mirror.
    assert.notEqual(mirTop.style.visibility, "visible");
    assert.notEqual(srcTop.style.opacity, "0.01");

    // Once TopBar mounts under QOLRateSrc_top, next tick applies .qol_rate_limit_top and holds it.
    // Intercept $.Schedule(0, ...) to verify opacityMask stays OPEN when the frame renders and
    // closes only when afterPartTick runs (never synchronously inside rateTick).
    let maskAtScheduleZero = null;
    const origSchedule = $.Schedule;
    $.Schedule = (delay, fn) => {
        if (delay === 0) maskAtScheduleZero = srcTop.style.opacityMask;
        return origSchedule(delay, fn);
    };
    const topBar = $.CreatePanel("CitadelHudTopBar", srcTop, "TopBar");
    clock.advance(60);
    $.Schedule = origSchedule;

    assert.equal(topBar.BHasClass("qol_rate_limit_top"), true);
    assert.equal(srcTop.style.opacity, "0.01");
    assert.equal(mirTop.style.visibility, "visible");
    assert.equal(maskAtScheduleZero, 'url("panel://QOLRateNone")');
    assert.equal(srcTop.style.opacityMask, 'url("panel://QOLRateNull")');

    QOL.core.FeatureRegistry.disable("ql_optimization");
    assert.deepEqual(clock.errors, []);
});

test("Optimization tooltips report dynamic FPS Gain tiers based on selected Hz", () => {
    const { sandbox, clock } = bootSettings();
    const { QOL } = sandbox.global;
    const cfg = QOL.getSettingsConfig();

    cfg.HUD_RATE_TOP_BAR = 0;
    cfg.HUD_RATE_LOWER_HUD = 0;
    cfg.HUD_RATE_MINIMAP = 0;
    assert.equal(QOL.tooltip.buildPerfImpactLine("HUD_RATE_TOP_BAR", "dropdown").line, "FPS Impact: None");
    assert.equal(QOL.tooltip.buildPerfImpactLine("ENABLE_HUD_RATE_LIMIT", "toggle").line, "FPS Impact: None");

    cfg.HUD_RATE_TOP_BAR = 3; // 60 Hz
    assert.equal(QOL.tooltip.buildPerfImpactLine("HUD_RATE_TOP_BAR", "dropdown").line, "FPS Gain: Low");
    cfg.HUD_RATE_TOP_BAR = 2; // 30 Hz
    assert.equal(QOL.tooltip.buildPerfImpactLine("HUD_RATE_TOP_BAR", "dropdown").line, "FPS Gain: Medium");
    cfg.HUD_RATE_TOP_BAR = 1; // 15 Hz
    assert.equal(QOL.tooltip.buildPerfImpactLine("HUD_RATE_TOP_BAR", "dropdown").line, "FPS Gain: High");

    cfg.HUD_RATE_LOWER_HUD = 1;
    cfg.HUD_RATE_MINIMAP = 1;
    assert.equal(QOL.tooltip.buildPerfImpactLine("ENABLE_HUD_RATE_LIMIT", "toggle").line, "FPS Gain: High");
    assert.equal(QOL.tooltip.buildPerfImpactLine("ENABLE_LAZY_STATS_PANEL", "toggle").line, "FPS Gain: Low");
    assert.deepEqual(clock.errors, []);
});
