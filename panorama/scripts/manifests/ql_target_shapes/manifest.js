// OWNS: Native target/hint shape scale & opacity overrides (0 Hz when default; cached scope when active).
(() => {
    "use strict";
    const ID = "ql_target_shapes";
    const P = QOL.core.panel;
    const number = (cfg, key) => QOL.settings.readNumber(key, cfg[key]);
    const styleTexts = cfg => ({
        scaleText: (number(cfg, "UNIT_TARGET_SIZE") / 100).toFixed(3),
        opacityText: QOL.utils.NormalizeOpacityNumber(cfg.UNIT_TARGET_OPACITY ?? 1, 1).toFixed(2),
        hintScaleText: (number(cfg, "UNIT_TARGET_HINT_SIZE") / 100).toFixed(3)
    });

    function hintSources(scope) {
        const sources = [];
        for (const instance of QOL.utils.FindPanelsByClass(scope, "unit_target_instance")) {
            const surface = P.findChild(instance, "unscaled_panel");
            for (const parent of [surface, P.findChild(surface, "scaled_panel")]) {
                const panel = P.findChild(parent, "hint_container");
                if (P.isAlive(panel)) sources.push(panel);
            }
        }
        return sources;
    }

    QOL.core.FeatureRegistry.register({
        id: ID,
        enabledByDefault: true,
        settings: [
            { key: "ENABLE_RED_DIAMOND", type: "toggle" },
            { key: "ENABLE_IMPROVED_HINT", type: "toggle", label: "Improved Hint" },
            { key: "UNIT_TARGET_SIZE", type: "slider" },
            { key: "UNIT_TARGET_OPACITY", type: "slider" },
            { key: "UNIT_TARGET_HINT_SIZE", type: "slider" }
        ],
        create(ctx) {
            const scopeResolver = QOL.panelCache.createIdResolver("unit_target_container", {
                ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "gameplay_hud", "gameplay_hud_alive", "crosshair"],
                validateOwnerPath: true, refreshMs: 4000
            });
            const defaults = styleTexts(QOL.buildDefaultConfig());
            const styleOwner = P.createNativeStyleOwner();
            let root = null, targetScope = null, model = null, loop = null, active = false;
            let lastShapes = null, lastHints = null, lastAppliedModel = null;

            function readModel() {
                const cfg = ctx.config.view();
                const styles = styleTexts(cfg);
                const shapeActive = QOL.utils.IsCfgEnabled(cfg, "ENABLE_RED_DIAMOND") ||
                    styles.scaleText !== defaults.scaleText || styles.opacityText !== defaults.opacityText;
                const hintActive = styles.hintScaleText !== defaults.hintScaleText;
                return {
                    active: shapeActive || hintActive, shapeActive, hintActive,
                    shapeStyles: { preTransformScale2d: "1.00, 1.00", uiScale: Math.round(Number(styles.scaleText) * 100) + "%", opacity: styles.opacityText },
                    hintStyles: { preTransformScale2d: "1.00, 1.00", uiScale: Math.round(Number(styles.hintScaleText) * 100) + "%" }
                };
            }

            function releaseAll() {
                styleOwner.clear();
                targetScope = null;
                lastShapes = lastHints = lastAppliedModel = null;
            }

            function sameList(a, b) {
                if (!a || !b || a.length !== b.length) return false;
                for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
                return true;
            }

            function update() {
                if (!active || !model) return;
                if (!model.active) { releaseAll(); return; }
                const current = P.findHud($.GetContextPanel());
                if (current !== root) { releaseAll(); root = current; }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) { releaseAll(); return; }
                const scope = scopeResolver.resolve(root);
                if (scope !== targetScope) { releaseAll(); targetScope = scope; }
                if (!P.isAlive(scope)) return;

                // Instances and their leaves may turn over with an unchanged child count.
                // Compare the current scoped matches; the style owner diffs the writes.
                if (scope.GetChildCount() === 0) {
                    if (lastShapes || lastHints) { styleOwner.clear(); lastShapes = lastHints = lastAppliedModel = null; }
                    return;
                }

                const shapes = model.shapeActive ? QOL.utils.FindPanelsByClass(scope, "target_shape") : [];
                const hints = model.hintActive ? hintSources(scope) : [];
                if (lastAppliedModel === model && sameList(lastShapes, shapes) && sameList(lastHints, hints)) return;
                styleOwner.retain([...shapes, ...hints]);
                for (let i = 0; i < shapes.length; i++) styleOwner.apply(shapes[i], model.shapeStyles);
                for (let i = 0; i < hints.length; i++) styleOwner.apply(hints[i], model.hintStyles);
                lastShapes = shapes;
                lastHints = hints;
                lastAppliedModel = model;
            }

            function refreshSettings() {
                if (!active) return;
                model = readModel();
                QOL.core.hud.refreshRootClasses($.GetContextPanel());
                update();
                if (model.active && !loop) loop = QOL.core.Scheduler.createPollLoop(update, 0.5, ctx.id);
                else if (!model.active && loop) { loop.stop(); loop = null; }
            }

            return {
                onEnable() { active = true; refreshSettings(); },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    if (loop) { loop.stop(); loop = null; }
                    QOL.core.Scheduler.cancelAllForFeature(ctx.id);
                    releaseAll(); scopeResolver.reset(); root = model = null;
                }
            };
        },
        test() {
            const hud = P.findHud($.GetContextPanel());
            return hud ? { passed: true, name: "Target shapes Hud ready", message: "" } : null;
        }
    });
})();
