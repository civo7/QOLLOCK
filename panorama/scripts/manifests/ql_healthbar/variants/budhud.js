// OWNS: Budhud percentage label, mirroring the native current-health color (cached).
(() => {
    "use strict";
    const H = QOL.healthbar;
    const P = QOL.core.panel;
    const U = QOL.utils;

    H.registerVariant("budhud", function() {
        const resolver = QOL.panelCache.createIdResolver("health_and_abilities_container", {
            retryMs: 400,
            ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "gameplay_hud"]
        });
        let source = null, group = null, current = null, total = null, percent = null;
        let created = false, nextUpdateMs = 0;
        let textSignature = null, styleSignature = null;

        function releaseLabels() {
            if (P.isAlive(percent)) {
                if (created) {
                    percent.visible = false;
                    try { percent.id = ""; } catch (_) {}
                    P.delete(percent);
                } else {
                    P.clearStyleProperty(percent, "visibility");
                    P.clearStyleProperty(percent, "color");
                }
            }
            group = current = total = percent = null;
            created = false;
            textSignature = styleSignature = null;
        }

        function release() {
            releaseLabels();
            source = null; nextUpdateMs = 0;
            resolver.reset();
        }

        function resolve(root) {
            const health = resolver.resolve(root);
            if (!P.isAlive(health)) {
                if (source) releaseLabels();
                source = null;
                return false;
            }
            if (health === source && P.isAlive(group) && P.isAlive(current) && P.isAlive(total) && P.isAlive(percent)) {
                return true;
            }
            const canvas = P.findChild(health, "QOLHealthbarGeometry") || health;
            const content = P.findChild(canvas, "HealthBarContent");
            const numbers = P.findChild(canvas, "HealthRegenAndTotal") || P.findChild(content, "HealthRegenAndTotal") ||
                P.findTraverse(health, "HealthRegenAndTotal");
            const nextGroup = P.findChildByClass(numbers, "healthContainer") || U.FindFirstPanelByClass(numbers, "healthContainer");
            const nextCurrent = P.findChildByClass(nextGroup, "currentHealthLabel") || U.FindFirstPanelByClass(nextGroup || numbers, "currentHealthLabel");
            const nextTotal = P.findChildByClass(nextGroup, "totalHealthLabel") || U.FindFirstPanelByClass(nextGroup || numbers, "totalHealthLabel");
            if (source !== health || group !== nextGroup || current !== nextCurrent || total !== nextTotal) {
                releaseLabels();
                source = health; group = nextGroup; current = nextCurrent; total = nextTotal;
            }
            if (!P.isAlive(current) || !P.isAlive(total) || !P.isAlive(group)) return false;
            if (!P.isAlive(percent)) {
                percent = P.findChild(group, "HealthPercentLabel");
                created = !P.isAlive(percent);
                if (created) percent = P.create("Label", group, "HealthPercentLabel");
                textSignature = styleSignature = null;
                if (P.isAlive(percent)) percent.hittest = false;
            }
            return P.isAlive(percent);
        }

        function readHealth() {
            const parse = text => {
                const digits = String(text || "").replace(/[^0-9]/g, "");
                return digits ? Number(digits) : NaN;
            };
            const hp = parse(current.text), max = parse(total.text);
            return Number.isFinite(hp) && Number.isFinite(max) && max > 0 ? Math.max(0, hp / max * 100) : null;
        }

        function update(root, cfg, type, nowMs) {
            if (Number(type) !== 4 || !P.isAlive(root)) { release(); return; }
            const now = Number(nowMs) || 0;
            if (now < nextUpdateMs) return;
            if (!resolve(root)) { nextUpdateMs = now + 400; return; }
            const value = readHealth();
            if (value === null) { nextUpdateMs = now + 200; return; }
            const text = Math.floor(value) + "%";
            if (textSignature !== text) { percent.text = text; textSignature = text; }
            const styles = { visibility: "visible" };
            if (QOL.isColorWarningEnabled(cfg)) {
                styles.color = current.style.color || U.ToRgbString(U.COLORED_HEALTHBAR_COLOR_WHITE);
            } else {
                P.clearStyleProperty(percent, "color");
            }
            styleSignature = P.syncStyles(percent, styles, styleSignature).sig;
            nextUpdateMs = now + 100;
        }

        return { update, release, isActive: () => P.isAlive(percent) };
    });
})();
