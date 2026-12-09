// =============================================================================
// QOLLOCK — core/ql_scheduler.js
// =============================================================================
// OWNS: Lightweight self-cancelling $.Schedule wrappers (createPollLoop,
//       scheduleOnce, cancelAllForFeature, cancelAll) with phase jitter.
// =============================================================================

(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL) ?
        globalThis.QOL :
        (typeof QOL !== "undefined" ? QOL : null);
    if (!Q?.core) {
        $.Msg("[QOLLock] core/ql_scheduler: QOL.core not found — aborting.");
        return;
    }

    const EventBus = Q.core.EventBus || null;
    const nowMs = QOL_UTILS.PerfNowMs;
    const simulatedClock = typeof __hostNowMs !== "undefined";
    const loops = new Map();

    const jitterDelay = rate => simulatedClock ? rate : rate * (0.90 + Math.random() * 0.20);
    const initialJitter = rate => simulatedClock ? rate : rate * (0.15 + Math.random() * 0.85);

    const getState = () => Q.state || (typeof State !== "undefined" ? State : globalThis.State) || null;

    const recordPerf = (featureId, elapsedMs) => {
        const state = getState();
        if (!state?.perfEnabled || !state.perfStats) return;
        const key = `mf.${featureId}`;
        let entry = state.perfStats[key];
        if (!entry) {
            entry = { count: 0, total: 0, max: 0, slow: 0 };
            state.perfStats[key] = entry;
        }
        entry.count += 1;
        entry.total += elapsedMs;
        if (elapsedMs > entry.max) entry.max = elapsedMs;
        if (elapsedMs >= 8) entry.slow += 1;
    };

    const registerTask = (featureId, task) => {
        if (typeof featureId !== "string" || !featureId) return;
        let list = loops.get(featureId);
        if (!list) {
            list = [];
            loops.set(featureId, list);
        }
        list.push(task);
    };

    const unregisterTask = (featureId, task) => {
        if (typeof featureId !== "string" || !featureId) return;
        const list = loops.get(featureId);
        if (!list) return;
        const idx = list.indexOf(task);
        if (idx >= 0) list.splice(idx, 1);
        if (list.length === 0) loops.delete(featureId);
    };

    const createPollLoop = (callback, rateSec, featureId) => {
        if (typeof callback !== "function") return { stop: () => {}, reschedule: () => {} };

        let stopped = false;
        let rate = (typeof rateSec === "number" && rateSec > 0) ? rateSec : 0.2;
        let handle = null;
        let hadError = false;
        const owner = typeof $.GetContextPanel === "function" ? $.GetContextPanel() : null;

        const loop = {
            kind: "poll",
            stop() {
                if (stopped) return;
                stopped = true;
                if (handle !== null) {
                    try { $.CancelScheduled(handle); } catch (_) {}
                    handle = null;
                }
                unregisterTask(featureId, loop);
            },
            reschedule(newRateSec) {
                if (stopped || typeof newRateSec !== "number" || newRateSec <= 0) return;
                if (Math.abs(newRateSec - rate) < 1e-6) return;
                rate = newRateSec;
                if (handle !== null) {
                    try { $.CancelScheduled(handle); } catch (_) {}
                }
                handle = $.Schedule(jitterDelay(rate), tick);
            }
        };

        const tick = () => {
            if (stopped) return;
            if (owner && !QOL_UTILS.IsPanelValid(owner)) {
                loop.stop();
                return;
            }
            const perfActive = !!getState()?.perfEnabled;
            const t0 = perfActive ? nowMs() : 0;
            try {
                callback();
                if (hadError && featureId && EventBus) {
                    hadError = false;
                    EventBus.emit("scheduler:tick_ok", { featureId });
                }
            } catch (e) {
                hadError = true;
                if (featureId && EventBus) {
                    EventBus.emit("scheduler:error", { featureId, error: e?.message || String(e) });
                }
            }
            if (perfActive && featureId) recordPerf(featureId, nowMs() - t0);
            if (!stopped) handle = $.Schedule(jitterDelay(rate), tick);
        };

        registerTask(featureId, loop);
        handle = $.Schedule(initialJitter(rate), tick);
        return loop;
    };

    const scheduleOnce = (callback, delaySec, featureId) => {
        if (typeof callback !== "function") return { stop: () => {} };
        let cancelled = false;
        let handle = null;
        const delay = (typeof delaySec === "number" && delaySec >= 0) ? delaySec : 0;
        const owner = typeof $.GetContextPanel === "function" ? $.GetContextPanel() : null;

        const task = {
            kind: "once",
            stop() {
                if (cancelled) return;
                cancelled = true;
                if (handle !== null) {
                    try { $.CancelScheduled(handle); } catch (_) {}
                    handle = null;
                }
                unregisterTask(featureId, task);
            }
        };

        registerTask(featureId, task);
        handle = $.Schedule(delay, () => {
            if (cancelled) return;
            cancelled = true;
            handle = null;
            unregisterTask(featureId, task);
            if (owner && !QOL_UTILS.IsPanelValid(owner)) return;
            try {
                callback();
            } catch (e) {
                if (featureId && EventBus) {
                    EventBus.emit("scheduler:error", { featureId, error: e?.message || String(e) });
                }
            }
        });
        return task;
    };

    const cancelAllForFeature = (featureId) => {
        const list = loops.get(featureId);
        if (!list) return;
        for (const task of list.slice()) task.stop();
        loops.delete(featureId);
    };

    const cancelAll = () => {
        for (const fid of [...loops.keys()]) cancelAllForFeature(fid);
    };

    const getActiveCount = () => {
        let total = 0;
        for (const list of loops.values()) total += list.length;
        return total;
    };

    Q.core.Scheduler = {
        createPollLoop,
        scheduleOnce,
        cancelAllForFeature,
        cancelAll,
        getActiveCount
    };
})();
