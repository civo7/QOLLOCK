// OWNS: Damage indicator text size/opacity overrides (0 Hz at defaults; cached container when active).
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
            const P = QOL.core.panel;
            const U = QOL.utils;
            const sourceResolver = QOL.panelCache.createIdResolver(SOURCE_ID, {
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }]
            });
            const styles = P.createNativeStyleOwner();
            const owners = new Set();
            let root = null, source = null, lastChildCount = -1, model = null, loop = null, active = false;

            function readModel() {
                const cfg = ctx.config.view();
                const opacity = U.NormalizeOpacityNumber(cfg.DAMAGE_NUMBER_OPACITY ?? 1, 1).toFixed(2);
                const size = QOL.settings.readNumber("HUD_INDICATOR_SIZE", cfg.HUD_INDICATOR_SIZE);
                const useFont = size !== 18;
                const nativeFont = opacity === "1.00" ? {} : { opacity };
                return {
                    useFont, active: useFont || opacity !== "1.00", nativeFont,
                    number: { ...nativeFont, fontSize: size + "px" },
                    description: { ...nativeFont, fontSize: Math.min(28, size) + "px" }
                };
            }

            function releaseAll() {
                styles.clear();
                owners.clear();
                lastChildCount = -1;
            }

            function update(force = false) {
                if (!active || !model) return;
                if (!model.active) { releaseAll(); return; }
                const current = P.findHud($.GetContextPanel());
                if (current !== root) { releaseAll(); root = current; source = null; }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) { releaseAll(); return; }
                const nextSource = sourceResolver.resolve(root);
                if (nextSource !== source) { releaseAll(); source = nextSource; }
                if (!P.isAlive(source)) return;

                const count = source.GetChildCount ? source.GetChildCount() : -1;
                if (!force && count === lastChildCount && count >= 0) return;
                lastChildCount = count;

                const found = source.FindChildrenWithClassTraverse("HudIndicatorText") || [];
                owners.clear();
                for (let i = 0; i < found.length; i++) {
                    const target = found[i];
                    if (!P.isAlive(target)) continue;
                    owners.add(target);
                    const nativeFont = !model.useFont || U.HasClassInHierarchy(target, "cumulative") || U.HasClassInHierarchy(target, "batched");
                    const plan = nativeFont ? model.nativeFont :
                        (target.id === "Desc" || target.id === "Effectiveness") ? model.description : model.number;
                    styles.apply(target, plan);
                }
                styles.retain(owners);
            }

            function refreshSettings() {
                if (!active) return;
                model = readModel();
                QOL.core.hud.refreshRootClasses($.GetContextPanel());
                update(true);
                if (model.active && !loop) loop = QOL.core.Scheduler.createPollLoop(() => update(false), 0.75, ctx.id);
                else if (!model.active && loop) { loop.stop(); loop = null; }
            }

            return {
                onEnable() { active = true; refreshSettings(); },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    if (loop) { loop.stop(); loop = null; }
                    QOL.core.Scheduler.cancelAllForFeature(ctx.id);
                    releaseAll(); sourceResolver.reset(); root = source = model = null;
                }
            };
        },
        test() {
            const source = QOL.core.panel.findTraverse($.GetContextPanel(), SOURCE_ID);
            return source ? { passed: true, name: "Damage indicators panel exists", message: "" } : null;
        }
    });
})();
