// =============================================================================
// QOLLOCK — core/ql_time.js
// =============================================================================
// OWNS: Cached native match-clock observation, second subscriptions & formatting.
// =============================================================================

(() => {
    "use strict";

    const Q = QOL;
    const P = Q.core.panel;

    let binding = null;
    let parsedText = null;
    let parsedSeconds = null;
    let observation = null;
    let observationLoop = null;
    let dispatchGeneration = 0;
    const pendingBatches = [];
    const listeners = [];
    const simulatedClock = typeof __hostNowMs !== "undefined";

    function cancelPendingBatches() {
        dispatchGeneration++;
        while (pendingBatches.length) {
            const task = pendingBatches.pop();
            try { task.stop(); } catch (_) {}
        }
    }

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

    const isTopBar = panel => panel.id === "TopBar" || panel.paneltype === "CitadelHudTopBar";

    function resolveScope(preferred) {
        if (P.isAlive(preferred) && isTopBar(preferred)) return preferred;
        return P.findHud(preferred || $.GetContextPanel());
    }

    function stillOwned({ core, bar, clock, label }, source) {
        try {
            return P.isAlive(label) && label.GetParent() === clock && clock.GetParent() === bar &&
                (source === bar || (bar.GetParent() === core && core.GetParent() === source));
        } catch (_) { return false; }
    }

    function resolveClock(source) {
        if (!P.isAlive(source)) {
            binding = null;
            return null;
        }
        const now = Date.now();
        if (binding && (source === binding.source || source === binding.bar) && now < binding.checkAt) {
            if (!binding.label || stillOwned(binding, source)) return binding;
        }

        const fromBar = isTopBar(source);
        const core = fromBar ? null : P.findChildByClass(source, "HudCore");
        const bar = fromBar ? source : P.findChild(core, "TopBar");
        const clock = P.findChildByClass(bar, "GameClock");
        const found = P.findChild(clock, "GameTime");
        const label = P.isAlive(found) ? found : null;
        // A newly promoted sibling can leave the entire old path alive and attached.
        binding = { source, core, bar, clock, label, checkAt: now + (label ? 2000 : 500) };
        return binding;
    }

    function readSeconds(label) {
        if (!label) return null;
        try {
            const text = label.text;
            if (text !== parsedText) {
                parsedText = text;
                parsedSeconds = parseClock(text);
            }
            return parsedSeconds;
        } catch (_) { return null; }
    }

    function readGameTime(preferred) {
        const current = resolveClock(resolveScope(preferred));
        return readSeconds(current?.label) ?? 0;
    }

    function runEntries(entries, secondValue) {
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            if (!listeners.includes(entry)) continue;
            try { entry.callback(secondValue); } catch (_) {}
        }
    }

    function sampleGameSecond() {
        const source = resolveScope();
        const current = resolveClock(source);
        const bar = current?.bar;
        const label = current?.label;
        const seconds = readSeconds(label);
        if (observation && source === observation.source && bar === observation.bar &&
            label === observation.label && seconds === observation.seconds) return;
        observation = { source, bar, label, seconds };
        const value = seconds ?? 0;
        const snapshot = listeners.slice();
        if (simulatedClock || snapshot.length <= 2) {
            runEntries(snapshot, value);
            return;
        }
        // In live clients, stagger priority >= 1 subscribers across existing 50ms
        // scheduler slots so 6+ 1 Hz features do not spike a single frame.
        cancelPendingBatches();
        const gen = dispatchGeneration;
        const immediate = [];
        const deferred = [];
        for (let i = 0; i < snapshot.length; i++) {
            if (snapshot[i].priority <= 0) immediate.push(snapshot[i]);
            else deferred.push(snapshot[i]);
        }
        runEntries(immediate, value);
        if (deferred.length === 0) return;
        const mid = Math.ceil(deferred.length / 2);
        const batchA = deferred.slice(0, mid);
        const batchB = deferred.slice(mid);
        if (batchA.length) {
            pendingBatches.push(Q.core.Scheduler.scheduleOnce(() => {
                if (gen !== dispatchGeneration) return;
                runEntries(batchA, value);
            }, 0.05, "ql_game_time"));
        }
        if (batchB.length) {
            pendingBatches.push(Q.core.Scheduler.scheduleOnce(() => {
                if (gen !== dispatchGeneration) return;
                runEntries(batchB, value);
            }, 0.1, "ql_game_time"));
        }
    }

    function subscribeGameSecond(callback, priority = 0) {
        if (typeof callback !== "function") return () => {};
        const entry = { callback, priority: Number(priority) || 0 };
        listeners.push(entry);
        listeners.sort((a, b) => a.priority - b.priority);
        if (!observationLoop) {
            observationLoop = Q.core.Scheduler.createPollLoop(sampleGameSecond, simulatedClock ? 0.25 : 0.5, "ql_game_time");
        }
        return () => {
            const index = listeners.indexOf(entry);
            if (index >= 0) listeners.splice(index, 1);
            if (!listeners.length) {
                cancelPendingBatches();
                observationLoop?.stop();
                observationLoop = observation = null;
                binding = null;
                parsedText = parsedSeconds = null;
            }
        };
    }

    function readObservedGameTimeSample(preferred) {
        const current = resolveScope(preferred);
        return (observation && (current === observation.source || current === observation.bar)) ?
            observation.seconds :
            readSeconds(resolveClock(current)?.label);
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
