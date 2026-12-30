"use strict";

// Better Build Browser 2.0.0 by paul lock, adapted for QOLLOCK.
(() => {
    const feature = QOL.features.betterBuilds;
    const { BuildGemI18n } = feature;
    const STEPS = {
        on: [
            { id: "challenge", ms: 300 },
            { id: "copy", ms: 1800 },
            { id: "publish", ms: 2100 },
            { id: "publicid", ms: 8600 },
            { id: "verify", ms: 1300 },
            { id: "key", ms: 4000 },
            { id: "heroes", perHeroMs: 570 }
        ],
        off: [
            { id: "delete", ms: 2100 },
            { id: "putback", ms: 1000 }
        ],
        scan: [{ id: "heroes", perHeroMs: 570 }],
        clean: [{ id: "delete", ms: 3300 }],
        privOn: [
            { id: "key", ms: 900 },
            { id: "delete", ms: 2900 },
            { id: "putback", ms: 1000 },
            { id: "site", ms: 450 }
        ],
        privOff: [
            { id: "key", ms: 900 },
            { id: "delete", ms: 2900 },
            { id: "putback", ms: 1000 },
            { id: "site", ms: 450 }
        ]
    };
    const HEROES_GUESS = 44;
    const EASE_TO = 0.9;
    const EASE_RATE = 2;
    const LEFT_FLOOR_MS = 1000;
    const PACE_AFTER = 3;

    function heroes(of) {
        return of > 0 ? of : HEROES_GUESS;
    }
    function stepMs(s, of) {
        return s.id === "heroes" ? s.perHeroMs * heroes(of) : s.ms;
    }
    function steps(flow) {
        return STEPS[flow] || [];
    }
    function ease(elapsed, typical) {
        return typical > 0 ? EASE_TO * (1 - Math.exp((-EASE_RATE * Math.max(0, elapsed)) / typical)) : 0;
    }

    function estimateMs(flow, of) {
        const list = steps(flow);
        let total = 0;
        for (let i = 0; i < list.length; i++) total += stepMs(list[i], of);
        return total;
    }

    function at(p, now) {
        const list = steps(p.flow);
        const total = estimateMs(p.flow, p.of);
        if (!list.length || !(total > 0)) return { bar: 0, leftMs: LEFT_FLOOR_MS };
        const waitMs = Math.max(0, Number(p.waitMs) || 0);
        if (p.wait) {
            const since = p.wait.still === true ? 0 : Math.max(0, now - (p.wait.at || now));
            const leftWait = Math.max(LEFT_FLOOR_MS, (Number(p.wait.leftMs) || 0) - since);
            const whole = Math.max(waitMs, leftWait);
            return { bar: (whole - leftWait) / (whole + total), leftMs: leftWait + total };
        }
        const i = Math.max(0, Math.min(list.length - 1, Math.floor(p.step) || 0));
        const s = list[i];
        let doneMs = 0;
        let laterMs = 0;
        let j;
        for (j = 0; j < i; j++) doneMs += stepMs(list[j], p.of);
        for (j = i + 1; j < list.length; j++) laterMs += stepMs(list[j], p.of);
        const share = stepMs(s, p.of) / total;
        let inStep;
        let leftHere;
        if (s.id === "heroes") {
            const of = heroes(p.of);
            const done = Math.max(0, Math.min(of, Math.floor(p.done) || 0));
            const heroElapsed = now - (p.heroAt || p.stepAt || now);
            const sofar = p.heroAt && p.stepAt ? p.heroAt - p.stepAt : 0;
            const pace = done >= PACE_AFTER && sofar > 0 ? sofar / done : s.perHeroMs;
            inStep = done >= of ? 1 : (done + ease(heroElapsed, pace)) / of;
            leftHere = (of - done) * pace - Math.max(0, heroElapsed);
        } else {
            const elapsed = now - (p.stepAt || now);
            inStep = ease(elapsed, s.ms);
            leftHere = s.ms - Math.max(0, elapsed);
        }
        const bar = Math.min(1, doneMs / total + share * Math.min(1, inStep));
        return {
            bar: waitMs > 0 ? (waitMs + bar * total) / (waitMs + total) : bar,
            leftMs: Math.max(LEFT_FLOOR_MS, laterMs + Math.max(0, leftHere))
        };
    }

    function friendly(ms) {
        const s = ms / 1000;
        if (s < 50) return BuildGemI18n.t("syncpop.time.seconds", { seconds: Math.max(5, Math.round(s / 5) * 5) });
        if (s < 90) return BuildGemI18n.t("syncpop.time.minutes", { minutes: 1 });
        const m = Math.round(s / 60);
        if (m < 10) return BuildGemI18n.t("syncpop.time.minutes", { minutes: m });
        if (m < 55) return BuildGemI18n.t("syncpop.time.minutes", { minutes: Math.round(m / 5) * 5 });
        if (m < 90) return BuildGemI18n.t("syncpop.time.hours", { hours: 1 });
        return BuildGemI18n.t("syncpop.time.hours", { hours: Math.round(m / 60) });
    }

    try {
        BuildGemI18n.bind($.GetContextPanel());
    } catch (e) {}

    feature.BuildGemSyncProgress = { STEPS, HEROES_GUESS, at, estimateMs, friendly };
})();
