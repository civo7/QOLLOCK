// =============================================================================
// QOLLOCK — core/ql_time.js
// =============================================================================
// OWNS: Cached native match-clock observation, second subscriptions & formatting.
// =============================================================================

(() => {
    "use strict";

    const Q = QOL;
    const P = Q.core.panel;

    let cachedSource = null;
    let cachedBar = null;
    let cachedLabel = null;
    let nextLabelRetryMs = 0;
    let parsedText = null;
    let parsedSeconds = null;
    let observation = null;
    let observationLoop = null;
    const listeners = [];

    function formatSeconds(seconds) {
        const numeric = Number(seconds);
        const total = Number.isFinite(numeric) ? Math.max(0, Math.floor(numeric)) : 0;
        const minutes = Math.floor(total / 60);
        const remainder = total % 60;
        return `${minutes}:${remainder < 10 ? "0" : ""}${remainder}`;
    }

    function parseClock(text) {
        if (!text || typeof text !== "string") return null;
        const match = text.match(/(\d+):(\d{1,2})/);
        if (!match) return null;
        const minutes = parseInt(match[1], 10) || 0;
        let seconds = parseInt(match[2], 10) || 0;
        if (seconds > 59) seconds %= 60;
        return minutes * 60 + seconds;
    }

    const parseClockSeconds = text => parseClock(text) ?? 0;

    function resolveScope(preferred) {
        if (P.isAlive(preferred) && (preferred.id === "TopBar" || preferred.paneltype === "CitadelHudTopBar")) return preferred;
        return P.findHud(preferred || $.GetContextPanel());
    }

    function resolveClockLabel(source) {
        if (!P.isAlive(source)) {
            cachedSource = cachedBar = cachedLabel = null;
            nextLabelRetryMs = 0;
            return null;
        }
        if ((source === cachedSource || source === cachedBar) && P.isAlive(cachedLabel)) return cachedLabel;

        const now = Date.now();
        if (source === cachedSource && !cachedLabel && now < nextLabelRetryMs) return null;

        cachedSource = source;
        cachedBar = (source.id === "TopBar" || source.paneltype === "CitadelHudTopBar") ?
            source :
            P.findChild(P.findChildByClass(source, "HudCore"), "TopBar");
        const clock = P.findChildByClass(cachedBar, "GameClock");
        const label = P.findChild(clock, "GameTime");
        cachedLabel = P.isAlive(label) ? label : null;
        nextLabelRetryMs = cachedLabel ? 0 : now + 500;
        return cachedLabel;
    }

    function readObservation(preferred) {
        const source = resolveScope(preferred);
        const label = resolveClockLabel(source);
        let seconds = null;
        if (P.isAlive(label)) {
            try {
                const text = label.text;
                if (text !== parsedText) {
                    parsedText = text;
                    parsedSeconds = parseClock(text);
                }
                seconds = parsedSeconds;
            } catch (_) {}
        }
        return { source, bar: cachedBar, label, seconds };
    }

    const readGameTime = preferred => readObservation(preferred).seconds ?? 0;

    function sampleGameSecond() {
        const next = readObservation();
        if (observation && next.seconds === observation.seconds && next.label === observation.label) return;
        observation = next;
        for (const entry of listeners.slice()) {
            if (!listeners.includes(entry)) continue;
            try { entry.callback(next.seconds ?? 0); } catch (_) {}
        }
    }

    function subscribeGameSecond(callback, priority = 0) {
        if (typeof callback !== "function") return () => {};
        const entry = { callback, priority: Number(priority) || 0 };
        listeners.push(entry);
        listeners.sort((a, b) => a.priority - b.priority);
        if (!observationLoop) observationLoop = Q.core.Scheduler.createPollLoop(sampleGameSecond, 0.25, "ql_game_time");
        return () => {
            const index = listeners.indexOf(entry);
            if (index >= 0) listeners.splice(index, 1);
            if (!listeners.length) {
                observationLoop?.stop();
                observationLoop = observation = null;
            }
        };
    }

    function readObservedGameTimeSample(preferred) {
        const current = resolveScope(preferred);
        return (observation && (current === observation.source || current === observation.bar)) ?
            observation.seconds :
            readObservation(current).seconds;
    }

    const readObservedGameTime = preferred => readObservedGameTimeSample(preferred) ?? 0;

    Q.core.time = {
        formatSeconds,
        parseClockSeconds,
        readGameTime,
        readObservedGameTime,
        readObservedGameTimeSample,
        subscribeGameSecond,
        getGameSecondsForUrn: readGameTime
    };
    Object.assign(Q, { getGameSecondsForUrn: readGameTime, parseClockSeconds, formatSeconds });
})();
