// OWNS: HUD combat-indicator classes driven by native GlobalClassChanged gInCombat (0 Hz idle).
(() => {
    "use strict";
    const inactive = { combat_indicator_enabled: true, combat_indicator_active: false };
    const inCombat = { combat_indicator_enabled: true, combat_indicator_active: true };
    const noStyles = {};

    QOL.core.FeatureRegistry.register({
        id: "ql_combat_indicator",
        enableKey: "ENABLE_COMBAT_INDICATOR",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_COMBAT_INDICATOR", type: "toggle" }],
        create(ctx) {
            const P = QOL.core.panel;
            const presentation = P.createNativeStyleOwner();
            let running = false, enabled = false, root = null, decayTimer = null;

            function stopDecay() { if (decayTimer) { decayTimer.stop(); decayTimer = null; } }
            function release() {
                stopDecay();
                presentation.clear();
                root = null;
            }

            function sync(activeNow) {
                if (!running) return;
                const nextRoot = P.findHud($.GetContextPanel());
                if (root !== nextRoot) { release(); root = nextRoot; }
                if (!enabled || !P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) { release(); return; }
                const inFight = activeNow !== undefined ? activeNow : QOL.core.hud.isCombatSignalActive(root);
                if (inFight) {
                    stopDecay();
                    presentation.apply(root, noStyles, inCombat);
                } else {
                    if (!decayTimer) {
                        decayTimer = QOL.core.Scheduler.scheduleOnce(() => {
                            decayTimer = null;
                            if (running && enabled && P.isAlive(root)) {
                                presentation.apply(root, noStyles, QOL.core.hud.isCombatSignalActive(root) ? inCombat : inactive);
                            }
                        }, 3.0, ctx.id);
                    }
                }
            }

            function onCombatChanged() { sync(); }
            function refresh() {
                enabled = QOL.utils.IsCfgEnabled(ctx.config.view(), "ENABLE_COMBAT_INDICATOR");
                if (!enabled) { release(); return; }
                const nextRoot = P.findHud($.GetContextPanel());
                root = nextRoot;
                if (P.isAlive(root)) {
                    const inFight = QOL.core.hud.isCombatSignalActive(root);
                    presentation.apply(root, noStyles, inFight ? inCombat : inactive);
                }
            }

            return {
                onEnable() {
                    running = true;
                    ctx.events.on("engine:combat_changed", onCombatChanged);
                    ctx.events.on("engine:game_state_changed", refresh);
                    refresh();
                },
                onSettingsChanged: refresh,
                onDisable() {
                    running = enabled = false;
                    ctx.events.off("engine:combat_changed", onCombatChanged);
                    ctx.events.off("engine:game_state_changed", refresh);
                    release();
                }
            };
        }
    });
})();
