// OWNS: Static Midtown loot/name overlays on hud_minimap (0 Hz once built).
(() => {
    "use strict";
    const Q = globalThis.QOL;
    const P = Q.core.panel;
    const id = "ql_minimap_loot";
    const toggles = ["ENABLE_MINIMAP_TOUGH_CRATES", "ENABLE_MINIMAP_HEALING_SNACKS", "ENABLE_MINIMAP_STATUES"];
    const numbers = ["MINIMAP_CAMP_NAMES", "MINIMAP_LOOT_MARKER_SCALE", "MINIMAP_LOOT_OPACITY"];
    const groups = [
        ["tough_crates", toggles[0]],
        ["snacks", toggles[1]],
        ["statues", toggles[2]],
        ["names", "MINIMAP_CAMP_NAMES"]
    ];
    const minimalNames = new Set(["#map_district_theater", "#map_district_chinatown", "#map_district_fairfax", "#map_district_haunted_slums"]);
    const pct = value => (value * 100).toFixed(3) + "%";
    const px = value => value.toFixed(2) + "px";

    Q.core.FeatureRegistry.register({
        id,
        enabledByDefault: false,
        enableKeys: toggles,
        isEnabled: cfg => toggles.some(key => Number(cfg[key]) === 1) || Number(cfg.MINIMAP_CAMP_NAMES) > 0,
        settings: [...toggles.map(key => ({ key, type: "toggle" })), ...numbers.map(key => ({ key, type: "slider" }))],
        create(ctx) {
            const tree = P.createOwnedTree();
            const groupPanels = new Map();
            const built = new Set();
            let signatures = new WeakMap();
            let model = null, owner = null, rootOwner = null, layer = null, retryLoop = null, active = false;

            function clear() { tree.clear(); groupPanels.clear(); built.clear(); signatures = new WeakMap(); layer = owner = null; }
            function shown(panel, visible) { if (P.isAlive(panel) && panel.visible !== visible) panel.visible = visible; }
            function style(panel, values) {
                const result = P.syncStyles(panel, values, signatures.get(panel));
                signatures.set(panel, result.sig);
                return result.sig !== null;
            }
            function stopRetry() { if (retryLoop) { retryLoop.stop(); retryLoop = null; } }
            function ensureRetry() { if (!retryLoop && active) retryLoop = Q.core.Scheduler.createPollLoop(update, 1.0, id); }
            function at(u, v) { return { position: pct(u) + " " + pct(v) + " 0px", horizontalAlign: "left", verticalAlign: "top" }; }

            function plans(key) {
                if (key !== "names") {
                    const suffix = model.MINIMAP_LOOT_MARKER_SCALE === 100 ? "" : "_" + model.MINIMAP_LOOT_MARKER_SCALE;
                    return [{ styles: { width: "100%", height: "100%", backgroundSize: "100% 100%", backgroundRepeat: "no-repeat",
                        backgroundImage: 'url("s2r://panorama/images/qollock/minimap_references_' + key + suffix + '.vsvg")' } }];
                }
                const list = [];
                const scale = model.MINIMAP_LOOT_MARKER_SCALE / 100;
                for (const [u, v, token] of Q.minimapLootData.names) {
                    if (model.MINIMAP_CAMP_NAMES === 2 && !minimalNames.has(token)) continue;
                    list.push({ styles: { ...at(u, v), width: px(140 * scale), fontSize: px(9 * scale), marginLeft: px(-70 * scale),
                        marginTop: px(-6.3 * scale), textAlign: "center", color: "#c8cad2", fontWeight: "bold",
                        textShadow: "1px 1px 2px #000000" }, text: $.Localize(token).replace(/\s*:\s*$/, "") });
                }
                return list;
            }

            function build(key, group) {
                const list = plans(key);
                const type = key === "names" ? "Label" : "Panel";
                const children = tree.children(group, type, list.map((_, index) => ({
                    id: "QOLMapLoot_" + key + "_" + index, properties: { hittest: "false" }
                })));
                let ready = true;
                for (let index = 0; index < children.length; index++) {
                    const panel = children[index];
                    if (!P.isAlive(panel)) { ready = false; continue; }
                    const plan = list[index];
                    ready = style(panel, plan.styles) && ready;
                    if (type === "Label") {
                        if (panel.text !== plan.text) panel.text = plan.text;
                        P.setClass(panel, "QOLMinimapLootText", true);
                    }
                }
                return ready;
            }

            function update() {
                if (!active || !model) return;
                const root = P.findHud($.GetContextPanel());
                if (root !== rootOwner) { clear(); rootOwner = root; }
                const native = P.isAlive(root) && (root.id === "Hud" || root.paneltype === "CitadelHud") ?
                    Q.core.hud.getMinimapPanels(root).minimap : null;
                if (native !== owner) { clear(); owner = native; }
                if (!P.isAlive(owner)) { ensureRetry(); return; }
                if (Q.isStreetBrawlModeActive?.(root)) {
                    shown(layer, false); stopRetry(); return;
                }
                if (!owner.BHasClass("dl_midtown") || Q.core.hud.isInHideout(root)) {
                    shown(layer, false); ensureRetry(); return;
                }
                if (!P.isAlive(layer)) {
                    built.clear();
                    layer = tree.child(owner, "Panel", "QOLMinimapLootRoot", {
                        hittest: "false", hittestchildren: "false",
                        "require-composition-layer": "true",
                        "always-cache-composition-layer": "true"
                    });
                    if (!P.isAlive(layer)) { ensureRetry(); return; }
                    shown(layer, false);
                }
                if (!style(layer, model.layerStyles)) { shown(layer, false); ensureRetry(); return; }
                let allReady = true;
                for (const [key, setting] of groups) {
                    const wanted = key === "names" ? model[setting] > 0 : model[setting] === 1;
                    if (!wanted) { shown(groupPanels.get(key), false); continue; }
                    let group = groupPanels.get(key);
                    if (!P.isAlive(group)) {
                        group = tree.child(layer, "Panel", "QOLMapLoot_" + key, { hittest: "false", hittestchildren: "false" });
                        if (!P.isAlive(group)) { allReady = false; continue; }
                        groupPanels.set(key, group);
                        built.delete(key);
                    }
                    if (built.has(key)) { shown(group, true); continue; }
                    shown(group, false);
                    if (!style(group, { width: "100%", height: "100%", ignoreParentFlow: "true", overflow: "noclip", zIndex: "1" })) {
                        allReady = false; continue;
                    }
                    if (build(key, group)) built.add(key);
                    else allReady = false;
                    shown(group, built.has(key));
                }
                shown(layer, true);
                if (allReady) stopRetry();
                else ensureRetry();
            }

            function refresh() {
                if (!active) return;
                const config = ctx.config.view();
                const next = Object.fromEntries([...toggles, ...numbers].map(key => [key, Q.settings.readNumber(key, config[key])]));
                next.layerStyles = {
                    width: "100%", height: "100%", ignoreParentFlow: "true", overflow: "noclip",
                    opacity: String(next.MINIMAP_LOOT_OPACITY), zIndex: "10"
                };
                if (model) {
                    if (next.MINIMAP_LOOT_MARKER_SCALE !== model.MINIMAP_LOOT_MARKER_SCALE) built.clear();
                    if (next.MINIMAP_CAMP_NAMES !== model.MINIMAP_CAMP_NAMES) {
                        built.delete("names");
                        groupPanels.delete("names");
                        tree.remove("QOLMapLoot_names");
                    }
                }
                model = next;
                update();
            }

            return {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:game_state_changed", update);
                    refresh();
                },
                onSettingsChanged: refresh,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", update);
                    stopRetry(); clear(); tree.dispose(); rootOwner = model = null;
                }
            };
        }
    });
})();
