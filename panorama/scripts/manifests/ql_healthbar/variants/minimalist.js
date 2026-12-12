// OWNS: Shared healthbar offsets, canvas scale and opacity in every variant (cached).
(() => {
    "use strict";
    const H = QOL.healthbar;
    const P = QOL.core.panel;

    H.registerVariant("minimalist", function(ctx) {
        const resolver = QOL.panelCache.createIdResolver("health_and_abilities_container", {
            retryMs: 400,
            validateOwnerPath: true,
            // A new first sibling can take precedence without breaking the old path.
            refreshMs: 1000,
            ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "gameplay_hud"]
        });
        const styles = H.createPlayerStyle();
        const accent = ctx && ctx.accent || H.accent;
        H.bindPlayerStyle(styles);
        let panel = null, minimalistEnabled = false;

        function release() {
            styles.release();
            accent.release();
            panel = null;
            minimalistEnabled = false;
            resolver.reset();
        }

        // Delayed accents reuse this binding without running another accent update.
        function applyShared(root, cfg, refreshSource = true) {
            const current = resolver.resolve(root, refreshSource);
            if (panel && current !== panel) styles.release(panel);
            panel = current;
            if (!P.isAlive(panel)) return null;
            const classActive = root && root.BHasClass("minimalist_healthbar_active");
            const model = H.buildPlayerHealthbarStyleState(cfg, minimalistEnabled, classActive, root);
            styles.apply(panel, model, true, null, refreshSource);
            return panel;
        }

        function update(root, cfg, enabled, fromPoll = false) {
            // Static modes may not tick again after a settings or engine event.
            const refreshSource = !fromPoll;
            const previous = panel;
            minimalistEnabled = enabled;
            const current = applyShared(root, cfg, refreshSource);
            if (previous !== current) accent.release();
            if (!current) return false;
            return accent.update(root, cfg, current, refreshSource, applyShared);
        }

        return { update, release, isActive: () => styles.isActive() || accent.isActive() };
    });
})();
