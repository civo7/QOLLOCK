(() => {
    "use strict";
    const ID = "ql_show_build_id";

    function parse(rawText) {
        const raw = String(rawText || "").trim();
        if (!raw) return null;
        const match = raw.match(/^([\d,]+)(?:\s*-\s*(.*?))?(?:\s*-\s*([\d,]+))?$/);
        const parts = match ? [match[1], match[2], match[3]] : raw.split(" - ");
        const id = String(parts[0] || "").replace(/,/g, "").trim();
        const name = String(parts[1] || "").trim();
        const version = parseInt(String(parts[2] || "0").replace(/,/g, ""), 10);
        if (!id || id === "0") return null;
        return { id, name: name !== "Unknown" ? name : "", visibility: version > 0 || parseInt(id, 10) > 0 ? "Public" : "Private" };
    }

    QOL.core.FeatureRegistry.register({
        id: ID,
        enableKey: "ENABLE_SHOW_BUILD_ID",
        enabledByDefault: false,
        settings: [
            { key: "ENABLE_SHOW_BUILD_ID", type: "toggle" },
            { key: "ENABLE_SHOW_BUILD_ID_TITLE", type: "toggle" }
        ],
        create(ctx) {
            const P = QOL.core.panel, U = QOL.utils;
            const tree = P.createOwnedTree();
            let active = false, model = null, retry = null, rootOwner = null, parent = null, panel = null;
            let lastLabel = null, lastContent = "";

            function stopRetry() { if (retry) { retry.stop(); retry = null; } }
            function readModel() {
                const cfg = ctx.config.view();
                return { enabled: U.IsCfgEnabled(cfg, "ENABLE_SHOW_BUILD_ID"), title: U.IsCfgEnabled(cfg, "ENABLE_SHOW_BUILD_ID_TITLE") };
            }
            function hide() {
                if (P.isAlive(panel)) U.SetStyleIfChanged(panel, "visibility", "collapse");
            }
            function releaseTree() {
                hide(); tree.clear();
                parent = panel = lastLabel = null;
                lastContent = "";
            }
            function readShopBuildName(core) {
                let cur = core;
                for (const id of ["CitadelHudHeroShop", "Shop", "MainPanel", "ShopModsContainer", "ShopModListsContainer", "ShopModsSelectedBuild"]) {
                    cur = P.findChild(cur, id);
                    if (!cur) return "";
                }
                const header = P.findChildByClass(P.findChildByClass(cur, "BuildHeader"), "BuildHeaderContainer");
                const owner = P.findChild(header, "SelectedBuildOuter");
                const nativeLabel = U.FindFirstPanelByClass(owner, "SelectedBuildName");
                const name = P.readText(nativeLabel).trim();
                return name && !name.startsWith("#") && name !== "Unknown" ? name : "";
            }
            function update() {
                if (!active || !model) return;
                if (!model.enabled) { stopRetry(); hide(); return; }
                const root = P.findHud($.GetContextPanel());
                if (root !== rootOwner) { releaseTree(); rootOwner = root; }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) { releaseTree(); return; }

                const core = P.findChildByClass(root, "HudCore");
                const nextParent = QOL.core.hud.findLowerLeft(core);
                if (parent !== nextParent) {
                    releaseTree();
                    parent = nextParent;
                }
                const builds = P.findChild(core, "CitadelHudHeroBuilds");
                const source = P.findChild(P.findChild(builds, "SelectedBuildInfo"), "SelectedBuildInfoTitle");
                const selected = parse(P.readText(source));
                if (!P.isAlive(parent) || !selected) {
                    if (!tree.sweep()) lastLabel = null;
                    hide();
                    if (!retry) retry = QOL.core.Scheduler.scheduleOnce(() => { retry = null; update(); }, 1.5, ctx.id);
                    return;
                }
                stopRetry();
                panel = tree.child(parent, "Panel", "selected_build_info");
                const label = tree.child(panel, "Label", "build_info");
                if (!label) return;

                const name = model.title ? (selected.name || readShopBuildName(core)) : "";
                const content = selected.visibility + " Build: " + selected.id + (name ? " - " + name : "");
                if (label !== lastLabel || content !== lastContent) {
                    label.html = false;
                    label.text = content;
                    lastLabel = label;
                    lastContent = content;
                }
                U.SetStyleIfChanged(panel, "visibility", "visible");
            }
            function refresh() { if (active) { model = readModel(); update(); } }
            const onEvent = () => { if (active) update(); };

            return {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:game_state_changed", onEvent);
                    ctx.events.on("engine:shop_closed", onEvent);
                    ctx.events.on("engine:shop_opened", onEvent);
                    refresh();
                },
                onSettingsChanged: refresh,
                onDisable() {
                    active = false;
                    stopRetry();
                    ctx.events.off("engine:game_state_changed", onEvent);
                    ctx.events.off("engine:shop_closed", onEvent);
                    ctx.events.off("engine:shop_opened", onEvent);
                    releaseTree(); tree.dispose();
                    model = rootOwner = null;
                }
            };
        },
        test() {
            const P = QOL.core.panel;
            const lower = QOL.core.hud.findLowerLeft(P.findChildByClass(P.findHud(), "HudCore"));
            return lower ? { passed: true, name: "LowerLeft panel exists", message: "" } : null;
        }
    });
})();
