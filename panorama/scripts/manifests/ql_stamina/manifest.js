// Native-relative stamina rotation and a persistent wash over native charges.
// Source: element_charges.xml; captured crosshair > dash > charges_container.
(() => {
    "use strict";
    const Q = QOL;
    const P = Q.core.panel;
    const element = Q.presentation.elements.find(item => item.id === "stamina");
    function findCharges(root) {
        return P.findChild(Q.presentation.resolve(element, root), "charges_container");
    }
    Q.core.FeatureRegistry.register({
        id: "ql_stamina", enabledByDefault: true,
        settings: [
            { key: "STAMINA_CHARGE_ANGLE", type: "slider" },
            { key: "STAMINA_CHARGE_COLOR", type: "palette" }
        ],
        create(ctx) {
            const colored = P.createNativeStyleOwner();
            const rotations = P.createNativeStyleOwner({ resetValues: { transform: "none" }, preserveStyles: ["transform"] });
            let panel = null, root = null, model = null, loop = null, active = false;
            let nextSearchMs = 0;
            function release() {
                colored.clear(); rotations.clear();
                panel = null;
                nextSearchMs = 0;
            }
            function update() {
                if (!active) return;
                if (!model.active) { release(); return; }
                const currentRoot = P.findHud($.GetContextPanel());
                if (currentRoot !== root) { release(); root = currentRoot; }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) { release(); return; }
                const now = QOL_UTILS.PerfNowMs();
                if (!panel && now < nextSearchMs) return;
                const current = findCharges(root);
                if (current !== panel) {
                    release(); panel = current;
                }
                if (!current) nextSearchMs = now + 1500;
                rotations.retain(model.rotation && P.isAlive(panel) ? [panel] : []);
                colored.retain(model.color && P.isAlive(panel) ? [panel] : []);
                if (!P.isAlive(panel)) return;
                if (model.rotation) {
                    const native = rotations.baseline(panel, "transform");
                    const transform = (native ? native + " " : "") + "rotateZ(" + model.rotation + "deg)";
                    rotations.apply(panel, { transform });
                }
                // Native pips and their animations inherit one wash immediately,
                // including children created between discovery passes.
                if (model.color) colored.apply(panel, model.colorStyles, { QOLStaminaTint: true });
            }
            function refreshSettings() {
                if (!active) return;
                const cfg = ctx.config.view();
                const raw = Math.round(Number(cfg.STAMINA_CHARGE_ANGLE));
                const stored = Number.isFinite(raw) ? raw : QOL_DEFAULT_CONFIG.STAMINA_CHARGE_ANGLE;
                const rotation = QOL_UTILS.ShortestDegreesDelta(0, Q.presentation.toDisplayValue("STAMINA_CHARGE_ANGLE", stored));
                const color = P.resolvePaletteColor(cfg.STAMINA_CHARGE_COLOR);
                // Keep border dimensions in native CSS. The drained red border
                // gets a white stylesheet base while tinted, just like ready pips.
                model = { active: !!rotation || !!color, color, rotation, colorStyles: color ? { washColor: color } : {} };
                nextSearchMs = 0;
                update();
                if (model.active && !loop) loop = Q.core.Scheduler.createPollLoop(update, 0.5, ctx.id);
                else if (!model.active && loop) { loop.stop(); loop = null; }
            }
            return {
                onEnable() { active = true; refreshSettings(); },
                onSettingsChanged: refreshSettings,
                onDisable() { active = false; if (loop) loop.stop(); loop = null; release(); root = model = null; }
            };
        },
        test() {
            const panel = findCharges($.GetContextPanel());
            return panel ? { passed: true, name: "Stamina charges panel exists", message: "",
                assertions: [{ passed: true, name: "charges_container panel exists" }] } : null;
        }
    });
})();
