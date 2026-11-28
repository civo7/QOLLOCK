// OWNS: Damage indicator text size/opacity overrides.
// DOES NOT OWN: Valve indicators, cumulative/batched typography or fade animations.
// Source: native hud_event_indicator.css, existing HudIndicatorText class traversal
// and verified event-indicator IDs. Root CSS owns clean/fountain/trooper gates.
(() => {
    "use strict";
    const ID = "ql_damage_numbers";
    const SOURCE_ID = "HudEventIndicatorsPanel";

    QOL.core.FeatureRegistry.register({
        id: ID,
        enabledByDefault: true,
        settings: [
            { key: "DAMAGE_NUMBER_OPACITY", type: "slider" },
            { key: "HUD_INDICATOR_SIZE", type: "slider" },
            { key: "ENABLE_CLEAN_DAMAGE_INDICATORS", type: "toggle" },
            { key: "ENABLE_HIDE_SMALL_NUMBERS", type: "toggle" },
            { key: "ENABLE_HIDE_TROOPER_DAMAGE", type: "toggle" },
            { key: "ENABLE_DAMAGE_FOUNTAIN", type: "toggle" },
            { key: "DAMAGE_FOUNTAIN_SIZE", type: "slider" },
            { key: "ENABLE_CUMULATIVE_DMG", type: "toggle" }
        ],
        create(ctx) {
            const panels = QOL.core.panel;
            const utils = QOL.utils;
            const state = QOL.state;
            const owners = new Set();
            const styles = panels.createNativeStyleOwner();
            let root = null;
            let source = null;
            let model = null;
            let nextDiscovery = 0;
            let loop = null, active = false;

            function readModel() {
                const cfg = ctx.config.view();
                const opacity = utils.NormalizeOpacityNumber(cfg.DAMAGE_NUMBER_OPACITY ?? 1, 1).toFixed(2);
                const size = QOL.settings.readNumber("HUD_INDICATOR_SIZE", cfg.HUD_INDICATOR_SIZE);
                const useFont = size !== 18;
                const nativeFont = opacity === "1.00" ? {} : { opacity };
                return {
                    useFont, active: useFont || opacity !== "1.00", nativeFont,
                    number: { ...nativeFont, fontSize: size + "px" },
                    description: { ...nativeFont, fontSize: Math.min(28, size) + "px" }
                };
            }

            function release(target) { styles.apply(target, {}); }

            function releaseAll() {
                styles.clear(); owners.clear(); nextDiscovery = 0;
            }

            function discover() {
                const current = new Set(source.FindChildrenWithClassTraverse("HudIndicatorText") || []);
                for (const target of owners) {
                    if (!current.has(target)) { release(target); owners.delete(target); }
                }
                for (const target of current) if (panels.isAlive(target) && !owners.has(target)) {
                    owners.add(target);
                }
                nextDiscovery = utils.PerfNowMs() + 2500;
            }

            function parentRole(parent, roles, path) {
                path.length = 0;
                let ancestor = parent;
                while (path.length < 63 && !roles.has(ancestor) && panels.isAlive(ancestor)) {
                    path.push(ancestor);
                    ancestor = ancestor.GetParent();
                }
                let role = roles.get(ancestor);
                if (!role || role.depth + path.length > 63) { roles.set(parent, null); return null; }
                for (let index = path.length - 1; index >= 0; index--) {
                    const panel = path[index];
                    role = {
                        depth: role.depth + 1,
                        nativeFont: role.nativeFont || panel.BHasClass("cumulative") || panel.BHasClass("batched")
                    };
                    roles.set(panel, role);
                }
                return role;
            }

            function update() {
                if (!active) return;
                const current = panels.findHud($.GetContextPanel());
                if (current !== root) {
                    releaseAll(); root = current; source = null;
                }
                if (!panels.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") || (!model.active && !state.accountPresetTestActive)) { releaseAll(); return; }
                const core = panels.findChildByClass(root, "HudCore");
                const nextSource = panels.findChild(core, SOURCE_ID);
                if (nextSource !== source) { releaseAll(); source = nextSource; }
                if (!panels.isAlive(source)) return;
                const now = utils.PerfNowMs();
                if (now >= nextDiscovery) discover();
                if (!owners.size) return;
                const sharedNativeFont = !model.useFont || utils.HasClassInHierarchy(source, "cumulative") || utils.HasClassInHierarchy(source, "batched");
                // Value, GoldPlusPrefix and Desc share event ancestors even
                // across different immediate parents. Recompute on each tick
                // because a pooled event can move or change role in place.
                const parentRoles = new Map([[source, { depth: 0, nativeFont: sharedNativeFont }]]);
                const path = [];
                for (const target of owners) {
                    const role = panels.isAlive(target) ? parentRole(target.GetParent(), parentRoles, path) : null;
                    if (role === null || !target.BHasClass("HudIndicatorText")) {
                        release(target); owners.delete(target); nextDiscovery = 0; continue;
                    }
                    const nativeFont = role.nativeFont || target.BHasClass("cumulative") || target.BHasClass("batched");
                    const plan = nativeFont ? model.nativeFont :
                        (target.id === "Desc" || target.id === "Effectiveness") ? model.description : model.number;
                    styles.apply(target, plan);
                }
            }

            function refreshSettings() {
                if (!active) return;
                model = readModel(); nextDiscovery = 0;
                QOL.core.hud.refreshRootClasses($.GetContextPanel());
                update();
                // Native events cannot turn a neutral settings-only plan into
                // an override. The next settings hook restarts discovery.
                if (model.active && !loop) loop = QOL.core.Scheduler.createPollLoop(update, 0.5, ctx.id);
                else if (!model.active && loop) { loop.stop(); loop = null; }
            }

            return {
                onEnable() {
                    active = true;
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    if (loop) { loop.stop(); loop = null; }
                    QOL.core.Scheduler.cancelAllForFeature(ctx.id);
                    releaseAll(); root = source = model = null;
                }
            };
        },
        test() {
            const panel = QOL.core.panel;
            const core = panel.findChildByClass(panel.findHud($.GetContextPanel()), "HudCore");
            const source = panel.findChild(core, SOURCE_ID);
            if (!source) return null;
            return { passed: true, name: "Damage indicators panel exists", message: "",
                assertions: [{ passed: true, name: "Damage indicators container exists" }] };
        }
    });
})();
