// OWNS: HUD combat-indicator classes and private recovery history.
// DOES NOT OWN: Native combat evidence, text status/timer, health values or geometry.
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
            let running = false, enabled = false, root = null, loop = null, lastCombatMs = null;
            function release() {
                presentation.clear(); root = null; lastCombatMs = null;
            }
            function update() {
                if (!running) return;
                const nextRoot = P.findHud($.GetContextPanel());
                if (root !== nextRoot) { release(); root = nextRoot; }
                if (!enabled || !P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud")) { release(); return; }
                const now = QOL.utils.PerfNowMs(), signal = QOL.core.hud.isCombatSignalActive(root);
                if (signal) lastCombatMs = now;
                const active = signal || (lastCombatMs !== null && now - lastCombatMs <= 3000);
                // The native health styles already select regen elements under
                // this HUD class, including healthbars that mount mid-recovery.
                presentation.apply(root, noStyles, active ? inCombat : inactive);
            }
            function refresh() { enabled = QOL.utils.IsCfgEnabled(ctx.config.view(), "ENABLE_COMBAT_INDICATOR"); update(); }
            return {
                onEnable() { running = true; refresh(); loop = QOL.core.Scheduler.createPollLoop(update, 0.25, ctx.id); },
                onSettingsChanged: refresh,
                onDisable() { running = enabled = false; if (loop) loop.stop(); loop = null; release(); }
            };
        }
    });
})();
