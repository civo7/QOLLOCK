// OWNS: Escape-context friend search handlers, filter classes and event-driven retry loop.
// Native categories, entries, names and visibility remain game-owned.
(() => {
    "use strict";
    const Q = globalThis.QOL;
    const P = Q.core.panel;
    const context = $.GetContextPanel();
    const hiddenClass = "QOLFriendSearchHidden";
    const MAX_MOUNT_RETRIES = 10;
    const hidden = new Set();
    const retiredClearHosts = new Set();
    const userNameLabels = new WeakMap();
    let owner = null, root = null, pending = null, generation = 0, stopped = false;
    let mountRetries = 0, clearButtonShown = null;
    const eventHandles = [];

    function setClass(panel, name, value) {
        if (!P.isAlive(panel)) return true;
        P.setClass(panel, name, value);
        try { return panel.BHasClass(name) === value; } catch (_) { return false; }
    }
    function setClearButtonShown(clearHost, shown) {
        if (!P.isAlive(clearHost)) return true;
        if (clearButtonShown === shown && owner && owner.clearHost === clearHost) return true;
        const ok = setClass(clearHost, "showSearchClearButton", shown);
        if (ok && owner && owner.clearHost === clearHost) clearButtonShown = shown;
        return ok;
    }
    function releaseHidden(panel) {
        if (setClass(panel, hiddenClass, false)) hidden.delete(panel);
    }
    function cancelPending() {
        if (pending !== null) {
            try { $.CancelScheduled(pending); } catch (_) {}
            pending = null;
        }
    }
    function release() {
        if (owner) retiredClearHosts.add(owner.clearHost);
        owner = null;
        clearButtonShown = null;
        for (const panel of hidden) releaseHidden(panel);
        for (const panel of retiredClearHosts) {
            if (setClass(panel, "showSearchClearButton", false)) retiredClearHosts.delete(panel);
        }
    }
    function isOwnerAlive(record) {
        if (!record) return false;
        try {
            if (!P.isAlive(record.input) || !P.isAlive(record.clear) ||
                !P.isAlive(record.clearHost) || !P.isAlive(record.list) || !P.isAlive(record.categories)) return false;
            return record.input.GetParent() === record.clearHost &&
                record.clearHost.GetParent() === record.list &&
                record.clear.GetParent() === record.clearHost &&
                record.categories.GetParent() === record.list;
        } catch (_) { return false; }
    }
    function isEscapeMenuVisible() {
        try {
            if (!P.isAlive(context)) return false;
            if (context.BHasClass && (context.BHasClass("ShowEscapeMenu") || context.BHasClass("Visible"))) return true;
            if (root && P.isAlive(root) && root.BHasClass && root.BHasClass("ShowEscapeMenu")) return true;
            if (owner && P.isAlive(owner.list) && typeof owner.list.BIsVisible === "function") return owner.list.BIsVisible();
            return true;
        } catch (_) { return true; }
    }
    function readQuery(record) {
        try { return String(record?.input?.text || "").toLowerCase(); } catch (_) { return ""; }
    }
    function source() {
        if (stopped || !P.isAlive(context)) return null;
        const currentRoot = P.findRoot(context);
        if (!currentRoot || (root && currentRoot !== root)) return null;
        root = currentRoot;
        if (isOwnerAlive(owner)) return owner;
        // Prefer local lookup inside EscapeMenu before falling back to document root.
        const friendsList = P.findTraverse(context, "FriendsList");
        const input = (P.isAlive(friendsList) ? P.findTraverse(friendsList, "FriendSearchInput") : null) ||
            P.findTraverse(context, "FriendSearchInput") ||
            (root !== context ? P.findTraverse(root, "FriendSearchInput") : null);
        if (!P.isAlive(input)) return null;
        try {
            const clearHost = input.GetParent();
            const list = clearHost && clearHost.GetParent();
            if (!P.isAlive(list) || list.paneltype !== "CitadelFriendsList") return null;
            const clear = P.findChild(clearHost, "FriendSearchClear");
            const categories = P.findChild(list, "FriendsCategories");
            return clear && categories ? { input, clear, clearHost, list, categories } : null;
        } catch (_) { return null; }
    }
    function matches(a, b) {
        return !!a && !!b && a === b || (!!a && !!b && ["input", "clear", "clearHost", "list", "categories"].every(key => a[key] === b[key]));
    }
    function isCurrent(record, token) {
        return !stopped && token === generation && owner === record && matches(record, source());
    }
    function readEntryName(entry) {
        let label = userNameLabels.get(entry);
        if (!P.isAlive(label)) {
            label = P.findTraverse(entry, "UserName");
            if (P.isAlive(label)) userNameLabels.set(entry, label);
        }
        return P.readTextDeep(label);
    }
    function render(record) {
        const query = readQuery(record);
        if (!query && hidden.size === 0) {
            setClearButtonShown(record.clearHost, false);
            return false;
        }
        const entries = new Set();
        try {
            const catCount = record.categories.GetChildCount ? record.categories.GetChildCount() : 0;
            for (let c = 0; c < catCount; c++) {
                const category = record.categories.GetChild(c);
                // Native FriendsCategory snippet owns this direct child ID.
                const container = P.findChild(category, "FriendEntries");
                if (!container) continue;
                const entryCount = container.GetChildCount ? container.GetChildCount() : 0;
                for (let e = 0; e < entryCount; e++) {
                    const entry = container.GetChild(e);
                    entries.add(entry);
                    const name = query ? readEntryName(entry) : "";
                    const hide = !!query && !!name && !name.toLowerCase().includes(query);
                    if (hide) { hidden.add(entry); setClass(entry, hiddenClass, true); }
                    else releaseHidden(entry);
                }
            }
            setClearButtonShown(record.clearHost, !!query);
            for (const entry of hidden) if (!entries.has(entry)) releaseHidden(entry);
        } catch (_) { /* Retry replaced native children on the next update. */ }
        return !!query || hidden.size > 0;
    }
    function clear(record) {
        try {
            record.input.text = "";
            if (record.input.ClearSelection) record.input.ClearSelection();
        } catch (_) { return; }
        render(record);
        syncSchedule();
    }
    function needsPolling() {
        if (stopped) return false;
        if (!owner) return mountRetries < MAX_MOUNT_RETRIES;
        if (retiredClearHosts.size > 0 || hidden.size > 0) return true;
        const query = readQuery(owner);
        return !!query && isEscapeMenuVisible();
    }
    function syncSchedule() {
        if (needsPolling()) schedule();
        else cancelPending();
    }
    function bindFriendsSearchHandlers() {
        const next = source();
        if (!matches(owner, next)) {
            release();
            if (!next) return false;
            const token = generation;
            try {
                next.input.SetPanelEvent("ontextentrychange", () => {
                    if (isCurrent(next, token)) {
                        render(next);
                        syncSchedule();
                    }
                });
                next.clear.SetPanelEvent("onactivate", () => {
                    if (isCurrent(next, token)) clear(next);
                });
                owner = next;
                mountRetries = 0;
            } catch (_) { return false; }
        }
        // Retired classes can fail to clear while their handles remain alive.
        for (const panel of retiredClearHosts) {
            if (setClass(panel, "showSearchClearButton", false)) retiredClearHosts.delete(panel);
        }
        render(owner);
        return true;
    }
    function filterFriendsList() {
        const bound = bindFriendsSearchHandlers();
        syncSchedule();
        return bound;
    }
    function clearFriendsSearch() {
        if (bindFriendsSearchHandlers()) clear(owner);
    }
    function unregisterEvents() {
        if (typeof $.UnregisterForUnhandledEvent === "function") {
            for (const { name, handle } of eventHandles) {
                try { $.UnregisterForUnhandledEvent(name, handle); } catch (_) {}
            }
        }
        eventHandles.length = 0;
    }
    function registerEvents() {
        if (eventHandles.length || typeof $.RegisterForUnhandledEvent !== "function") return;
        const onWake = () => {
            if (stopped || !P.isAlive(context)) return;
            mountRetries = 0;
            bindFriendsSearchHandlers();
            syncSchedule();
        };
        const register = (name, handle) => {
            if (handle !== undefined && handle !== null) eventHandles.push({ name, handle });
        };
        try { register("CitadelToggleEscapeMenu", $.RegisterForUnhandledEvent("CitadelToggleEscapeMenu", onWake)); } catch (_) {}
        try { register("CitadelGameStateChanged", $.RegisterForUnhandledEvent("CitadelGameStateChanged", onWake)); } catch (_) {}
    }
    function dispose() {
        stopped = true;
        generation++;
        cancelPending();
        unregisterEvents();
        release();
    }
    function schedule() {
        if (pending !== null || stopped || typeof $.Schedule !== "function") return;
        const token = generation;
        pending = $.Schedule(0.5, () => {
            if (stopped || token !== generation) return;
            pending = null;
            if (!P.isAlive(context) || P.findRoot(context) !== root) { dispose(); return; }
            if (!bindFriendsSearchHandlers()) mountRetries++;
            syncSchedule();
        });
    }
    function ensureFriendsSearchHandlers() {
        if (!P.isAlive(context)) return false;
        if (stopped) { stopped = false; root = null; }
        mountRetries = 0;
        registerEvents();
        const bound = bindFriendsSearchHandlers();
        syncSchedule();
        return bound;
    }

    Q.ui.friends?.dispose?.();
    Q.ui.friends = { filterFriendsList, clearFriendsSearch, bindFriendsSearchHandlers, ensureFriendsSearchHandlers, dispose };
    globalThis.QOLFilterFriendsList = filterFriendsList;
    globalThis.QOLClearFriendsSearch = clearFriendsSearch;
    globalThis.QOLBindFriendsSearchHandlers = bindFriendsSearchHandlers;
    globalThis.QOLEnsureFriendsSearchHandlers = ensureFriendsSearchHandlers;
})();
