// OWNS: Budhud percentage label, mirroring the native current-health color (cached).
(() => {
    "use strict";
    const H = QOL.healthbar;
    const P = QOL.core.panel;
    const U = QOL.utils;

    H.registerVariant("budhud", function() {
        const resolver = QOL.panelCache.createIdResolver("health_and_abilities_container", {
            ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }, "gameplay_hud"]
        });
        let activeRoot = null, group = null, current = null, total = null, percent = null;
        let created = false, nextUpdateMs = 0, nextRefreshMs = 0;
        let textSignature = null, styleSignature = null;
        let lastCurRaw = undefined, lastTotRaw = undefined, lastHealthVal = null;
        let lastColorEnabled = null, lastColorVal = undefined;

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
            lastCurRaw = lastTotRaw = undefined; lastHealthVal = null;
            lastColorEnabled = null; lastColorVal = undefined;
        }

        function release() {
            releaseLabels();
            activeRoot = null;
            nextUpdateMs = nextRefreshMs = 0;
            resolver.reset();
        }

        function resolve(root, now) {
            if (now < nextRefreshMs && P.isAlive(group) && P.isAlive(current) && P.isAlive(total) && P.isAlive(percent)) {
                return true;
            }
            // A retired health container and its labels can all stay alive.
            const health = resolver.resolve(root, true);
            const owner = H.getPlayerScalePanel(health) || P.findChild(health, "HealthBarContent");
            const numbers = P.findChild(owner, "HealthRegenAndTotal");
            const nextGroup = P.findChildByClass(numbers, "healthContainer");
            const nextCurrent = P.findChildByClass(nextGroup, "currentHealthLabel");
            const nextTotal = P.findChildByClass(nextGroup, "totalHealthLabel");
            if (!nextCurrent || !nextTotal) {
                releaseLabels();
                return false;
            }
            if (group !== nextGroup || current !== nextCurrent || total !== nextTotal ||
                percent !== P.findChild(nextGroup, "HealthPercentLabel")) {
                releaseLabels();
                group = nextGroup; current = nextCurrent; total = nextTotal;
            }
            if (!P.isAlive(percent)) {
                percent = P.findChild(group, "HealthPercentLabel");
                created = !P.isAlive(percent);
                if (created) percent = P.create("Label", group, "HealthPercentLabel");
                textSignature = styleSignature = null;
                if (P.isAlive(percent)) percent.hittest = false;
            }
            nextRefreshMs = now + 1000;
            return P.isAlive(percent);
        }

        function readHealth() {
            const curRaw = current.text, totRaw = total.text;
            if (curRaw === lastCurRaw && totRaw === lastTotRaw) return lastHealthVal;
            lastCurRaw = curRaw;
            lastTotRaw = totRaw;
            const parse = text => {
                const digits = String(text || "").replace(/[^0-9]/g, "");
                return digits ? Number(digits) : NaN;
            };
            const hp = parse(curRaw), max = parse(totRaw);
            lastHealthVal = Number.isFinite(hp) && Number.isFinite(max) && max > 0 ? Math.max(0, hp / max * 100) : null;
            return lastHealthVal;
        }

        function update(root, cfg, type, nowMs) {
            if (Number(type) !== 4 || !P.isAlive(root)) { release(); return; }
            if (root !== activeRoot) { release(); activeRoot = root; }
            const now = Number(nowMs) || 0;
            if (now < nextUpdateMs) return;
            if (!resolve(root, now)) { nextUpdateMs = now + 400; return; }
            const value = readHealth();
            if (value === null) { nextUpdateMs = now + 200; return; }
            const text = Math.floor(value) + "%";
            if (textSignature !== text) { percent.text = text; textSignature = text; }
            const colorEnabled = QOL.isColorWarningEnabled(cfg);
            const nextColor = colorEnabled ? (current.style.color || U.ToRgbString(U.COLORED_HEALTHBAR_COLOR_WHITE)) : null;
            if (styleSignature === null || lastColorEnabled !== colorEnabled || lastColorVal !== nextColor) {
                const styles = { visibility: "visible" };
                if (colorEnabled) {
                    styles.color = nextColor;
                } else {
                    P.clearStyleProperty(percent, "color");
                }
                styleSignature = P.syncStyles(percent, styles, styleSignature).sig;
                if (styleSignature !== null) {
                    lastColorEnabled = colorEnabled;
                    lastColorVal = nextColor;
                }
            }
            nextUpdateMs = now + 100;
        }

        return { update, release, isActive: () => activeRoot !== null };
    });
})();
