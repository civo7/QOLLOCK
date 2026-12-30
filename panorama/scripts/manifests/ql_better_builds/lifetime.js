"use strict";

(() => {
    const { panel, Scheduler } = QOL.core;

    // Panorama has no UnregisterEventHandler. Keep one dispatcher on a reused
    // native panel and detach the session's callbacks when its owner retires.
    function listeners(target, event) {
        const events = target.qolBuildsEvents || (target.qolBuildsEvents = {});
        if (!events[event]) {
            const handlers = new Set();
            $.RegisterEventHandler(event, target, (...args) => {
                let handled;
                for (const callback of handlers) handled = callback(...args) || handled;
                return handled;
            });
            events[event] = handlers;
        }
        return events[event];
    }

    function createLifetime(current, owner) {
        const timers = new Set();
        const subscriptions = new Set();
        const listenersByTarget = new Map();
        const cleanups = [];
        const panels = new Set();
        let disposed = false;
        const live = () => !disposed && current();
        const guard = fn => (...args) => {
            if (live()) return fn(...args);
        };
        function schedule(delay, fn) {
            if (disposed) return null;
            const timer = Scheduler.scheduleOnce(() => {
                timers.delete(timer);
                if (live()) fn();
            }, delay, owner);
            timers.add(timer);
            return timer;
        }
        function cancel(timer) {
            if (timers.delete(timer)) timer.stop();
        }
        function listen(event, target, fn) {
            const handlers = listeners(target, event);
            const callback = guard(fn);
            handlers.add(callback);
            if (!listenersByTarget.has(target)) {
                if (listenersByTarget.size >= 128 && listenersByTarget.size % 32 === 0) {
                    for (const item of listenersByTarget.keys()) if (!panel.isAlive(item)) listenersByTarget.delete(item);
                }
                listenersByTarget.set(target, []);
            }
            listenersByTarget.get(target).push([handlers, callback]);
        }
        function subscribe(event, fn) {
            const handle = $.RegisterForUnhandledEvent(event, guard(fn));
            const token = { event, handle };
            subscriptions.add(token);
            return token;
        }
        function unsubscribe(event, token) {
            if (subscriptions.delete(token)) $.UnregisterForUnhandledEvent(event, token.handle);
        }
        function own(target) {
            if (panels.size >= 128 && panels.size % 32 === 0) {
                for (const item of panels) if (!panel.isAlive(item)) panels.delete(item);
            }
            panels.add(target);
            return target;
        }
        function dispose() {
            if (disposed) return;
            disposed = true;
            for (const timer of timers) cancel(timer);
            for (const token of subscriptions) unsubscribe(token.event, token);
            for (const entries of listenersByTarget.values()) {
                for (const [handlers, callback] of entries) handlers.delete(callback);
            }
            listenersByTarget.clear();
            for (const cleanup of cleanups.reverse()) {
                try { cleanup(); }
                catch (error) { $.Msg("[QOLLock][Better Builds] Cleanup failed: " + error); }
            }
            for (const target of panels) panel.delete(target);
            panels.clear();
            cleanups.length = 0;
        }
        return { live, guard, schedule, cancel, listen, subscribe, unsubscribe, own, dispose,
            onDispose: cleanup => cleanups.push(cleanup) };
    }

    QOL.features.betterBuilds.createLifetime = createLifetime;
})();
