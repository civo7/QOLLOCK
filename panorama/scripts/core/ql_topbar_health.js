// OWNS: Pure reads of a native top-bar player's health fill.
// DOES NOT OWN: Roster discovery, caching policy or any presentation of the values.
// Native paths: citadel_hud_top_bar_player.xml PlayerDetailsContainer > HeroContents.
(() => {
    "use strict";
    // ql_utils.js is loaded first; QOL.utils is attached later by the app.
    const Q = QOL, P = Q.core.panel, U = QOL_UTILS;

    // Native top-bar player XML and the November 27 Debugger show a full-size
    // masked panel. The native clip removes the missing health from the top.
    const healthClip = /^rect\(\s*(\d+(?:\.\d+)?)%\s*,\s*100(?:\.0+)?%\s*,\s*100(?:\.0+)?%\s*,\s*0(?:\.0+)?%?\s*\)$/i;

    const resolveFill = slot => {
        const hero = P.findChild(P.findChild(slot, "PlayerDetailsContainer"), "HeroContents");
        const inner = P.findChildByClass(hero, "HeroInnerContent");
        return P.findChild(P.findChild(P.findChild(inner, "HealthBar"), "HealthBar_Contents"), "HealthBar_Fill");
    };

    // Panorama C++ often leaves panel.style.clip empty and exposes it only on the style attribute.
    const readClipText = fill => {
        let clip = "";
        try { clip = String(fill.style.clip || ""); } catch (_) { /* stale native handle */ }
        if (!clip) {
            const attribute = U.SafeGetAttribute(fill, "style", "");
            clip = /clip\s*:\s*([^;]+)/i.exec(attribute)?.[1] || "";
        }
        return clip.replace(/;+$/, "").trim();
    };

    // Remaining health in percent, or NaN when the clip is not the native shape.
    const percentFromClip = clip => {
        const match = healthClip.exec(clip);
        return match && Number(match[1]) <= 100 ? 100 - Number(match[1]) : NaN;
    };

    Q.core.topbarHealth = Object.freeze({ resolveFill, readClipText, percentFromClip });
})();
