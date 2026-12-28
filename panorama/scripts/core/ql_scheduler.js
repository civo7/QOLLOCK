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
    const activePolls = new Set();
    const activeOnes = new Set();

    // Live clients pay a fixed V8-entry + Panorama dirty-check cost on every frame
    // that runs JS. Quantize poll and >=40ms one-shot due times onto a shared 50ms
    // grid driven by one master $.Schedule timer so independent tasks coalesce onto
    // fewer frames while spreading slow loops across existing grid slots.
    const GRID_MS = 50;
    const COALESCE_WINDOW_MS = 8;
    const SLOW_STAGGER_SLOTS = 4;
    const ONCE_COALESCE_MIN_SEC = 0.04;

    let masterHandle = null;
    let masterDueMs = Infinity;
    let masterRunning = false;

    const hashPhaseSlot = (featureId) => {
        if (typeof featureId !== "string" || !featureId) return 0;
        let h = 2166136261;
        for (let i = 0; i < featureId.length; i++) {
            h ^= featureId.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return (h >>> 0) % SLOW_STAGGER_SLOTS;
    };

    const choosePhaseSlot = (featureId, rateMs) => {
        const base = hashPhaseSlot(featureId);
        if (rateMs < GRID_MS * 2) return base;
        // In the USER_FULL replay both 5 Hz scans landed together on every tick.
        // Separate their parity so they stay apart on the 100 ms fallback grid too.
        const separateFrom = featureId === "ql_crosshair_stats" ? "ql_recent_purchases"
            : featureId === "ql_recent_purchases" ? "ql_crosshair_stats" : null;
        let avoidParity = -1;
        const counts = [0, 0, 0, 0];
        const parity = [0, 0];
        for (const entry of activePolls) {
            if (entry.stopped || entry.rateMs < GRID_MS * 2) continue;
            const s = entry.phaseSlot % SLOW_STAGGER_SLOTS;
            if (separateFrom && entry.featureId === separateFrom) avoidParity = s & 1;
            counts[s]++;
            parity[s & 1]++;
        }
        let best = base;
        let bestScore = Infinity;
        for (let i = 0; i < SLOW_STAGGER_SLOTS; i++) {
            const candidate = (base + i) % SLOW_STAGGER_SLOTS;
            if ((candidate & 1) === avoidParity) continue;
            // Balance both the 4-slot 50ms grid and the 2-slot 100ms fallback grid.
            const score = counts[candidate] * 4 + parity[candidate & 1];
            if (score < bestScore) {
                bestScore = score;
                best = candidate;
            }
        }
        return best;
    };

    const hasFastPoll = () => {
        for (const entry of activePolls) {
            if (!entry.stopped && entry.rateMs <= GRID_MS * 2) return true;
        }
        return false;
    };

    const computeNextDueMs = (now, rateMs, phaseSlot, isInitial) => {
        if (simulatedClock) return now + rateMs;
        if (rateMs < GRID_MS) return now + rateMs;
        const target = now + rateMs;
        if (rateMs >= GRID_MS * 2) {
            const fast = hasFastPoll();
            const stepMs = fast ? GRID_MS : GRID_MS * 2;
            const maxSlots = fast ? SLOW_STAGGER_SLOTS : 2;
            const slots = Math.max(1, Math.min(maxSlots, Math.floor(rateMs / stepMs)));
            const period = stepMs * slots;
            const offset = (phaseSlot % slots) * stepMs;
            const slotBase = Math.round((target - offset) / period) * period + offset;
            const minAhead = isInitial ? 16 : Math.min(stepMs, rateMs * 0.5);
            return slotBase <= now + minAhead ? slotBase + period : slotBase;
        }
        const snapped = Math.round(target / GRID_MS) * GRID_MS;
        return snapped <= now + 16 ? snapped + GRID_MS : snapped;
    };

    const computeOnceDueMs = (now, delayMs) => {
        const stepMs = hasFastPoll() ? GRID_MS : GRID_MS * 2;
        const snapped = Math.round((now + delayMs) / stepMs) * stepMs;
        return snapped <= now + 16 ? snapped + stepMs : snapped;
    };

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

    const cancelMaster = () => {
        if (masterHandle !== null) {
            try { $.CancelScheduled(masterHandle); } catch (_) {}
            masterHandle = null;
        }
        masterDueMs = Infinity;
    };

    const syncMasterSchedule = () => {
        if (masterRunning) return;
        if (activePolls.size === 0 && activeOnes.size === 0) {
            cancelMaster();
            return;
        }
        let earliest = Infinity;
        for (const entry of activePolls) {
            if (entry.nextDueMs < earliest) earliest = entry.nextDueMs;
        }
        for (const entry of activeOnes) {
            if (entry.nextDueMs < earliest) earliest = entry.nextDueMs;
        }
        if (!Number.isFinite(earliest)) {
            cancelMaster();
            return;
        }
        if (masterHandle !== null && earliest === masterDueMs) return;
        cancelMaster();
        const delayMs = Math.max(0, earliest - nowMs());
        masterDueMs = earliest;
        masterHandle = $.Schedule(delayMs / 1000, runMasterTick);
    };

    const runMasterTick = () => {
        masterHandle = null;
        masterDueMs = Infinity;
        if (activePolls.size === 0 && activeOnes.size === 0) return;

        const now = nowMs();
        const windowMs = simulatedClock ? 0.001 : COALESCE_WINDOW_MS;
        const duePolls = [];
        for (const entry of activePolls) {
            if (!entry.stopped && entry.nextDueMs <= now + windowMs) {
                duePolls.push(entry);
            }
        }
        const dueOnes = [];
        for (const entry of activeOnes) {
            if (!entry.cancelled && entry.nextDueMs <= now + windowMs) {
                dueOnes.push(entry);
            }
        }

        masterRunning = true;
        try {
            for (let i = 0; i < duePolls.length; i++) {
                const entry = duePolls[i];
                if (entry.stopped) continue;
                if (entry.owner && !QOL_UTILS.IsPanelValid(entry.owner)) {
                    entry.loop.stop();
                    continue;
                }
                const perfActive = !!getState()?.perfEnabled;
                const t0 = perfActive ? nowMs() : 0;
                try {
                    entry.callback();
                    if (entry.hadError && entry.featureId && EventBus) {
                        entry.hadError = false;
                        EventBus.emit("scheduler:tick_ok", { featureId: entry.featureId });
                    }
                } catch (e) {
                    entry.hadError = true;
                    if (entry.featureId && EventBus) {
                        EventBus.emit("scheduler:error", { featureId: entry.featureId, error: e?.message || String(e) });
                    }
                }
                if (perfActive && entry.featureId) recordPerf(entry.featureId, nowMs() - t0);
                if (!entry.stopped) {
                    entry.nextDueMs = computeNextDueMs(now, entry.rateMs, entry.phaseSlot, false);
                }
            }
            for (let i = 0; i < dueOnes.length; i++) {
                const entry = dueOnes[i];
                if (entry.cancelled) continue;
                entry.cancelled = true;
                activeOnes.delete(entry);
                unregisterTask(entry.featureId, entry.task);
                if (entry.owner && !QOL_UTILS.IsPanelValid(entry.owner)) continue;
                try {
                    entry.callback();
                } catch (e) {
                    if (entry.featureId && EventBus) {
                        EventBus.emit("scheduler:error", { featureId: entry.featureId, error: e?.message || String(e) });
                    }
                }
            }
        } finally {
            masterRunning = false;
        }
        syncMasterSchedule();
    };

    const createPollLoop = (callback, rateSec, featureId) => {
        if (typeof callback !== "function") return { stop: () => {}, reschedule: () => {} };

        const rateMs = (typeof rateSec === "number" && rateSec > 0 ? rateSec : 0.2) * 1000;
        const owner = typeof $.GetContextPanel === "function" ? $.GetContextPanel() : null;
        const phaseSlot = choosePhaseSlot(featureId, rateMs);

        const entry = {
            callback,
            rateMs,
            featureId,
            owner,
            phaseSlot,
            stopped: false,
            hadError: false,
            nextDueMs: computeNextDueMs(nowMs(), rateMs, phaseSlot, true),
            loop: null
        };

        const loop = {
            kind: "poll",
            stop() {
                if (entry.stopped) return;
                entry.stopped = true;
                activePolls.delete(entry);
                unregisterTask(featureId, loop);
                if (entry.nextDueMs === masterDueMs) syncMasterSchedule();
            },
            reschedule(newRateSec) {
                // Only tick queues its successor, even when the callback changes the rate.
                if (!entry.stopped && Number.isFinite(newRateSec) && newRateSec > 0) {
                    entry.rateMs = newRateSec * 1000;
                }
            }
        };
        entry.loop = loop;

        registerTask(featureId, loop);
        activePolls.add(entry);
        syncMasterSchedule();
        return loop;
    };

    const scheduleOnce = (callback, delaySec, featureId) => {
        if (typeof callback !== "function") return { stop: () => {} };
        const delay = (typeof delaySec === "number" && delaySec >= 0) ? delaySec : 0;
        const owner = typeof $.GetContextPanel === "function" ? $.GetContextPanel() : null;

        if (!simulatedClock && delay >= ONCE_COALESCE_MIN_SEC && (activePolls.size > 0 || activeOnes.size > 0)) {
            const entry = {
                callback,
                featureId,
                owner,
                cancelled: false,
                nextDueMs: computeOnceDueMs(nowMs(), delay * 1000),
                task: null
            };
            const task = {
                kind: "once",
                stop() {
                    if (entry.cancelled) return;
                    entry.cancelled = true;
                    activeOnes.delete(entry);
                    unregisterTask(featureId, task);
                    if (entry.nextDueMs === masterDueMs) syncMasterSchedule();
                }
            };
            entry.task = task;
            registerTask(featureId, task);
            activeOnes.add(entry);
            syncMasterSchedule();
            return task;
        }

        let cancelled = false;
        let handle = null;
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
