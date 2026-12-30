"use strict";

// Better Build Browser 2.0.0 by paul lock, adapted for QOLLOCK.
(() => {
    const feature = QOL.features.betterBuilds;
    const HEIGHTS = [720, 768, 900, 1050, 1080, 1200, 1440, 1600, 1664, 2160];
    const BuildGemRes = (function () {
        const CLASSES = HEIGHTS.map(h => "GemRes" + h);
        function bucket(scale) {
            const h = 1080 * scale;
            for (let i = 0; i < HEIGHTS.length; i++) if (Math.abs(h / HEIGHTS[i] - 1) <= 0.015) return HEIGHTS[i];
            return 0;
        }
        function tag(panel, from) {
            try {
                let sc = Number(panel.actualuiscale_y);
                if (!(sc > 0) && from) sc = Number(from.actualuiscale_y);
                if (!(sc > 0)) return "";
                const b = bucket(sc);
                const cls = b ? "GemRes" + b : "";
                if (panel.gemRes === cls) return cls;
                for (let i = 0; i < CLASSES.length; i++) panel.SetHasClass(CLASSES[i], CLASSES[i] === cls);
                panel.gemRes = cls;
                return cls;
            } catch (e) {
                return "";
            }
        }
        const DESIGN = 1664 / 1080;
        function snapPad(v, scale) {
            const b = bucket(scale);
            if (!b || b === 1664 || !v) return v;
            const bs = b / 1080;
            const d = v * DESIGN;
            const f = Math.floor(d);
            const D = Math.abs(d - f - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(d);
            const T = Math.round((D * bs) / DESIGN);
            if (T === 0) return 0;
            const u = T / bs;
            if (Math.abs(u - Math.round(u)) < 1e-6) return Math.round(u);
            return Math.round(((T - 0.001) / bs) * 10000) / 10000;
        }
        return { tag, bucket, snapPad, HEIGHTS };
    })();

    const BuildGemCheck = (function () {
        const tuned = BuildGemRes.bucket;
        function nearHeight(sc) {
            const h = 1080 * sc;
            let best = HEIGHTS[0];
            HEIGHTS.forEach(r => {
                if (Math.abs(r - h) < Math.abs(best - h)) best = r;
            });
            return best;
        }
        const MARK = {
            720: [5, 3],
            768: [5, 3],
            900: [6, 4],
            1050: [7, 4],
            1080: [7, 4],
            1200: [8, 5],
            1440: [9, 6],
            1600: [10, 7],
            1664: [11, 7],
            2160: [14, 9]
        };
        const BASE = { 720: 9, 768: 9, 900: 11, 1050: 13, 1080: 13, 1200: 14, 1440: 18, 1600: 20, 1664: 21, 2160: 27 };
        const INK_END = { 720: 14, 768: 15, 900: 17, 1050: 20, 1080: 19, 1200: 22, 1440: 27, 1600: 30, 1664: 30, 2160: 40 };
        function iconUrl(sc) {
            return "s2r://panorama/images/qollock/better_builds/refresh_btn_h" + nearHeight(sc) + ".vsvg";
        }
        function baseRow(sc) {
            const t = tuned(sc);
            const h = nearHeight(sc);
            return t ? BASE[t] : Math.round((BASE[h] * sc * 1080) / h);
        }
        function insets(sc, is1080) {
            const inset = Math.round(6.4904 * sc);
            const extra =
                sc <= 4 / 3
                    ? 1.5 - 0.75 * sc
                    : sc <= 1.5407
                      ? (0.5 * (1.5407 - sc)) / (1.5407 - 4 / 3)
                      : -Math.min(1, (sc - 1.5407) / (2 - 1.5407));
            const one = Math.max(1, Math.round(0.65 * sc));
            const was = inset + extra + one;
            let pad = was;
            if (Math.abs(pad - Math.round(pad)) >= 0.05) pad = Math.round(pad);
            const h = nearHeight(sc);
            const mark = MARK[h];
            const n = mark[0];
            const padR = Math.round((is1080 ? 17.82 : 18.82) * sc) - 2 * one - (pad - was);
            const inkEnd = tuned(sc) ? INK_END[h] : padR + 3.4;
            return { left: pad, right: padR + Math.round(mark[1] + n + inset + one - inkEnd), inset, one, n };
        }
        function place(frame, text, icon, sc, H, is1080) {
            const c = Math.round(2.6 * sc);
            frame.style.height = ((H - 2 * c - 0.3) / sc).toFixed(4) + "px";
            frame.style.marginTop = (c / sc).toFixed(4) + "px";
            const ins = insets(sc, is1080);
            const n = ins.n;
            text.style.paddingLeft = (ins.left / sc).toFixed(4) + "px";
            text.style.paddingRight = (ins.right / sc).toFixed(4) + "px";
            icon.style.width = ((n - 0.01) / sc).toFixed(4) + "px";
            icon.style.height = ((n - 0.01) / sc).toFixed(4) + "px";
            icon.style.marginTop = ((baseRow(sc) - n + 1) / sc).toFixed(4) + "px";
            icon.style.marginRight = ((ins.inset + ins.one) / sc).toFixed(4) + "px";
        }
        function room(sc, is1080) {
            const ins = insets(sc, is1080);
            return { start: 1 + ins.left / sc, end: 1 + ins.right / sc };
        }
        return { HEIGHTS, MARK, BASE, INK_END, tuned, nearHeight, iconUrl, baseRow, insets, place, room };
    })();

    Object.assign(feature, { BuildGemRes, BuildGemCheck });
})();
