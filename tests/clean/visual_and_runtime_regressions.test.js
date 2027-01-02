"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

const REPO_ROOT = path.resolve(__dirname, "..", "..");

function readStyle(relPath) {
    return fs.readFileSync(path.join(REPO_ROOT, "panorama", "styles", relPath), "utf8");
}

function addPanel(doc, parent, id = "", classes = [], type = "Panel") {
    const panel = doc.create(type, { id });
    for (const cls of classes) panel.AddClass(cls);
    if (parent) parent.addChild(panel);
    return panel;
}

describe("Visual and runtime regressions", () => {
    it("compact pause follows the native countdown and leaves the default pause intact", () => {
        const { root, sandbox, clock } = bootHud();
        const hud = sandbox.global.QOL.core.hud;
        for (const enabled of [0, 1, 0]) {
            hud.applyRootClasses(root, { ENABLE_MINIMALISTIC_PAUSE: enabled }, clock.now, false);
            assert.equal(root.BHasClass("minimal_pause_active"), Boolean(enabled));
        }
        const css = readStyle("features/ql_feat_native_hud_paused.css").replace(/\/\*[\s\S]*?\*\//g, "");
        const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap(match => match[1].split(","));
        for (const selector of selectors) assert.match(selector.trim(), /^\.minimal_pause_active /);
        assert.match(css, /#PausedLabel\s*\{[^}]*icon_pause\.vsvg/);
        assert.match(css, /#PausedLabel\.PausedTextMoved\s*\{[^}]*visibility:\s*collapse/);
    });

    it("tracks exactly the native layouts that the mod overrides", () => {
        const layout = path.join(REPO_ROOT, "panorama/layout");
        const tracked = Object.values(JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "upstream.json"), "utf8")).files)
            .filter(entry => entry.kind === "xml").map(entry => entry.destination);
        const installed = fs.readdirSync(layout, { recursive: true }).filter(file => file.endsWith(".xml"))
            .map(file => "panorama/layout/" + file.split(path.sep).join("/"));
        assert.deepEqual(tracked.sort(), installed.sort());
    });

    it("keeps the native gold tooltip interactive on late or replaced containers", () => {
        const { root, doc, sandbox } = bootHud();
        const apply = () => sandbox.global.QOL.core.hud.refreshRootClasses(root);
        const core = addPanel(doc, root, "", ["HudCore"]);
        const lower = addPanel(doc, addPanel(doc, core, "StatsAndModsContainer"), "LowerLeft");
        for (let i = 0; i < 2; i++) {
            const gold = addPanel(doc, lower, "gold_and_ap_container");
            const level = addPanel(doc, gold, "PlayerLevelContainer");
            const next = addPanel(doc, level, "ToNextPanel");
            const wallet = addPanel(doc, gold, "hudGoldContainer");
            const current = addPanel(doc, wallet, "CurrentGoldAmount");
            current.hittest = true;
            apply();
            const item = addPanel(doc, wallet, "", ["hudItemGoldContainer"]);
            const death = addPanel(doc, wallet, "", ["hudDeathGoldContainer"]);
            apply();
            assert.equal(current.hittest, true);
            for (const panel of [item, death, next]) assert.equal(panel.hittestchildren, false);
            assert.equal(wallet.hittest, false);
            gold.SetParent(root);
        }
    });

    it("orders HUD additions around native TopBar anchors on mount and replacement", () => {
        const { root, doc, sandbox, clock } = bootHud();
        const apply = () => sandbox.global.QOL.core.hud.applyRootClasses(root, {}, clock.now, false);
        const core = addPanel(doc, root, "", ["HudCore"]);
        const retired = addPanel(doc, root, "Retired");
        const native = ["GradientBacker", "TeamsContainer", "ObjectivesMap", "RejuvenatorCharges", "KothCashInMeter"];
        const extras = ["QOLRankTeamAverages", "BuffHUD", "RejuvHUD", "RejuvBuff"];
        for (let i = 0; i < 2; i++) {
            const top = addPanel(doc, core, "TopBar");
            for (const id of native) addPanel(doc, top, id);
            apply();
            addPanel(doc, top, extras[0]);
            apply();
            for (const id of extras.slice(1)) addPanel(doc, top, id);
            apply();
            assert.deepEqual(top.Children().map(c => c.id), [
                "GradientBacker", "TeamsContainer", "QOLRankTeamAverages", "ObjectivesMap",
                "BuffHUD", "RejuvHUD", "RejuvBuff", "RejuvenatorCharges", "KothCashInMeter"
            ]);
            const back = top.FindChild("GradientBacker");
            assert.equal(back.hittest, false);
            assert.equal(back.hittestchildren, false);
            top.MoveChildBefore = () => assert.fail("Repeated reordering on a stable TopBar");
            apply();
            top.SetParent(retired);
        }
    });

    it("keeps ObjectivesMap, TopBar timers, Urn/Rift masks, and Quickbuy blur intact", () => {
        const objCss = readStyle("objectives_map.css");
        assert.match(objCss, /\.LiveGame\s+\.ObjectiveCtn\s*\{[^}]*background-color:\s*#00000030;[^}]*world-blur:\s*ingameHudBlur;/s);

        const topBarCss = readStyle(path.join("features", "ql_feat_native_citadel_hud_top_bar.css"));
        assert.match(topBarCss, /\.gDetailView\s+#PlayerNameNWContainer/);
        assert.match(topBarCss, /\.gDetailView\s+#BackgroundStrip/);
        assert.match(topBarCss, /#UrnTracker\s*\{[^}]*opacity-mask:\s*url\("s2r:\/\/panorama\/images\/masks\/dust_01_psd\.vtex"\);/s);
        assert.match(topBarCss, /#RiftTimer\s*\{[^}]*opacity-mask:\s*url\("s2r:\/\/panorama\/images\/masks\/dust_01_psd\.vtex"\);/s);
        assert.match(topBarCss, /#BuffHUD\s*\{[^}]*world-blur:\s*ingameHudBlur;/s);
        assert.match(topBarCss, /#RejuvHUD\s*\{[^}]*world-blur:\s*ingameHudBlur;/s);

        const quickbuyCss = readStyle(path.join("features", "ql_feat_native_hud_quickbuy.css"));
        assert.match(quickbuyCss, /#QuickbuyNextSoulsNeeded,\.QuickbuyUpcomingPreviewSoulsNeeded\s*\{[^}]*world-blur:\s*ingameHudBlur;/s);
        assert.match(quickbuyCss, /#QuickbuyShopTotalSummary\s*\{[^}]*world-blur:\s*ingameHudBlur;/s);
    });

    it("does not clip HeldIdolImage on .map_button.player or non-zoomed #HudMinimapContainer", () => {
        const nativeMinimapCss = readStyle(path.join("features", "ql_feat_native_hud_minimap.css"));
        const playerBlocks = [
            /\.gScoreboardOpen\s+\.map_button\.player\s*\{([^}]*)\}/,
            /\.map_button\.player\.enemy[^{]*\{([^}]*)\}/,
            /\.qol_minimap_flip_active\s+\.map_button\.player\s*\{([^}]*)\}/
        ];
        for (const pattern of playerBlocks) {
            const match = nativeMinimapCss.match(pattern);
            assert.ok(match, `expected rule matching ${pattern}`);
            assert.doesNotMatch(match[1], /overflow:\s*clip|clip:\s*radial/i);
        }

        const minimapCss = readStyle(path.join("features", "ql_feat_minimap.css"));
        assert.match(minimapCss, /\.useZoomedMinimap\s+#minimap_container\.QOLFreeMinimapTimers\s*>\s*#HudMinimapContainer\s*\{\s*overflow:\s*clip;/s);
    });

    it("ql_minimap_timers positions bridge timers with margins without overriding flip CSS transform", () => {
        const env = bootHud({ inHideout: false });
        const { QOL } = env.sandbox.global;
        const { ConfigStore, FeatureRegistry, EventBus } = QOL.core;
        const hud = env.doc.root;
        const core = addPanel(env.doc, hud, "", ["HudCore"]);
        const gp = addPanel(env.doc, core, "gameplay_hud");
        const clamp = addPanel(env.doc, gp, "", ["clamp_width"]);
        const persp = addPanel(env.doc, clamp, "minimap_persp");
        const container = addPanel(env.doc, persp, "minimap_container");
        const nativeContainer = addPanel(env.doc, container, "HudMinimapContainer");
        const minimap = addPanel(env.doc, nativeContainer, "hud_minimap", ["dl_midtown"]);

        ConfigStore.set("ql_minimap_timers", "ENABLE_MINIMAP_BUFF_TIMER", 1);
        ConfigStore.set("ql_minimap_timers", "ENABLE_MINIMAP_BRIDGE_TIMERS", 1);
        ConfigStore.set("ql_compass", "MINIMAP_ROTATE_WITH_PLAYER", 1);
        FeatureRegistry.enable("ql_minimap_timers");

        EventBus.emit("ql_compass:minimap_rotation_changed", { panel: minimap, degrees: 45 });

        const left = container.FindChildTraverse("QOLMinimapBuffBridgeLeftTimer");
        const right = container.FindChildTraverse("QOLMinimapBuffBridgeRightTimer");
        assert.ok(left && right, "bridge timer panels should exist");
        assert.equal(left.style.transform || "", "", "inline style.transform must stay empty so CSS flip works");
        assert.equal(right.style.transform || "", "", "inline style.transform must stay empty so CSS flip works");
        assert.notEqual(left.style.marginLeft || "", "", "left bridge timer should position via marginLeft");
        assert.notEqual(right.style.marginTop || "", "", "right bridge timer should position via marginTop");
        assert.deepEqual(env.clock.errors, []);
    });

    it("ql_urn_timer advances multiple skipped cycles without sticking on 0:00 - 0:00 and sees new capture points", () => {
        const env = bootHud({ inHideout: false });
        const { QOL } = env.sandbox.global;
        const { ConfigStore, FeatureRegistry } = QOL.core;
        const hud = env.doc.root;
        const core = addPanel(env.doc, hud, "", ["HudCore"]);
        const top = addPanel(env.doc, core, "TopBar");
        const clockWrap = addPanel(env.doc, top, "", ["GameClock"]);
        const gameTime = addPanel(env.doc, clockWrap, "GameTime", [], "Label");
        const networth = addPanel(env.doc, top, "", ["TeamNetworth"]);
        const gp = addPanel(env.doc, core, "gameplay_hud");
        const clamp = addPanel(env.doc, gp, "", ["clamp_width"]);
        const persp = addPanel(env.doc, clamp, "minimap_persp");
        const container = addPanel(env.doc, persp, "minimap_container");
        const nativeContainer = addPanel(env.doc, container, "HudMinimapContainer");
        const minimap = addPanel(env.doc, nativeContainer, "hud_minimap", ["dl_midtown"]);

        gameTime.text = "10:00";
        ConfigStore.set("ql_urn_timer", "ENABLE_URN_TIMER", 1);
        FeatureRegistry.enable("ql_urn_timer");
        env.clock.advance(600);

        // Jump ahead by multiple cycles (as in replay seek to 37:26 = 2246s).
        gameTime.text = "37:26";
        env.clock.advance(600);
        const label = networth.FindChildTraverse("RiftTimerLabel");
        assert.ok(label, "RiftTimerLabel should exist");
        assert.notEqual(label.text, "0:00 - 0:00", "RiftTimer must catch up across skipped cycles");

        // Cache first capture point, then add a second active capture point within the 5s scan window.
        addPanel(env.doc, minimap, "cp1", ["map_button", "capture_point"]);
        gameTime.text = "37:27";
        env.clock.advance(600);
        assert.notEqual(label.text, "ACTIVE");

        addPanel(env.doc, minimap, "cp2", ["map_button", "capture_point", "active"]);
        gameTime.text = "37:28";
        env.clock.advance(600);
        assert.equal(label.text, "ACTIVE", "new capture_point child must invalidate marker cache immediately");
        assert.deepEqual(env.clock.errors, []);
    });

    it("ql_item_mirror immediately reflects cooldown text appearing on an existing empty label", () => {
        const env = bootHud({ inHideout: false });
        const { ConfigStore, FeatureRegistry } = env.sandbox.global.QOL.core;
        const root = env.root;
        root.AddClass("joined_team");
        const core = addPanel(env.doc, root, "", ["HudCore"]);
        const gp = addPanel(env.doc, core, "gameplay_hud");
        const stats = addPanel(env.doc, core, "StatsAndModsContainer");
        const mods = addPanel(env.doc, addPanel(env.doc, stats, "LowerLeft"), "ModsContainer");
        const item = addPanel(env.doc, mods, "ModIcon0", ["hasAbility", "OnCooldown", "isWeapon", "isTier1", "headshotBooster"]);
        const container = addPanel(env.doc, item, "modIconContainer", ["mod_icon_single_container"]);
        addPanel(env.doc, container, "ModIconImage");
        const cdLabel = addPanel(env.doc, item, "CooldownLabel", ["Countdown"], "Label");
        cdLabel.text = "";

        ConfigStore.set("ql_item_mirror", "ENABLE_OLD_ITEM_COOLDOWNS", 0);
        ConfigStore.set("ql_item_mirror", "ENABLE_PASSIVE_COOLDOWN", 1);
        FeatureRegistry.enable("ql_item_mirror");
        env.clock.advance(250);

        cdLabel.text = "14s";
        env.clock.advance(1100);
        const [text] = gp.FindChildrenWithClassTraverse("QOLItemMirrorCooldownText");
        assert.ok(text, "cooldown text panel should exist");
        assert.equal(text.text, "14", "must detect cooldown immediately on next probe without 3s miss TTL");
        assert.deepEqual(env.clock.errors, []);
    });

    it("ql_compass resumes after leaving Hideout without engine:game_state_changed", () => {
        const env = bootHud({ inHideout: false });
        const { ConfigStore, FeatureRegistry } = env.sandbox.global.QOL.core;
        const hud = env.root;
        hud.AddClass("InHideout");
        const core = addPanel(env.doc, hud, "", ["HudCore"]);
        const gp = addPanel(env.doc, core, "gameplay_hud");
        const clamp = addPanel(env.doc, gp, "", ["clamp_width"]);
        const persp = addPanel(env.doc, clamp, "minimap_persp");
        const container = addPanel(env.doc, persp, "minimap_container");
        const nativeContainer = addPanel(env.doc, container, "HudMinimapContainer");
        const minimap = addPanel(env.doc, nativeContainer, "hud_minimap");
        const cone = addPanel(env.doc, minimap, "", ["player", "client_cone_fov", "active"]);
        const mainImg = addPanel(env.doc, cone, "MainImage", [], "Image");
        mainImg.style.preTransformRotate2d = "90deg";

        ConfigStore.loadFromFlat({ ENABLE_COMPASS: 1 });
        FeatureRegistry.enable("ql_compass");
        env.clock.advance(600);

        // Leave Hideout into practice range without emitting engine:game_state_changed.
        hud.RemoveClass("InHideout");
        env.clock.advance(600);

        const degree = gp.FindChildTraverse("QOLCompassDegree");
        assert.ok(degree, "compass overlay should resume when leaving Hideout");
        assert.equal(degree.text, "90°");
        assert.deepEqual(env.clock.errors, []);
    });

    it("expands #Shop hit-test bounds for positive SHOP_OFFSET_X and keeps Simplify Shop card width at native 82px", () => {
        const shopCss = readStyle(path.join("features", "ql_feat_native_citadel_hud_hero_shop.css"));
        assert.match(shopCss, /CitadelHudHeroShop\s*>\s*#Shop,\s*\.AspectRatio16x10\s+CitadelHudHeroShop\s*>\s*#Shop\s*\{[^}]*width:\s*100%;[^}]*margin-right:\s*0px;/s);
        assert.match(shopCss, /CitadelHudHeroShop\s*>\s*#Shop\s*>\s*#MainPanel\s*\{[^}]*horizontal-align:\s*right;[^}]*margin-right:\s*85px;/s);
        assert.match(shopCss, /CitadelHudHeroShop\s*>\s*#Shop\s*>\s*#NavPanel\s*\{[^}]*margin-left:\s*-65px;/s);

        const baseModCss = readStyle(path.join("base", "citadel_shop_mod_view.css"));
        const baseCard = baseModCss.match(/CitadelShopMod\s*\{([^}]*)\}/);
        assert.ok(baseCard, "expected base CitadelShopMod rule");
        const baseWidth = Number(baseCard[1].match(/\bwidth:\s*(\d+)px;/)[1]);
        const baseMargin = Number(baseCard[1].match(/\bmargin:\s*(\d+)px;/)[1]);

        const modCss = readStyle(path.join("features", "ql_feat_native_citadel_shop_mod_view.css"));
        const simpleCard = modCss.match(/CitadelHudHeroShop\.simplify_shop_active\s+CitadelShopMod\s*\{([^}]*)\}/);
        assert.ok(simpleCard, "expected Simplify Shop CitadelShopMod rule");
        const simpleWidth = Number(simpleCard[1].match(/(?:^|[;\s])width:\s*(\d+)px;/)[1]);
        const simpleMargin = Number(simpleCard[1].match(/\bmargin:\s*(\d+)px;/)[1]);
        assert.equal(simpleWidth + simpleMargin * 2, baseWidth + baseMargin * 2, "Simplify Shop card footprint must match native 82px so build categories do not wrap");

        const categoryCss = readStyle(path.join("features", "ql_feat_native_citadel_shop_mods_build_category.css"));
        assert.match(categoryCss, /\.QolBuildsFit\s+CitadelShopModsBuildCategory\s+#ModsContainer\s*\{[^}]*width:\s*104%;/s);
    });

    it("unlocks #CitadelHudQuickbuy overflow when Quick Buy in Shop is moved or scaled", () => {
        const { root, sandbox, clock } = bootHud();
        const hud = sandbox.global.QOL.core.hud;
        hud.applyRootClasses(root, {}, clock.now, false);
        assert.equal(root.BHasClass("qol_free_quickbuy_placement"), false);
        for (const cfg of [{ SHOP_QUICKBUY_X_OFFSET: 540 }, { SHOP_QUICKBUY_Y_OFFSET: -120 }, { SHOP_QUICKBUY_SCALE: 110 }]) {
            hud.applyRootClasses(root, cfg, clock.now, false);
            assert.equal(root.BHasClass("qol_free_quickbuy_placement"), true);
        }
        hud.applyRootClasses(root, {}, clock.now, false);
        assert.equal(root.BHasClass("qol_free_quickbuy_placement"), false);

        const nativeHudCss = readStyle(path.join("features", "ql_feat_native_hud.css"));
        assert.match(nativeHudCss, /\.qol_free_quickbuy_placement\s+#StatsAndModsContainer\s+#LowerLeft\s+#CitadelHudQuickbuy[\s\S]*?\{[^}]*overflow:\s*noclip;/);
    });
});
