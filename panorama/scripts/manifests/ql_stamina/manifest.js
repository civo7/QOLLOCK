// OWNS: Native-relative stamina rotation and persistent wash over charges (0 Hz event-driven).
(() => {
    "use strict";
    const Q = QOL;
    const P = Q.core.panel;
    const element = Q.presentation.elements.find(item => item.id === "stamina");

    function findCharges(root) {
        return P.findChild(Q.presentation.resolve(element, root), "charges_container");
    }

    Q.core.FeatureRegistry.register({
        id: "ql_stamina",
        enabledByDefault: true,
        settings: [
            { key: "STAMINA_CHARGE_ANGLE", type: "slider" },
            { key: "STAMINA_CHARGE_COLOR", type: "palette" }
        ],
        create(ctx) {
            const colored = P.createNativeStyleOwner();
            const rotations = P.createNativeStyleOwner({ resetValues: { transform: "none" }, preserveStyles: ["transform"] });
            let panel = null, root = null, model = null, retry = null, active = false;

            function stopRetry() { if (retry) { retry.stop(); retry = null; } }
            function scheduleRetry() {
                if (retry || !active || !model?.active) return;
                retry = Q.core.Scheduler.scheduleOnce(() => { retry = null; update(); }, 1.0, ctx.id);
            }

            function release() {
                stopRetry();
                colored.clear();
                rotations.clear();
                panel = null;
            }

            function update() {
                if (!active || !model) return;
                if (!model.active) { release(); return; }
                const currentRoot = P.findHud($.GetContextPanel());
                if (currentRoot !== root) { release(); root = currentRoot; }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) { release(); scheduleRetry(); return; }
                if (!P.isAlive(panel)) panel = findCharges(root);
                if (!P.isAlive(panel)) { scheduleRetry(); return; }
                stopRetry();
                rotations.retain(model.rotation ? [panel] : []);
                colored.retain(model.color ? [panel] : []);
                if (model.rotation) {
                    const native = rotations.baseline(panel, "transform");
                    const transform = (native ? native + " " : "") + "rotateZ(" + model.rotation + "deg)";
                    rotations.apply(panel, { transform });
                }
                if (model.color) colored.apply(panel, model.colorStyles, { QOLStaminaTint: true });
            }

            function refreshSettings() {
                if (!active) return;
                const cfg = ctx.config.view();
                const raw = Math.round(Number(cfg.STAMINA_CHARGE_ANGLE));
                const stored = Number.isFinite(raw) ? raw : QOL_DEFAULT_CONFIG.STAMINA_CHARGE_ANGLE;
                const rotation = QOL_UTILS.ShortestDegreesDelta(0, Q.presentation.toDisplayValue("STAMINA_CHARGE_ANGLE", stored));
                const color = P.resolvePaletteColor(cfg.STAMINA_CHARGE_COLOR);
                model = { active: !!rotation || !!color, color, rotation, colorStyles: color ? { washColor: color } : {} };
                update();
            }

            const onEvent = () => { if (active && model?.active) { panel = null; update(); } };

            return {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:game_state_changed", onEvent);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", onEvent);
                    release();
                    root = model = null;
                }
            };
        },
        test() {
            const panel = findCharges($.GetContextPanel());
            return panel ? { passed: true, name: "Stamina charges panel exists", message: "" } : null;
        }
    });
})();
