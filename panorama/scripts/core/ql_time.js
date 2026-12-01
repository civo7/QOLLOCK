// OWNS: Native match-clock observation, second subscriptions and pure formatting.
// DOES NOT OWN: Gameplay timer history, configuration or native clock content.
// Native paths: hud.xml HudCore > TopBar; citadel_hud_top_bar.xml GameClock > GameTime.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel;
    let observation = null, observationLoop = null;
    let parsedText = null, parsedSeconds = null;
    const listeners = [];

    function formatSeconds(seconds) {
        const numeric = Number(seconds), total = Number.isFinite(numeric) ? Math.max(0, Math.floor(numeric)) : 0;
        const minutes = Math.floor(total / 60), remainder = total % 60;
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
    function scope(preferred) {
        if (P.isAlive(preferred) && (preferred.id === "TopBar" || preferred.paneltype === "CitadelHudTopBar")) return preferred;
        return P.findHud(preferred || $.GetContextPanel());
    }
    function readObservation(preferred) {
        const source = scope(preferred);
        const bar = source?.id === "TopBar" || source?.paneltype === "CitadelHudTopBar" ? source :
            P.findChild(P.findChildByClass(source, "HudCore"), "TopBar");
        const label = P.findChild(P.findChildByClass(bar, "GameClock"), "GameTime");
        let seconds = null;
        if (P.isAlive(label)) {
            try {
                const text = label.text;
                if (text !== parsedText) {
                    const value = parseClock(text);
                    parsedText = text; parsedSeconds = value;
                }
                seconds = parsedSeconds;
            } catch (_) {}
        }
        return { source, bar, label, seconds };
    }
    const readGameTime = preferred => readObservation(preferred).seconds ?? 0;

    function sampleGameSecond() {
        const next = readObservation();
        if (observation && next.seconds === observation.seconds && next.source === observation.source &&
            next.bar === observation.bar && next.label === observation.label) return;
        observation = next;
        for (const entry of listeners.slice()) {
            if (!listeners.includes(entry)) continue;
            try { entry.callback(next.seconds ?? 0); }
            catch (error) { $.Msg(`[QOLLock][WARN][GameTime] listener threw: ${error?.message || error}`); }
        }
    }
    function subscribeGameSecond(callback, priority = 0) {
        if (typeof callback !== "function") return () => {};
        const entry = { callback, priority: Number(priority) || 0 };
        listeners.push(entry); listeners.sort((a, b) => a.priority - b.priority);
        if (!observationLoop) observationLoop = Q.core.Scheduler.createPollLoop(sampleGameSecond, 0.1, "ql_game_time");
        return () => {
            const index = listeners.indexOf(entry);
            if (index >= 0) listeners.splice(index, 1);
            if (!listeners.length) {
                if (observationLoop) observationLoop.stop();
                observationLoop = observation = null;
            }
        };
    }
    function readObservedGameTimeSample(preferred) {
        const current = scope(preferred);
        return observation && (current === observation.source || current === observation.bar) ? observation.seconds : readObservation(current).seconds;
    }
    const readObservedGameTime = preferred => readObservedGameTimeSample(preferred) ?? 0;
    Q.core.time = { formatSeconds, parseClockSeconds, readGameTime, readObservedGameTime, readObservedGameTimeSample, subscribeGameSecond,
        getGameSecondsForUrn: readGameTime };
    Object.assign(Q, { getGameSecondsForUrn: readGameTime, parseClockSeconds, formatSeconds });
    $.Msg("[QOLLock] core/ql_time: attached to QOL.core.time");
})();
