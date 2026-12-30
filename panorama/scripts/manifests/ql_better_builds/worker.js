"use strict";

// Better Build Browser 2.0.0 by paul lock, adapted for QOLLOCK.
(() => {
    const feature = QOL.features.betterBuilds;
    const { BUILD_GEM_UNPACK, life } = feature;

    const ctx = $.GetContextPanel();
    const DATA = feature.data;
    const BUILD = String(DATA.build || "");

    const POOL = 5;
    const WINDOW_MS = 5000;
    const LIMIT = [4, 4, 3, 3, 3];
    const SLOTS = [POOL, POOL, 2, 2, 3];
    const GATE_MS = 1050;
    const VERIFY_MS = 400;
    const GONE_VERIFY_MS = 1400;
    const STUCK_MS = 6000;
    const RETRIES = 2;
    const SETTLE_MS = 6000;
    const FAVOURITE_TRIES = 3;
    const JOB_LIFE_MS = 120000;

    function error(s, e) {
        try {
            $.Msg("[BetterBuildBrowser] " + s + (e ? " (" + e + ")" : ""));
        } catch (x) {}
    }
    const valid = QOL.core.panel.isAlive;
    function digits(s) {
        return String(s || "").replace(/[^0-9]/g, "");
    }

    let sentAt = [Date.now()];
    let quietUntil = 0;
    function recent() {
        const t = Date.now();
        sentAt = sentAt.filter(s => t - s < WINDOW_MS);
        return t < quietUntil ? LIMIT[0] : sentAt.length;
    }
    function spend() {
        sentAt.push(Date.now());
    }

    let holder = null;
    let pool = [];
    const POPUP_GONE_MS = 700;
    const BUSY_WATCH_MS = 2500;
    let popupEar = null;
    let blurEar = null;
    let busyNext = false;
    let poolLook = null;
    let busyLook = null;
    const going = [];
    let goingOn = false;
    let madeInLoop = false;
    function watchPool() {
        if (popupEar !== null) return;
        try {
            popupEar = life.subscribe("UIPopupManagerVisibilityChanged", poolSeen);
        } catch (e) {
            popupEar = null;
        }
        try {
            blurEar = life.subscribe("SetPopupBackgroundBlur", busySeen);
        } catch (e) {
            blurEar = null;
        }
    }
    function busySeen() {
        closeBusyPopups();
        if (!busyNext) {
            busyNext = true;
            life.schedule(0.0, () => {
                busyNext = false;
                closeBusyPopups();
            });
        }
    }
    function unwatchPool() {
        if (popupEar !== null) {
            try {
                life.unsubscribe("UIPopupManagerVisibilityChanged", popupEar);
            } catch (e) {}
            popupEar = null;
        }
        if (blurEar !== null) {
            try {
                life.unsubscribe("SetPopupBackgroundBlur", blurEar);
            } catch (e) {}
            blurEar = null;
        }
        if (poolLook !== null) {
            try {
                life.cancel(poolLook);
            } catch (e) {}
            poolLook = null;
        }
        if (busyLook !== null) {
            try {
                life.cancel(busyLook);
            } catch (e) {}
            busyLook = null;
        }
    }
    function poolSeen() {
        poolWatch();
        if (popupEar !== null && poolLook === null && browserHidden())
            poolLook = life.schedule(POPUP_GONE_MS / 1000, () => {
                poolLook = null;
                poolSeen();
            });
    }
    function poolWatch() {
        if (pool.length || namer) {
            if (!browserHere()) putAway();
        }
        if (pool.length || namer) return;
        const busyLeft = lastBusyCheck + BUSY_WATCH_MS - Date.now();
        if (busyLeft <= 0) {
            unwatchPool();
            return;
        }
        if (busyLook === null)
            busyLook = life.schedule(busyLeft / 1000 + 0.01, () => {
                busyLook = null;
                poolWatch();
            });
    }
    function browserHidden() {
        const m = popupManager();
        if (!m) return false;
        for (let i = 0; i < m.GetChildCount(); i++) {
            const p = m.GetChild(i);
            if (valid(p) && p.paneltype === "PopupBuildBrowser" && p.BHasClass("Hidden")) return true;
        }
        return false;
    }
    function favWaiting(id) {
        if (id !== undefined) {
            const j = favs[id];
            return !!j && (j.state === "queued" || j.state === "fetching");
        }
        for (const k in favs) {
            const st = favs[k].state;
            if (st === "queued" || st === "fetching") return true;
        }
        return false;
    }
    function abandon(slot) {
        const item = slot.job;
        if (!item) return;
        delete inFlight[item.id];
        slot.job = null;
        lastBusyCheck = Date.now();
        if (item.data) {
            queue.push({ id: item.id, pri: DATA_PRI_BEHIND, at: item.at || Date.now(), tries: item.tries, data: item.data });
            item.data.doc.pri = DATA_PRI_BEHIND;
            sortQueue();
        }
    }
    function putAway() {
        const favSearch = pool.some(slot => slot.job && favWaiting(slot.job.id));
        let keepOne = !favSearch && favWaiting();
        const n = going.length;
        pool = pool.filter(slot => {
            if (slot.job && favWaiting(slot.job.id)) return true;
            if (keepOne) {
                keepOne = false;
                return true;
            }
            if (slot.job) abandon(slot);
            going.push(slot.panel);
            return false;
        });
        if (namer) {
            if (naming) {
                nameQueue.unshift(naming.id);
                naming = null;
            }
            going.push(namer.panel);
            namer = null;
        }
        if (going.length > n) wake();
        if (going.length && !goingOn) goNext();
    }
    function goNext() {
        goingOn = false;
        const p = going.shift();
        try {
            if (valid(p)) p.DeleteAsync(0);
        } catch (e) {}
        if (going.length) {
            goingOn = true;
            life.schedule(0.0, goNext);
        }
    }
    function newSelector() {
        if (madeInLoop) return null;
        try {
            if (!valid(holder)) {
                holder = $.CreatePanel("Panel", ctx, "");
                holder.style.visibility = "collapse";
            }
            const sel = $.CreatePanel("CitadelHeroBuildsSelector", holder, "");
            madeInLoop = true;
            watchPool();
            return sel;
        } catch (e) {
            error("Couldn't create a build selector", e);
            return null;
        }
    }
    function newSlot() {
        if (pool.length >= POOL) return null;
        const sel = newSelector();
        if (!sel) return null;
        const slot = {
            panel: sel,
            entry: sel.FindChildTraverse("SearchTextEntry"),
            details: sel.FindChildTraverse("BuildDetails"),
            job: null,
            sentAt: 0,
            loadingSeen: false,
            verifyFrom: 0,
            loading: false
        };
        try {
            life.listen("StyleClassesChanged", sel, q => {
                if (q !== sel || !slot.job) return;
                const l = sel.BHasClass("BuildsLoading");
                if (l) slot.loadingSeen = true;
                if (l !== slot.loading) {
                    slot.loading = l;
                    wake();
                }
            });
        } catch (e) {}
        pool.push(slot);
        return slot;
    }
    function anySelector() {
        const slot = pool[0] || newSlot();
        return slot ? slot.panel : null;
    }
    function shownIn(slot) {
        try {
            return Number(digits($.Localize("{d:selected_hero_build_id}", slot.details))) || 0;
        } catch (e) {
            return 0;
        }
    }

    let queue = [];
    const cachedIds = {};
    const failedAt = {};
    const missing = {};
    const MISSING_MS = 600000;
    function isMissing(id) {
        return !!missing[id] && Date.now() - missing[id] < MISSING_MS;
    }
    let lastBusyAt = 0;
    let lastArrivalAt = 0;
    const inFlight = {};
    const fruitless = {};
    function enqueue(id, pri, tries, data) {
        id = Number(id);
        if (!(id > 0)) return;
        if (inFlight[id]) {
            const running = inFlight[id].job;
            if (running && pri < running.pri) {
                running.pri = pri;
                running.tries = 0;
            }
            return;
        }
        if (!data && (cachedIds[id] || isMissing(id)) && pri > 1) return;
        if (pri === 2) queue = queue.filter(q => q.pri !== 2 || q.id === id);
        for (let i = 0; i < queue.length; i++) {
            if (queue[i].id === id) {
                if (pri < queue[i].pri) {
                    queue[i].pri = pri;
                    queue[i].tries = 0;
                    sortQueue();
                }
                return;
            }
        }
        queue.push({ id, pri, at: Date.now(), tries: tries || 0, data: data || null });
        sortQueue();
        wake();
    }
    function sortQueue() {
        queue.sort((a, b) => a.pri - b.pri || a.at - b.at);
    }
    function send(slot, item) {
        sentAt.push(Date.now());
        slot.job = item;
        slot.sentAt = Date.now();
        slot.loadingSeen = false;
        slot.verifyFrom = 0;
        slot.readFrom = 0;
        slot.answered = false;
        inFlight[item.id] = slot;
        try {
            slot.entry.text = String(item.id);
            $.DispatchEvent("CitadelBuildBrowserRefresh", slot.panel, true);
        } catch (e) {
            error("Failed to load build " + item.id, e);
        }
    }
    function pump() {
        let item;
        const slots = pool;
        for (let k = 0; k < queue.length; k++) {
            item = queue[k];
            if (item.data && !browserUp) continue;
            if (recent() >= (item.data && item.pri <= 1 ? DATA_BURST : LIMIT[item.pri])) continue;
            const busyWithThis = slots.filter(s => s.job && s.job.pri === item.pri).length;
            if (busyWithThis >= SLOTS[item.pri]) continue;
            let free = null;
            for (let i = 0; i < slots.length && !free; i++) if (!slots[i].job && Date.now() - slots[i].sentAt > GATE_MS) free = slots[i];
            if (!free) free = newSlot();
            if (!free) break;
            queue.splice(k, 1);
            k--;
            send(free, item);
        }
    }
    const ANSWERING_MS = 60000;
    function watchSlots() {
        const t = Date.now();
        pool.forEach(slot => {
            const item = slot.job;
            if (!item) return;
            const loading = slot.panel.BHasClass("BuildsLoading");
            if (loading) slot.loadingSeen = true;
            if (item.data) {
                watchData(slot, item, t, loading);
                return;
            }
            if (!cachedIds[item.id] && (item.pri <= 1 || slot.verifyFrom) && t - slot.sentAt > 200) {
                try {
                    $.DispatchEvent("CitadelBuildBrowserSelectBuild", slot.panel, item.id, 0);
                } catch (e) {}
                if (shownIn(slot) === item.id) {
                    cachedIds[item.id] = true;
                    delete failedAt[item.id];
                    delete missing[item.id];
                    delete fruitless[item.id];
                    lastArrivalAt = t;
                    tellBrowsers();
                }
            }
            if (!slot.verifyFrom) {
                if (slot.loadingSeen ? loading && t - slot.sentAt < STUCK_MS : t - slot.sentAt < 1500) return;
                slot.verifyFrom = t;
                slot.answered = slot.loadingSeen && !loading;
            }
            const unrefused = lastBusyAt < slot.sentAt;
            const empties = fruitless[item.id] || 0;
            const gone =
                unrefused && (empties >= 2 || (slot.answered && (t - lastArrivalAt < ANSWERING_MS || item.tries > 0 || empties >= 1)));
            if (!cachedIds[item.id] && t - slot.verifyFrom < (gone ? GONE_VERIFY_MS : VERIFY_MS)) return;
            delete inFlight[item.id];
            slot.job = null;
            if (cachedIds[item.id]) {
                return;
            }
            failedAt[item.id] = t;
            if (unrefused) fruitless[item.id] = empties + 1;
            if (gone) {
                missing[item.id] = t;
                tellBrowsers();
            } else if (item.pri <= 1 && item.tries < RETRIES) {
                enqueue(item.id, item.pri, item.tries + 1);
            } else error("Failed to load build " + item.id);
        });
    }

    let busyTitle = "";
    function closeBusyPopups() {
        if (!busyTitle) {
            try {
                busyTitle = $.Localize("#Citadel_HeroBuilds_Popup_TooBusy_Title");
            } catch (e) {
                busyTitle = "?";
            }
        }
        const manager = popupManager();
        if (!manager) return 0;
        let closed = 0;
        for (let i = 0; i < manager.GetChildCount(); i++) {
            const p = manager.GetChild(i);
            if (!valid(p) || p.paneltype !== "PopupGeneric" || p.BHasClass("GemClosing")) continue;
            const title = p.FindChildTraverse("TitleLabel");
            if (!title || title.text !== busyTitle) continue;
            p.AddClass("GemClosing");
            const buttons = p.FindChildrenWithClassTraverse("PopupButton");
            if (buttons.length) {
                try {
                    $.DispatchEvent("Activated", buttons[0], "mouse");
                } catch (e) {}
            }
            closed++;
        }
        if (closed) {
            error("The game's build servers were busy");
            lastBusyAt = Date.now();
            quietUntil = lastBusyAt + WINDOW_MS;
        }
        return closed;
    }
    const popupManager = feature.sources(ctx.GetParent()).popups;

    const keptAnswers = {};
    try {
        ctx.gemKept = keptAnswers;
    } catch (e) {}
    try {
        ctx.gemSession = { names: {}, settled: {} };
    } catch (e) {}
    function keepParsed(key) {
        key = String(key || "");
        const m = popupManager();
        if (!key || !valid(m)) return { ok: false };
        try {
            const raw = JSON.parse(m.GetAttributeString(key, "") || "null");
            if (!raw || typeof raw.json !== "string") {
                delete keptAnswers[key];
                return { ok: false };
            }
            keptAnswers[key] = { data: JSON.parse(raw.json), at: raw.at };
            if (raw.via) keptAnswers[key].via = String(raw.via);
            return { ok: true };
        } catch (e) {
            delete keptAnswers[key];
            return { ok: false, error: String(e) };
        }
    }

    let tellDue = false;
    function tellBrowsers() {
        if (tellDue) return;
        tellDue = true;
        life.schedule(0, () => {
            tellDue = false;
            const m = popupManager();
            if (!valid(m)) return;
            for (let i = 0; i < m.GetChildCount(); i++) {
                const p = m.GetChild(i);
                if (!valid(p) || p.paneltype !== "PopupBuildBrowser") continue;
                try {
                    p.SetAttributeInt("gem_news_worker", p.GetAttributeInt("gem_news_worker", 0) + 1);
                    const ear = p.FindChildTraverse("GemEar");
                    const told = valid(ear) ? ear : p;
                    told.SetHasClass("GemNews", !told.BHasClass("GemNews"));
                } catch (e) {}
            }
        });
    }

    const NAME_WAIT_MS = 250;
    const NAME_WAIT_FRAMES = 4;
    let namer = null;
    let naming = null;
    let nameQueue = [];
    const names = {};
    const authorOf = {};
    function authorIn(slot) {
        try {
            const av = slot.details.FindChildTraverse("AuthorAvatar");
            return valid(av) ? digits(av.accountid) : "";
        } catch (e) {
            return "";
        }
    }
    function valveNames(ids) {
        const known = {};
        (ids || []).forEach(id => {
            id = Number(id);
            if (!(id > 0)) return;
            if (names[id] !== undefined) known[id] = authorOf[id] === "0" ? names[id] : "";
            else if (!(naming && naming.id === id) && nameQueue.indexOf(id) < 0) nameQueue.push(id);
        });
        if (nameQueue.length) wake();
        return known;
    }
    function readNames() {
        if (!naming && !nameQueue.length) return;
        if (!browserUp) {
            if (naming) {
                nameQueue.unshift(naming.id);
                naming = null;
            }
            return;
        }
        if (!namer || !valid(namer.panel)) {
            const s = newSelector();
            if (!s) return;
            namer = { panel: s, details: s.FindChildTraverse("BuildDetails") };
        }
        const t = Date.now();
        if (naming) {
            naming.frames++;
            if (shownIn(namer) === naming.id) {
                try {
                    names[naming.id] = String($.Localize("{s:selected_hero_build_name}", namer.details) || "");
                } catch (e) {
                    names[naming.id] = "";
                }
                authorOf[naming.id] = authorIn(namer);
                naming = null;
            } else if (t - naming.at > NAME_WAIT_MS && naming.frames > NAME_WAIT_FRAMES) {
                names[naming.id] = "";
                naming = null;
            } else return;
        }
        const id = nameQueue.shift();
        if (!id) return;
        naming = { id, at: t, frames: 0 };
        try {
            $.DispatchEvent("CitadelBuildBrowserSelectBuild", namer.panel, id, 0);
        } catch (e) {
            names[id] = "";
            naming = null;
        }
    }

    const favs = {};
    function favourite(a) {
        const id = Number(a.id);
        let job = favs[id];
        if (!(id > 0)) return null;
        if (!job) {
            job = favs[id] = {
                want: !!a.want,
                believed: a.game === true || a.game === false ? a.game : !a.want,
                sentAt: 0,
                tries: 0,
                state: "queued",
                born: Date.now()
            };
        } else {
            if (job.want !== !!a.want) job.tries = 0;
            job.want = !!a.want;
            if (job.state === "failed" || job.state === "done") {
                job.state = "queued";
                job.tries = 0;
            }
        }
        if (a.cached) cachedIds[id] = true;
        job.born = Date.now();
        wake();
        return report(id);
    }
    function gameSays(id, game, seenAt) {
        const job = favs[id];
        if (!job || typeof game !== "boolean" || !(seenAt > job.sentAt + 150)) return;
        if (game === job.want && Date.now() - job.sentAt > 300) {
            job.state = "done";
            job.believed = game;
            return;
        }
        if (job.sentAt && Date.now() - job.sentAt > SETTLE_MS && game !== job.believed && job.state === "sent") {
            error("The game client couldn't update Favorites for build " + id);
            job.believed = game;
            job.state = "failed";
        }
    }
    function processFavourites() {
        const t = Date.now();
        Object.keys(favs).forEach(key => {
            const id = Number(key);
            const job = favs[key];
            if (t - job.born > JOB_LIFE_MS && job.state !== "queued" && job.state !== "fetching") {
                delete favs[key];
                return;
            }
            if (job.state === "done" || job.state === "failed") return;
            if (job.want === job.believed) {
                if (job.state !== "sent") job.state = "done";
                return;
            }
            if (!cachedIds[id]) {
                if (isMissing(id)) {
                    job.state = "failed";
                    error("The game client couldn't update Favorites for build " + id);
                    return;
                }
                const pending = !!inFlight[id] || queue.some(q => q.id === id);
                if (!pending && failedAt[id] && failedAt[id] >= job.born) {
                    job.state = "failed";
                    error("The game client couldn't update Favorites for build " + id);
                    return;
                }
                enqueue(id, 1);
                job.state = "fetching";
                return;
            }
            if (job.tries >= FAVOURITE_TRIES) {
                job.state = "failed";
                return;
            }
            const on = openSelector() || (inFlight[id] && inFlight[id].panel) || anySelector();
            if (!valid(on)) return;
            try {
                $.DispatchEvent("CitadelHudHeroBuildsToggleFavoriteBuild", on, id);
            } catch (e) {
                error("The game client couldn't update Favorites for build " + id, e);
                return;
            }
            job.tries++;
            job.sentAt = t;
            job.believed = !job.believed;
            job.state = "sent";
        });
    }
    function report(id) {
        const job = favs[id];
        return job ? { want: job.want, believed: job.believed, state: job.state, sentAt: job.sentAt } : null;
    }

    let running = false;
    let lastBusyCheck = 0;
    let browserUp = false;
    let leaving = false;
    function browserHere() {
        if (!browserOpen()) {
            leaving = false;
            return false;
        }
        return !leaving;
    }
    function wake() {
        if (retired) return;
        if (pool.length || namer) watchPool();
        if (!running) {
            running = true;
            loopAt(Infinity);
            life.schedule(0.0, loop);
        }
    }
    let loopTimer = null;
    function loopAt(at) {
        if (loopTimer !== null) {
            try {
                life.cancel(loopTimer);
            } catch (e) {}
            loopTimer = null;
        }
        if (!(at < Infinity)) return;
        loopTimer = life.schedule(Math.max(0, at - Date.now()) / 1000 + 0.01, () => {
            loopTimer = null;
            wake();
        });
    }
    function loopDue(t) {
        let due = Infinity;
        const at = function (m) {
            if (m < due) due = m;
        };
        if ((naming || nameQueue.length) && browserUp) return 0;
        for (const k in favs) if (favs[k].state === "queued") return 0;
        for (let i = 0; i < pool.length; i++) {
            const slot = pool[i];
            const item = slot.job;
            if (!item) continue;
            if (item.data) {
                if (browserUp) return 0;
                at(slot.sentAt + 1500);
                at(slot.sentAt + STUCK_MS);
                continue;
            }
            if (!cachedIds[item.id] && item.pri <= 1) {
                if (t - slot.sentAt > 200) return 0;
                at(slot.sentAt + 201);
            }
            if (!slot.verifyFrom) {
                at(slot.sentAt + 1501);
                at(slot.sentAt + STUCK_MS + 1);
                continue;
            }
            if (cachedIds[item.id]) return 0;
            const unrefused = lastBusyAt < slot.sentAt;
            const empties = fruitless[item.id] || 0;
            const gone =
                unrefused && (empties >= 2 || (slot.answered && (t - lastArrivalAt < ANSWERING_MS || item.tries > 0 || empties >= 1)));
            const end = slot.verifyFrom + (gone ? GONE_VERIFY_MS : VERIFY_MS);
            if (t - slot.verifyFrom < 60 || (t >= end - 60 && t <= end)) return 0;
            at(end - 59);
            at(end + 1);
        }
        at(pumpDue(t));
        return due <= t ? 0 : due;
    }
    function pumpDue(t) {
        let item;
        let slotAt;
        let due = Infinity;
        const n = recent();
        const sorted = sentAt.slice().sort((a, b) => a - b);
        for (let k = 0; k < queue.length; k++) {
            item = queue[k];
            if (item.data && !browserUp) continue;
            const limit = item.data && item.pri <= 1 ? DATA_BURST : LIMIT[item.pri];
            let room = t;
            if (t < quietUntil) room = quietUntil;
            else if (n >= limit) room = sorted[n - limit] + WINDOW_MS + 1;
            const busyWithThis = pool.filter(sl => sl.job && sl.job.pri === item.pri).length;
            if (busyWithThis >= SLOTS[item.pri]) continue;
            slotAt = pool.length < POOL ? t : Infinity;
            pool.forEach(sl => {
                if (!sl.job) slotAt = Math.min(slotAt, Math.max(t, sl.sentAt + GATE_MS + 1));
            });
            due = Math.min(due, Math.max(room, slotAt));
        }
        return due;
    }
    function openSelector() {
        const m = popupManager();
        if (!m) return null;
        for (let i = 0; i < m.GetChildCount(); i++) {
            const p = m.GetChild(i);
            if (valid(p) && p.paneltype === "PopupBuildBrowser" && !p.BHasClass("Hidden")) return p.FindChildTraverse("HeroBuildSelector");
        }
        return null;
    }
    function browserOpen() {
        const m = popupManager();
        if (!m) return false;
        for (let i = 0; i < m.GetChildCount(); i++) {
            const p = m.GetChild(i);
            if (valid(p) && p.paneltype === "PopupBuildBrowser") return true;
        }
        return false;
    }
    function loop() {
        if (!valid(ctx) || retired) return;
        madeInLoop = false;
        try {
            browserUp = browserHere();
            if (!browserUp && queue.length) {
                queue = queue.filter(q => q.data || favWaiting(q.id));
                queue.forEach(q => {
                    if (q.data && q.pri < DATA_PRI_BEHIND) {
                        q.pri = DATA_PRI_BEHIND;
                        q.data.doc.pri = DATA_PRI_BEHIND;
                    }
                });
                sortQueue();
            }
            if (Object.keys(inFlight).length) lastBusyCheck = Date.now();
            watchSlots();
            processFavourites();
            if (!browserUp && (pool.length || namer)) poolWatch();
            pump();
            readNames();
        } catch (e) {
            error("Something went wrong", e);
        }
        const due = loopDue(Date.now());
        if (due <= 0) {
            life.schedule(0.0, loop);
            return;
        }
        running = false;
        loopAt(due);
        poolWatch();
    }

    const CHIPS_ANSWER_MS = 25000;
    const CHIPS_IDLE_MS = 20000;
    const chips = { holder: null, view: null, want: null, out: null, seq: 0, saved: "", failed: "", lastAt: 0, timer: null };
    function laneTimer(lane, at, fn) {
        if (lane.timer !== null) {
            try {
                life.cancel(lane.timer);
            } catch (e) {}
            lane.timer = null;
        }
        if (!(at < Infinity)) return;
        lane.timer = life.schedule(Math.max(0, at - Date.now()) / 1000 + 0.01, () => {
            lane.timer = null;
            fn();
        });
    }
    function viewKey(v) {
        return Object.keys(v)
            .sort()
            .filter(k => v[k] !== "")
            .map(k => (typeof v[k] === "string" ? k + "=" + v[k] : k + (v[k] ? "1" : "0")))
            .join(",");
    }
    function chipsKey(p) {
        return JSON.stringify([
            (p && p.regions) || [],
            p && p.top,
            p && p.dlns,
            p && p.view && typeof p.view === "object" ? viewKey(p.view) : ""
        ]);
    }
    function chipsState() {
        return { saved: chips.saved, busy: !!(chips.out || chips.want), failed: chips.failed };
    }
    function chipsSave(a) {
        if (!a.base || !a.cmd || !a.cmd.set) return { error: "nothing to hand over" };
        chips.want = { base: String(a.base), cmd: a.cmd, key: chipsKey(a.cmd.set) };
        chips.failed = "";
        chipsNext();
        return chipsState();
    }
    function chipsNext() {
        if (chips.out || !chips.want) {
            chipsWatching();
            return;
        }
        const w = chips.want;
        chips.want = null;
        w.cmd.id = 9000000 + ++chips.seq;
        w.at = Date.now();
        chips.out = w;
        try {
            if (!valid(chips.view)) {
                chips.holder = $.CreatePanel("Panel", ctx, "");
                chips.view = $.CreatePanel("CitadelHTMLPanel", chips.holder, "");
                life.listen("HTMLTitle", chips.view, (panel, title) => {
                    chipsTitle(String(title));
                });
                life.listen("HTMLURLChanged", chips.view, (panel, url) => {
                    if (String(url).indexOf("http://error/") === 0) chipsFailed("the page could not be reached");
                });
            }
            chips.view.SetURL(DATA.config.relayUrl + "#bg=" + encodeURIComponent(JSON.stringify(w.cmd)));
        } catch (e) {
            chipsFailed(String(e));
            return;
        }
        chipsWatching();
    }
    function chipsTitle(title) {
        const out = chips.out;
        const head = out ? "BG1|" + out.cmd.id + "|" : "";
        if (!out || title.indexOf(head) !== 0) return;
        const rest = title.slice(head.length);
        const bar = rest.indexOf("|");
        const kind = rest.slice(0, bar);
        if (kind === "e") {
            chipsFailed(rest.slice(bar + 1));
            return;
        }
        if (kind !== "0/1") return;
        let data = null;
        try {
            data = JSON.parse(rest.slice(bar + 1));
        } catch (e) {
            chipsFailed("its answer could not be read");
            return;
        }
        const kept = data && data.prefs;
        if (kept && typeof kept.view !== "object" && out.cmd.set && out.cmd.set.view) kept.view = out.cmd.set.view;
        chips.saved = kept ? chipsKey(kept) : "";
        chips.out = null;
        chips.lastAt = Date.now();
        tellBrowsers();
        chipsNext();
    }
    function chipsFailed(why) {
        if (!chips.out) return;
        error("Couldn't save the filters", why);
        chips.failed = why;
        chips.out = null;
        chips.lastAt = Date.now();
        tellBrowsers();
        chipsNext();
    }
    function chipsDue() {
        if (chips.out) return chips.out.at + CHIPS_ANSWER_MS;
        if (!chips.want && valid(chips.holder)) return chips.lastAt + CHIPS_IDLE_MS;
        return Infinity;
    }
    function chipsWatching() {
        laneTimer(chips, retired ? Infinity : chipsDue(), chipsWatch);
    }
    function chipsWatch() {
        if (chips.out && Date.now() - chips.out.at > CHIPS_ANSWER_MS) chipsFailed("no answer from the page");
        if (!chips.out && !chips.want && valid(chips.holder) && Date.now() - chips.lastAt >= CHIPS_IDLE_MS) {
            chips.holder.DeleteAsync(0);
            chips.holder = chips.view = null;
        }
        chipsWatching();
    }

    const NOTE_ANSWER_MS = 25000;
    const NOTE_IDLE_MS = 20000;
    const NOTE_AGAIN_S = [30, 60, 120, 300, 600];
    const notes = {
        holder: null,
        view: null,
        base: "",
        account: "",
        list: [],
        out: null,
        seq: 0,
        againAt: 0,
        step: 0,
        lastAt: 0,
        timer: null,
        stopped: false
    };
    function notesState() {
        return { waiting: notes.list.length, out: !!notes.out };
    }
    function notesAdd(a) {
        if (!/^https:\/\//.test(String(a.base || "")) || !(Number(a.account) > 0) || !a.builds || !a.builds.length)
            return { error: "nothing to keep" };
        notes.base = String(a.base);
        notes.account = String(a.account);
        a.builds.forEach(b => {
            if (b && b[0] > 1000 && b[1] > 0 && !notes.list.some(n => n[0] === b[0])) notes.list.push([b[0], b[1]]);
        });
        notesNext();
        return notesState();
    }
    function notesNext() {
        if (notes.stopped) return;
        if (notes.out || !notes.list.length || Date.now() < notes.againAt) {
            notesWatching();
            return;
        }
        const cmd = { v: 1, id: 9500000 + ++notes.seq, cmd: "mine-note", account: Number(notes.account), builds: notes.list.slice(0, 50) };
        notes.out = { cmd, at: Date.now() };
        try {
            if (!valid(notes.view)) {
                notes.holder = $.CreatePanel("Panel", ctx, "");
                notes.view = $.CreatePanel("CitadelHTMLPanel", notes.holder, "");
                life.listen("HTMLTitle", notes.view, (panel, title) => {
                    notesTitle(String(title));
                });
                life.listen("HTMLURLChanged", notes.view, (panel, url) => {
                    if (String(url).indexOf("http://error/") === 0) notesFailed("the page could not be reached");
                });
            }
            notes.view.SetURL(DATA.config.relayUrl + "#bg=" + encodeURIComponent(JSON.stringify(cmd)));
        } catch (e) {
            notesFailed(String(e));
            return;
        }
        notesWatching();
    }
    function notesDue() {
        if (notes.out) return notes.out.at + NOTE_ANSWER_MS;
        if (notes.list.length && !notes.stopped) return Math.max(notes.againAt, Date.now());
        if (valid(notes.view)) return notes.lastAt + NOTE_IDLE_MS;
        return Infinity;
    }
    function notesWatching() {
        laneTimer(notes, retired ? Infinity : notesDue(), notesWatch);
    }
    function notesTitle(title) {
        const out = notes.out;
        const head = out ? "BG1|" + out.cmd.id + "|" : "";
        if (!out || title.indexOf(head) !== 0) return;
        const rest = title.slice(head.length);
        const bar = rest.indexOf("|");
        const kind = rest.slice(0, bar);
        if (kind === "e") {
            notesFailed(rest.slice(bar + 1));
            return;
        }
        if (kind !== "0/1") return;
        const kept = {};
        out.cmd.builds.forEach(b => {
            kept[b[0]] = true;
        });
        notes.list = notes.list.filter(n => !kept[n[0]]);
        notes.out = null;
        notes.step = 0;
        notes.lastAt = Date.now();
        notesNext();
    }
    function notesFailed(why) {
        if (!notes.out) return;
        notes.out = null;
        notes.lastAt = Date.now();
        if (/not up-to-date/.test(why)) {
            notes.stopped = true;
            error("Couldn't save your published builds", why);
            notesWatching();
            return;
        }
        const wait = NOTE_AGAIN_S[Math.min(notes.step, NOTE_AGAIN_S.length - 1)];
        notes.step++;
        notes.againAt = Date.now() + wait * 1000;
        error("Couldn't save your published builds", why);
        notesWatching();
    }
    function notesWatch() {
        const t = Date.now();
        if (notes.out && t - notes.out.at > NOTE_ANSWER_MS) notesFailed("no answer from the page");
        if (!notes.out && notes.list.length && !notes.stopped && t >= notes.againAt) notesNext();
        if (!notes.out && (!notes.list.length || notes.stopped) && valid(notes.view) && t - notes.lastAt >= NOTE_IDLE_MS) {
            if (valid(notes.holder)) notes.holder.DeleteAsync(0);
            notes.holder = notes.view = null;
        }
        notesWatching();
    }

    const UNPACK = typeof BUILD_GEM_UNPACK === "object" ? BUILD_GEM_UNPACK : null;
    const DIR_BUILD = Number(DATA.config && DATA.config.dataBuild) || 0;
    const DATA_AUTHOR = String(Number(DATA.config && DATA.config.dataAuthor) || 0);
    const MAX_DOC_PARTS = 400;
    const DIR_FRESH_MS = 300000;
    const DATA_PRI_WAITED = 1;
    const DATA_PRI_BEHIND = 4;
    const DATA_BURST = 6;
    const DATA_VERIFY_MS = 1500;
    const DATA_RETRY_MS = [5000, 15000, 40000];
    const DOC_FETCHES_PER_DIR = 2;
    const docs = {};
    let dir = null;
    let dirAt = 0;
    function docOf(key) {
        return (
            docs[key] ||
            (docs[key] = {
                key,
                ids: [],
                g: 0,
                parts: null,
                have: 0,
                state: "none",
                json: "",
                error: "",
                at: 0,
                startedAt: 0,
                failures: 0,
                nextTryAt: 0,
                pri: DATA_PRI_BEHIND
            })
        );
    }
    function parseMeta(name) {
        if (typeof name !== "string" || name.indexOf("BBB|") !== 0) return null;
        const f = name.slice(4).split("|");
        if (f.length < 7 || !f[0]) return null;
        const m = { d: f[0], g: Number(f[1]), i: Number(f[2]), n: Number(f[3]), z: Number(f[4]), c: Number(f[5]), h: f[6] };
        return isNaN(m.g) || isNaN(m.i) || isNaN(m.n) || isNaN(m.z) || isNaN(m.c) ? null : m;
    }
    function fnv(s) {
        let h = 0x811c9dc5;
        for (let i = 0; i < s.length; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 0x01000193);
        }
        return (h >>> 0).toString(16);
    }
    function startDoc(doc, ids, g, pri) {
        doc.ids = ids.slice();
        doc.g = g;
        doc.parts = new Array(ids.length);
        doc.have = 0;
        doc.state = "fetching";
        doc.error = "";
        doc.startedAt = Date.now();
        doc.pri = pri;
        doc.fetches = doc.dirAt === dirAt ? (doc.fetches || 0) + 1 : 1;
        doc.dirAt = dirAt;
        ids.forEach((id, i) => {
            enqueue(id, pri, 0, { doc, index: i });
        });
        wake();
    }
    function raiseDoc(doc, pri) {
        doc.pri = pri;
        queue.forEach(q => {
            if (q.data && q.data.doc === doc && pri < q.pri) q.pri = pri;
        });
        pool.forEach(s => {
            if (s.job && s.job.data && s.job.data.doc === doc && pri < s.job.pri) s.job.pri = pri;
        });
        sortQueue();
    }
    function watchData(slot, item, t, loading) {
        const d = item.data;
        const loadDone = slot.loadingSeen && !loading;
        const stuck = slot.loadingSeen ? loading && t - slot.sentAt > STUCK_MS : t - slot.sentAt > 1500;
        if (!browserUp) {
            if (!stuck && !loadDone) return;
            delete inFlight[item.id];
            slot.job = null;
            queue.push({ id: item.id, pri: DATA_PRI_BEHIND, at: item.at || t, tries: item.tries, data: d });
            d.doc.pri = DATA_PRI_BEHIND;
            sortQueue();
            return;
        }
        if (!stuck && loadDone) {
            try {
                $.DispatchEvent("CitadelBuildBrowserSelectBuild", slot.panel, item.id, 0);
            } catch (e) {}
            if (shownIn(slot) === item.id) {
                let got = readDataText(slot, false);
                if (got === null || (got.meta && authorIn(slot) !== DATA_AUTHOR)) {
                    if (!slot.readFrom) slot.readFrom = t;
                    if (t - slot.readFrom < 500) return;
                    got = readDataText(slot, true) || { meta: null, text: "" };
                }
                finishData(slot, item, got, t);
                return;
            }
        }
        const deadline = loadDone ? (slot.verifyFrom || (slot.verifyFrom = t)) + DATA_VERIFY_MS : slot.sentAt + STUCK_MS;
        if (!stuck && t < deadline) return;
        delete inFlight[item.id];
        slot.job = null;
        if (item.tries < RETRIES) {
            enqueue(item.id, item.pri, item.tries + 1, d);
            return;
        }
        failDoc(d.doc, "build " + item.id + " did not come");
    }
    function readDataText(slot, force) {
        let name = "";
        let desc = "";
        try {
            name = String($.Localize("{s:selected_hero_build_name}", slot.details) || "");
            desc = String($.Localize("{s:selected_hero_build_description}", slot.details) || "");
        } catch (e) {
            return { meta: null, text: "" };
        }
        const meta = parseMeta(name);
        if (!meta) return { meta: null, text: "" };
        const container = slot.details.FindChildTraverse("CategoryContainer");
        const parts = [desc];
        const count = container ? container.GetChildCount() : 0;
        if (count < (meta.c || 0) && !force) return null;
        for (let i = 0; i < Math.min(count, meta.c || 0); i++) {
            const c = container.GetChild(i);
            const n = c.FindChildTraverse("BuildCategoryName");
            const ds = c.FindChildrenWithClassTraverse("CategoryDescription");
            parts.push(String((n && n.text) || "") + String((ds.length && ds[0].text) || ""));
        }
        const text = parts.join("");
        if (!force && meta.h && fnv(text) !== meta.h) return null;
        return { meta, text };
    }
    function finishData(slot, item, got, t) {
        const d = item.data;
        const doc = d.doc;
        delete inFlight[item.id];
        slot.job = null;
        cachedIds[item.id] = true;
        lastArrivalAt = t;
        if (doc.state !== "fetching" || doc.parts[d.index] !== undefined) return;
        if (DATA_AUTHOR === "0" || authorIn(slot) !== DATA_AUTHOR) {
            failDoc(doc, "build " + item.id + " is not from our publisher (its author: " + (authorIn(slot) || "none") + ")");
            return;
        }
        if (!got.meta || got.meta.i !== d.index || got.meta.n !== doc.ids.length || fnv(got.text) !== got.meta.h) {
            failDoc(
                doc,
                "build " +
                    item.id +
                    " is not part " +
                    (d.index + 1) +
                    " of " +
                    doc.ids.length +
                    " of " +
                    doc.key +
                    (got.meta
                        ? " (it says " +
                          got.meta.d +
                          " " +
                          (got.meta.i + 1) +
                          "/" +
                          got.meta.n +
                          (fnv(got.text) !== got.meta.h ? ", text not as published" : "") +
                          ")"
                        : "")
            );
            return;
        }
        doc.parts[d.index] = got.text;
        doc.have++;
        if (got.meta.g) doc.g = got.meta.g;
        if (doc.have < doc.ids.length) return;
        const payload = doc.parts.join("");
        if (payload.length !== got.meta.z) {
            failDoc(doc, "the parts of " + doc.key + " make " + payload.length + " characters, not " + got.meta.z);
            return;
        }
        try {
            doc.json = UNPACK.decode(payload);
        } catch (e) {
            failDoc(doc, doc.key + " could not be unpacked (" + e + ")");
            return;
        }
        doc.state = "ready";
        doc.at = Date.now();
        doc.failures = 0;
        doc.parts = null;
        if (doc.key === "D") takeDirectory(doc);
    }
    function failDoc(doc, why) {
        if (doc.state !== "fetching") return;
        doc.state = "failed";
        doc.error = why;
        doc.failures++;
        doc.nextTryAt = Date.now() + DATA_RETRY_MS[Math.min(doc.failures, DATA_RETRY_MS.length) - 1];
        doc.parts = null;
        queue = queue.filter(q => !(q.data && q.data.doc === doc));
        pool.forEach(s => {
            if (s.job && s.job.data && s.job.data.doc === doc) {
                delete inFlight[s.job.id];
                s.job = null;
            }
        });
        error("Failed to load " + doc.key, why);
    }
    function takeDirectory(doc) {
        let d = null;
        try {
            d = JSON.parse(doc.json);
        } catch (e) {}
        if (!d || typeof d !== "object" || !d.docs) {
            doc.state = "failed";
            doc.error = "the directory could not be read";
            doc.failures++;
            doc.nextTryAt = Date.now() + DATA_RETRY_MS[Math.min(doc.failures, DATA_RETRY_MS.length) - 1];
            return;
        }
        dir = d;
        dirAt = Date.now();
        Object.keys(d.docs).forEach(key => {
            const have = docs[key];
            const entry = d.docs[key] || {};
            if (have && have.state === "ready" && (entry.g > have.g || have.ids.join() !== (entry.ids || []).join())) have.state = "stale";
        });
    }
    function ensureDirectory(pri) {
        const doc = docOf("D");
        if (!DIR_BUILD) {
            doc.state = "failed";
            doc.error = "no data build in the settings";
            doc.nextTryAt = Date.now() + 3600000;
            return doc;
        }
        if (doc.state === "fetching") {
            if (pri < doc.pri) raiseDoc(doc, pri);
            return doc;
        }
        if (dir && Date.now() - dirAt < DIR_FRESH_MS) return doc;
        if (doc.state === "failed" && Date.now() < doc.nextTryAt) return doc;
        startDoc(doc, [DIR_BUILD], 0, pri);
        return doc;
    }
    function wantDoc(key, pri) {
        const doc = docOf(key);
        const dd = ensureDirectory(pri);
        if (!dir || dd.state === "fetching") return dd.state === "failed" ? dd : { state: "loading", have: 0, ids: [0] };
        const entry = dir.docs[key];
        if (!entry || !entry.ids || !entry.ids.length)
            return { state: "failed", error: "nothing published for " + key, nextTryAt: dirAt + DIR_FRESH_MS };
        if (
            !Array.isArray(entry.ids) ||
            entry.ids.length > MAX_DOC_PARTS ||
            !entry.ids.every(id => typeof id === "number" && Math.floor(id) === id && id > 0 && id < 2147483648)
        )
            return {
                state: "failed",
                error: key + " is named in builds no document of ours is (" + entry.ids.length + ")",
                nextTryAt: dirAt + DIR_FRESH_MS
            };
        if (doc.state === "fetching") {
            if (pri < doc.pri) raiseDoc(doc, pri);
            return doc;
        }
        if (doc.state === "ready" && doc.ids.join() === entry.ids.join() && !(entry.g > doc.g)) return doc;
        if (doc.state === "ready" && doc.dirAt === dirAt && doc.fetches >= DOC_FETCHES_PER_DIR) return doc;
        if (doc.state === "failed" && Date.now() < doc.nextTryAt) return doc;
        startDoc(doc, entry.ids, entry.g || 0, pri);
        return doc;
    }
    function describe(doc) {
        if (doc.state === "ready") return { state: "ready", json: doc.json };
        if (doc.state === "failed")
            return { state: "failed", error: doc.error, retryIn: Math.max(0, Math.round(((doc.nextTryAt || 0) - Date.now()) / 1000)) };
        return { state: "loading", have: doc.have || 0, total: (doc.ids && doc.ids.length) || 0 };
    }
    function dataCall(a) {
        if (!UNPACK) return { state: "failed", error: "the unpack script is missing" };
        const pri = a.waited ? DATA_PRI_WAITED : DATA_PRI_BEHIND;
        const heroId = Number(a.hero) || 0;
        let doc;
        if (a.kind === "heroes") {
            doc = ensureDirectory(pri);
            if (dir) return { state: "ready", json: JSON.stringify({ v: 1, heroes: dir.heroes || [], generated: dir.g || 0 }) };
            return describe(doc);
        }
        if (a.kind === "registry") {
            if (a.kept) {
                doc = docs.R;
                return doc && doc.json ? { state: "ready", json: doc.json } : { state: "failed", error: "nothing kept" };
            }
            return describe(wantDoc("R", pri));
        }
        if (a.kind === "hero") {
            if (!heroId) return { state: "failed", error: "no hero" };
            doc = wantDoc("L" + heroId, pri);
            if (!a.listOnly) {
                wantDoc("C" + heroId, DATA_PRI_BEHIND);
                wantDoc("R", DATA_PRI_BEHIND);
            }
            return describe(doc);
        }
        if (a.kind === "ranks") return { state: "ready", json: JSON.stringify({ v: 1, ranks: ranksOf(a.ids || []) }) };
        return { state: "failed", error: "unknown kind " + a.kind };
    }
    function cardsCall(a) {
        const heroId = Number(a.hero) || 0;
        if (!heroId) return { state: "failed", error: "no hero" };
        const doc = wantDoc("C" + heroId, DATA_PRI_BEHIND);
        if (doc.state !== "ready") return describe(doc);
        const table = parsed(doc, "players");
        const out = {};
        let missing = 0;
        (a.accounts || []).forEach(id => {
            const p = table[String(id)];
            if (p) out[String(id)] = p;
            else missing++;
        });
        if (a.single) {
            const one = String((a.accounts || [])[0] || "");
            return {
                state: "ready",
                answer: { v: 1, account: Number(one), hero: heroId, player: out[one] || null, wait: out[one] ? 0 : 600 }
            };
        }
        return { state: "ready", answer: { v: 1, hero: heroId, players: out, wait: missing ? 600 : 0 } };
    }
    const parsedDocs = {};
    function parsed(doc, field) {
        const hit = parsedDocs[doc.key];
        if (hit && hit.at === doc.at) return hit.table;
        let table = {};
        try {
            const data = JSON.parse(doc.json);
            table = (data && data[field]) || {};
        } catch (e) {}
        parsedDocs[doc.key] = { at: doc.at, table };
        return table;
    }
    function ranksOf(ids) {
        const out = {};
        const authors = docs.R && docs.R.state === "ready" ? parsed(docs.R, "authors") : {};
        ids.forEach(id => {
            const a = authors[String(id)];
            if (a && a[1] > 0) {
                out[id] = a[1];
                return;
            }
            for (const key in docs) {
                if (key.charAt(0) !== "C" || docs[key].state !== "ready") continue;
                const p = parsed(docs[key], "players")[String(id)];
                if (p && p.b > 0) {
                    out[id] = p.b;
                    return;
                }
            }
        });
        return out;
    }

    let retired = false;
    function retire() {
        retired = true;
        unwatchPool();
        loopAt(Infinity);
        laneTimer(chips, Infinity);
        laneTimer(notes, Infinity);
        queue = [];
        nameQueue = [];
        naming = null;
    }
    life.onDispose(retire);
    function handle(cmd, a) {
        let out;
        let known;
        let got;
        let gone;
        a = a || {};
        if (cmd === "retire") {
            life.dispose();
            return {};
        }
        if (retired) return { error: "retired" };
        if (cmd === "leaving") {
            leaving = true;
            queue = queue.filter(q => q.data || favWaiting(q.id));
            putAway();
            poolWatch();
            return {};
        }
        if (cmd === "hello") leaving = false;
        if (queue.length || nameQueue.length) wake();
        switch (cmd) {
            case "data":
                return dataCall(a);
            case "cards":
                return cardsCall(a);
            case "hello":
                return { build: BUILD, recent: recent(), queued: queue.length, cached: Object.keys(cachedIds).length };
            case "fetch":
                (a.ids || []).forEach(id => {
                    enqueue(id, Math.max(0, Math.min(3, a.pri | 0)));
                });
                return { queued: queue.length };
            case "cached":
                (a.ids || []).forEach(id => {
                    cachedIds[Number(id)] = true;
                });
                return {};
            case "drop":
                queue = queue.filter(q => q.data || q.pri < (a.pri === undefined ? 2 : a.pri));
                return { queued: queue.length };
            case "spent":
                spend();
                return { recent: recent() };
            case "favourite":
                return favourite(a);
            case "favourites":
                out = {};
                (a.ids || Object.keys(favs)).forEach(id => {
                    const r = report(Number(id));
                    if (r) out[id] = r;
                });
                return out;
            case "game":
                Object.keys(a.states || {}).forEach(id => {
                    gameSays(Number(id), a.states[id], a.seenAt || 0);
                });
                return {};
            case "names":
                known = {};
                (a.ids || []).forEach(id => {
                    id = Number(id);
                    if (names[id] !== undefined) known[id] = names[id];
                    else if (!(naming && naming.id === id) && nameQueue.indexOf(id) < 0) nameQueue.push(id);
                });
                if (nameQueue.length) wake();
                return known;
            case "valve":
                return valveNames(a.ids);
            case "fetched":
                got = {};
                (a.ids || []).forEach(id => {
                    if (cachedIds[id]) got[id] = true;
                });
                return got;
            case "missing":
                gone = {};
                (a.ids || []).forEach(id => {
                    if (isMissing(Number(id))) gone[id] = true;
                });
                return gone;
            case "chips":
                return a.cmd ? chipsSave(a) : chipsState();
            case "keep":
                return keepParsed(a.key);
            case "notes":
                return a.builds ? notesAdd(a) : notesState();
        }
        return { error: "unknown call " + cmd };
    }
    life.listen("Activated", ctx, () => {
        let reply = null;
        let raw = "";
        try {
            raw = ctx.GetAttributeString("gem_call", "") || "";
            const call = JSON.parse(raw || "null");
            reply = call ? handle(call.cmd, call.args) : null;
        } catch (e) {
            reply = { error: String(e) };
        }
        ctx.SetAttributeString("gem_reply", JSON.stringify(reply === undefined ? null : reply));
        return raw !== "";
    });
    ctx.SetAttributeString("gem_worker_build", BUILD);
})();
