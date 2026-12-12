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
        let panel = null;

        function release() {
            styles.release();
            accent.release();
            panel = null;
            resolver.reset();
        }

        function update(root, cfg, enabled, fromPoll = false) {
            // Static modes may not tick again after a settings or engine event.
            const refreshSource = !fromPoll;
            const current = resolver.resolve(root, refreshSource);
            if (current !== panel) {
                if (panel) styles.release(panel);
                accent.release();
                panel = current;
            }
            if (!P.isAlive(panel)) return false;
            const classActive = root && root.BHasClass("minimalist_healthbar_active");
            const model = H.buildPlayerHealthbarStyleState(cfg, enabled, classActive, root);
            styles.apply(panel, model, true, null, refreshSource);
            accent.update(root, cfg, panel);
            return true;
        }

        return { update, release, isActive: () => styles.isActive() || accent.isActive() };
    });
})();
