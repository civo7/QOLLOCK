// OWNS: Accent wash on the current health frame and health-number backers (cached).
(() => {
    "use strict";
    const H = QOL.healthbar;
    const P = QOL.core.panel;
    const readIndex = cfg => P.normalizePaletteIndex(cfg && cfg.PLAYER_HEALTHBAR_ACCENT_COLOR);

    H.registerVariant("accent", function(ctx) {
        let source = null, signature = null, pending = null, generation = 0;
        let colorValue, colorStyles = null;
        const owner = P.createNativeStyleOwner();
        const featureId = ctx && ctx.id || "ql_healthbar";

        function cancel() {
            generation++;
            if (pending) pending.stop();
            pending = null;
        }

        function release() {
            cancel();
            owner.clear();
            source = null;
            signature = null;
        }

        function attached(panel, parent) {
            return P.isAlive(panel) && panel.GetParent() === parent;
        }

        function discover(health, force) {
            const now = QOL.utils.PerfNowMs();
            // Recheck the full paths periodically for promoted siblings and moved ancestors.
            if (!force && source && source.health === health && now < source.refreshAt &&
                (source.canvas === health || attached(source.canvas, health)) &&
                (!source.frame || attached(source.frame, source.border)) &&
                (!source.backer || attached(source.backer, source.group))) return;

            const canvas = H.getPlayerScalePanel(health) || health;
            const content = P.findChild(canvas, "HealthBarContent");
            const bars = P.findChild(content, "hud_health_bars");
            const border = P.findChildByClass(P.findChildByClass(bars, "health_bar_line"), "health_bar_border");
            const numbers = P.findChild(canvas, "HealthRegenAndTotal") || P.findChild(content, "HealthRegenAndTotal");
            const group = P.findChildByClass(numbers, "healthContainer");
            const candidate = P.findChild(border, "health_bar_frame");
            const frame = P.isAlive(candidate) ? candidate : null;
            const backer = P.findChildByClass(group, "healthBacker");
            if (source?.frame !== frame || source?.backer !== backer) {
                owner.retain([frame, backer].filter(Boolean));
                signature = null;
            }
            const refreshAt = now + (frame && backer ? 1000 : 400);
            source = { health, canvas, border, frame, group, backer, refreshAt };
        }

        function apply() {
            const frameOk = !source.frame || owner.apply(source.frame, colorStyles);
            const backerOk = !source.backer || owner.apply(source.backer, colorStyles);
            const complete = frameOk && backerOk;
            signature = complete ? colorStyles.washColor : null;
            return !!(complete && source.frame && source.backer);
        }

        function update(root, cfg, health, refreshSource = true, refreshPanel = null) {
            const value = cfg && cfg.PLAYER_HEALTHBAR_ACCENT_COLOR;
            if (!colorStyles || value !== colorValue) {
                colorValue = value;
                const color = P.resolvePaletteColor(value);
                colorStyles = color ? { washColor: color } : {};
            }
            const color = colorStyles.washColor;
            if (!color || !P.isAlive(health)) {
                if (source) release();
                return !color;
            }
            discover(health, refreshSource);
            if (!source.frame && !source.backer) {
                if (pending) cancel();
                return false;
            }
            if (signature === color) return apply();

            cancel();
            signature = null;
            const token = generation;
            const followsContext = root === $.GetContextPanel();
            pending = QOL.core.Scheduler.scheduleOnce(() => {
                if (token !== generation) return;
                pending = null;
                // The native owner can change even within this short delay.
                const currentRoot = followsContext ? $.GetContextPanel() : root;
                const current = refreshPanel ? refreshPanel(currentRoot, cfg) : health;
                if (!P.isAlive(current) || (!refreshPanel && currentRoot !== root)) {
                    release();
                    return;
                }
                discover(current, true);
                apply();
            }, 0.01, featureId);
            // Static modes use the dispatcher's mount retry until both targets are painted.
            return false;
        }

        return { update, release, isActive: () => !!(source?.frame || source?.backer || pending) };
    });

    H.accent.readIndex = readIndex;
    QOL.resolvePlayerHealthbarAccentColorIndex = readIndex;
    QOL.applyPlayerHealthbarAccentColor = (...args) => H.accent.update(...args);
})();
