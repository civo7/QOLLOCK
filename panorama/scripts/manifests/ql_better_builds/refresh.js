"use strict";

// Better Build Browser 2.0.0 by paul lock, adapted for QOLLOCK.
(() => {
    const feature = QOL.features.betterBuilds;
    const { BuildGemCheck, BuildGemI18n, BuildGemSyncKey, BuildGemSyncProgress, BuildGemToasts, BUILD_GEM_ANNOTATIONS, life } = feature;

    const ctx = $.GetContextPanel();
    try {
        BuildGemI18n.bind(ctx);
    } catch (e) {}
    function tr(key, values) {
        return BuildGemI18n.t(key, values);
    }
    const DATA = feature.data;
    const config = DATA.config || {};
    const TICK_S = 2;
    const SYNC_WAIT_MS = 2000;
    const APPLIED_MS = 4000;
    const FAILED_MS = 8000;
    const AFTER_BROWSER_MS = 6000;
    const ANSWER_MS = 4000;
    const LATE_MS = 3500;
    const PUBLISHED_FROM = 10000;

    function error(s, e) {
        try {
            $.Msg("[BetterBuildBrowser] " + s + (e ? " (" + e + ")" : ""));
        } catch (x) {}
    }
    const valid = QOL.core.panel.isAlive;
    function num(s) {
        return Number(String(s || "").replace(/[^0-9]/g, "")) || 0;
    }
    function dvar(panel, key) {
        if (!valid(panel)) return "";
        try {
            const r = $.Localize(key, panel);
            return r === key ? "" : String(r);
        } catch (e) {
            return "";
        }
    }
    function hasClass(p, c) {
        try {
            return !!(valid(p) && p.BHasClass(c));
        } catch (e) {
            return false;
        }
    }

    const REFRESH_ON = !(config.refreshBuild === false || config.refreshBuild === "off");
    function autoMode() {
        return hasClass(hudRoot(), "GemAutoUpdate");
    }

    const { findChild, findChildByClass } = QOL.core.panel;
    const root = QOL.core.panel.findRoot(ctx);
    const sources = feature.sources(root);
    function hudRoot() {
        return root;
    }
    let memo = null;
    function read(name, get) {
        if (!memo) return get();
        if (memo[name] === undefined) memo[name] = get();
        return memo[name];
    }
    const hud = () => read("hud", sources.hud);
    const core = () => read("core", () => findChildByClass(hud(), "HudCore"));
    const builds = () => read("builds", () => findChild(core(), "CitadelHudHeroBuilds"));
    const heroShop = () => read("shop", () => findChild(core(), "CitadelHudHeroShop"));
    const popups = () => read("popups", () => findChild(hud(), "PopupManager"));
    const shopPanel = () => read("selectedBuild", () => sources.selected(heroShop()));
    const quickbuyPanel = () => read("quickbuy", () => sources.quickbuy(core()));
    const partyBar = () => read("partyBar", () => findChild(hud(), "CitadelPartyContainer"));
    const refreshCategories = feature.watchCategories(life, root, shopPanel, () => hasClass(heroShop(), "gEditingBuilds"));
    life.listen("Activated", ctx, refreshCategories);
    function afresh(fn) {
        const had = !!memo;
        memo = null;
        try {
            return fn();
        } finally {
            memo = had ? {} : null;
        }
    }
    function inMatch() {
        const h = hud();
        return (
            hasClass(h, "connectedToGame") &&
            !hasClass(h, "InHideout") &&
            !hasClass(h, "connectedToHideout") &&
            !hasClass(h, "connectedToHeroTesting") &&
            !hasClass(h, "connectedToNewPlayerSandbox") &&
            !hasClass(h, "connectedToTutorial")
        );
    }
    function inPlay() {
        return inMatch() && !stateClass("GameStatePreGameWait") && !stateClass("GameStatePostGame") && !stateClass("GameStateGameOver");
    }
    function stateClass(name) {
        const h = hud();
        if (hasClass(h, name)) return true;
        if (hasClass(hudRoot(), name)) return true;
        return hasClass(findChild(core(), "gameplay_hud"), name);
    }
    function browserOpen() {
        if (memo && memo.browserOpen !== undefined) return memo.browserOpen;
        const popupManager = popups();
        let open = false;
        if (valid(popupManager))
            for (let i = 0; i < popupManager.GetChildCount() && !open; i++) {
                const p = popupManager.GetChild(i);
                if (valid(p) && p.paneltype === "PopupBuildBrowser" && !hasClass(p, "Hidden")) open = true;
            }
        if (memo) memo.browserOpen = open;
        return open;
    }
    function editorPart(name, id) {
        return read(name, () => findChild(builds(), id));
    }
    function editing() {
        const edit = editorPart("editSection", "EditBuildSection");
        const save = editorPart("saveSection", "SaveChangesSection");
        return (valid(edit) && edit.visible) || (valid(save) && save.visible);
    }
    function inUseForSync() {
        if (editing()) return sync.useBeforeEdit || 0;
        const id = selected().id;
        sync.useBeforeEdit = id;
        return id;
    }
    function selected() {
        if (memo && memo.selected) return memo.selected;
        const b = builds();
        const s = {
            id: num(dvar(b, "{d:selected_hero_build_id}")),
            ver: num(dvar(b, "{d:selected_hero_build_version}")),
            name: plainText(dvar(b, "{s:selected_hero_build_name}"))
        };
        if (memo) memo.selected = s;
        return s;
    }

    const SEL_IDLE_MS = 2000;
    const OPEN_SETTLE_MS = 400;
    let selUsedAt = 0;
    let asked = null;
    let pressed = null;
    let sel = null;
    let selEntry = null;
    let selDetails = null;
    function selector() {
        selUsedAt = Date.now();
        wake();
        if (valid(sel)) return sel;
        const r = hudRoot();
        if (!valid(r)) return null;
        try {
            sel = life.own($.CreatePanel("CitadelHeroBuildsSelector", r, ""));
            sel.style.visibility = "collapse";
            selEntry = sel.FindChildTraverse("SearchTextEntry");
            selDetails = sel.FindChildTraverse("BuildDetails");
            try {
                life.listen("StyleClassesChanged", sel, selClasses);
            } catch (e) {
                error("Couldn't listen to the build selector", e);
            }
        } catch (e) {
            error("Couldn't create a build selector", e);
            sel = null;
        }
        return valid(sel) && valid(selEntry) && valid(selDetails) ? sel : null;
    }
    function dropSelector() {
        try {
            if (valid(sel)) {
                sel.DeleteAsync(0);
            }
        } catch (e) {}
        sel = selEntry = selDetails = null;
    }
    let job = null;
    function noTimeout(o) {
        if (o && o.timer !== null && o.timer !== undefined) {
            try {
                life.cancel(o.timer);
            } catch (e) {}
            o.timer = null;
        }
        return o;
    }
    function jobOver() {
        const j = job;
        job = null;
        return noTimeout(j);
    }
    function fetchOver() {
        const f = sync.fetch;
        sync.fetch = null;
        return noTimeout(f);
    }
    function selClasses(q) {
        if (!valid(sel) || q !== sel) return;
        const l = hasClass(sel, "BuildsLoading");
        if (job) {
            if (l) job.loadingSeen = true;
            else if (job.loadingSeen && !job.endHeard) {
                job.endHeard = true;
                life.schedule(0, poll);
            }
        }
        const f = sync.fetch;
        if (f) {
            if (l) f.loadingSeen = true;
            else if (f.loadingSeen && !f.endHeard) {
                f.endHeard = true;
                life.schedule(0, pollSyncFetch);
            }
        }
    }
    function busyBlur() {
        if (!job && !sync.fetch) return;
        busyNow();
        life.schedule(0, busyNow);
    }
    function busyNow() {
        if ((!job && !sync.fetch) || !closeBusyPopup()) return;
        if (job) job.busy = true;
        if (sync.fetch) {
            const f = fetchOver();
            f.done(false, tr("syncnote.why.networkBusy"), true);
        }
    }
    function readJobVer() {
        if (!job || job.ver) return;
        try {
            const cur = afresh(selected);
            if (cur.id === job.id && cur.ver) {
                job.ver = cur.ver;
                if (cur.name) job.name = cur.name;
            }
        } catch (e) {}
    }
    let lastSentAt = 0;
    const checkedAt = {};
    const CHECK_SPACING_MS = 1200;
    const BUSY_AGAIN_MS = 1500;
    const BUSY_TRIES = 2;
    let busyUntil = 0;
    let wanted = null;
    const seenVer = {};
    const failedAt = {};
    let lastWantId = 0;
    let lastWantAt = 0;
    let lastDoneId = 0;
    let lastDoneAt = 0;
    let pumpTimer = null;
    function want(id, hero) {
        id = Number(id) || 0;
        if (!REFRESH_ON || !autoMode() || id < PUBLISHED_FROM) return;
        if (job && job.id === id) {
            wanted = null;
            return;
        }
        if (wanted && wanted.id === id) return;
        if (!wanted && lastWantId === id && Date.now() - lastWantAt < 3000) return;
        if (lastDoneId === id && Date.now() - lastDoneAt < 3000) return;
        wanted = { id, hero: Number(hero) || 0 };
        lastWantId = id;
        lastWantAt = Date.now();
        pump();
    }
    function pumpIn(ms) {
        if (pumpTimer !== null) {
            try {
                life.cancel(pumpTimer);
            } catch (e) {}
        }
        pumpTimer = life.schedule(Math.max(0, ms) / 1000 + 0.01, () => {
            pumpTimer = null;
            pump();
        });
    }
    function pump() {
        if (!wanted || job) return;
        try {
            if (!autoMode()) {
                wanted = null;
                return;
            }
            if (editing() || sync.fetch || sync.peek) return;
            const t = Date.now();
            const at = Math.max(lastSentAt + CHECK_SPACING_MS, busyUntil, shopSaid === true ? shopSaidAt + OPEN_SETTLE_MS : 0);
            if (at > t) {
                pumpIn(at - t);
                return;
            }
            const w = wanted;
            const b = afresh(selected);
            wanted = null;
            const inUse = b.id === w.id;
            check({
                id: w.id,
                ver: inUse ? b.ver : seenVer[w.id] || 0,
                name: inUse ? b.name : (paneSaid[w.id] && paneSaid[w.id].name) || "",
                hero: w.hero,
                tries: w.tries || 0
            });
            if (inUse && shopOpen()) showStatus();
        } catch (e) {
            error("Couldn't check for updates", e);
        }
    }
    function checkComing() {
        return !!wanted && pumpTimer !== null;
    }
    function check(b, press) {
        const s = selector();
        if (!s) {
            if (press) pressedOver(b, "failed", WHY.search);
            return;
        }
        try {
            selEntry.text = String(b.id);
            $.DispatchEvent("CitadelBuildBrowserRefresh", s, true);
        } catch (e) {
            error("Couldn't check for updates", e);
            if (press) pressedOver(b, "failed", WHY.search);
            checkOver();
            return;
        }
        lastSentAt = Date.now();
        checkedAt[b.id] = lastSentAt;
        const j = (job = {
            id: b.id,
            ver: b.ver,
            name: b.name,
            sentAt: lastSentAt,
            loadingSeen: false,
            busy: false,
            pressed: !!press,
            hero: b.hero || (press && press.hero) || 0,
            tries: b.tries || 0,
            timer: null
        });
        if (hasClass(s, "BuildsLoading")) job.loadingSeen = true;
        j.timer = life.schedule(ANSWER_MS / 1000 + 0.05, () => {
            j.timer = null;
            if (job === j) poll();
        });
    }
    function leaveShop() {
        if (selectorFree()) dropSelector();
    }
    let busyTitle = "";
    function closeBusyPopup() {
        if (!busyTitle) {
            try {
                busyTitle = $.Localize("#Citadel_HeroBuilds_Popup_TooBusy_Title");
            } catch (e) {
                busyTitle = "?";
            }
        }
        const popupManager = popups();
        if (!valid(popupManager)) return false;
        let closed = false;
        for (let i = 0; i < popupManager.GetChildCount(); i++) {
            const p = popupManager.GetChild(i);
            if (!valid(p) || p.paneltype !== "PopupGeneric" || hasClass(p, "GemClosing")) continue;
            const title = p.FindChildTraverse("TitleLabel");
            if (!valid(title) || title.text !== busyTitle) continue;
            p.AddClass("GemClosing");
            const buttons = p.FindChildrenWithClassTraverse("PopupButton");
            if (buttons.length) {
                try {
                    $.DispatchEvent("Activated", buttons[0], "mouse");
                } catch (e) {}
            }
            closed = true;
        }
        return closed;
    }
    function poll() {
        if (!job) return;
        readJobVer();
        const s = selector();
        if (!s) {
            const lost = jobOver();
            if (lost.pressed) pressedOver(lost, "failed", WHY.search);
            return;
        }
        if (closeBusyPopup()) job.busy = true;
        const loading = hasClass(s, "BuildsLoading");
        if (loading) job.loadingSeen = true;
        const waited = Date.now() - job.sentAt;
        if (!(job.loadingSeen && !loading) && waited < ANSWER_MS) return;
        if (job.busy) {
            const b = jobOver();
            busyUntil = Date.now() + BUSY_AGAIN_MS;
            if (b.pressed) {
                error("Couldn't check for updates", "the game's build servers were busy");
                pressedOver(b, "failed", WHY.busy);
            } else if (!wanted && b.tries < BUSY_TRIES) wanted = { id: b.id, hero: b.hero, tries: b.tries + 1 };
            else if (!wanted) {
                error("Couldn't check for updates", "the game's build servers were busy");
                failedAt[b.id] = Date.now();
                showStatus();
                life.schedule(FAILED_MS / 1000 + 0.05, showStatus);
            }
            if (wanted) pumpIn(BUSY_AGAIN_MS);
            checkOver();
            return;
        }
        let fresh = 0;
        try {
            $.DispatchEvent("CitadelBuildBrowserSelectBuild", s, job.id, 0);
            if (num(dvar(selDetails, "{d:selected_hero_build_id}")) === job.id)
                fresh = num(dvar(selDetails, "{d:selected_hero_build_version}"));
        } catch (e) {}
        if ((!fresh || fresh <= job.ver) && waited < LATE_MS) {
            life.schedule(0.4, poll);
            return;
        }
        const done = jobOver();
        if (!fresh) {
            error("Failed to load build " + done.id);
            if (done.pressed) pressedOver(done, "failed", done.loadingSeen ? WHY.gone : WHY.silent);
            else {
                failedAt[done.id] = Date.now();
                showStatus();
                life.schedule(FAILED_MS / 1000 + 0.05, showStatus);
            }
            nextCheck();
            return;
        }
        lastDoneId = done.id;
        lastDoneAt = Date.now();
        const now = selected();
        if (now.id !== done.id) {
            checkLeft(done, fresh);
            nextCheck();
            return;
        }
        if (!done.ver) {
            done.ver = now.ver;
            if (now.name) done.name = now.name;
        }
        const newer = done.ver > 0 && fresh > done.ver;
        const r = {
            id: done.id,
            hero: done.hero || 0,
            name: done.name,
            from: done.ver,
            to: fresh,
            newer,
            applied: false,
            diff: newer && shopOpen() ? changes() : null,
            at: Date.now()
        };
        results[done.id] = r;
        let author = 0;
        try {
            author = Number(paneNote(done.id).author) || 0;
        } catch (e) {}
        if (done.pressed) pressed = { id: done.id, at: Date.now(), outcome: newer ? "updated" : "latest" };
        done.author = author;
        if (newer) {
            let taken = false;
            try {
                taken = requeueFirst(
                    r,
                    rr => {
                        checkDone(done, rr, true);
                    },
                    () => {
                        checkLeft(done, fresh);
                    }
                );
            } catch (e) {
                error("Couldn't requeue your quickbuy", e);
                requeue = null;
                taken = false;
            }
            if (!taken) {
                apply(r);
                checkDone(done, r, true);
            }
        } else {
            showStatus();
            checkDone(done, r, false);
        }
        nextCheck();
    }
    function checkDone(done, r, newer) {
        if (done.pressed)
            pressedOver(done, !newer ? "latest" : r.applied ? "updated" : "failed", newer && !r.applied ? WHY.apply(r.to) : "", r);
        else if (newer && r.applied && autoToastDue(done.id, r.to)) {
            try {
                checkToast(done, "updated", "", r);
            } catch (e) {
                error("Couldn't show the toast", e);
            }
        }
    }
    function checkLeft(done, fresh) {
        if (done.pressed) {
            pressedOver(done, "failed", WHY.changed);
            return;
        }
        const heldWas = done.ver || seenVer[done.id] || 0;
        if (heldWas && fresh > heldWas) {
            const left = {
                id: done.id,
                name: done.name,
                from: heldWas,
                to: fresh,
                newer: true,
                applied: true,
                appliedAt: Date.now(),
                syncedAt: Date.now() - APPLIED_MS,
                at: Date.now()
            };
            results[done.id] = left;
            try {
                done.author = Number(paneNote(done.id).author) || 0;
            } catch (e) {}
            if (autoToastDue(done.id, fresh)) {
                try {
                    checkToast(done, "updated", "", left);
                } catch (e) {}
            }
        }
    }
    function nextCheck() {
        pump();
        checkOver();
    }
    function ownSelect(panel, hero, build) {
        try {
            panel.SetAttributeString("bb_own_select", (Number(hero) || 0) + ":" + (Number(build) || 0));
        } catch (e) {}
        try {
            $.DispatchEvent("CitadelHudHeroBuildsSelectBuild", panel, Number(hero) || 0, build);
        } finally {
            try {
                panel.SetAttributeString("bb_own_select", "");
            } catch (e) {}
        }
    }
    function apply(r) {
        try {
            lastDoneId = r.id;
            lastDoneAt = Date.now();
            ownSelect(builds(), r.hero || 0, r.id);
            if (memo) memo.selected = null;
            r.applied = true;
            r.appliedAt = Date.now();
            if (shopOpen())
                life.schedule(SYNC_WAIT_MS / 1000 + 0.05, () => {
                    if (shopOpen()) showStatus();
                });
        } catch (e) {
            error("The game client couldn't apply the build", e);
        }
        showStatus();
    }

    function pressCheck() {
        if (!REFRESH_ON || autoMode()) return;
        const b = afresh(selected);
        if (b.id < PUBLISHED_FROM || !b.ver || job || asked || editing()) return;
        asked = { id: b.id, ver: b.ver, name: b.name, hero: sceneHero() };
        pressed = null;
        showStatus();
        wake();
        lookNextFrame();
    }
    const WHY = {
        get busy() {
            return tr("toast.check.whyBusy");
        },
        get gone() {
            return tr("toast.check.whyGone");
        },
        get silent() {
            return tr("toast.check.whySilent");
        },
        get changed() {
            return tr("toast.check.whyChanged");
        },
        get search() {
            return tr("toast.check.whySearch");
        },
        apply: function (version) {
            return tr("toast.check.whyApply", { version: String(version) });
        }
    };
    function pressedOver(j, outcome, why, r) {
        pressed = { id: j.id, at: Date.now(), outcome };
        try {
            checkToast(j, outcome, why, r);
        } catch (e) {
            error("Couldn't show the toast", e);
        }
        showStatus();
        life.schedule((outcome === "failed" ? FAILED_MS : APPLIED_MS) / 1000 + 0.05, showStatus);
        checkOver(true);
    }
    const toldTo = {};
    function autoToastDue(id, ver) {
        if (toldTo[id] >= ver) {
            return false;
        }
        toldTo[id] = ver;
        return true;
    }
    function checkToast(j, outcome, why, r) {
        if (typeof BuildGemToasts !== "object" || typeof BuildGemToasts.deliver !== "function") return;
        const author = j.author || (paneSaid[j.id] && Number(paneSaid[j.id].author)) || 0;
        BuildGemToasts.deliver(
            BuildGemToasts.checked({
                outcome,
                build: j.id,
                name: filteredName(j.name || ""),
                from: r ? r.from : j.ver,
                to: r ? r.to : j.ver,
                author,
                why: why || "",
                hero: j.hero || sceneHero()
            }),
            hudRoot()
        );
    }

    let requeue = null;
    let redrawPanel = null;
    function requeueInMatch() {
        return inMatch() && !stateClass("GameStatePostGame") && !stateClass("GameStateGameOver");
    }
    function autoQueueOn() {
        const qb = quickbuyPanel();
        const box = valid(qb) ? qb.FindChildTraverse("AutoQueueToggleButton") : null;
        return valid(box) && box.checked === true;
    }
    function queueCount() {
        const qb = quickbuyPanel();
        const q = valid(qb) ? qb.FindChildTraverse("QuickbuyQueue") : null;
        let n = 0;
        (function walk(p, d) {
            if (!valid(p) || d > 8) return;
            if (p.paneltype === "CitadelHudQuickbuyEntry") {
                n++;
                return;
            }
            for (let i = 0; i < p.GetChildCount(); i++) walk(p.GetChild(i), d + 1);
        })(q, 0);
        return n;
    }
    function queueNames() {
        const qb = quickbuyPanel();
        const q = valid(qb) ? qb.FindChildTraverse("QuickbuyQueue") : null;
        const out = [];
        (function walk(p, d) {
            if (!valid(p) || d > 8) return;
            if (p.paneltype === "CitadelHudQuickbuyEntry") {
                const l = p.FindChildTraverse("ModName");
                out.push(valid(l) ? String(l.text || "") : "");
                return;
            }
            for (let i = 0; i < p.GetChildCount(); i++) walk(p.GetChild(i), d + 1);
        })(q, 0);
        return out;
    }
    function queuedMore(now, before) {
        const left = {};
        let i;
        for (i = 0; i < before.length; i++) left[before[i]] = (left[before[i]] || 0) + 1;
        for (i = 0; i < now.length; i++) {
            if (!left[now[i]]) return true;
            left[now[i]]--;
        }
        return false;
    }
    function requeueButton() {
        const shop = shopPanel();
        return valid(shop) ? sources.button("AddToQueueButton", shop) : null;
    }
    function requeueWanted(r) {
        if (!(r && r.newer) || !hasClass(hudRoot(), "GemAutoRequeue") || !requeueInMatch()) return false;
        const qb = quickbuyPanel();
        return valid(qb) && !qb.BHasClass("Hidden") && autoQueueOn() && selected().id === r.id && valid(requeueButton());
    }
    function requeueFirst(r, done, left) {
        if (!requeueWanted(r)) return false;
        if (requeue && requeue.r.change && requeue.r.id === r.id) {
            const browserWait = requeueBrowserWait(requeue);
            requeueBrowserDone(requeue);
            requeue = { r, done, left, before: requeue.before };
            if (browserWait) requeueWaitBrowser(requeue);
            if (queueCount() === 0 && !requeueBrowserWait(requeue)) requeueEnd("press");
            return true;
        }
        if (requeue) requeueEnd("apply");
        requeue = { r, done, left };
        if (queueCount() === 0) {
            requeueEnd("press");
            return true;
        }
        requeueClear();
        return true;
    }
    function requeueClear() {
        const qb = quickbuyPanel();
        if (redrawPanel !== qb) {
            life.listen("StyleClassesChanged", qb, quickbuyRedrawn);
            redrawPanel = qb;
        }
        $.DispatchEvent("CitadelQuickbuyClearQueue");
    }
    function requeueSwitch(hero, build) {
        hero = Number(hero) || 0;
        build = Number(build) || 0;
        if (!(hero > 0 && build > 0) || !hasClass(hudRoot(), "GemRequeueChange") || !requeueInMatch()) return;
        if (requeue && requeue.r.id === build) return;
        const was = afresh(selected).id;
        if (!was || was === build || hero !== sceneHero()) return;
        const qb = quickbuyPanel();
        if (!(valid(qb) && !qb.BHasClass("Hidden") && autoQueueOn() && valid(requeueButton()))) return;
        if (requeue) requeueEnd("left");
        requeue = {
            r: { id: build, hero, name: "", to: 0, change: true, applied: false },
            done: function () {},
            left: function () {},
            before: queueNames()
        };
        const bb = buildBrowserPanel();
        if (bb) requeueWaitBrowser(requeue);
        if (queueCount() === 0) {
            if (!requeueBrowserWait(requeue))
                life.schedule(0.0, () => {
                    if (requeue && requeue.r.id === build) requeueEnd("press");
                });
            return;
        }
        requeueClear();
    }
    function buildBrowserPanel() {
        const m = popups();
        if (valid(m))
            for (let i = m.GetChildCount() - 1; i >= 0; i--) {
                const p = m.GetChild(i);
                if (valid(p) && p.paneltype === "PopupBuildBrowser") return p;
            }
        return null;
    }
    function requeueWaitBrowser(q) {
        q.browser = life.subscribe("DeletePanel", p => {
            if (requeue !== q || !q.browser || q.browserGone || !p || p.paneltype !== "PopupBuildBrowser") return;
            q.browserGone = true;
            life.schedule(0.0, () => {
                requeueBrowserDone(q);
                if (requeue === q && queueCount() === 0) requeueEnd("press");
            });
        });
    }
    function requeueBrowserWait(q) {
        return !!(q && q.browser && !q.browserGone);
    }
    function requeueBrowserDone(q) {
        if (!q || !q.browser) return;
        try {
            life.unsubscribe("DeletePanel", q.browser);
        } catch (e) {}
        q.browser = null;
    }
    function quickbuyRedrawn() {
        if (!requeue) return;
        if (!requeueInMatch()) {
            requeueEnd("apply");
            return;
        }
        if (selected().id !== requeue.r.id) {
            requeueEnd("left");
            return;
        }
        if (queueCount() === 0) {
            if (requeueBrowserWait(requeue)) return;
            requeueEnd("press");
            return;
        }
        if (!requeue.before) return;
        const now = queueNames();
        if (!queuedMore(now, requeue.before)) return;
        if (requeue.r.change) {
            requeueEnd("game");
            return;
        }
        requeue.before = now;
        requeueClear();
    }
    function requeueEnd(how) {
        const q = requeue;
        requeue = null;
        if (!q) return;
        requeueBrowserDone(q);
        if (how !== "left" && selected().id !== q.r.id) how = "left";
        if (how === "left") {
            q.left();
            return;
        }
        if (how === "game") {
            const s = afresh(selected);
            q.r.name = s.name;
            q.r.to = s.ver;
        } else if (q.r.change) {
            if (how === "press") switchSelect(q.r);
        } else apply(q.r);
        const button = how === "press" && q.r.applied ? requeueButton() : null;
        if (valid(button)) $.DispatchEvent("CitadelHudHeroBuildsQuickbuyQueueFullBuild", button);
        q.done(q.r);
        if (!valid(button) && how !== "game") return;
        try {
            if (typeof BuildGemToasts === "object" && typeof BuildGemToasts.deliver === "function")
                BuildGemToasts.deliver(
                    BuildGemToasts.requeued({
                        build: q.r.id,
                        name: filteredName(q.r.name || ""),
                        to: q.r.to,
                        hero: q.r.hero || sceneHero()
                    }),
                    hudRoot()
                );
        } catch (e) {
            error("Couldn't show the toast", e);
        }
    }
    function switchSelect(r) {
        try {
            const s = afresh(selected);
            r.name = s.name;
            r.to = s.ver;
            ownSelect(builds(), r.hero, r.id);
            if (memo) memo.selected = null;
            r.applied = true;
        } catch (e) {
            error("The game client couldn't apply the build", e);
        }
    }
    function requeueStateChanged() {
        if (requeue && !requeueInMatch()) requeueEnd("apply");
    }

    function items(panel) {
        const out = [];
        if (!valid(panel)) return out;
        const cats = panel.FindChildTraverse("CategoryContainer");
        if (!valid(cats)) return out;
        for (let i = 0; i < cats.GetChildCount(); i++) {
            const mc = cats.GetChild(i).FindChildTraverse("ModsContainer");
            if (!valid(mc)) continue;
            for (let j = 0; j < mc.GetChildCount(); j++) {
                const e = mc.GetChild(j);
                if (!/^BuildModEntry/.test(String(e.id || ""))) continue;
                const n = dvar(e.FindChildTraverse("ShopMod"), "{s:mod_name}");
                if (n) out.push(n);
            }
        }
        return out;
    }
    function tally(list) {
        const c = {};
        for (let i = 0; i < list.length; i++) c[list[i]] = (c[list[i]] || 0) + 1;
        return c;
    }
    function changes() {
        const before = items(shopPanel());
        const after = items(valid(selDetails) ? selDetails.FindChildTraverse("ShopModsBuild") : null);
        if (!before.length || !after.length) return null;
        const a = tally(before);
        const b = tally(after);
        const added = [];
        const removed = [];
        let k;
        for (k in b) if (b[k] > (a[k] || 0)) added.push(k);
        for (k in a) if (a[k] > (b[k] || 0)) removed.push(k);
        return { added, removed };
    }

    let clock = null;
    function formatTime(unix, form) {
        if (!valid(clock)) {
            const r = hudRoot();
            if (!valid(r)) return "";
            clock = life.own($.CreatePanel("Panel", r, ""));
            clock.style.visibility = "collapse";
        }
        try {
            clock.SetDialogVariableTime("gem_t", unix);
            return dvar(clock, "{t:" + form + ":gem_t}");
        } catch (e) {
            return "";
        }
    }
    function formatDay(unix) {
        return formatTime(unix, "s");
    }
    function updatedDay(details) {
        const shown = dvar(details, "{t:s:last_updated_time}");
        const nums = (shown.match(/[0-9]+/g) || []).map(Number);
        let year = 0;
        const rest = [];
        for (let i = 0; i < nums.length; i++) {
            if (nums[i] > 1900) year = nums[i];
            else rest.push(nums[i]);
        }
        if (!year || rest.length !== 2) return 0;
        const cands = [
            [rest[0], rest[1]],
            [rest[1], rest[0]]
        ];
        for (let c = 0; c < cands.length; c++) {
            const m = cands[c][0];
            const d = cands[c][1];
            if (m < 1 || m > 12 || d < 1 || d > 31) continue;
            const unix = Math.floor(Date.UTC(year, m - 1, d, 12, 0, 0) / 1000);
            if (formatDay(unix) === shown) return unix;
        }
        return 0;
    }
    function agoWords(unix) {
        if (!unix) return "";
        const days = Math.floor((Date.now() / 1000 - unix) / 86400);
        return tr("shop.tip.age", { days: String(Math.max(0, days)) });
    }
    const heldDays = {};
    function heldDay(b) {
        const k = b.id + ":" + b.ver;
        if (!(k in heldDays)) heldDays[k] = updatedDay(builds());
        return heldDays[k];
    }

    const results = {};
    let strip = null;
    let stripKey = "";
    let shrunk = null;
    let shrunkTo = 0;
    let previousHeight = null;
    const BAR_H = 22;
    const CATS_TOP = 50;
    const PAD = "7.85px";
    const PAPER = "s2r://panorama/images/textures/paper_tile_1k_02_dark_psd.vtex";
    const CREAM = "#FFEFD7";
    const LINE = "#8F887E";
    const NAME = "#BDB5A9";
    const ID = "#8F887E";
    const GREEN = "#A3D977";
    const ORANGE = "#F07A58";
    const SPINNER = "s2r://panorama/images/control_icons/spinner_png.vtex";
    function statusFor(b) {
        if (b.id < PUBLISHED_FROM || !b.ver) return null;
        const auto = autoMode();
        if ((job && job.id === b.id) || (auto && wanted && wanted.id === b.id) || (asked && asked.id === b.id)) return { kind: "checking" };
        const r = results[b.id];
        const now = Date.now();
        if (!auto) {
            const p = pressed && pressed.id === b.id ? pressed : null;
            if (!p) return { kind: "button" };
            if (p.outcome === "failed") return now - p.at < FAILED_MS ? { kind: "failed" } : { kind: "button" };
            if (!r) return { kind: "button" };
            if (r.applied && !r.syncedAt) {
                if (b.ver >= r.to || now - r.appliedAt >= SYNC_WAIT_MS) {
                    r.syncedAt = now;
                    wordsBackLater();
                } else return { kind: "checking" };
            }
            if (r.applied) return now - r.syncedAt < APPLIED_MS ? { kind: "applied", r } : { kind: "button" };
            return now - p.at < APPLIED_MS ? { kind: "current", r } : { kind: "button" };
        }
        if (!r) return failedAt[b.id] && now - failedAt[b.id] < FAILED_MS ? { kind: "failed" } : { kind: "none" };
        if (r.applied && !r.syncedAt) {
            if (b.ver >= r.to || now - r.appliedAt >= SYNC_WAIT_MS) {
                r.syncedAt = now;
                wordsBackLater();
            } else return { kind: "checking" };
        }
        if (r.applied && now - r.syncedAt < APPLIED_MS) return { kind: "applied", r };
        return { kind: r.applied || !r.newer ? "current" : "stuck", r };
    }
    function wordsBackLater() {
        life.schedule(APPLIED_MS / 1000 + 0.05, () => {
            if (shopOpen()) showStatus();
        });
    }
    function word(parent, text, color, opts) {
        const l = $.CreatePanel("Label", parent, "", opts && opts.html ? { html: "true" } : {});
        l.text = text;
        const s = l.style;
        s.fontSize = ((opts && opts.size) || 13) + "px";
        s.color = color;
        s.verticalAlign = (opts && opts.valign) || "center";
        s.whiteSpace = "nowrap";
        if (opts && opts.bold) s.fontWeight = "bold";
        l.gemMargin = { l: (opts && opts.ml) || 0, r: (opts && opts.mr) || 0, b: (opts && opts.mb) || 0 };
        s.margin = "0px " + l.gemMargin.r + "px " + l.gemMargin.b + "px " + l.gemMargin.l + "px";
        if (opts && opts.maxWidth) {
            s.maxWidth = opts.maxWidth;
            s.textOverflow = "ellipsis";
        }
        return l;
    }
    function spinner(parent, scale) {
        const p = $.CreatePanel("Panel", parent, "");
        const s = p.style;
        s.width = "19px";
        s.height = "19px";
        s.verticalAlign = "center";
        s.transform = "translateY(1px)";
        s.margin = "0px " + px(3, scale) + "px 0px " + px(-3.3, scale) + "px";
        s.opacity = "0.47";
        s.backgroundImage = 'url("' + SPINNER + '")';
        s.backgroundSize = "contain";
        s.backgroundRepeat = "no-repeat";
        s.backgroundPosition = "center";
        s.washColor = CREAM;
        s.animationName = "RotateIcon";
        s.animationDuration = "2s";
        s.animationTimingFunction = "linear";
        s.animationIterationCount = "infinite";
        return p;
    }
    function px(v, scale) {
        return scale > 0 ? Math.round(v * scale) / scale : v;
    }
    function htmlText(t) {
        return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }
    function wholeWidths(labels, tries) {
        life.schedule(0, () => {
            try {
                for (let i = 0; i < labels.length; i++) {
                    const l = labels[i];
                    if (!valid(l)) return;
                    const scale = Number(l.actualuiscale_x) || 0;
                    const w = Number(l.actuallayoutwidth) || 0;
                    if (!(scale > 0) || !(w > 0)) {
                        if ((tries || 0) < 5) wholeWidths(labels, (tries || 0) + 1);
                        return;
                    }
                    if (Math.abs(w - Math.round(w)) > 0.01) l.style.width = Math.ceil(w) / scale + "px";
                }
            } catch (e) {
                error("Couldn't draw the version bar", e);
            }
        });
    }
    const NAME_GAP = 24;
    function capName(strip, status, pads, name, rest, then, tries, join) {
        life.schedule(0, () => {
            try {
                if (!valid(strip) || !valid(name)) return;
                const sc = Number(strip.actualuiscale_x) || 0;
                const w = Number(strip.actuallayoutwidth) || 0;
                const nw = Number(name.actuallayoutwidth) || 0;
                if (!(sc > 0) || !(w > 0) || !(nw > 0)) {
                    if ((tries || 0) < 5) capName(strip, status, pads, name, rest, then, (tries || 0) + 1, join);
                    else then();
                    return;
                }
                if (join && !join.split) {
                    const whole = Math.floor(w / sc - pads - (Number(status.actuallayoutwidth) || 0) / sc - NAME_GAP);
                    if (nw / sc <= whole) {
                        then();
                        return;
                    }
                    join.split = true;
                    join.apply();
                    capName(strip, status, pads, name, rest, then, 0, join);
                    return;
                }
                let others = 0;
                rest.forEach(l => {
                    others +=
                        (Number(l.actuallayoutwidth) || 0) / sc +
                        ((l.gemMargin && l.gemMargin.l) || 0) +
                        ((l.gemMargin && l.gemMargin.r) || 0);
                });
                const room = Math.floor(w / sc - pads - (Number(status.actuallayoutwidth) || 0) / sc - NAME_GAP - others);
                if (nw / sc > room && room > 0) name.style.width = room + "px";
            } catch (e) {
                error("Couldn't draw the version bar", e);
            }
            then();
        });
    }
    function wholeShift(panel) {
        const sc = Number(panel.actualuiscale_x) || 0;
        let x = 0;
        if (!(sc > 0)) return null;
        for (let q = panel; valid(q); q = q.GetParent()) x += Number(q.actualxoffset) || 0;
        const f = x - Math.floor(x);
        return f > 0.05 && f < 0.95 ? (1 - f) / sc : 0;
    }
    function wholeLeft(strip, tries) {
        life.schedule(0, () => {
            try {
                if (!valid(strip)) return;
                const m = valid(strip.GetParent()) && Number(strip.actualuiscale_x) > 0 ? wholeShift(strip.GetParent()) : null;
                if (m === null) {
                    if ((tries || 0) < 5) wholeLeft(strip, (tries || 0) + 1);
                    return;
                }
                if (m) strip.style.marginLeft = m + "px";
            } catch (e) {
                error("Couldn't draw the version bar", e);
            }
        });
    }
    function gap(parent) {
        const g = $.CreatePanel("Panel", parent, "");
        g.style.width = "fill-parent-flow(1.0)";
        g.style.height = "1px";
        return g;
    }
    let tip = null;
    let tipArrow = null;
    const tipLabels = [];
    let tipSeq = 0;
    let tipShifted = false;
    function checkedWords(atMs) {
        const mins = Math.floor((Date.now() - atMs) / 60000);
        return [
            mins < 1
                ? tr("shop.tip.checkedNow")
                : mins < 120
                  ? tr("shop.tip.checkedMinutes", { minutes: mins })
                  : tr("shop.tip.checkedHours", { hours: Math.floor(mins / 60) }),
            formatTime(Math.floor(atMs / 1000), "t")
        ];
    }
    function whenWords(ver, day, text) {
        const ago = agoWords(day);
        const lines = [
            ago ? tr("shop.tip.versionAge", { version: String(ver), age: ago }) : tr("shop.bar.version", { version: String(ver) })
        ];
        if (text) lines.push(text);
        return lines;
    }
    function showTip(btn, lines) {
        const shop = shopPanel();
        if (!valid(shop)) return;
        try {
            if (!valid(tip)) {
                tip = life.own($.CreatePanel("Panel", shop, "GemTip"));
                const ts = tip.style;
                ts.width = "fit-children";
                ts.height = "fit-children";
                ts.flowChildren = "down";
                ts.border = "1px solid #3A3631";
                ts.borderRadius = "6px";
                ts.backgroundColor = "#181716";
                ts.padding = "6px 11px 7px 11px";
                ts.boxShadow = "0px 3px 18px #000000a0";
                ts.zIndex = "50";
                tip.hittest = false;
                tip.hittestchildren = false;
                tip.style.ignoreParentFlow = true;
                for (let k = 0; k < 2; k++) {
                    const tl = $.CreatePanel("Label", tip, "");
                    const ls = tl.style;
                    ls.fontSize = k ? "12px" : "13px";
                    ls.color = k ? "#FFEFD799" : CREAM;
                    ls.whiteSpace = "nowrap";
                    if (k) ls.marginTop = "2px";
                    tipLabels.push(tl);
                }
                tipArrow = life.own($.CreatePanel("Panel", shop, "GemTipArrow"));
                const as = tipArrow.style;
                tipArrow.style.ignoreParentFlow = true;
                as.width = "24px";
                as.height = "24px";
                as.zIndex = "51";
                as.backgroundSize = "contain";
                as.backgroundRepeat = "no-repeat";
                as.backgroundPosition = "0px 0px";
                as.washColor = "#656058";
                as.backgroundImage = 'url("s2r://panorama/images/tooltips/tooltip_arrow_bottom.vsvg")';
                tipArrow.hittest = false;
            }
            for (let j = 0; j < tipLabels.length; j++) {
                tipLabels[j].text = lines[j] || "";
                tipLabels[j].visible = !!lines[j];
            }
            tip.style.position = "-4000px 0px 0px";
            tip.visible = true;
            tipArrow.visible = false;
            const seq = ++tipSeq;
            function place(frame, lastH) {
                life.schedule(0, () => {
                    if (seq !== tipSeq || !valid(tip) || !valid(btn) || !valid(shop)) return;
                    const h0 = tip.actuallayoutheight;
                    if (!(h0 > 0)) {
                        if (frame < 8) place(frame + 1, h0);
                        return;
                    }
                    if (frame && h0 === lastH) return;
                    const scale = shop.actualuiscale_x || 1;
                    const at = btn.GetPositionWithinWindow();
                    const origin = shop.GetPositionWithinWindow();
                    const left = (at.x - origin.x) / scale;
                    const top = (at.y - origin.y) / scale;
                    const bw = btn.actuallayoutwidth / scale;
                    const w = tip.actuallayoutwidth / scale;
                    const h = h0 / scale;
                    const roomW = shop.actuallayoutwidth / scale;
                    const x = Math.max(8, Math.min(left + (bw - w) / 2, roomW - 8 - w));
                    const y = top - h - 14;
                    tip.style.position = Math.round(x) + "px " + Math.round(y) + "px 0px";
                    const along = w < 36 ? w / 2 : Math.max(18, Math.min(left + bw / 2 - Math.round(x), w - 18));
                    tipArrow.style.position = Math.round(Math.round(x) + along - 12) + "px " + Math.round(y + h - 8) + "px 0px";
                    const shift = wholeShift(shop);
                    if (shift) {
                        tip.style.transform = tipArrow.style.transform = "translateX(" + shift + "px)";
                        tipShifted = true;
                    } else if (tipShifted) {
                        tip.ClearPropertyFromCode("transform");
                        tipArrow.ClearPropertyFromCode("transform");
                        tipShifted = false;
                    }
                    tipArrow.visible = true;
                    if (frame < 5) place(frame + 1, h0);
                });
            }
            place(0, -1);
        } catch (e) {
            error("Couldn't show the tooltip", e);
        }
    }
    function hideTip() {
        tipSeq++;
        if (valid(tip)) tip.visible = false;
        if (valid(tipArrow)) tipArrow.visible = false;
    }
    function shrinkPane(shop, cats) {
        let scale = 0;
        let panelH = 0;
        try {
            scale = Number(cats.actualuiscale_y) || 0;
            panelH = Number(shop.actuallayoutheight) || 0;
        } catch (e) {}
        if (!(scale > 0) || !(panelH > 0)) return;
        const want = Math.round(panelH / scale - CATS_TOP - BAR_H);
        if (shrunk !== cats) {
            unshrinkPane();
            previousHeight = cats.style.height;
            shrunk = cats;
        }
        if (shrunkTo === want && cats.style.height === want + "px") return;
        cats.style.height = want + "px";
        shrunkTo = want;
    }
    function unshrinkPane() {
        if (valid(shrunk) && shrunk.style.height === shrunkTo + "px") {
            shrunk.style.height = previousHeight || null;
        }
        shrunk = null;
        shrunkTo = 0;
    }
    function hideStrip() {
        if (valid(strip)) strip.visible = false;
        stripKey = "";
        unshrinkPane();
    }
    const PARTS_LAYOUT = "file://{resources}/layout/ql_better_builds/toast.xml";
    const GAP = { id: 0, ver: 0.75 };
    const RES = {
        900: { id: -3.6, ver: -2.4, padR: -3.6 },
        1080: { id: -2, ver: -1, idMb: 1, verMb: 1, padR: -3 },
        1200: { id: -0.9, ver: -0.9, idMb: 0.9, verMb: 0.9, padR: -1.55 },
        1440: { id: -0.75, padR: -1.1 },
        1664: { padR: -0.71 },
        2160: { id: 0.75, ver: 0.25, padR: -0.35 }
    };
    function resFix(panel) {
        let h = 0;
        try {
            h = 1080 * Number(panel.actualuiscale_y);
        } catch (e) {}
        for (const k in RES) if (h && Math.abs(h / Number(k) - 1) <= 0.015) return { at: k, fix: RES[k] };
        return { at: "", fix: {} };
    }
    function showStatus() {
        let join;
        if (!shopOpen()) {
            hideBarTillLooked();
            return;
        }
        const shop = shopPanel();
        const cats = findChild(shop, "CategoryContainer");
        if (valid(strip) && strip.GetParent() !== shop) {
            hideStrip();
            QOL.core.panel.delete(strip);
            strip = null;
        }
        if (!cats) {
            hideStrip();
            refreshCategories();
            return;
        }
        if (!valid(strip) || (shrunk && shrunk !== cats)) refreshCategories();
        const b = selected();
        const want = statusFor(b);
        if (!want || editing()) {
            hideStrip();
            return;
        }
        const heldWhen = heldDay(b);
        const heldText = dvar(builds(), "{t:last_updated_time}");
        const res = resFix(cats);
        const fx = res.fix;
        const key =
            res.at +
            ":" +
            BuildGemI18n.language() +
            ":" +
            (autoMode() ? "auto" : "manual") +
            ":" +
            want.kind +
            ":" +
            b.id +
            ":" +
            b.ver +
            ":" +
            (want.r ? want.r.to : "") +
            ":" +
            agoWords(heldWhen);
        if (valid(strip) && stripKey === key) {
            if (!strip.visible) strip.visible = true;
            shrinkPane(shop, cats);
            return;
        }
        try {
            if (valid(strip)) {
                strip.visible = false;
                QOL.core.panel.delete(strip);
            }
            hideTip();
            strip = life.own($.CreatePanel("Panel", shop, "GemStrip"));
            const s = strip.style;
            s.width = "100%";
            s.height = BAR_H + "px";
            s.verticalAlign = "bottom";
            s.flowChildren = "right";
            s.zIndex = "2";
            const sc = Number(cats.actualuiscale_y) || 0;
            s.padding = "0px " + px(parseFloat(PAD) + (fx.padR || 0), sc) + "px 0px " + px(parseFloat(PAD), sc) + "px";
            s.backgroundColor = "#10130D";
            s.backgroundImage = 'url("' + PAPER + '")';
            s.backgroundImgOpacity = "0.45";
            strip.hittest = true;
            const who = $.CreatePanel("Panel", strip, "GemWho");
            let sheet = false;
            try {
                sheet = who.BLoadLayout(PARTS_LAYOUT, false, false);
            } catch (e) {}
            who.style.flowChildren = "right";
            who.style.verticalAlign = "center";
            who.style.height = "19px";
            const unnamed = !b.name;
            const nameText = b.name || tr("shop.bar.unnamed", { id: String(b.id) });
            const nameLabel = word(who, "", NAME, { bold: true, html: true });
            nameLabel.style.textOverflow = "ellipsis";
            const idLabel = word(who, String(b.id), ID, {
                size: 11,
                ml: px(GAP.id + (fx.id || 0), sc),
                valign: "bottom",
                mb: 1.3 + (fx.idMb || 0)
            });
            const verText = tr("shop.bar.version", { version: String(b.ver) });
            const ver = word(who, verText, ID, {
                size: 11,
                ml: px(GAP.ver + (fx.ver || 0), sc),
                valign: "bottom",
                mb: 1.3 + (fx.verMb || 0)
            });
            const padL = px(parseFloat(PAD), sc);
            const padR = px(parseFloat(PAD) + (fx.padR || 0), sc);
            const tip = function (panel) {
                panel.hittest = true;
                panel.SetPanelEvent("onmouseover", () => {
                    showTip(panel, whenWords(b.ver, heldWhen, heldText));
                });
                panel.SetPanelEvent("onmouseout", hideTip);
            };
            join = {
                split: !sheet,
                apply: function () {
                    nameLabel.text = join.split
                        ? htmlText(nameText)
                        : htmlText(nameText) + ' <span class="GemNameId">' + (unnamed ? "" : b.id + " ") + htmlText(verText) + "</span>";
                    ver.visible = join.split;
                    idLabel.visible = join.split && !unnamed;
                    tip(join.split ? ver : nameLabel);
                    if (join.split && join.tipped) {
                        nameLabel.hittest = false;
                        nameLabel.ClearPanelEvent("onmouseover");
                        nameLabel.ClearPanelEvent("onmouseout");
                    }
                    join.tipped = !join.split;
                }
            };
            join.apply();
            gap(strip);
            const what = $.CreatePanel("Panel", strip, "GemWhat");
            what.style.flowChildren = "right";
            what.style.verticalAlign = "center";
            what.style.overflow = "noclip";
            what.style.height = "19px";
            let statusBox = what;
            function status(text, color) {
                return word(what, text, color);
            }
            if (want.kind === "checking") {
                spinner(what, sc);
                status(tr("shop.bar.checking"), LINE);
            } else if (want.kind === "current") {
                const upToDate = status(tr("shop.bar.upToDate"), LINE);
                const at = want.r.at;
                upToDate.hittest = true;
                upToDate.SetPanelEvent("onmouseover", () => {
                    showTip(upToDate, checkedWords(at));
                });
                upToDate.SetPanelEvent("onmouseout", hideTip);
            } else if (want.kind === "failed") status(tr("shop.bar.failed"), ORANGE);
            else if (want.kind === "applied") status(tr("shop.bar.applied", { version: String(want.r.to) }), GREEN);
            else if (want.kind === "stuck") status(tr("shop.bar.stuck", { version: String(want.r.to) }), ORANGE);
            else if (want.kind === "button") statusBox = checkButton(strip, sc, padR) || what;
            capName(
                strip,
                statusBox,
                padL + padR,
                nameLabel,
                [idLabel, ver],
                () => {
                    wholeWidths(join.split ? [nameLabel, idLabel, ver] : [nameLabel]);
                },
                0,
                join
            );
            wholeLeft(strip);
            shrinkPane(shop, cats);
            stripKey = key;
        } catch (e) {
            error("Couldn't draw the version bar", e);
            strip = null;
            stripKey = "";
        }
    }
    const FOOT_PAD_R = 10.7;
    const RES_HEIGHTS = [720, 768, 900, 1050, 1080, 1200, 1440, 1600, 1664, 2160];
    function resClass(scale) {
        const h = 1080 * scale;
        for (let i = 0; i < RES_HEIGHTS.length; i++) if (Math.abs(h / RES_HEIGHTS[i] - 1) <= 0.015) return "GemRes" + RES_HEIGHTS[i];
        return "";
    }
    function checkButton(strip, sc, padR) {
        const holder = $.CreatePanel("Panel", strip, "GemCheckHolder");
        let loaded = false;
        try {
            loaded = holder.BLoadLayout(PARTS_LAYOUT, false, false);
        } catch (e) {}
        if (!loaded) {
            try {
                holder.DeleteAsync(0);
            } catch (e) {}
            error("Couldn't show the update button");
            return null;
        }
        const hs = holder.style;
        hs.width = "100%";
        hs.height = "100%";
        hs.margin = "0px " + (FOOT_PAD_R - padR) + "px 0px 0px";
        hs.ignoreParentFlow = true;
        holder.hittest = false;
        const cls = resClass(sc);
        if (cls) holder.AddClass(cls);
        const btn = $.CreatePanel("Panel", holder, "GemCheck");
        btn.AddClass("GemSettings");
        const frame = $.CreatePanel("Panel", btn, "");
        frame.AddClass("GemSettingsFrame");
        frame.hittest = false;
        const text = $.CreatePanel("Label", btn, "");
        text.AddClass("GemSettingsText");
        text.hittest = false;
        text.text = tr("shop.bar.check");
        const icon = $.CreatePanel("Panel", btn, "");
        icon.AddClass("GemSettingsIcon");
        icon.hittest = false;
        icon.style.backgroundImage = 'url("' + BuildGemCheck.iconUrl(sc) + '")';
        btn.hittest = true;
        btn.style.cursor = "pointer";
        btn.SetPanelEvent("onactivate", pressCheck);
        placeCheck(btn, 0);
        return btn;
    }
    function placeCheck(btn, tries) {
        life.schedule(0, () => {
            try {
                if (!valid(btn)) return;
                const foot = btn.GetParent();
                const sc = foot.actualuiscale_y || 1;
                const H = foot.actuallayoutheight;
                if (!(H > 0) || !(btn.actuallayoutwidth > 0)) {
                    if (tries < 5) placeCheck(btn, tries + 1);
                    return;
                }
                BuildGemCheck.place(btn.GetChild(0), btn.GetChild(1), btn.GetChild(2), sc, H, foot.BHasClass("GemRes1080"));
                const text = btn.GetChild(1);
                measureAgain(text, 0);
            } catch (e) {
                error("Couldn't show the update button", e);
            }
        });
    }
    function measureAgain(label, round) {
        if (!valid(label) || round >= 5) return;
        label.AddClass("GemSettingsMeasure");
        life.schedule(0, () => {
            if (!valid(label)) return;
            label.RemoveClass("GemSettingsMeasure");
            life.schedule(0, () => {
                measureAgain(label, round + 1);
            });
        });
    }

    const SYNC_URL = /^https:\/\//.test(String(config.syncUrl || "")) ? String(config.syncUrl).replace(/\/+$/, "") : "";
    const RELAY_URL = /^https:\/\//.test(String(config.relayUrl || "")) ? String(config.relayUrl) : "";
    const SYNC_S = 15;
    const SYNC_IDLE_S = 300;
    const SYNC_FIRST_S = 20;
    const SYNC_ANSWER_MS = 25000;
    const MAX_PARTS = 2000;
    const LINE_ANSWER_MS = 40000;
    const VERIFY_ANSWER_MS = 45000;
    const ROUND_ANSWER_MS = 45000;
    function answerMs(cmd) {
        const c = cmd && cmd.cmd;
        return c === "sync-line"
            ? LINE_ANSWER_MS
            : c === "sync-verify"
              ? VERIFY_ANSWER_MS
              : c === "sync"
                ? ROUND_ANSWER_MS
                : SYNC_ANSWER_MS;
    }
    const SYNC_EARLY_S = 1;
    const SYNC_EARLY_GAP_MS = 1000;
    const syncStartedAt = Date.now();
    const SYNC_RETRY_MS = [15000, 30000, 60000, 120000, 300000];
    const FETCH_TRIES = 4;
    const FETCH_WAIT_MS = 30000;
    const FETCH_WAIT_MAX_MS = 600000;
    const USE_LOOK_S = 0.3;
    const USE_LOOKS = 10;
    const SYNC_GAP_MS = 1200;
    const SYNC_GAP_OPEN_MS = 2500;
    let syncToasts = null;
    let filterPanel = null;
    function filteredName(s) {
        try {
            if (!valid(filterPanel)) {
                filterPanel = life.own($.CreatePanel("Panel", hudRoot(), ""));
                filterPanel.style.visibility = "collapse";
            }
            filterPanel.SetDialogVariable("bb_name", s);
            const out = String($.Localize("{g:citadel_filtered_string:bb_name}", filterPanel));
            return out.indexOf("citadel_filtered_string") >= 0 ? s : out;
        } catch (e) {
            return s;
        }
    }
    try {
        if (typeof BuildGemToasts === "object") {
            syncToasts = BuildGemToasts.create({
                filter: filteredName,
                post: function (t) {
                    if (typeof BuildGemToasts.deliver === "function") BuildGemToasts.deliver(t, hudRoot());
                }
            });
        }
    } catch (e) {
        syncToasts = null;
    }
    const ENTITIES = { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">" };
    function plainText(s) {
        return String(s || "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, code) => {
            if (code.charAt(0) !== "#") return ENTITIES[code.toLowerCase()] || whole;
            const n = code.charAt(1).toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
            return n > 0 ? String.fromCharCode(n) : whole;
        });
    }
    const PANE_AGAIN_MS = 30000;
    const paneSaid = {};
    const paneAsked = {};
    function paneShows(id) {
        return valid(sel) && valid(selDetails) && num(dvar(selDetails, "{d:selected_hero_build_id}")) === id;
    }
    function paneNote(id) {
        const av = selDetails.FindChildTraverse("AuthorAvatar");
        delete paneAsked[id];
        return (paneSaid[id] = {
            author: String(valid(av) ? av.accountid : "").replace(/[^0-9]/g, ""),
            valve: valid(av) && String(av.accountid) === "0",
            name: plainText(dvar(selDetails, "{s:selected_hero_build_name}")),
            stamp: seenStamp()
        });
    }
    function paneOf(id) {
        if (job || sync.fetch || sync.peek) return null;
        try {
            const k = paneSaid[id];
            if (!k || k.stamp !== seenStamp()) paneAsk(id);
            return k || null;
        } catch (e) {
            return null;
        }
    }
    function paneAsk(id) {
        const t = Date.now();
        if (paneAsked[id] && t - paneAsked[id] < PANE_AGAIN_MS) return;
        const s = selector();
        if (!s) return;
        paneAsked[id] = t;
        try {
            $.DispatchEvent("CitadelBuildBrowserSelectBuild", s, id, 0);
        } catch (e) {
            return;
        }
        life.schedule(LOOK_S, () => {
            try {
                if (!job && !sync.fetch && !sync.peek && paneShows(id)) paneNote(id);
            } catch (e) {}
        });
    }
    function buildName(id) {
        const k = paneOf(id);
        return k ? k.name : "";
    }
    function valveBuild(id) {
        const k = paneOf(id);
        return !!(k && k.valve);
    }
    function toastSettled(it, outcome, why, name) {
        try {
            if (!syncToasts) return;
            if (name === undefined) name = buildName(it.build);
            if (it.valve !== true && valveBuild(it.build)) it.valve = true;
            syncToasts.settled(it, outcome, why, name);
        } catch (e) {}
    }
    const sync = {
        view: null,
        holder: null,
        out: null,
        queue: [],
        seq: 0,
        nextAt: Date.now() + SYNC_EARLY_S * 1000,
        key: "",
        keyId: 0,
        candidates: [],
        full: false,
        keySearched: false,
        found: [],
        keyLook: "",
        reqAt: 0,
        statusText: "",
        asking: false,
        optedIn: false,
        refused: false,
        everOptedIn: false,
        results: [],
        noted: {},
        pushed: false,
        retryAt: Infinity,
        unsent: 0,
        failed: 0,
        owed: false,
        baseTries: {},
        wasEditing: false,
        keyAfterMatch: false,
        done: {},
        known: {},
        tries: {},
        heroIds: {},
        sentSeen: {},
        lastIntents: [],
        account: "",
        avatar: null,
        seenKey: "",
        lastState: "",
        fetch: null,
        work: [],
        acting: false,
        woken: false,
        curSince: {},
        selfUse: {},
        curHero: "",
        curBuild: 0,
        buildOf: {},
        guesses: {},
        scene: { id: 0, shown: "", since: 0 }
    };
    function localAccount() {
        if (sync.account) return sync.account;
        try {
            const r = hudRoot();
            if (!valid(sync.avatar) && valid(r)) {
                sync.avatar = life.own($.CreatePanel("CitadelAvatarImage", r, "", { accountid: "local" }));
                sync.avatar.style.visibility = "collapse";
            }
            const got = String(valid(sync.avatar) ? sync.avatar.accountid : "").replace(/[^0-9]/g, "");
            if (got && got !== "0") {
                sync.account = got;
                sync.avatar.DeleteAsync(0);
                sync.avatar = null;
            }
        } catch (e) {}
        return sync.account;
    }
    function seenByBrowser() {
        try {
            const m = popups();
            return valid(m) ? JSON.parse(m.GetAttributeString("build_gem_sync_seen", "") || "{}") || {} : {};
        } catch (e) {
            return {};
        }
    }
    function seenStamp() {
        const m = popups();
        if (!valid(m)) return "";
        return m.GetAttributeString("build_gem_sync_seen_at", "") || m.GetAttributeString("build_gem_sync_seen", "");
    }
    function heroShown() {
        return dvar(builds(), "{s:hero_name}");
    }
    function clsName(cls) {
        let n = "";
        try {
            n = cls ? $.Localize("#" + cls) : "";
        } catch (e) {}
        return n && n.charAt(0) !== "#" ? String(n) : cls || "";
    }
    function heroWords(it) {
        return clsName(it.heroCls) || it.heroName || "the hero";
    }
    let classesKept = { at: 0, list: [] };
    const classesNoted = [];
    function knownClasses() {
        const t = Date.now();
        if (t - classesKept.at < 3000 && classesKept.list.length) return classesKept.list;
        const out = [];
        const add = function (c) {
            if (typeof c === "string" && /^hero_[a-z0-9_]+$/.test(c) && out.indexOf(c) < 0) out.push(c);
        };
        [keptAnswer("build_gem_heroes"), keptAnswer("build_gem_registry")].forEach(k => {
            ((k && k.data && k.data.heroes) || []).forEach(h => {
                if (h) add(h.cls);
            });
        });
        Object.keys(sync.heroIds).forEach(add);
        const seen = seenByBrowser();
        Object.keys(seen).forEach(id => {
            if (seen[id]) add(seen[id].cls);
        });
        classesNoted.forEach(add);
        classesKept = { at: t, list: out };
        return out;
    }
    let classLast = "";
    function classOf(p) {
        if (!valid(p)) return "";
        try {
            if (classLast && p.BHasClass(classLast)) return classLast;
        } catch (e) {}
        const cs = knownClasses();
        for (let i = 0; i < cs.length; i++) {
            try {
                if (p.BHasClass(cs[i])) {
                    classLast = cs[i];
                    return cs[i];
                }
            } catch (e) {}
        }
        return "";
    }
    function shopClass() {
        return classOf(heroShop());
    }
    function heroKeyNow() {
        const c = shopClass();
        return c || (heroShown() ? "name:" + heroShown() : "");
    }
    function intentKey(it) {
        return it.heroCls || "name:" + heroWords(it);
    }
    function keptFor(map, it) {
        const k = map[intentKey(it)];
        return k !== undefined ? k : map["name:" + heroWords(it)];
    }
    function isHere(h) {
        return h && h.cls ? shopClass() === h.cls : !!h && heroShown() === h.name && shopShows(h.name);
    }
    function heroByClass(cls) {
        if (!cls) return null;
        const lists = [keptAnswer("build_gem_heroes"), keptAnswer("build_gem_registry")];
        for (let i = 0; i < lists.length; i++) {
            const hs = (lists[i] && lists[i].data && lists[i].data.heroes) || [];
            for (let j = 0; j < hs.length; j++) if (hs[j] && hs[j].cls === cls && hs[j].id > 0) return { id: Number(hs[j].id), cls };
        }
        if (sync.heroIds[cls] > 0) return { id: sync.heroIds[cls], cls };
        const seen = seenByBrowser();
        const ids = Object.keys(seen);
        for (let k = 0; k < ids.length; k++) if (seen[ids[k]] && seen[ids[k]].cls === cls) return { id: Number(ids[k]), cls };
        return null;
    }
    function browserBusy() {
        return browserOpen() || Date.now() - browserSeenAt < AFTER_BROWSER_MS;
    }
    let browserWas = false;
    function browserSeen() {
        const open = browserOpen();
        if (open || browserWas) browserSeenAt = Date.now();
        browserWas = open;
    }
    function playedHero(seen) {
        let j;
        const shown = heroShown();
        if (!shown) return 0;
        const found = [];
        const ids = Object.keys(seen);
        for (let i = 0; i < ids.length; i++)
            if (seen[ids[i]] && seen[ids[i]].cls && clsName(seen[ids[i]].cls) === shown)
                found.push({ id: Number(ids[i]), cls: seen[ids[i]].cls });
        const cls = Object.keys(sync.heroIds);
        for (j = 0; j < cls.length; j++)
            if (clsName(cls[j]) === shown && !found.some(f => f.cls === cls[j])) found.push({ id: sync.heroIds[cls[j]], cls: cls[j] });
        const one = oneHero(found);
        if (one) return one.id;
        const s = sync.scene;
        return s.id > 0 && s.shown === shown && Date.now() - s.since >= SCENE_STEADY_MS && (!found.length || found.some(f => f.id === s.id))
            ? s.id
            : 0;
    }
    function oneHero(found) {
        if (found.length === 1) return found[0];
        const shop = heroShop();
        for (let i = 0; valid(shop) && i < found.length; i++) {
            try {
                if (found[i].cls && shop.BHasClass(found[i].cls)) return found[i];
            } catch (e) {}
        }
        return null;
    }
    const SCENE_STEADY_MS = 2000;
    const SCENE_FIND_MS = 30000;
    let sceneKept = { panel: null, shop: null, at: 0 };
    function sceneHero() {
        try {
            const shop = heroShop();
            if (!valid(shop)) return 0;
            const t = Date.now();
            let id = 0;
            if (sceneKept.shop === shop && valid(sceneKept.panel) && t - sceneKept.at < SCENE_FIND_MS)
                id = Number(sceneKept.panel.heroid) || 0;
            if (!id) {
                const scene = sources.scene(shop);
                sceneKept = { panel: valid(scene) ? scene : null, shop, at: t };
                id = valid(scene) ? Number(scene.heroid) || 0 : 0;
            }
            return id;
        } catch (e) {
            return 0;
        }
    }
    function favState(build, hero, seen) {
        const h = seen[hero];
        let snap = null;
        let snapAt = 0;
        if (h) {
            snapAt = Number(h.at) || 0;
            if ((h.unsure || []).indexOf(build) >= 0) snap = null;
            else if ((h.favs || []).indexOf(build) >= 0) snap = true;
            else if (h.exact) snap = false;
            else if (h.complete && (h.ours || []).indexOf(build) >= 0) snap = false;
        }
        const k = sync.known[build];
        if (k && k.at >= snapAt) return k.fav;
        return snap;
    }
    const SEL_TRUST_MS = 10000;
    function playedBuild(played, cur) {
        const h = heardSel;
        if (h && played && cur && h.hero === played && h.build !== cur && Date.now() - h.at < SEL_TRUST_MS) return 0;
        return cur;
    }
    const seenKept = { stamp: null, seen: {} };
    function seenByStamp() {
        const s = seenStamp();
        if (s !== seenKept.stamp) {
            seenKept.stamp = s;
            seenKept.seen = seenByBrowser();
        }
        return seenKept.seen;
    }
    function playedState() {
        const cur = inUseForSync();
        const played = playedHero(seenByStamp());
        return heroShown() + "|" + played + "|" + playedBuild(played, cur);
    }
    function seenToSend() {
        const seen = seenByBrowser();
        const out = [];
        const played = playedHero(seen);
        const cur = playedBuild(played, inUseForSync());
        const t = Date.now();
        const needBase = {};
        const since = sync.curSince[heroKeyNow()] || 0;
        sync.lastIntents.forEach(it => {
            if (it.kind === "use" && !useBase(it)) needBase[it.hero] = true;
        });
        const push = function (entry) {
            const key = JSON.stringify([entry.favs, entry.unsure, entry.active, entry.priv || null, entry.published || null]);
            if (sync.sentSeen[entry.hero] !== key || (needBase[entry.hero] && entry.hero === played && entry.active)) {
                entry.key = key;
                out.push(entry);
            }
        };
        Object.keys(seen).forEach(hero => {
            const s = seen[hero] || {};
            const id = Number(hero);
            const snapAt = Number(s.at) || 0;
            const favs = (s.favs || []).slice();
            const unsure = (s.unsure || []).slice();
            const spoke = s.exact ? null : (s.ours || []).filter(b => unsure.indexOf(b) < 0);
            Object.keys(sync.known).forEach(b => {
                const k = sync.known[b];
                const n = Number(b);
                const fav = k.fav;
                if (k.hero !== id) return;
                if (k.at < snapAt) {
                    if (s.exact) return;
                    if ((s.ours || []).indexOf(n) >= 0) return;
                }
                const u = unsure.indexOf(n);
                const f = favs.indexOf(n);
                if (u >= 0) unsure.splice(u, 1);
                if (fav && f < 0) favs.push(n);
                if (!fav && f >= 0) favs.splice(f, 1);
                if (spoke && spoke.indexOf(n) < 0) spoke.push(n);
            });
            const here = id === played && cur > 0;
            const e = { hero: id, favs, unsure, active: here ? cur : Number(s.active) || 0, at: here ? t : snapAt };
            if (spoke) e.spoke = spoke;
            if (here && since > 0) e.changedAgo = t - since;
            const pv = privToSend(s.priv ? s.priv.concat(madeSince(id, snapAt, s.priv)) : null);
            if (pv) e.priv = pv;
            if (s.published && s.published.length) e.published = s.published;
            push(e);
        });
        if (played && !seen[played] && cur > 0) {
            const e = { hero: played, favs: null, unsure: [], active: cur, at: t };
            if (since > 0) e.changedAgo = t - since;
            push(e);
        }
        return out;
    }
    function madeSince(hero, since, list) {
        const read = privateRead();
        const out = [];
        ((read && read.builds) || []).forEach(b => {
            if (b.hero === hero && b.at > since && !list.some(p => p.id === b.id)) out.push({ id: b.id });
        });
        return out;
    }
    function privToSend(list) {
        if (!list || !sync.key) return null;
        const read = privateRead();
        const byId = {};
        const out = [];
        ((read && read.builds) || []).forEach(b => {
            byId[b.id] = b;
        });
        list.forEach(p => {
            const b = byId[p.id];
            if (!b || !(b.sort > 0)) {
                out.push({ id: p.id });
                return;
            }
            const e = { id: p.id, code: privCode(sync.key, p.id, b.name, b.sort), updated: b.sort };
            if (b.name) e.name = b.name;
            out.push(e);
        });
        return out;
    }
    const PRIV_CHANGED = tr("syncnote.skipped.privateChanged");
    function privChanged(it) {
        if (num(dvar(selDetails, "{d:selected_hero_build_id}")) !== it.build) return PRIV_CHANGED;
        const av = valid(selDetails) ? selDetails.FindChildTraverse("AuthorAvatar") : null;
        const author = String(valid(av) ? av.accountid : "").replace(/[^0-9]/g, "");
        if (num(dvar(selDetails, "{i:selected_hero_build_version}")) !== 0 || !author || author !== String(localAccount() || ""))
            return PRIV_CHANGED;
        const sort = privSort(dvar(selDetails, "{t:d:t:last_updated_time}"), dvar(selDetails, "{t:d:last_updated_time}"));
        if (!(sort > 0)) return PRIV_CHANGED;
        return privCode(sync.key, it.build, dvar(selDetails, "{s:selected_hero_build_name}"), sort) === it.code ? "" : PRIV_CHANGED;
    }
    function useBase(it) {
        return it.base && typeof it.base.active === "number" && it.base.active > 0 ? it.base.active : null;
    }

    const LOOK_S = 0.05;
    const KEY_FETCH_TURN_MS = 15000;
    function lookUp(id, done) {
        const s = selector();
        if (!s || job || sync.fetch || sync.peek) {
            done(false, true);
            return;
        }
        try {
            $.DispatchEvent("CitadelBuildBrowserSelectBuild", s, id, 0);
        } catch (e) {
            done(false, false);
            return;
        }
        sync.peek = true;
        life.schedule(LOOK_S, () => {
            sync.peek = false;
            let have = false;
            try {
                have = num(dvar(selDetails, "{d:selected_hero_build_id}")) === id;
                if (have) paneNote(id);
            } catch (e) {}
            done(have, false);
        });
    }

    const PRIV_MAX = 1000;
    const priv = { toRead: [], reading: false, wasOpen: false, heldBack: false, heroOf: {} };
    function hookEditor() {
        if (inMatch()) return;
        const b = builds();
        if (!valid(b)) return;
        let buttons = [];
        try {
            buttons = b.FindChildrenWithClassTraverse("EditModeButton") || [];
        } catch (e) {
            buttons = [];
        }
        buttons.forEach(p => {
            try {
                if (p.GetAttributeString("build_gem_hooked", "")) return;
                p.SetAttributeString("build_gem_hooked", "1");
                const parent = p.GetParent();
                const save = valid(parent) && parent.id === "SaveChangesSection" && !p.BHasClass("Warning");
                life.listen("Activated", p, () => {
                    if (save) copiesMoment("save");
                    life.schedule(1.5, () => {
                        privToReadSoon(selected().id, playedHero(seenByStamp()));
                        wake();
                    });
                });
            } catch (e) {}
        });
    }
    function privToReadSoon(id, hero) {
        id = Number(id) || 0;
        if (hero > 0 && id > 0) priv.heroOf[id] = hero;
        if (id >= 2 && id <= PRIV_MAX && priv.toRead.indexOf(id) < 0) priv.toRead.push(id);
    }
    function privTick() {
        hookEditor();
        hookOwnCopies();
        const open = browserOpen();
        if (open && !priv.wasOpen) priv.heldBack = false;
        if (open) priv.heldBack = privYield();
        if (!open && priv.wasOpen && !priv.heldBack && !privYield()) copiesMoment("close");
        priv.wasOpen = open;
        if (!priv.toRead.length || priv.reading || job || sync.fetch || sync.peek || privYield()) return;
        priv.reading = true;
        readOnePrivate(priv.toRead.shift(), () => {
            priv.reading = false;
        });
    }
    function freshLookUp(id, done) {
        if (num(dvar(selDetails, "{d:selected_hero_build_id}")) !== id) {
            lookUp(id, done);
            return;
        }
        const away = sync.keyId && sync.keyId !== id ? sync.keyId : selected().id !== id ? selected().id : 0;
        if (!away) {
            done(false, false);
            return;
        }
        lookUp(away, (have, busy) => {
            if (busy) {
                done(false, true);
                return;
            }
            if (!have) {
                done(false, false);
                return;
            }
            lookUp(id, done);
        });
    }
    function privYield() {
        return !!scan || !!sync.scanWanted || popBusy() || flowBusy() || inMatch();
    }
    function readOnePrivate(id, done) {
        const me = String(localAccount() || "");
        freshLookUp(id, (have, busy) => {
            if (busy) {
                life.schedule(0.2, () => {
                    readOnePrivate(id, done);
                });
                return;
            }
            let b = null;
            if (have) {
                const name = dvar(selDetails, "{s:selected_hero_build_name}");
                const ver = num(dvar(selDetails, "{i:selected_hero_build_version}"));
                const av = valid(selDetails) ? selDetails.FindChildTraverse("AuthorAvatar") : null;
                const author = String(valid(av) ? av.accountid : "").replace(/[^0-9]/g, "");
                if (
                    ver === 0 &&
                    me &&
                    author === me &&
                    id !== sync.keyId &&
                    name !== BuildGemSyncKey.KEY_NAME &&
                    name !== BuildGemSyncKey.PROOF_NAME
                ) {
                    b = {
                        id,
                        name,
                        updated: dvar(selDetails, "{t:l:t:m:last_updated_time}"),
                        sort: privSort(dvar(selDetails, "{t:d:t:last_updated_time}"), dvar(selDetails, "{t:d:last_updated_time}"))
                    };
                }
            }
            const read = privateRead() || { builds: [] };
            const was = JSON.stringify((read.builds || []).filter(x => x.id === id)[0] || null);
            const builds = (read.builds || []).filter(x => x.id !== id);
            if (b && priv.heroOf[id]) {
                b.hero = priv.heroOf[id];
                b.at = Date.now();
            }
            delete priv.heroOf[id];
            if (b) builds.push(b);
            try {
                const m = popups();
                if (valid(m)) m.SetAttributeString("build_gem_private", JSON.stringify({ at: Date.now(), key: sync.keyId || 0, builds }));
            } catch (e) {}
            if (JSON.stringify(b) !== was) sync.nextAt = Math.min(sync.nextAt, Date.now() + 1000);
            done(b);
        });
    }
    function privSort(days, clock) {
        const d = String(days || "").match(/\d+/g);
        const c = String(clock || "").match(/\d+/g);
        if (!d || !d.length) return 0;
        const s = Number(d[0]) * 86400;
        const n = c ? c.length : 0;
        if (n >= 3 || (n === 2 && !(d.length >= 3 && Number(d[d.length - 1]) !== Number(c[0])))) {
            return s + (n >= 3 ? Number(c[n - 3]) * 3600 : 0) + Number(c[n - 2]) * 60 + Number(c[n - 1]);
        }
        return d.length >= 3 ? s + Number(d[1]) * 3600 + Number(d[2]) * 60 : 0;
    }
    function privCode(key, id, name, sort) {
        const text = key + "|" + id + "|" + name + "|" + sort;
        let kept = privCode.kept || (privCode.kept = { n: 0, of: {} });
        const had = kept.of[text];
        if (typeof had === "string") return had;
        if (kept.n >= 2000) kept = privCode.kept = { n: 0, of: {} };
        kept.n++;
        return (kept.of[text] = sha256Hex(text).slice(0, 12));
    }
    function sha256Hex(text) {
        const K = [
            0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01,
            0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
            0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
            0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
            0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08,
            0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
            0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
        ];
        const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
        const ror = function (v, n) {
            return (v >>> n) | (v << (32 - n));
        };
        const bytes = [];
        let i;
        let t;
        for (i = 0; i < text.length; i++) {
            let c = text.charCodeAt(i);
            if (c >= 0xd800 && c < 0xdc00 && i + 1 < text.length) {
                const lo = text.charCodeAt(i + 1);
                if (lo >= 0xdc00 && lo < 0xe000) {
                    c = 0x10000 + ((c - 0xd800) << 10) + (lo - 0xdc00);
                    i++;
                }
            }
            if (c >= 0xd800 && c < 0xe000) c = 0xfffd;
            if (c < 0x80) bytes.push(c);
            else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 63));
            else if (c < 0x10000) bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
            else bytes.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        }
        const bits = bytes.length * 8;
        bytes.push(0x80);
        while (bytes.length % 64 !== 56) bytes.push(0);
        const hi = Math.floor(bits / 4294967296);
        const lo32 = bits >>> 0;
        bytes.push(
            (hi >>> 24) & 255,
            (hi >>> 16) & 255,
            (hi >>> 8) & 255,
            hi & 255,
            (lo32 >>> 24) & 255,
            (lo32 >>> 16) & 255,
            (lo32 >>> 8) & 255,
            lo32 & 255
        );
        const w = new Array(64);
        for (let off = 0; off < bytes.length; off += 64) {
            for (t = 0; t < 16; t++)
                w[t] = (bytes[off + 4 * t] << 24) | (bytes[off + 4 * t + 1] << 16) | (bytes[off + 4 * t + 2] << 8) | bytes[off + 4 * t + 3];
            for (t = 16; t < 64; t++) {
                const x = w[t - 15];
                const y = w[t - 2];
                w[t] = (w[t - 16] + (ror(x, 7) ^ ror(x, 18) ^ (x >>> 3)) + w[t - 7] + (ror(y, 17) ^ ror(y, 19) ^ (y >>> 10))) | 0;
            }
            let a = H[0];
            let b = H[1];
            let cc = H[2];
            let d = H[3];
            let e = H[4];
            let f = H[5];
            let g = H[6];
            let h = H[7];
            for (t = 0; t < 64; t++) {
                const t1 = (h + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0;
                const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & cc) ^ (b & cc))) | 0;
                h = g;
                g = f;
                f = e;
                e = (d + t1) | 0;
                d = cc;
                cc = b;
                b = a;
                a = (t1 + t2) | 0;
            }
            H[0] = (H[0] + a) | 0;
            H[1] = (H[1] + b) | 0;
            H[2] = (H[2] + cc) | 0;
            H[3] = (H[3] + d) | 0;
            H[4] = (H[4] + e) | 0;
            H[5] = (H[5] + f) | 0;
            H[6] = (H[6] + g) | 0;
            H[7] = (H[7] + h) | 0;
        }
        let hex = "";
        for (i = 0; i < 8; i++) hex += ("00000000" + (H[i] >>> 0).toString(16)).slice(-8);
        return hex;
    }

    const MOMENT_MS = 15000;
    const COPY_GAP_S = 0.05;
    const KEPT_REFUSALS = ["too big", "unreadable", "wrong build", "not yours", "not private", "no hero"];
    const copies = {
        on: false,
        site: false,
        toldAt: 0,
        wrote: null,
        want: [],
        heardAt: 0,
        moment: null,
        kept: {},
        refused: {},
        reading: false,
        ownCopyAt: 0,
        box: null,
        shopCopy: null
    };
    const PRIV_TELL_MS = 60000;
    function fullOf(list, key) {
        const same = (list || []).filter(c => c && c.key === key);
        return same.length > 0 && same.every(c => c.full === true);
    }
    function copiesFrom() {
        const was = copies.on;
        copies.on = copies.site === "unavailable" ? "unavailable" : sync.keySearched && sync.full === true && copies.site === true;
        if (copies.on !== true) copies.moment = null;
        return was;
    }
    function privState() {
        return copies.site === "unavailable" ? "unavailable" : !sync.keySearched ? "looking" : sync.full === true;
    }
    function tellChoice() {
        if (
            !sync.keySearched ||
            !sync.key ||
            !sync.optedIn ||
            copies.site === "unavailable" ||
            (copies.site === true) === (sync.full === true)
        )
            return;
        if (popBusy() || flowBusy()) return;
        const t = Date.now();
        const on = sync.full === true;
        const key = sync.key;
        const account = localAccount();
        if (!account || t - (copies.toldAt || 0) < PRIV_TELL_MS) return;
        copies.toldAt = t;
        pageAsk({ v: 1, cmd: "sync-private-setting", account: Number(account), key, base: SYNC_URL, on }, a => {
            if (!a || a.state !== "on" || key !== sync.key) return;
            copies.site = a.on === true;
            copiesFrom();
            writePrivStatus();
        });
    }
    function copiesMoment(kind) {
        if (copies.on !== true) return;
        copies.moment = { kind, at: Date.now() };
        sync.nextAt = Math.min(sync.nextAt, Date.now());
        wake();
    }
    function ownCopyAt() {
        let marked = 0;
        try {
            const m = popups();
            marked = valid(m) ? Number(m.GetAttributeString("build_gem_own_copy", "")) || 0 : 0;
        } catch (e) {
            marked = 0;
        }
        return Math.max(copies.ownCopyAt, marked);
    }
    function privateRead() {
        try {
            const m = popups();
            return valid(m) ? JSON.parse(m.GetAttributeString("build_gem_private", "") || "null") : null;
        } catch (e) {
            return null;
        }
    }
    function privToRead(want, moment, refused, now) {
        if (!moment || now - moment.at > MOMENT_MS) return [];
        return (want || []).filter(w => w && w.id > 0 && !(refused && refused[w.id] === w.updated)).map(w => w.id);
    }
    const quietCopy = feature.createQuietCopy(life, shopPanel);
    function readPrivateCode(id) {
        const r = hudRoot();
        let code = "";
        if (!valid(copies.box) && valid(r)) {
            copies.box = life.own($.CreatePanel("TextEntry", r, "", { multiline: true }));
            try {
                copies.box.style.width = "1px";
                copies.box.style.height = "1px";
                copies.box.style.opacity = "0";
                copies.box.hittest = false;
            } catch (e) {}
        }
        const box = copies.box;
        if (!valid(box) || !valid(selDetails)) return "";
        try {
            $.DispatchEvent("CopyStringToClipboard", "", box);
            quietCopy(() => {
                $.DispatchEvent("CitadelCopySelectedBuildContentsToClipboard", selDetails, id);
            });
            box.text = "";
            $.DispatchEvent("TextEntryInsertFromClipboard", box);
            code = String(box.text || "");
        } catch (e) {
            code = "";
        } finally {
            try {
                $.DispatchEvent("CopyStringToClipboard", "", box);
                box.text = "";
            } catch (e) {}
        }
        return code;
    }
    function hookOwnCopies() {
        if (inMatch()) return;
        const hook = function (p) {
            if (!valid(p)) return;
            try {
                if (p.GetAttributeString("build_gem_hooked", "")) return;
                p.SetAttributeString("build_gem_hooked", "1");
                life.listen("Activated", p, () => {
                    copies.ownCopyAt = Date.now();
                });
            } catch (e) {}
        };
        if (!valid(copies.shopCopy)) {
            const shop = heroShop();
            copies.shopCopy = valid(shop) ? sources.button("CopyToClipboardButton", shop) : null;
            hook(copies.shopCopy);
        }
        if (browserOpen()) {
            const m = openSelector();
            hook(valid(m) ? m.FindChildTraverse("CopyToClipboardBuildButton") : null);
        }
    }
    let tellDue = false;
    function tellBrowsers() {
        if (tellDue) return;
        tellDue = true;
        life.schedule(0, () => {
            tellDue = false;
            const m = popups();
            if (!valid(m)) return;
            for (let i = 0; i < m.GetChildCount(); i++) {
                const p = m.GetChild(i);
                if (!valid(p) || p.paneltype !== "PopupBuildBrowser") continue;
                try {
                    p.SetAttributeInt("gem_news_sync", p.GetAttributeInt("gem_news_sync", 0) + 1);
                    const ear = p.FindChildTraverse("GemEar");
                    const told = valid(ear) ? ear : p;
                    told.SetHasClass("GemNews", !told.BHasClass("GemNews"));
                } catch (e) {}
            }
        });
    }
    function writePrivStatus() {
        const state = privState();
        if (state === copies.wrote) return;
        try {
            const m = popups();
            if (valid(m)) {
                m.SetAttributeString("build_gem_sync_priv", JSON.stringify({ state, at: Date.now() }));
                copies.wrote = state;
            }
            tellBrowsers();
        } catch (e) {}
    }
    function copiesTick() {
        if (copies.on !== true || copies.reading || !copies.moment) return;
        const t = Date.now();
        if (t - copies.moment.at > MOMENT_MS) {
            copies.moment = null;
            return;
        }
        if (privYield() || priv.reading || priv.toRead.length) return;
        if (ownCopyAt() >= copies.moment.at) {
            copies.moment = null;
            return;
        }
        const read = privateRead();
        const after = copies.moment.kind === "save" ? (read && read.at > copies.moment.at ? read.at : 0) : copies.moment.at;
        if (!after) return;
        if (!(copies.heardAt > after)) {
            sync.nextAt = Math.min(sync.nextAt, t);
            return;
        }
        const moment = copies.moment;
        const ids = privToRead(copies.want, moment, copies.refused, t);
        copies.moment = null;
        if (ids.length) readCopies(ids, moment);
    }
    function mayRead(moment) {
        const t = Date.now();
        return !(privYield() || editing() || copies.on !== true || t - moment.at > MOMENT_MS || ownCopyAt() >= moment.at);
    }
    function readCopies(ids, moment) {
        const me = String(localAccount() || "");
        let i = 0;
        copies.reading = true;
        (function next() {
            if (i >= ids.length || !mayRead(moment)) {
                copies.reading = false;
                return;
            }
            readOnePrivate(ids[i++], b => {
                if (!b || !(b.sort > 0)) {
                    life.schedule(COPY_GAP_S, next);
                    return;
                }
                const code = readPrivateCode(b.id);
                let d = null;
                try {
                    d = code && typeof BUILD_GEM_ANNOTATIONS !== "undefined" ? BUILD_GEM_ANNOTATIONS.decode(code) : null;
                } catch (e) {
                    d = null;
                }
                if (d && d.id === b.id && String(d.author) === me && d.version === 0 && d.updated === b.sort)
                    sendCopy({ id: b.id, updated: b.sort, name: b.name, code });
                else error("Couldn't read private build " + b.id);
                life.schedule(COPY_GAP_S, next);
            });
        })();
    }
    function keptAgain() {
        if (!sync.pushed) return;
        copies.keptFails = Math.min((copies.keptFails || 0) + 1, SYNC_RETRY_MS.length);
        sync.nextAt = Math.min(sync.nextAt, Date.now() + SYNC_RETRY_MS[copies.keptFails - 1]);
        wake();
    }
    function sendCopy(entry) {
        pageAsk({ v: 1, cmd: "sync-private", account: Number(localAccount()), key: sync.key, base: SYNC_URL, builds: [entry] }, answer => {
            if (!answer) {
                copies.kept[entry.id] = entry;
                keptAgain();
                error("Couldn't connect to the site");
                return;
            }
            const refused = (answer.refused || []).filter(x => x && x.id === entry.id)[0];
            if ((answer.stored || []).indexOf(entry.id) >= 0) {
                delete copies.kept[entry.id];
                copies.keptFails = 0;
            } else if (refused) {
                delete copies.kept[entry.id];
                if (KEPT_REFUSALS.indexOf(refused.why) >= 0) copies.refused[entry.id] = entry.updated;
                if ((refused.why === "off" || refused.why === "unavailable") && copies.on === true) {
                    copies.site = refused.why === "off" ? false : "unavailable";
                    copiesFrom();
                    writePrivStatus();
                }
                error("The site couldn't save private build " + entry.id, refused.why);
            } else {
                copies.kept[entry.id] = entry;
                keptAgain();
            }
        });
    }
    function copiesHeard(answer, sentAt) {
        copies.site = answer.privateBuilds === true ? true : answer.privateBuilds === "unavailable" ? "unavailable" : false;
        copiesFrom();
        copies.want = Array.isArray(answer.want) ? answer.want.slice(0, 10) : [];
        copies.heardAt = sentAt || Date.now();
        writePrivStatus();
        tellChoice();
        if (copies.on !== true) return;
        resendKept();
        copiesTick();
    }
    function resendKept() {
        const read = privateRead();
        const sorts = {};
        ((read && read.builds) || []).forEach(b => {
            sorts[b.id] = b.sort;
        });
        Object.keys(copies.kept).forEach(k => {
            const e = copies.kept[k];
            delete copies.kept[k];
            if (copies.on === true && sorts[e.id] === e.updated) sendCopy(e);
        });
    }
    function fetchForSync(id, done) {
        const s = selector();
        if (!s || job || sync.fetch) return false;
        if (Date.now() - lastSentAt < (browserBusy() ? SYNC_GAP_OPEN_MS : SYNC_GAP_MS)) return false;
        try {
            selEntry.text = String(id);
            $.DispatchEvent("CitadelBuildBrowserRefresh", s, true);
        } catch (e) {
            error("Failed to load build " + id, e);
            return false;
        }
        lastSentAt = Date.now();
        const f = (sync.fetch = { id, at: lastSentAt, loadingSeen: hasClass(s, "BuildsLoading"), done, timer: null });
        f.timer = life.schedule(ANSWER_MS / 1000 + 0.05, () => {
            f.timer = null;
            if (sync.fetch === f) pollSyncFetch();
        });
        return true;
    }
    function pollSyncFetch() {
        const f = sync.fetch;
        if (!f) return;
        const s = selector();
        if (!s) {
            fetchOver();
            return;
        }
        if (closeBusyPopup()) {
            fetchOver();
            f.done(false, tr("syncnote.why.networkBusy"), true);
            return;
        }
        const loading = hasClass(s, "BuildsLoading");
        if (loading) f.loadingSeen = true;
        const waited = Date.now() - f.at;
        if (!(f.loadingSeen && !loading) && waited < ANSWER_MS) return;
        let got = false;
        try {
            $.DispatchEvent("CitadelBuildBrowserSelectBuild", s, f.id, 0);
            got = num(dvar(selDetails, "{d:selected_hero_build_id}")) === f.id;
        } catch (e) {}
        if (!got && waited < LATE_MS + 1000) {
            life.schedule(0.4, pollSyncFetch);
            return;
        }
        fetchOver();
        try {
            if (got) paneNote(f.id);
        } catch (e) {}
        f.done(got, got ? "" : tr("syncnote.why.notGot"), false);
    }
    const NOTE = {
        unknown: tr("syncnote.failed.unknownKind"),
        notFetched: tr("syncnote.failed.notFetched"),
        notTaken: tr("syncnote.failed.notTaken"),
        notHeld: tr("syncnote.failed.notHeld")
    };
    const NOTE_SHOWN = {};
    NOTE_SHOWN[NOTE.notFetched] = "toast.change.whyNotFetched";
    NOTE_SHOWN[NOTE.notTaken] = "toast.change.whyNotTaken";
    NOTE_SHOWN[NOTE.notHeld] = "toast.change.whyNotHeld";
    function noteShown(note) {
        return NOTE_SHOWN[note] ? tr(NOTE_SHOWN[note]) : note;
    }
    function result(it, status, note, unchecked) {
        note = note || "";
        for (let i = sync.results.length - 1; i >= 0; i--) if (sync.results[i].id === it.id) sync.results.splice(i, 1);
        if (status === "waiting") {
            if (sync.noted[it.id] === note) return null;
        } else {
            if (status === "failed" && !sync.done[it.id]) toastSettled(it, "failed", noteShown(note));
            sync.done[it.id] = { status, note, unchecked: !!unchecked, madeAt: Date.now() };
        }
        const r = { id: it.id, status, note, madeAt: status === "waiting" ? 0 : sync.done[it.id].madeAt };
        if (unchecked) r.unchecked = true;
        sync.results.push(r);
        return null;
    }
    function resultsToSend(list, now) {
        return list.map(r => {
            const o = { id: r.id, status: r.status, note: r.note };
            if (r.unchecked) o.unchecked = true;
            if (r.madeAt > 0) o.age = Math.max(0, now - r.madeAt);
            return o;
        });
    }
    function wordsToSend(seen, now) {
        return seen.map(s => ({
            hero: s.hero,
            favs: s.favs,
            unsure: s.unsure,
            spoke: s.spoke,
            active: s.active,
            changedAgo: s.changedAgo,
            at: s.at,
            age: s.at > 0 ? Math.max(0, now - s.at) : undefined,
            priv: s.priv,
            published: s.published
        }));
    }
    function hasResult(id) {
        for (let i = 0; i < sync.results.length; i++) if (sync.results[i].id === id) return true;
        return false;
    }
    function inWork(id) {
        for (let i = 0; i < sync.work.length; i++) if (sync.work[i].it.id === id) return true;
        return false;
    }
    function listed(id) {
        for (let i = 0; i < sync.lastIntents.length; i++) if (sync.lastIntents[i].id === id) return true;
        return false;
    }
    function useHeld(it) {
        const shown = heroShown();
        if (!shown || !valid(builds())) return tr("syncnote.waiting.anyHero");
        if (playedNow(it) && editing()) return tr("syncnote.waiting.editing");
        if (BuildGemSyncKey.busy()) return tr("syncnote.waiting.busy");
        return "";
    }
    function selfMade(it, cur) {
        return cur > 0 && keptFor(sync.selfUse, it) === cur;
    }
    function playedNow(it) {
        const c = shopClass();
        return c && it.heroCls ? c === it.heroCls : heroShown() === heroWords(it);
    }

    function changedAfterPress(it) {
        if (it.changedInGame) return true;
        if (!(it.pressedAt > 0)) return true;
        return (keptFor(sync.curSince, it) || 0) > it.pressedAt;
    }
    function otherHeroStop(it) {
        const since = keptFor(sync.curSince, it) || 0;
        if (keptFor(sync.buildOf, it) === it.build) return { status: "applied", note: tr("syncnote.applied.already") };
        if (it.changedInGame) return { status: "skipped", note: tr("syncnote.skipped.changedInGame") };
        if (since && (!(it.pressedAt > 0) || since > it.pressedAt))
            return { status: "skipped", note: tr("syncnote.skipped.changedInGame") };
        return null;
    }
    function applyChange(it, seen) {
        if (it.kind === "use") {
            const held = useHeld(it);
            if (held) return result(it, "waiting", held);
            if (!playedNow(it)) {
                const stop = otherHeroStop(it);
                return stop ? result(it, stop.status, stop.note) : queue(it, -1);
            }
            const cur = selected().id;
            const base = useBase(it);
            if (cur === it.build) return result(it, "applied", "");
            if (base === null) {
                const bt = (sync.baseTries[it.id] = (sync.baseTries[it.id] || 0) + 1);
                if (bt <= 3) sync.retryAt = Math.min(sync.retryAt, Date.now() + 2000);
                return result(it, "waiting", tr("syncnote.waiting.buildInUse"));
            }
            if (cur !== base && changedAfterPress(it)) return result(it, "skipped", tr("syncnote.skipped.changedInGame"));
            return queue(it, cur);
        }
        if (it.kind === "fav" || it.kind === "unfav") {
            let state = favState(it.build, it.hero, seen);
            if (state === null) {
                state = siteThinks(it);
                if (state === (it.kind === "fav")) {
                    guessed(it);
                    return result(it, "applied", tr("syncnote.applied.already"), true);
                }
                return queue(it, 0);
            }
            if (state === (it.kind === "fav")) {
                delete sync.guesses[it.build];
                return result(it, "applied", tr("syncnote.applied.already"));
            }
            return queue(it, 0);
        }
        return result(it, "failed", NOTE.unknown);
    }
    function queue(it, from) {
        const t = sync.tries[it.id];
        if (t && Date.now() < t.nextAt) {
            sync.retryAt = Math.min(sync.retryAt, t.nextAt);
            return result(it, "waiting", t.why);
        }
        sync.work.push({ it, from });
        return null;
    }
    function fetchFailed(it, why, busy) {
        const t = sync.tries[it.id] || (sync.tries[it.id] = { fails: 0, nextAt: 0, why: "" });
        if (!busy) t.fails++;
        if (t.fails >= FETCH_TRIES) {
            delete sync.tries[it.id];
            return result(it, "failed", NOTE.notFetched);
        }
        const wait = busy ? FETCH_WAIT_MS : Math.min(FETCH_WAIT_MS * Math.pow(2, t.fails - 1), FETCH_WAIT_MAX_MS);
        t.nextAt = Date.now() + wait;
        sync.retryAt = Math.min(sync.retryAt, t.nextAt);
        t.why = tr("syncnote.waiting.again", {
            why: why || tr("syncnote.why.notCome"),
            wait:
                wait < 60000
                    ? tr("syncnote.wait.seconds", { seconds: Math.round(wait / 1000) })
                    : tr("syncnote.wait.minutes", { minutes: Math.round(wait / 60000) })
        });
        return result(it, "waiting", t.why);
    }
    function openSelector() {
        const m = popups();
        if (!valid(m)) return null;
        for (let i = 0; i < m.GetChildCount(); i++) {
            const p = m.GetChild(i);
            if (valid(p) && p.paneltype === "PopupBuildBrowser" && !hasClass(p, "Hidden")) {
                const s = p.FindChildTraverse("HeroBuildSelector");
                return valid(s) ? s : null;
            }
        }
        return null;
    }
    function recheck(w) {
        const it = w.it;
        if (it.kind === "use") {
            const held = useHeld(it);
            if (held) return { status: "waiting", note: held };
            if (!playedNow(it)) return otherHeroStop(it);
            const cur = selected().id;
            if (cur === it.build) return { status: "applied", note: "" };
            if (w.from === -1) {
                if (useBase(it) === null) return { status: "waiting", note: tr("syncnote.waiting.buildInUse") };
                if (cur !== useBase(it) && changedAfterPress(it)) return { status: "skipped", note: tr("syncnote.skipped.changedInGame") };
                return null;
            }
            if ((cur !== w.from && !selfMade(it, cur)) || (cur !== useBase(it) && changedAfterPress(it)))
                return { status: "skipped", note: tr("syncnote.skipped.changedInGame") };
            return null;
        }
        let state = favState(it.build, it.hero, seenByBrowser());
        w.guess = state === null;
        if (state === null) state = siteThinks(it);
        if (state === (it.kind === "fav")) {
            if (w.guess) guessed(it);
            else delete sync.guesses[it.build];
            return { status: "applied", note: tr("syncnote.applied.already"), unchecked: w.guess };
        }
        return null;
    }
    function siteThinks(it) {
        return typeof it.siteFav === "boolean" ? it.siteFav : it.kind !== "fav";
    }
    function guessed(it, at) {
        sync.guesses[it.build] = {
            want: it.kind === "fav",
            hero: Number(it.hero) || 0,
            at: at === undefined ? Date.now() : at,
            lookAt: 0,
            tries: 0,
            id: it.id
        };
        sync.guessIdle = null;
    }
    function checkGuesses() {
        let id;
        let g;
        let h;
        let at;
        const ids = Object.keys(sync.guesses);
        if (!ids.length || sync.peek || sync.fetch || sync.acting || job || scan) return;
        const stamp = seenStamp();
        if (sync.guessIdle !== null && sync.guessIdle === stamp) return;
        sync.guessIdle = null;
        const seen = seenByBrowser();
        for (let i = 0; i < ids.length; i++) {
            ((id = Number(ids[i])), (g = sync.guesses[ids[i]]), (h = seen[g.hero]), (at = h ? Number(h.at) || 0 : 0));
            if (!(at > g.at)) continue;
            if (g.lookAt && g.lookAt !== at) {
                delete sync.guesses[ids[i]];
                continue;
            }
            if (g.blind === stamp) continue;
            g.lookAt = at;
            lookUp(id, (have, busy) => {
                const g2 = sync.guesses[id];
                if (busy || !g2) return;
                if (!have) {
                    if (id < PUBLISHED_FROM || ++g2.tries > 3) {
                        delete sync.guesses[id];
                        return;
                    }
                    fetchForSync(id, () => {});
                    return;
                }
                const now = favState(id, g2.hero, seenByBrowser());
                if (now === null) {
                    g2.blind = seenStamp();
                    return;
                }
                delete sync.guesses[id];
                const wrong = now !== g2.want;
                if (wrong) {
                    try {
                        $.DispatchEvent("CitadelHudHeroBuildsToggleFavoriteBuild", openSelector() || selector(), id);
                    } catch (e) {
                        return;
                    }
                    sync.known[id] = { fav: g2.want, at: Date.now(), hero: g2.hero };
                }
                if (g2.id) {
                    for (let k = sync.results.length - 1; k >= 0; k--) if (sync.results[k].id === g2.id) sync.results.splice(k, 1);
                    sync.results.push({ id: g2.id, status: "checked", note: wrong ? tr("syncnote.checked.setRight") : "" });
                }
                syncSoon();
            });
            return;
        }
        sync.guessIdle = stamp;
    }
    function workOn() {
        if (scan) return;
        if (!sync.work.length || sync.fetch || sync.acting) return;
        const w = sync.work[0];
        const act = function (ok, why, busy) {
            sync.work.shift();
            if (!listed(w.it.id)) {
                afterChange();
                return;
            }
            if (!ok) {
                fetchFailed(w.it, why, busy);
                afterChange();
                return;
            }
            delete sync.tries[w.it.id];
            const stop = recheck(w);
            if (stop) {
                result(w.it, stop.status, stop.note, stop.unchecked);
                afterChange();
                return;
            }
            const name = buildName(w.it.build);
            if (w.it.kind === "use") {
                if (playedNow(w.it) && heroKeyNow()) sync.selfUse[heroKeyNow()] = w.it.build;
                try {
                    ownSelect(builds(), Number(w.it.hero) || 0, w.it.build);
                    if (memo) memo.selected = null;
                } catch (e) {
                    result(w.it, "failed", String(e));
                    afterChange();
                    return;
                }
                if (!playedNow(w.it)) {
                    sync.buildOf[intentKey(w.it)] = w.it.build;
                    result(w.it, "applied", "");
                    toastSettled(w.it, "made", "", name);
                    afterChange();
                    return;
                }
                let looks = 0;
                sync.acting = true;
                const taken = function () {
                    if (selected().id === w.it.build) {
                        result(w.it, "applied", "");
                        toastSettled(w.it, "made", "", name);
                    } else if (++looks < USE_LOOKS) {
                        life.schedule(USE_LOOK_S, taken);
                        return;
                    } else {
                        result(w.it, "failed", NOTE.notTaken);
                        error("The game client couldn't apply the build");
                    }
                    sync.acting = false;
                    afterChange();
                };
                life.schedule(USE_LOOK_S, taken);
                return;
            }
            const want = w.it.kind === "fav";
            const on = openSelector() || selector();
            try {
                $.DispatchEvent("CitadelHudHeroBuildsToggleFavoriteBuild", on, w.it.build);
            } catch (e) {
                result(w.it, "failed", String(e));
                afterChange();
                return;
            }
            sync.known[w.it.build] = { fav: want, at: Date.now(), hero: Number(w.it.hero) || 0 };
            if (w.guess) guessed(w.it);
            else delete sync.guesses[w.it.build];
            result(w.it, "applied", "", w.guess);
            toastSettled(w.it, "made", "", name);
            afterChange();
        };
        if (w.it.kind !== "use" && w.it.build === selected().id) {
            act(true, "", false);
            return;
        }
        if (sync.peek) return;
        (w.it.code ? freshLookUp : lookUp)(w.it.build, (have, busy) => {
            if (busy || sync.work[0] !== w || sync.fetch || sync.acting) return;
            if (w.it.code) {
                const changed = have ? privChanged(w.it) : PRIV_CHANGED;
                if (changed) {
                    sync.work.shift();
                    result(w.it, "skipped", changed);
                    afterChange();
                    return;
                }
            }
            if (have) {
                act(true, "", false);
                return;
            }
            if (w.it.build < PUBLISHED_FROM) {
                sync.work.shift();
                result(w.it, "failed", NOTE.notHeld);
                afterChange();
                return;
            }
            const open = openSelector();
            if (open && hasClass(open, "BuildsLoading")) {
                result(w.it, "waiting", tr("syncnote.waiting.listLoading"));
                return;
            }
            fetchForSync(w.it.build, act);
        });
    }
    function afterChange() {
        syncSoon();
        if (sync.work.length) life.schedule(0.05, workOn);
    }
    function syncSoon() {
        sync.nextAt = Math.min(sync.nextAt, Date.now());
        wake();
        if (SYNC_URL && RELAY_URL && sync.key && !sync.out && !sync.fetch) syncSend();
    }
    function syncWake() {
        if (!sync.optedIn || sync.refused) return;
        sync.owed = true;
        sync.woken = true;
        syncSoon();
    }
    function setStatus(state, why) {
        const text = JSON.stringify({ state, why: why || "" });
        if (text === sync.statusText) return;
        sync.statusText = text;
        if (state === "off" || state === "again") {
            sync.full = false;
            copies.site = false;
            copiesFrom();
            writePrivStatus();
        }
        try {
            const m = popups();
            if (valid(m)) m.SetAttributeString("build_gem_sync_status", JSON.stringify({ state, why: why || "", at: Date.now() }));
            tellBrowsers();
        } catch (e) {}
    }

    const VIEW_IDLE_MS = 4000;
    function viewIdle(t) {
        if (!valid(sync.holder) || sync.out || sync.queue.length || t - (sync.viewUsedAt || 0) < VIEW_IDLE_MS) return false;
        if (SYNC_URL && !sync.keyLook) return false;
        return !(sync.key && sync.optedIn && !sync.refused) && !syncAtWork();
    }
    function dropView() {
        try {
            if (valid(sync.holder)) sync.holder.DeleteAsync(0);
        } catch (e) {}
        sync.holder = sync.view = null;
    }
    function pageAsk(cmd, done) {
        if (cmd.cmd === "sync-note" && cmd.account === undefined) {
            const noteFor = Number(localAccount()) || 0;
            if (!noteFor) {
                done(null, "the account is not known yet");
                return;
            }
            cmd.account = noteFor;
        }
        if (!cmd.id) cmd.id = 8000000 + ++sync.seq;
        sync.viewUsedAt = Date.now();
        if (asleep) wake();
        if (sync.out) {
            sync.queue.push({ cmd, done });
            return;
        }
        sync.out = { cmd, at: Date.now(), parts: {}, n: 0, done };
        try {
            if (!valid(sync.view)) {
                const r = hudRoot();
                if (!valid(r)) {
                    pageDone(null, "no HUD");
                    return;
                }
                sync.holder = life.own($.CreatePanel("Panel", r, ""));
                sync.holder.style.visibility = "collapse";
                sync.view = $.CreatePanel("CitadelHTMLPanel", sync.holder, "");
                sync.wakeSaid = "";
                life.listen("HTMLTitle", sync.view, (panel, title) => {
                    syncTitle(String(title));
                });
                life.listen("HTMLURLChanged", sync.view, (panel, url) => {
                    if (String(url).indexOf("http://error/") === 0) pageDone(null, "the page could not be reached");
                });
            }
            sync.view.SetURL(RELAY_URL + "#bg=" + encodeURIComponent(JSON.stringify(cmd)));
        } catch (e) {
            pageDone(null, String(e));
        }
    }
    const LET_GO = "let go for an ask before it";
    function pageFirst(cmd, done) {
        if (!cmd.id) cmd.id = 8000000 + ++sync.seq;
        sync.queue.unshift({ cmd, done });
        if (sync.out && sync.out.cmd && sync.out.cmd.cmd === "sync-line") pageDone(null, LET_GO);
        else if (!sync.out) {
            const next = sync.queue.shift();
            pageAsk(next.cmd, next.done);
        }
    }
    function pageDone(answer, why, json) {
        const out = sync.out;
        if (!out) return;
        sync.out = null;
        sync.viewUsedAt = Date.now();
        try {
            out.done(answer, why, json);
        } catch (e) {
            error("Couldn't read the page's answer", e);
        }
        if (asleep) wake();
        if (!sync.out && sync.queue.length) {
            const next = sync.queue.shift();
            pageAsk(next.cmd, next.done);
        }
    }
    function syncTitle(title) {
        if (title.indexOf("BG1|wake|") === 0) {
            if (title === sync.wakeSaid) return;
            sync.wakeSaid = title;
            syncWake();
            return;
        }
        if (title.indexOf("BG1|0|s|ready") === 0) sync.wakeSaid = "";
        const out = sync.out;
        const head = out ? "BG1|" + out.cmd.id + "|" : "";
        if (!out || title.indexOf(head) !== 0) return;
        const rest = title.slice(head.length);
        const bar = rest.indexOf("|");
        const kind = rest.slice(0, bar);
        const text = rest.slice(bar + 1);
        if (kind === "e") {
            pageDone(null, text);
            return;
        }
        const m = /^(\d+)\/(\d+)$/.exec(kind);
        if (!m) return;
        const n = Number(m[2]);
        if (!(n <= MAX_PARTS && Number(m[1]) < n && text.length <= 4096) || (out.n && out.n !== n)) {
            pageDone(null, "its answer was too big");
            return;
        }
        out.parts[Number(m[1])] = text;
        out.n = n;
        if (Object.keys(out.parts).length < out.n) return;
        let json = "";
        for (let i = 0; i < out.n; i++) json += out.parts[i];
        let answer = null;
        try {
            answer = JSON.parse(json);
        } catch (e) {
            pageDone(null, "its answer could not be read");
            return;
        }
        pageDone(answer, "", json);
    }

    const keyEnv = {
        hudRoot: function () {
            return hudRoot();
        },
        error: function (s, e) {
            error(s, e);
        },
        pageAsk: function (cmd, done) {
            const site = cmd && (cmd.cmd === "sync-line" || cmd.cmd === "sync-verify" || cmd.cmd === "sync-off");
            if (cmd && cmd.cmd === "sync-line-leave") {
                pageFirst(cmd, done);
                return;
            }
            pageAsk(cmd, (a, why, json) => {
                if (site && why !== LET_GO) healthFrom(!!a);
                done(a, why, json);
            });
        },
        account: function () {
            return localAccount();
        },
        inMatch: function () {
            return inMatch();
        },
        queued: function () {
            return queuedNow();
        },
        heroClass: function () {
            return shopClass();
        },
        fetchBuild: function (id, done) {
            const t0 = Date.now();
            (function ask() {
                if (
                    fetchForSync(Number(id) || 0, (got, why, busy) => {
                        done(got ? true : busy ? null : false);
                    })
                )
                    return;
                if (Date.now() - t0 > KEY_FETCH_TURN_MS) {
                    done(null);
                    return;
                }
                life.schedule(0.5, ask);
            })();
        },
        heroSheetOpen: function () {
            const s = heroShop();
            return valid(s) && !!s.visible;
        },
        atTitle: function () {
            return atTitle();
        },
        onChange: function (fn) {
            changeWaiters.push(fn);
        },
        switchHero: function (h, done) {
            switchHero(h, done);
        },
        party: function () {
            return partyNow();
        },
        inHideout: function () {
            return inHideout();
        },
        popClean: function (on, left, quiet) {
            if (on) {
                if (popBusy() || flowBusy()) return false;
                const t = Date.now();
                pop.heroId = pop.browserHero = 0;
                sendPop({
                    show: "working",
                    flow: "clean",
                    nonce: String(t) + "-c" + Math.floor(Math.random() * 1e9),
                    step: 0,
                    stepAt: t,
                    done: 0,
                    of: 0,
                    heroAt: 0,
                    why: "",
                    leftover: 0,
                    final: true,
                    estimateMs: 0,
                    wait: null,
                    waitMs: 0
                });
                return true;
            }
            if (pop.flow === "clean" && pop.show === "working")
                sendPop(
                    quiet
                        ? { show: "hide" }
                        : left && left.length
                          ? {
                                show: "failed",
                                why: tr("syncpop.failed.cleanLeft", { count: left.length }),
                                leftover: left.length,
                                final: true
                            }
                          : { show: "done" }
                );
            return true;
        },
        base: ""
    };
    function lookForKey() {
        if (sync.keyLook && sync.keyLook !== "waiting") return;
        sync.keyLook = "looking";
        sync.keySearched = false;
        sync.found = [];
        sync.full = false;
        setStatus("looking", "");
        keyEnv.base = SYNC_URL;
        if (sync.noteKept) {
            const kept = sync.noteKept;
            sync.noteKept = null;
            keyNoted(kept);
            return;
        }
        pageAsk({ v: 1, cmd: "sync-note" }, keyNoted);
    }
    function keyNoted(a) {
        const noteNow = a && a.note && typeof a.note === "object" ? a.note : null;
        const hintNow = noteNow && noteNow.keyId > 0 ? Number(noteNow.keyId) : 0;
        if (Date.now() - syncStartedAt < SYNC_FIRST_S * 1000) {
            if (!(hintNow > 0)) {
                sync.noteKept = a;
                sync.keyLook = "";
                sync.nextAt = syncStartedAt + SYNC_FIRST_S * 1000;
                return;
            }
            BuildGemSyncKey.readKey(keyEnv, hintNow, hit => {
                if (sync.keyLook !== "looking") return;
                if (!hit) {
                    sync.noteKept = a;
                    sync.keyLook = "";
                    sync.nextAt = Date.now() + SYNC_EARLY_GAP_MS;
                    return;
                }
                keyNotedNow(a);
            });
            return;
        }
        keyNotedNow(a);
    }
    function noteIds(list) {
        const out = [];
        (Array.isArray(list) ? list : []).forEach(id => {
            if (out.length < 4 && typeof id === "number" && Math.floor(id) === id && id > 0 && id < 2147483648) out.push(id);
        });
        return out;
    }
    function restoreOf(r) {
        if (!r || typeof r !== "object") return null;
        const whole = function (n, max) {
            return typeof n === "number" && Math.floor(n) === n && n >= 0 && n <= max;
        };
        if (!whole(r.heroId, 1000) || !whole(r.buildId, 2147483647)) return null;
        return {
            heroId: r.heroId,
            buildId: r.buildId,
            hero: typeof r.hero === "string" ? r.hero.slice(0, 64) : "",
            cls: typeof r.cls === "string" && /^hero_[a-z0-9_]{1,40}$/.test(r.cls) ? r.cls : ""
        };
    }
    function inUseIsOurs() {
        const n = selected().name;
        return n === BuildGemSyncKey.PROOF_NAME || n === BuildGemSyncKey.KEY_NAME;
    }
    function keyNotedNow(a) {
        {
            const note = a && a.note && typeof a.note === "object" ? a.note : null;
            const hint = note && note.keyId > 0 ? Number(note.keyId) : 0;
            sync.notedId = hint;
            const noted = restoreOf(note && note.restore);
            const proofIds = noteIds(note && note.proofIds);
            if (note && note.restore && !noted) {
                pageAsk({ v: 1, cmd: "sync-note", restore: null }, () => {});
            }
            let code = note && BuildGemSyncKey.codeOk(note.proofCode) ? note.proofCode : "";
            if (code && note.proofAt > 0 && Date.now() / 1000 - note.proofAt > PROOF_ROW_DAYS * 86400) {
                BuildGemSyncKey.noteChange(keyEnv, { dropCode: code });
                code = "";
            }
            const cleaning = !!(proofIds.length || code);
            const dropRestore = function () {
                if (noted) pageAsk({ v: 1, cmd: "sync-note", restore: null }, () => {});
            };
            const codeHero =
                code && note.proofHero && typeof note.proofHero === "object"
                    ? {
                          name: String(note.proofHero.name || "").slice(0, 64),
                          cls: /^hero_[a-z0-9_]{1,40}$/.test(String(note.proofHero.cls || "")) ? String(note.proofHero.cls) : ""
                      }
                    : null;
            let acted = false;
            function actOnNote(ours) {
                if (acted) return;
                acted = true;
                if (ours === null) {
                    error("Couldn't read the verification build");
                    return;
                }
                if (!ours) {
                    if (code && codeHero && !proofIds.some(id => id >= PUBLISHED_FROM)) {
                        BuildGemSyncKey.cleanUp(
                            keyEnv,
                            [],
                            (left, codeLeft, codeAgain) => {
                                const keep = codeLeft || codeAgain;
                                BuildGemSyncKey.noteChange(keyEnv, { dropKey: hint, drop: proofIds, dropCode: keep ? "" : code });
                                if (!codeLeft) dropRestore();
                            },
                            BuildGemSyncKey.PROOF_NAME,
                            code,
                            noted && noted.buildId > 0
                                ? { heroId: noted.heroId, noted: noted.buildId, settled: dropRestore, ifFound: true }
                                : null,
                            codeHero,
                            { stayOnHero: true }
                        );
                        return;
                    }
                    if (cleaning || noted) {
                        BuildGemSyncKey.noteChange(keyEnv, { dropKey: hint, drop: proofIds, dropCode: code });
                        if (noted) pageAsk({ v: 1, cmd: "sync-note", restore: null }, () => {});
                    }
                    return;
                }
                if (cleaning)
                    BuildGemSyncKey.cleanUp(
                        keyEnv,
                        proofIds,
                        (left, codeLeft, codeAgain) => {
                            const keep = codeLeft || codeAgain;
                            BuildGemSyncKey.noteChange(keyEnv, {
                                drop: proofIds.filter(id => left.indexOf(id) < 0),
                                dropCode: keep ? "" : code
                            });
                            dropRestore();
                        },
                        BuildGemSyncKey.PROOF_NAME,
                        code,
                        noted && noted.buildId > 0 ? { heroId: noted.heroId, noted: noted.buildId, settled: dropRestore } : null,
                        codeHero,
                        { stayOnHero: !noted }
                    );
                if (noted) restoreNoted(noted, cleaning);
            }
            let orphan = note && typeof note.orphan === "string" ? note.orphan : "";
            if (!hint && inMatch()) {
                sync.keyLook = "";
                sync.keyAfterMatch = true;
                sync.nextAt = Date.now();
                return;
            }
            const lookedAt = (sync.lookSeq = (sync.lookSeq || 0) + 1);
            BuildGemSyncKey.find(
                keyEnv,
                hint,
                (list, checkIds) => {
                    const ours = !!((list && list.length) || (checkIds && checkIds.length) || inUseIsOurs());
                    if (ours || !(cleaning || noted)) actOnNote(ours);
                    else BuildGemSyncKey.ownChecks(keyEnv, proofIds, actOnNote);
                    if (sync.lookSeq !== lookedAt) return;
                    list = (list || []).slice();
                    sync.found = list.map(c => ({ id: c.id, key: c.key, full: c.full === true }));
                    sync.keySearched = true;
                    if (sync.key) sync.full = fullOf(sync.found, sync.key);
                    settleSpares();
                    copiesFrom();
                    tellChoice();
                    writePrivStatus();
                    if (orphan) {
                        if (list.some(c => c.key === orphan)) pageAsk({ v: 1, cmd: "sync-note", orphan: null }, () => {});
                        else if (localAccount()) {
                            BuildGemSyncKey.tellOff(keyEnv, Number(localAccount()), orphan);
                        }
                        orphan = "";
                    }
                    if (sync.keyLook === "found") {
                        list.forEach(c => {
                            if (c.key === sync.key || sync.candidates.some(x => x.id === c.id)) return;
                            if (sync.optedIn) letGo(c.id);
                            else sync.candidates.push(c);
                        });
                        return;
                    }
                    if (sync.keyLook !== "looking") return;
                    sync.candidates = list;
                    if (!sync.candidates.length) {
                        sync.keyLook = "none";
                        setStatus("off", "");
                        return;
                    }
                    useCandidate();
                },
                hit => {
                    if (sync.lookSeq !== lookedAt || sync.keyLook !== "looking") return;
                    sync.candidates = [hit];
                    useCandidate();
                }
            );
        }
    }
    function useCandidate() {
        const c = sync.candidates[0];
        sync.keyLook = "found";
        sync.key = c.key;
        sync.keyId = c.id;
        sync.full = sync.keySearched && fullOf(sync.found, c.key);
        sync.optedIn = sync.everOptedIn = sync.refused = false;
        sync.nextAt = Date.now();
        syncSoon();
    }
    function settleSpares() {
        if (!sync.keySearched || !sync.optedIn || !sync.key) return;
        const same = sync.found.filter(c => c.key === sync.key);
        if (same.length < 2) return;
        let keep = same.filter(c => c.id === sync.keyId)[0];
        if (!keep || (keep.full && same.some(c => !c.full))) keep = same.filter(c => !c.full)[0] || same[0];
        same.forEach(c => {
            if (c.id === keep.id) return;
            BuildGemSyncKey.cleanUp(keyEnv, [c.id], () => {}, BuildGemSyncKey.KEY_NAME, "", null, null, { launchOnly: true });
        });
        sync.found = sync.found.filter(c => c.key !== sync.key || c.id === keep.id);
        sync.full = keep.full === true;
        if (keep.id !== sync.keyId) {
            sync.keyId = keep.id;
            sync.candidates = [{ id: keep.id, key: sync.key }];
            sync.notedId = keep.id;
            BuildGemSyncKey.noteKey(keyEnv, keep.id);
        }
        copiesFrom();
        writePrivStatus();
    }
    function letGo(id) {
        if (!(id > 0)) return;
        BuildGemSyncKey.cleanUp(keyEnv, [id], () => {}, BuildGemSyncKey.KEY_NAME, "", null, null, { launchOnly: true });
    }
    const RESTORE_GIVE_UP_MS = 600000;
    const RESTORE_HERO_MS = 20000;
    const PROOF_ROW_DAYS = 3;
    function partyPanel() {
        return read("party", () => findChild(partyBar(), "CitadelParty"));
    }
    function atTitle() {
        const pc = partyBar();
        return hasClass(hud(), "InHideout") && valid(pc) && !pc.visible;
    }
    function restoreNoted(r, keep) {
        const t0 = Date.now();
        function cleared() {
            if (!keep) pageAsk({ v: 1, cmd: "sync-note", restore: null }, () => {});
        }
        function buildBack() {
            const key = heroKeyNow();
            const site = key ? sync.selfUse[key] : 0;
            if (r.buildId > 0 && site > 0 && site === selected().id) {
                cleared();
                return;
            }
            if (r.buildId > 0)
                BuildGemSyncKey.putBack(keyEnv, r.heroId, r.buildId, () => {
                    cleared();
                });
            else cleared();
        }
        (function look() {
            if (Date.now() - t0 > RESTORE_GIVE_UP_MS) return;
            if (!inHideout() || atTitle() || inMatch() || queuedNow() || partyNow() || flowBusy() || popBusy()) {
                changeWaiters.push(look);
                return;
            }
            const target = { cls: r.cls || "", name: r.hero || "" };
            if (target.cls && classesNoted.indexOf(target.cls) < 0) {
                classesNoted.push(target.cls);
                classesKept.at = 0;
            }
            if ((!target.cls && !target.name) || isHere(target)) {
                buildBack();
                return;
            }
            if (!keyEnv.popClean(true)) {
                life.schedule(1.0, look);
                return;
            }
            switchHero(target, () => {
                keyEnv.popClean(false, [], true);
                buildBack();
            });
        })();
    }
    function switchHero(h, done) {
        const t0 = Date.now();
        let asked = 0;
        let picked = 0;
        (function tick() {
            const t = Date.now();
            if (isHere(h)) {
                done(true);
                return;
            }
            if (t - t0 > RESTORE_HERO_MS) {
                done(false);
                return;
            }
            const r = rosterPopup();
            if (!r && !picked && (!asked || t - asked > 8000)) {
                asked = t;
                try {
                    $.DispatchEvent("CitadelEscapeMenuChangeHero", sources.escape());
                } catch (e) {}
            }
            if (r && !picked) {
                const card = heroCards(r).filter(c => (h.cls ? classOf(c) === h.cls : cardName(c) === h.name))[0];
                if (card) {
                    picked = t;
                    try {
                        $.DispatchEvent("Activated", card, "mouse");
                    } catch (e) {}
                }
            }
            life.schedule(0.1, tick);
        })();
    }
    const POP_HEARTBEAT_MS = 5000;
    const QUEUE_FRESH_MS = 25000;
    const POP_LOST_MS = 60000;
    const POP_STUCK_MS = 300000;
    const SCAN_WAIT_MS = 10000;
    const CONFIRM_MS = 60000;
    const POP_WHY = {
        get match() {
            return tr("syncpop.refuse.match");
        },
        get hideout() {
            return tr("syncpop.refuse.hideout");
        },
        get queued() {
            return tr("syncpop.refuse.queued");
        },
        get party() {
            return tr("syncpop.refuse.party");
        },
        get busy() {
            return tr("syncpop.refuse.busy");
        },
        get looking() {
            return tr("syncpop.refuse.looking");
        },
        get already() {
            return tr("syncpop.refuse.alreadyOn");
        },
        get off() {
            return tr("syncpop.refuse.alreadyOff");
        },
        get site() {
            return tr("syncpop.refuse.site");
        },
        get proof() {
            return tr("syncpop.refuse.proof");
        }
    };
    const pop = {
        nonce: "",
        flow: "",
        show: "",
        heroId: 0,
        browserHero: 0,
        step: 0,
        stepAt: 0,
        done: 0,
        of: 0,
        heroAt: 0,
        why: "",
        leftover: 0,
        final: true,
        estimateMs: 0,
        sentAt: 0,
        progressAt: 0,
        wait: null,
        waitMs: 0
    };
    const queueWord = { queued: false, at: 0 };
    let health = null;
    let healthAsking = false;
    let healthAskAt = 0;
    let gateText = "";
    function queuedNow() {
        return queueWord.at > 0 && Date.now() - queueWord.at < QUEUE_FRESH_MS ? queueWord.queued : false;
    }
    function partyNow() {
        return hasClass(partyPanel(), "HasParty");
    }
    function popBusy() {
        return pop.show === "confirm" || pop.show === "waiting" || pop.show === "working";
    }
    function flowBusy() {
        return pop.show === "working" || BuildGemSyncKey.busy() || !!scan;
    }
    function heroCount() {
        if (sync.heroCount > 1) return sync.heroCount;
        const kept = keptAnswer("build_gem_heroes");
        const list = (kept && kept.data && kept.data.heroes) || [];
        let n = 0;
        for (let i = 0; i < list.length; i++) if (list[i] && list[i].sel !== 0 && list[i].sel !== false && !list[i].dev) n++;
        return n > 1 ? n : BuildGemSyncProgress.HEROES_GUESS;
    }
    function stepIndex(flow, id) {
        const list = BuildGemSyncProgress.STEPS[flow] || [];
        for (let i = 0; i < list.length; i++) if (list[i].id === id) return i;
        return 0;
    }
    function writeGate() {
        const busy = popBusy() || flowBusy();
        const flow = busy ? (pop.show ? pop.flow : scan ? "scan" : "") : "";
        const text = JSON.stringify({
            hideout: inHideout(),
            queued: queuedNow(),
            party: partyNow(),
            inMatch: inMatch(),
            health,
            busy,
            flow,
            confirm: busy && pop.show === "confirm"
        });
        if (text === gateText) return;
        gateText = text;
        try {
            const m = popups();
            if (valid(m)) m.SetAttributeString("build_gem_sync_gate", text);
        } catch (e) {}
        tellBrowsers();
    }
    function langSetting() {
        return String(BuildGemI18n.language());
    }
    function sendPop(set) {
        wake();
        for (const k in set) if (Object.prototype.hasOwnProperty.call(set, k)) pop[k] = set[k];
        if (set.show === "working") pop.ran = true;
        else if (!("ran" in set) && set.show) pop.ran = pop.ran !== false;
        pop.sentAt = Date.now();
        if ("show" in set || "step" in set || "done" in set) pop.progressAt = pop.sentAt;
        const msg = {
            v: 1,
            show: pop.show,
            flow: pop.flow,
            nonce: pop.nonce,
            step: pop.step,
            stepAt: pop.stepAt,
            done: pop.done,
            of: pop.of,
            heroAt: pop.heroAt,
            why: pop.why,
            leftover: pop.leftover,
            final: pop.final,
            estimateMs: pop.estimateMs,
            ran: pop.ran !== false,
            at: pop.sentAt,
            wait: pop.wait || null,
            waitMs: pop.waitMs || 0,
            menu: browserOpen() || (!!pop.wasOpen && inHideout()),
            lang: langSetting()
        };
        sendOverlay(msg);
        writeGate();
    }
    function sendOverlay(message) {
        if (!valid(root)) return;
        const carrier = $.CreatePanel("Panel", root, "QolBuildsSync");
        try {
            carrier.style.visibility = "collapse";
            carrier.SetAttributeString("bb_syncpop", JSON.stringify(message));
            $.DispatchEvent("Activated", carrier, "mouse");
        } finally {
            carrier.DeleteAsync(1.0);
        }
    }
    function askQueue() {
        sendOverlay({ v: 1, show: "queue?", at: Date.now() });
    }
    function gateWhy() {
        if (inMatch()) return POP_WHY.match;
        if (!inHideout()) return POP_WHY.hideout;
        if (queuedNow()) return POP_WHY.queued;
        if (partyNow()) return POP_WHY.party;
        if (flowBusy()) return POP_WHY.busy;
        return "";
    }
    function stateWhy(flow) {
        const on = !!sync.key && !sync.refused;
        if (flow === "on") {
            if (sync.keyLook === "" || sync.keyLook === "looking") return POP_WHY.looking;
            if (on) return POP_WHY.already;
            if (health && Date.now() - health.at < 20000 && !health.ok) return POP_WHY.site;
            if (health && Date.now() - health.at < 20000 && !health.proof) return POP_WHY.proof;
            return "";
        }
        if (flow === "off") return sync.key || sync.keyId || sync.candidates.length ? "" : POP_WHY.off;
        if (flow === "privOn" || flow === "privOff") {
            if (!on || !sync.optedIn || !(sync.keyId > 0)) return POP_WHY.off;
            if (!sync.keySearched) return POP_WHY.looking;
            if (copies.site === "unavailable") return tr("syncpage.band.privUnavailable");
            if (health && Date.now() - health.at < 20000 && !health.ok) return POP_WHY.site;
            return "";
        }
        return on ? "" : POP_WHY.off;
    }
    function takeRequest() {
        let req = null;
        try {
            const m = popups();
            req = valid(m) ? JSON.parse(m.GetAttributeString("build_gem_sync_req", "") || "null") : null;
        } catch (e) {
            req = null;
        }
        takeHealthRequest();
        if (!req || !(req.at > sync.reqAt)) return;
        sync.reqAt = req.at;
        const flow = { "ask-on": "on", "ask-off": "off", "ask-scan": "scan", "ask-priv-on": "privOn", "ask-priv-off": "privOff" }[req.op];
        if (!flow) return;
        askQueue();
        if (popBusy()) return;
        const why = gateWhy() || stateWhy(flow);
        if (why) {
            writeGate();
            return;
        }
        pop.browserHero = Number(req.heroId) || 0;
        pop.heroId = playedHero(seenByBrowser()) || sceneHero() || pop.browserHero;
        sendPop({
            show: "confirm",
            flow,
            nonce: String(Date.now()) + "-" + Math.floor(Math.random() * 1e9),
            step: 0,
            stepAt: 0,
            done: 0,
            of: 0,
            heroAt: 0,
            why: "",
            leftover: 0,
            final: true,
            estimateMs: BuildGemSyncProgress.estimateMs(flow, heroCount()),
            wait: flow === "on" ? confirmWait() : null,
            waitMs: 0
        });
    }
    const WAIT_FRESH_MS = 15000;
    function confirmWait() {
        if (!health || !health.ok || !(healthAskAt > 0) || Date.now() - healthAskAt > WAIT_FRESH_MS) return null;
        return { leftMs: health.waitMs || 0, back: health.back === true };
    }
    function takeHealthRequest() {
        let req = null;
        try {
            const m = popups();
            req = valid(m) ? JSON.parse(m.GetAttributeString("build_gem_sync_health_req", "") || "null") : null;
        } catch (e) {
            req = null;
        }
        if (!req || !(req.at > (sync.healthReqAt || 0))) return;
        sync.healthReqAt = req.at;
        askQueue();
        askHealth();
    }
    function popCommand(c) {
        wake();
        if (c.cmd === "queue") {
            queueWord.queued = !!c.queued;
            queueWord.at = Date.now();
            writeGate();
            return;
        }
        if (c.cmd === "poke") {
            takeRequest();
            return;
        }
        if (!c.nonce || c.nonce !== pop.nonce) return;
        if ((c.cmd === "cancel" || c.cmd === "closed") && pop.show === "waiting") {
            BuildGemSyncKey.cancel();
            return;
        }
        if (c.cmd === "cancel") {
            if (pop.show === "confirm") {
                pop.show = "";
                writeGate();
            }
            return;
        }
        if (c.cmd === "closed") {
            if (pop.show !== "working") {
                pop.show = "";
                writeGate();
            }
            return;
        }
        if (c.cmd !== "go" || pop.show !== "confirm") return;
        if (typeof c.queued === "boolean") {
            queueWord.queued = c.queued;
            queueWord.at = Date.now();
        }
        const why = gateWhy() || stateWhy(pop.flow);
        if (why) {
            sendPop({ show: "failed", why, leftover: 0, final: true, ran: false });
            return;
        }
        pop.show = "working";
        pop.wasOpen = browserOpen();
        pop.sentAt = Date.now();
        try {
            startFlow(pop.flow);
        } catch (e) {
            error("Couldn't start the sync", e);
            sendPop({ show: "failed", why: tr("syncpop.failed.generic"), leftover: 0, final: true });
        }
    }
    try {
        life.subscribe("Activated", p => {
            try {
                if (!p || p.id !== "QolBuildsReply") return;
                const raw = p.GetAttributeString("bb_syncpop_cmd", "");
                if (raw.charAt(0) !== "{" || retired()) return;
                p.SetAttributeString("bb_syncpop_cmd", "taken");
                const c = JSON.parse(raw);
                if (c && c.v === 1) popCommand(c);
            } catch (e) {
                error("Couldn't read the sync popup's answer", e);
            }
        });
    } catch (e) {}
    function keyLeftWords() {
        return tr("syncpop.done.keyLeft");
    }
    function startFlow(flow) {
        const t = Date.now();
        pop.keyLeft = 0;
        const step = function (id) {
            if (flow === "on" && id === "challenge" && pop.wait && pop.wait.leftMs > 0) {
                waitShown(pop.wait);
                return;
            }
            sendPop({ show: "working", step: stepIndex(flow, id), stepAt: Date.now(), wait: null });
        };
        function waitShown(w) {
            if (!(pop.waitMs > 0)) pop.waitMs = w.leftMs;
            sendPop({
                show: "waiting",
                wait: { leftMs: w.leftMs, at: Date.now(), back: w.back === true, still: w.still === true },
                waitMs: pop.waitMs
            });
        }
        keyEnv.base = SYNC_URL;
        if (flow !== "scan") sync.lookSeq = (sync.lookSeq || 0) + 1;
        if (flow === "on") {
            const others = sync.candidates.map(c => c.id).concat(sync.keyId ? [sync.keyId] : []);
            BuildGemSyncKey.turnOn(
                keyEnv,
                {
                    heroId: pop.heroId,
                    browserHero: pop.browserHero,
                    oldKeyIds: others,
                    progress: step,
                    waiting: waitShown,
                    alive: function () {
                        pop.progressAt = Date.now();
                    }
                },
                st => {
                    setStatus(st.state, st.why);
                    if (st.state === "checking") return;
                    if (st.state !== "on" && st.ran === false && !st.why) {
                        sendPop({ show: "hide" });
                        popReturn(true);
                        return;
                    }
                    if (st.state !== "on") {
                        sendPop(
                            st.ran === false
                                ? { show: "failed", why: st.why, leftover: 0, final: true, ran: false }
                                : { show: "failed", why: st.why || "", leftover: st.leftover || 0, final: true }
                        );
                        popReturn(true);
                        return;
                    }
                    sync.key = st.key;
                    sync.keyId = st.keyId;
                    sync.keyLook = "found";
                    sync.candidates = [{ id: st.keyId, key: st.key }];
                    sync.found = [{ id: st.keyId, key: st.key, full: false }];
                    sync.keySearched = true;
                    sync.full = false;
                    pop.keyLeft = st.leftover || 0;
                    sync.optedIn = sync.everOptedIn = sync.refused = false;
                    const now = Date.now();
                    sendPop({ show: "working", step: stepIndex("on", "heroes"), stepAt: now, done: 0, of: heroCount(), heroAt: now });
                    if (scanIdle()) startScan();
                    else sync.scanWanted = true;
                    syncSoon();
                }
            );
        } else if (flow === "privOn" || flow === "privOff") {
            const want = flow === "privOn";
            const spares = sync.found.filter(c => c.key === sync.key && c.id !== sync.keyId).map(c => c.id);
            BuildGemSyncKey.switchPriv(
                keyEnv,
                { keyId: sync.keyId, key: sync.key, full: want, heroId: pop.heroId, otherKeyIds: spares, progress: step },
                st => {
                    if (st.state === "checking") return;
                    if (st.state !== "on") {
                        sendPop({ show: "failed", why: st.why || "", leftover: 0, final: true, ran: false });
                        popReturn(true);
                        return;
                    }
                    sync.keyId = sync.notedId = st.keyId;
                    sync.candidates = [{ id: st.keyId, key: sync.key }];
                    sync.found = sync.found
                        .filter(c => c.key !== sync.key)
                        .concat([{ id: st.keyId, key: sync.key, full: st.full === true }]);
                    sync.full = st.full === true;
                    if (st.told) {
                        copies.site = sync.full;
                        copies.toldAt = Date.now();
                    }
                    const was = copiesFrom();
                    writePrivStatus();
                    if (copies.on === true && was !== true) copiesMoment("switch");
                    sendPop({ show: "done" });
                    popReturn(true);
                }
            );
        } else if (flow === "off") {
            const had = {
                keyId: sync.keyId,
                key: sync.key,
                heroId: pop.heroId,
                progress: step,
                otherKeyIds: sync.candidates.map(c => c.id).filter(id => id !== sync.keyId)
            };
            sync.key = "";
            sync.keyId = 0;
            sync.keyLook = "none";
            sync.candidates = [];
            sync.optedIn = sync.everOptedIn = sync.refused = false;
            sync.full = false;
            sync.found = [];
            copies.site = false;
            copiesFrom();
            writePrivStatus();
            BuildGemSyncKey.turnOff(keyEnv, had, st => {
                setStatus(st.state, st.why);
                if (st.state === "checking") return;
                sendPop({ show: "done" });
                popReturn(true);
            });
        } else {
            sendPop({ show: "working", step: 0, stepAt: t, done: 0, of: heroCount(), heroAt: t });
            if (scanIdle()) startScan();
            else sync.scanWanted = true;
        }
    }
    function popReturn(open) {
        if (!pop.wasOpen || !inHideout()) return;
        pop.wasOpen = false;
        try {
            const m = popups();
            if (valid(m)) m.SetAttributeString("build_gem_sync_return", JSON.stringify({ at: Date.now() }));
        } catch (e) {}
        tellBrowsers();
        if (open && !browserOpen()) openBrowserNow();
    }
    function askHealth() {
        if (healthAsking || !SYNC_URL || !RELAY_URL) return;
        healthAsking = true;
        const askedAt = Date.now();
        pageAsk({ v: 1, cmd: "sync-health", base: SYNC_URL }, a => {
            healthAsking = false;
            if (askedAt < healthAskAt) return;
            healthAskAt = askedAt;
            health = {
                ok: !!a && a.ok === true,
                proof: !!a && a.proof === true,
                at: Date.now(),
                waitMs: a && a.waitMs > 0 ? Math.floor(a.waitMs) : 0,
                back: !!a && a.back === true
            };
            writeGate();
            if (pop.show === "confirm" && pop.flow === "on") {
                const w = confirmWait();
                if (JSON.stringify(w) !== JSON.stringify(pop.wait || null)) sendPop({ wait: w });
            }
        });
    }
    function healthFrom(ok) {
        health = {
            ok,
            proof: ok && health ? health.proof : false,
            at: Date.now(),
            waitMs: health ? health.waitMs || 0 : 0,
            back: !!(health && health.back)
        };
        if (browserOpen() || popBusy() || flowBusy()) writeGate();
    }
    function popAlive() {
        return BuildGemSyncKey.busy() || !!scan || !!sync.scanWanted || pop.flow === "clean";
    }
    const STOP_LOG = {
        left: "you left the Hideout",
        queue: "you joined a queue",
        party: "you joined a party",
        start: "it couldn't start",
        slow: "it took too long",
        pickerClose: "the hero picker didn't close",
        pickerOpen: "the hero picker didn't open",
        pickerEmpty: "the hero picker didn't show any heroes",
        notInPicker: "{hero} wasn't in the hero picker",
        noSwitch: "Better Build Browser couldn't switch to {hero}",
        unknownHero: "Better Build Browser doesn't know {hero} yet",
        favNotOpened: "one of {hero}'s favorited builds didn't open",
        listSlow: "{hero}'s builds didn't load in time"
    };
    function heroStop(code, hero) {
        hero = String(hero || "");
        return {
            code,
            hero,
            toString: function () {
                return String(STOP_LOG[code] || code).replace("{hero}", () => hero);
            }
        };
    }
    function popHeroStop(why) {
        const v = { reason: why.code, hero: why.hero };
        if (pop.flow === "on")
            sendPop({ show: "done", why: tr("syncpop.heroCheck.onStopped", v) + (pop.keyLeft ? "\n" + keyLeftWords() : "") });
        else sendPop({ show: "failed", why: tr("syncpop.heroCheck.scanStopped", v), leftover: 0, final: true });
    }
    function popTick(t) {
        if (pop.show === "confirm" && (t - pop.progressAt > CONFIRM_MS || gateWhy())) {
            sendPop({ show: "hide" });
        }
        if (pop.show === "working" || pop.show === "waiting") {
            if (pop.show === "working" && sync.scanWanted && !scan && (pop.flow === "on" || pop.flow === "scan")) {
                const why = !inHideout()
                    ? heroStop("left")
                    : queuedNow()
                      ? heroStop("queue")
                      : partyNow()
                        ? heroStop("party")
                        : t - pop.progressAt > SCAN_WAIT_MS
                          ? heroStop("start")
                          : null;
                if (why) {
                    sync.scanWanted = false;
                    popHeroStop(why);
                }
            } else if (t - pop.progressAt > (BuildGemSyncKey.busy() || scan ? POP_STUCK_MS : POP_LOST_MS)) {
                error("The sync popup stopped answering");
                sendPop({ show: "failed", why: tr("syncpop.failed.lost"), leftover: 0, final: true, ran: false });
            } else if (popAlive() && t - pop.sentAt >= POP_HEARTBEAT_MS) sendPop({});
        }
        if (browserOpen() || popBusy() || flowBusy()) writeGate();
    }

    function syncSend() {
        const account = localAccount();
        if (!account || !sync.key) return;
        sync.woken = false;
        sync.nextAt = Infinity;
        sync.toldState = sync.everOptedIn ? playedState() : "";
        const seen = sync.everOptedIn ? seenToSend() : [];
        const sent = sync.results.slice(0, 200);
        const madeNow = Date.now();
        const cmd = {
            v: 1,
            cmd: "sync",
            mod: String(DATA.release || ""),
            account: Number(account),
            key: sync.key,
            base: SYNC_URL,
            results: resultsToSend(sent, madeNow),
            seen: wordsToSend(seen, madeNow)
        };
        sync.asking = true;
        const sentAt = Date.now();
        pageAsk(cmd, (answer, why) => {
            sync.asking = false;
            syncDone(answer, why, seen, sent, sentAt);
        });
    }
    function syncDone(answer, why, seenSent, sent, sentAt) {
        if (!answer) {
            error("Couldn't sync", why);
            healthFrom(false);
            if (!sync.pushed) {
                sync.nextAt = Date.now() + SYNC_IDLE_S * 1000;
                return;
            }
            sync.failed = Math.min(sync.failed + 1, SYNC_RETRY_MS.length);
            if (sync.owed || sync.results.length || seenSent.length)
                sync.nextAt = Math.min(sync.nextAt, Date.now() + SYNC_RETRY_MS[sync.failed - 1]);
            return;
        }
        healthFrom(true);
        sync.failed = 0;
        if (!sync.woken) sync.owed = false;
        sync.retryAt = Infinity;
        const state = String(answer.state || "");
        if (state !== "on" && sync.candidates.length > 1 && sync.candidates[0].key === sync.key) {
            const tried = sync.candidates.shift();
            if (state === "stopped" || state === "replaced") letGo(tried.id);
            useCandidate();
            return;
        }
        if (state !== "on") {
            const wasOn = sync.everOptedIn;
            sync.optedIn = sync.everOptedIn = false;
            sync.refused = true;
            sync.results = [];
            sync.sentSeen = {};
            sync.lastIntents = [];
            sync.work = sync.work.filter((w, i) => i === 0 && sync.fetch);
            if (state === "stopped") {
                const gone = sync.keyId;
                sync.key = "";
                sync.keyId = 0;
                sync.keyLook = "none";
                sync.candidates = [];
                setStatus("off", "");
                if (gone && !wasOn)
                    BuildGemSyncKey.cleanUp(
                        keyEnv,
                        [gone],
                        left => {
                            if (!left.length) BuildGemSyncKey.noteChange(keyEnv, { dropKey: gone });
                        },
                        BuildGemSyncKey.KEY_NAME,
                        "",
                        null,
                        null,
                        { launchOnly: true }
                    );
            } else {
                error("The site didn't accept your sync key", state);
                sync.key = "";
                sync.keyLook = "again";
                setStatus("again", "");
            }
            return;
        }
        if (!sync.optedIn) {
            sync.sentSeen = {};
            const rest = sync.candidates.filter(c => c.key !== sync.key);
            rest.forEach(c => {
                letGo(c.id);
            });
            sync.candidates = [{ id: sync.keyId, key: sync.key }];
            if (sync.keyId !== sync.notedId) {
                sync.notedId = sync.keyId;
                BuildGemSyncKey.noteKey(keyEnv, sync.keyId);
            }
        }
        sync.optedIn = sync.everOptedIn = true;
        sync.refused = false;
        settleSpares();
        setStatus(answer.signedIn === false ? "signin" : "on", "");
        sync.pushed = answer.push === true;
        const justSent = {};
        if (answer.reported) {
            sent.forEach(r => {
                const i = sync.results.indexOf(r);
                if (i >= 0) sync.results.splice(i, 1);
                if (r.status === "waiting") sync.noted[r.id] = r.note;
                else justSent[r.id] = true;
            });
            seenSent.forEach(s => {
                sync.sentSeen[s.hero] = s.key;
            });
        }
        copiesHeard(answer, sentAt);
        const seen = seenByBrowser();
        sync.lastIntents = answer.intents || [];
        const heard = Date.now();
        sync.lastIntents.forEach(it => {
            it.pressedAt = typeof it.age === "number" && it.age >= 0 ? heard - it.age : 0;
        });
        sync.work = sync.work.filter((w, i) => listed(w.it.id) || (i === 0 && sync.fetch));
        sync.lastIntents.forEach(it => {
            if (it.heroCls && it.hero > 0) sync.heroIds[it.heroCls] = Number(it.hero);
            const d = sync.done[it.id];
            if (it.made) {
                if (!d) {
                    sync.done[it.id] = { status: "applied", note: "" };
                    if (!sync.guesses[it.build]) guessed(it, 0);
                }
                return;
            }
            if (d) {
                if (!justSent[it.id] && !hasResult(it.id)) {
                    const again = { id: it.id, status: d.status, note: d.note, madeAt: d.madeAt || 0 };
                    if (d.unchecked) again.unchecked = true;
                    sync.results.push(again);
                }
                return;
            }
            if (!inWork(it.id) && !scan) applyChange(it, seen);
        });
        const quick = sync.results.length && (answer.reported || !sent.length);
        const now = Date.now();
        const untaken = (sent.length || seenSent.length) && !answer.reported;
        sync.unsent = untaken ? sync.unsent + 1 : 0;
        const due = quick ? now + 1000 : untaken ? now + SYNC_RETRY_MS[Math.min(sync.unsent, SYNC_RETRY_MS.length) - 1] : sync.retryAt;
        sync.nextAt = sync.pushed ? Math.min(sync.nextAt, due) : now + (quick ? 1000 : SYNC_S * 1000);
        workOn();
        if (sync.woken) syncSoon();
    }
    const SCAN_STEP_MS = 8000;
    const SCAN_AGAIN_MS = 3000;
    const SCAN_MISSES = 3;
    const SCAN_MAX_MS = 240000;
    const SCAN_END_OPEN_MS = 600;
    const SCAN_NAME_MS = 1500;
    const SCAN_SHOP_MS = 1000;
    const SCAN_SHEET_MS = 500;
    const SCAN_SHEET_BROWSE_MS = 400;
    const SCAN_POLL_S = 0.02;
    const SCAN_STUCK_MS = 300;
    const SCAN_HUD_MS = 500;
    const SCAN_END_MS = 4000;
    let scan = null;
    const keptRead = {};
    function keptAnswer(key) {
        try {
            const m = popups();
            if (!valid(m)) return null;
            const stamp = m.GetAttributeString(key + "_at", "");
            const had = keptRead[key];
            if (stamp && had && had.stamp === stamp) return had.value;
            const raw = m.GetAttributeString(key, "");
            if (!stamp && had && !had.stamp && had.raw === raw) return had.value;
            const k = JSON.parse(raw || "null");
            let value = null;
            if (k && k.json) {
                const data = JSON.parse(k.json);
                value = { at: Number(k.at) || 0, data: { heroes: (data && data.heroes) || [] } };
            }
            keptRead[key] = { stamp, raw: stamp ? "" : raw, value };
            return value;
        } catch (e) {
            return null;
        }
    }
    function heroByName(name) {
        const lists = [keptAnswer("build_gem_heroes"), keptAnswer("build_gem_registry")];
        const found = [];
        const add = function (id, cls) {
            if (!found.some(f => f.cls === cls)) found.push({ id: Number(id), cls });
        };
        for (let i = 0; i < lists.length; i++) {
            const hs = (lists[i] && lists[i].data && lists[i].data.heroes) || [];
            for (let j = 0; j < hs.length; j++)
                if (hs[j] && hs[j].id > 0 && hs[j].cls && clsName(hs[j].cls) === name) add(hs[j].id, hs[j].cls);
        }
        const cls = Object.keys(sync.heroIds);
        for (let k = 0; k < cls.length; k++) if (clsName(cls[k]) === name) add(sync.heroIds[cls[k]], cls[k]);
        if (found.length) return oneHero(found);
        const id = shopShows(name) ? sceneHero() : 0;
        return id > 0 ? { id, cls: "" } : null;
    }
    const defaultNamesOf = {};
    function defaultNames(name) {
        if (defaultNamesOf[name]) return defaultNamesOf[name];
        const out = {};
        let probe = null;
        try {
            probe = life.own($.CreatePanel("Panel", hudRoot(), ""));
            probe.style.visibility = "collapse";
            probe.SetDialogVariable("hero_name", name);
            ["#Citadel_HeroBuilds_DefaultHeroBuild", "#Citadel_HeroBuilds_BeginnerHeroBuild"].forEach(token => {
                out[plainText($.Localize(token, probe))] = true;
            });
        } catch (e) {}
        if (valid(probe)) probe.DeleteAsync(0);
        return (defaultNamesOf[name] = out);
    }
    function browserListOf(name) {
        const m = popups();
        let bb = null;
        if (!valid(m)) return null;
        for (let i = 0; i < m.GetChildCount(); i++) {
            const p = m.GetChild(i);
            if (valid(p) && p.paneltype === "PopupBuildBrowser") bb = p;
        }
        const sel = valid(bb) ? bb.FindChildTraverse("HeroBuildSelector") : null;
        const list = valid(sel) ? sel.FindChildTraverse("HeroBuildList") : null;
        const det = valid(bb) ? bb.FindChildTraverse("BuildDetails") : null;
        if (!valid(list) || !valid(det) || hasClass(sel, "BuildsLoading")) return null;
        const entry = sel.FindChildTraverse("SearchTextEntry");
        if (valid(entry) && entry.text) return null;
        const rows = [];
        const favs = [];
        const privs = [];
        let ends = false;
        const names = defaultNames(name);
        const me = String(localAccount() || "");
        for (let r = 0; r < list.GetChildCount(); r++) {
            const row = list.GetChild(r);
            if (!valid(row) || !row.BHasClass("HeroBuildListItem")) continue;
            const title = plainText(dvar(row, "{s:selected_hero_build_name}"));
            const author = String(num(dvar(row, "{d:build_creator}")));
            if (row.BHasClass("DefaultBuild")) {
                if (names[title]) ends = true;
                continue;
            }
            const e = {
                panel: row,
                key: author + "|" + title,
                title,
                my: row.BHasClass("ActiveBuild") || row.BHasClass("MyBuild") || row.BHasClass("Favorite")
            };
            rows.push(e);
            if (row.BHasClass("Favorite")) favs.push(e);
            if (
                me &&
                author === me &&
                row.BHasClass("MyBuild") &&
                !row.BHasClass("PublicBuild") &&
                title !== BuildGemSyncKey.KEY_NAME &&
                title !== BuildGemSyncKey.PROOF_NAME
            ) {
                e.priv = true;
                privs.push(e);
            }
        }
        return ends ? { selector: sel, details: det, rows, favs, privs } : null;
    }
    const rowAsk = { on: false, id: 0, sels: [] };
    function rowAskOn(sel) {
        if (!valid(sel) || rowAsk.sels.indexOf(sel) >= 0) return;
        try {
            life.listen("CitadelBuildBrowserSelectBuild", sel, id => {
                if (!rowAsk.on) return undefined;
                rowAsk.id = Number(id) || 0;
                return true;
            });
        } catch (e) {
            error("Couldn't listen to the build list", e);
        }
        rowAsk.sels.push(sel);
        if (rowAsk.sels.length > 4) rowAsk.sels.shift();
    }
    function readFavourites(l, done) {
        readRowIds(l, l.favs, done);
    }
    function readRowIds(l, list, done) {
        const ids = [];
        if (list.length) rowAskOn(l.selector);
        for (let k = 0; k < list.length; k++) {
            if (!valid(list[k].panel)) {
                done(null);
                return;
            }
            rowAsk.id = 0;
            rowAsk.on = true;
            try {
                $.DispatchEvent("Activated", list[k].panel, "mouse");
            } catch (e) {
            } finally {
                rowAsk.on = false;
            }
            if (!(rowAsk.id > 0)) {
                done(null);
                return;
            }
            ids.push(rowAsk.id);
        }
        done(ids);
    }
    function noteExact(hero, l, ids, pids, hudOn) {
        try {
            const m = popups();
            if (!valid(m)) return;
            const seen = seenByBrowser();
            const cur = hudOn === false ? 0 : selected().id;
            const old = seen[hero.id] || {};
            seen[hero.id] = {
                favs: ids.slice(),
                unsure: [],
                exact: true,
                complete: true,
                ours: old.ours || [],
                active: cur || Number(old.active) || 0,
                cls: hero.cls || old.cls || "",
                at: Date.now()
            };
            if (pids) {
                seen[hero.id].priv = pids.map(id => ({ id }));
                pids.forEach(privToReadSoon);
            } else if (old.priv) seen[hero.id].priv = old.priv;
            if (old.published) seen[hero.id].published = old.published;
            const text = JSON.stringify(seen);
            m.SetAttributeString("build_gem_sync_seen", text);
            m.SetAttributeString("build_gem_sync_seen_at", Date.now() + ":" + text.length);
        } catch (e) {
            error("Couldn't sync", e);
        }
    }
    function scanStatus(state, why) {
        const s = scan || sync.scanLast || {};
        try {
            const m = popups();
            if (valid(m))
                m.SetAttributeString(
                    "build_gem_sync_scan",
                    JSON.stringify({ state, done: s.done || 0, of: s.of || 0, why: why ? String(why) : "", at: Date.now() })
                );
        } catch (e) {}
    }
    function inHideout() {
        return hasClass(hud(), "connectedToHideout");
    }
    function rosterPopup(skip) {
        const m = popups();
        if (!valid(m)) return null;
        for (let i = 0; i < m.GetChildCount(); i++) {
            const p = m.GetChild(i);
            if (valid(p) && p.paneltype === "CitadelPopupRosterSelect" && p !== skip) return p;
        }
        return null;
    }
    function inPopups(p) {
        const m = popups();
        if (!valid(m) || !valid(p)) return false;
        for (let i = 0; i < m.GetChildCount(); i++) if (m.GetChild(i) === p) return true;
        return false;
    }
    function heroCards(r) {
        const out = [];
        (function walk(p) {
            if (!valid(p)) return;
            if (p.paneltype === "CitadelHeroCard") out.push(p);
            for (let i = 0; i < p.GetChildCount(); i++) walk(p.GetChild(i));
        })(valid(r) ? r.FindChildTraverse("RosterHeroes") : null);
        return out;
    }
    function cardName(c) {
        let n = dvar(c, "{s:hero_name}");
        (function walk(p) {
            if (n || !valid(p)) return;
            if (p.paneltype === "Label" && p.text && p.text.length > 1 && p.text !== "NEW" && p.text !== "TEST") {
                n = String(p.text);
                return;
            }
            for (let i = 0; i < p.GetChildCount(); i++) walk(p.GetChild(i));
        })(c);
        return n;
    }
    function closeBrowsers() {
        const m = popups();
        if (!valid(m)) return;
        for (let i = m.GetChildCount() - 1; i >= 0; i--) {
            const p = m.GetChild(i);
            if (valid(p) && p.paneltype === "PopupBuildBrowser") {
                try {
                    $.DispatchEvent("Cancelled", p, "keyboard");
                } catch (e) {}
            }
        }
    }
    function pressBrowse() {
        const b = valid(hud()) ? sources.button("BrowseBuildsButton") : null;
        if (valid(b)) {
            try {
                $.DispatchEvent("Activated", b, "mouse");
            } catch (e) {}
        }
    }
    function openBrowserNow() {
        sheetCommand();
        life.schedule(SCAN_SHEET_BROWSE_MS / 1000, pressBrowse);
    }
    function sheetCommand() {
        try {
            $.DispatchEvent("CitadelConCommand", "citadel_open_hero_sheet");
        } catch (e) {}
    }
    function sheetOpen() {
        const sh = heroShop();
        return valid(sh) && !!sh.visible;
    }
    function shopReady(o, h, t) {
        if (!isHere(h)) {
            o.hereAt = 0;
            return false;
        }
        if (!o.hereAt) o.hereAt = t;
        return heroShown() === h.name || t - o.hereAt >= SCAN_HUD_MS;
    }
    function browsersNow() {
        const m = popups();
        const out = [];
        if (!valid(m)) return out;
        for (let i = 0; i < m.GetChildCount(); i++) {
            const p = m.GetChild(i);
            if (valid(p) && p.paneltype === "PopupBuildBrowser") out.push(p);
        }
        return out;
    }
    function otherHeroList(name, before) {
        const all = browsersNow();
        const bb = all[all.length - 1];
        if (!bb || before.indexOf(bb) >= 0) return false;
        const sel = bb.FindChildTraverse("HeroBuildSelector");
        const list = valid(sel) ? sel.FindChildTraverse("HeroBuildList") : null;
        if (!valid(list) || hasClass(sel, "BuildsLoading")) return false;
        const entry = sel.FindChildTraverse("SearchTextEntry");
        if (valid(entry) && entry.text) return false;
        const names = defaultNames(name);
        let defaults = 0;
        for (let r = 0; r < list.GetChildCount(); r++) {
            const row = list.GetChild(r);
            if (!valid(row) || !row.BHasClass("DefaultBuild")) continue;
            if (names[plainText(dvar(row, "{s:selected_hero_build_name}"))]) return false;
            defaults++;
        }
        return defaults > 0;
    }
    function browseAgain(st, t) {
        st.before = browsersNow();
        closeBrowsers();
        if (isHere(st.hero)) pressBrowse();
        else {
            sheetCommand();
            life.schedule(SCAN_SHEET_BROWSE_MS / 1000, pressBrowse);
            st.sheetAt = t;
        }
        st.opened = t;
    }
    function shopShows(name) {
        return dvar(heroShop(), "{s:hero_name}") === name;
    }
    function scanIdle() {
        return !job && !sync.fetch && !sync.acting && !sync.peek && !BuildGemSyncKey.busy() && !editing() && !rosterPopup();
    }
    function startScan() {
        const underPop = pop.show === "working" && (pop.flow === "on" || pop.flow === "scan") && pop.wasOpen;
        const first = { cls: shopClass(), name: heroShown() };
        scan = {
            queue: [first],
            start: first,
            wasOpen: browserOpen() || underPop,
            sheetWas: sheetOpen(),
            named: false,
            done: 0,
            of: 1,
            misses: 0,
            t0: Date.now(),
            step: null
        };
        const began = heroByClass(first.cls) || heroByName(first.name);
        pageAsk(
            { v: 1, cmd: "sync-note", restore: { heroId: began ? began.id : 0, buildId: 0, hero: first.name, cls: first.cls } },
            () => {}
        );
        scanStatus("running");
        popHeroes(scan);
        closeBrowsers();
        life.schedule(SCAN_POLL_S, scanTick);
    }
    function popHeroes(s) {
        if (pop.show !== "working" || (pop.flow !== "on" && pop.flow !== "scan")) return;
        const now = Date.now();
        sendPop({
            step: stepIndex(pop.flow, "heroes"),
            stepAt: pop.step === stepIndex(pop.flow, "heroes") ? pop.stepAt : now,
            done: s.done,
            of: s.named ? s.of : Math.max(s.of, heroCount()),
            heroAt: now
        });
    }
    function endScan(how, why) {
        const s = scan;
        scan = null;
        pageAsk({ v: 1, cmd: "sync-note", restore: null }, () => {});
        sync.scanLast = s;
        if (s.named && s.of > 1) sync.heroCount = s.of;
        scanStatus(how, why);
        if (pop.show === "working" && (pop.flow === "on" || pop.flow === "scan")) {
            if (how === "done")
                sendPop(
                    pop.flow === "on" && pop.keyLeft
                        ? { show: "done", done: s.done, of: s.done, why: keyLeftWords() }
                        : { show: "done", done: s.done, of: s.done }
                );
            else popHeroStop(why);
            popReturn(how !== "done");
        }
        syncSoon();
    }
    function scanTick() {
        let here;
        let waitedEnd;
        let last;
        const s = scan;
        if (!s) return;
        const t = Date.now();
        if (!inHideout()) {
            closeBrowsers();
            endScan("stopped", heroStop("left"));
            return;
        }
        if (queuedNow()) {
            closeBrowsers();
            endScan("stopped", heroStop("queue"));
            return;
        }
        if (partyNow()) {
            closeBrowsers();
            endScan("stopped", heroStop("party"));
            return;
        }
        if (t - s.t0 > SCAN_MAX_MS) {
            endScan("stopped", heroStop("slow"));
            return;
        }
        if (!s.step) {
            if (!s.queue.length) {
                if (!s.endAt) s.endAt = t;
                ((here = shopReady(s, s.start, t)), (waitedEnd = t - s.endAt));
                if (!isHere(s.start) && !s.endSheet && waitedEnd >= SCAN_STUCK_MS) {
                    s.endSheet = t;
                    sheetCommand();
                }
                if (!here && waitedEnd < SCAN_SHOP_MS) {
                    life.schedule(SCAN_POLL_S, scanTick);
                    return;
                }
                if (sheetOpen() !== s.sheetWas && !s.endSheetBack) {
                    s.endSheetBack = t;
                    sheetCommand();
                    life.schedule(SCAN_SHEET_BROWSE_MS / 1000, scanTick);
                    return;
                }
                if (s.endSheetBack && t - s.endSheetBack < SCAN_SHEET_BROWSE_MS) {
                    life.schedule(SCAN_POLL_S, scanTick);
                    return;
                }
                if (s.wasOpen) {
                    if (!s.endPress) {
                        s.endPress = t;
                        s.endBefore = browsersNow();
                        s.endTries = 0;
                        s.endStale = !isHere(s.start);
                        pressBrowse();
                    }
                    const gone = t - s.endPress;
                    if (s.endStale && shopReady(s, s.start, t) && gone >= SCAN_END_OPEN_MS) {
                        s.endStale = false;
                        s.endBefore = browsersNow();
                        closeBrowsers();
                        pressBrowse();
                    }
                    if ((s.endStale || !browserListOf(s.start.name)) && gone < SCAN_END_MS) {
                        if (s.endTries < 2 && otherHeroList(s.start.name, s.endBefore)) {
                            s.endTries++;
                            s.endBefore = browsersNow();
                            closeBrowsers();
                            pressBrowse();
                        }
                        life.schedule(SCAN_POLL_S, scanTick);
                        return;
                    }
                }
                endScan("done");
                return;
            }
            ((last = s.queue.length === 1 && s.named), (here = isHere(s.queue[0])));
            s.step = {
                hero: s.queue[0],
                phase: here ? (last ? "back" : "browse") : "pick",
                at: t,
                t0: t,
                asked: 0,
                before: 0,
                opened: 0,
                last
            };
        }
        const st = s.step;
        const miss = function (why) {
            error("Couldn't check the builds for " + st.hero.name, why);
            closeBrowsers();
            s.queue.shift();
            s.step = null;
            if (++s.misses > SCAN_MISSES) {
                endScan("stopped", why);
                return;
            }
            life.schedule(SCAN_POLL_S, scanTick);
        };
        if (st.phase === "pick") {
            const r = rosterPopup(s.oldRoster);
            if (!r && !st.asked && inPopups(s.oldRoster)) {
                if (t - st.at > SCAN_STEP_MS) {
                    miss(heroStop("pickerClose"));
                    return;
                }
                life.schedule(SCAN_POLL_S, scanTick);
                return;
            }
            if (!r && !st.picked) {
                if (!st.asked) {
                    st.asked = t;
                    try {
                        $.DispatchEvent("CitadelEscapeMenuChangeHero", sources.escape());
                    } catch (e) {}
                }
                if (t - st.asked > SCAN_STEP_MS) {
                    miss(heroStop("pickerOpen"));
                    return;
                }
            } else if (!st.picked && !heroCards(r).length) {
                if (!st.asked) st.asked = t;
                if (t - st.asked > SCAN_STEP_MS) {
                    miss(heroStop("pickerEmpty"));
                    return;
                }
            } else if (!st.picked) {
                const cards = heroCards(r);
                if (!s.named) {
                    const heroes = [];
                    const keys = [];
                    cards.forEach(c => {
                        const h = { cls: classOf(c), name: cardName(c) };
                        const key = h.cls || "name:" + h.name;
                        if (!h.cls && !h.name) return;
                        if (s.start.cls ? h.cls === s.start.cls : h.name === s.start.name) return;
                        if (keys.indexOf(key) < 0) {
                            keys.push(key);
                            heroes.push(h);
                        }
                    });
                    s.queue = heroes.concat([s.start]);
                    s.of = heroes.length + 1;
                    s.named = true;
                    st.hero = s.queue[0];
                    st.last = s.queue.length === 1;
                }
                const card = cards.filter(c => (st.hero.cls ? classOf(c) === st.hero.cls : cardName(c) === st.hero.name))[0];
                if (!card) {
                    miss(heroStop("notInPicker", st.hero.name));
                    return;
                }
                st.nameBefore = heroShown();
                try {
                    $.DispatchEvent("Activated", card, "mouse");
                } catch (e) {}
                st.picked = t;
                s.oldRoster = r;
            }
            if (st.picked) {
                const named = heroShown() === st.hero.name && (st.nameBefore !== st.hero.name || t - st.picked > SCAN_NAME_MS);
                if (isHere(st.hero) || named) {
                    st.phase = st.last ? "back" : "browse";
                    st.at = t;
                } else if (t - st.picked > SCAN_STEP_MS) {
                    miss(heroStop("noSwitch", st.hero.name));
                    return;
                } else if (!st.pickSheet && !sheetOpen() && t - st.picked > SCAN_SHOP_MS) {
                    st.pickSheet = t;
                    sheetCommand();
                }
            }
        }
        if (st.phase === "back") {
            s.queue.shift();
            s.step = null;
            life.schedule(SCAN_POLL_S, scanTick);
            return;
        }
        if (st.phase === "browse") {
            if (!st.opened && !isHere(st.hero) && heroShown() === st.hero.name && !sheetOpen() && t - st.at > SCAN_STUCK_MS) {
                st.before = browsersNow();
                sheetCommand();
                life.schedule(SCAN_SHEET_BROWSE_MS / 1000, pressBrowse);
                st.opened = st.sheetAt = t;
            }
            const ready = shopReady(st, st.hero, t);
            if (!st.opened && (ready || t - st.at > SCAN_SHOP_MS)) {
                st.stale = !isHere(st.hero);
                st.before = browsersNow();
                pressBrowse();
                st.opened = t;
            }
            if (st.stale && st.sheetAt && t - st.sheetAt < SCAN_SHEET_BROWSE_MS && !browserOpen() && isHere(st.hero)) st.hereFirst = true;
            if (st.stale && st.opened && !st.sheetAt && browserOpen() && !isHere(st.hero) && t - st.opened > SCAN_SHEET_MS) {
                browseAgain(st, t);
            }
            if (st.stale && st.opened && ready && browserOpen()) {
                st.stale = false;
                if (!st.hereFirst) browseAgain(st, t);
            }
            if (st.opened && !st.stale && !st.reading && !st.read && (st.wrong || 0) < 2 && otherHeroList(st.hero.name, st.before || [])) {
                st.wrong = (st.wrong || 0) + 1;
                browseAgain(st, t);
            }
            const l =
                st.opened && !st.stale && !st.reading && !st.read && (!st.hero.cls || isHere(st.hero)) ? browserListOf(st.hero.name) : null;
            if (l) {
                if (st.hero === s.start && !s.start.cls && (s.start.cls = shopClass())) {
                    const b0 = heroByClass(s.start.cls);
                    pageAsk(
                        { v: 1, cmd: "sync-note", restore: { heroId: b0 ? b0.id : 0, buildId: 0, hero: s.start.name, cls: s.start.cls } },
                        () => {}
                    );
                }
                const hero = heroByClass(st.hero.cls) || heroByName(st.hero.name);
                if (!hero) {
                    miss(heroStop("unknownHero", st.hero.name));
                    return;
                }
                st.reading = true;
                readFavourites(l, ids => {
                    if (scan !== s || s.step !== st) return;
                    if (!ids) {
                        st.reading = false;
                        miss(heroStop("favNotOpened", st.hero.name));
                        return;
                    }
                    readRowIds(l, l.privs, pids => {
                        if (scan !== s || s.step !== st) return;
                        st.reading = false;
                        noteExact(hero, l, ids, pids, heroShown() === st.hero.name);
                        st.read = true;
                        scanTick();
                    });
                });
                return;
            }
            if (st.read) {
                s.done++;
                popHeroes(s);
                scanStatus("running");
                closeBrowsers();
                s.queue.shift();
                s.step = null;
                if (!s.named) {
                    const none = { cls: "", name: "" };
                    s.queue = [none];
                    s.step = { hero: none, phase: "pick", at: t, t0: t, asked: 0 };
                }
                scanTick();
                return;
            }
            if (st.opened && t - st.opened > SCAN_AGAIN_MS && !st.again) {
                st.again = true;
                const opened = st.opened;
                browseAgain(st, t);
                st.opened = opened;
            }
            if (st.opened && t - st.opened > SCAN_STEP_MS) {
                miss(heroStop("listSlow", st.hero.name));
                return;
            }
        }
        life.schedule(SCAN_POLL_S, scanTick);
    }
    function syncTick() {
        if (!SYNC_URL || !RELAY_URL) return;
        const t = Date.now();
        const heroNow = heroKeyNow();
        const buildNow = inUseForSync();
        const shownNow = heroShown();
        if (heroNow && heroNow === sync.curHero && buildNow && sync.curBuild && buildNow !== sync.curBuild) {
            if (sync.selfUse[heroNow] !== buildNow) {
                sync.curSince[heroNow] = t;
                delete sync.selfUse[heroNow];
            }
        }
        sync.curHero = heroNow;
        sync.curBuild = buildNow;
        if (heroNow && buildNow) sync.buildOf[heroNow] = buildNow;
        const sceneNow = sceneHero();
        if (sceneNow !== sync.scene.id || shownNow !== sync.scene.shown) sync.scene = { id: sceneNow, shown: shownNow, since: t };
        if (browserOpen()) browserSeenAt = t;
        if (sync.out && t - sync.out.at > answerMs(sync.out.cmd)) pageDone(null, "no answer from the page");
        takeRequest();
        popTick(t);
        if (!sync.keyLook) setStatus("looking", "");
        if (!sync.keyLook && t >= sync.nextAt && localAccount() && !(sync.keyAfterMatch && inMatch())) {
            sync.keyAfterMatch = false;
            lookForKey();
        }
        if (!sync.key) return;
        privTick();
        copiesTick();
        if (sync.scanWanted && !scan) {
            if (!inHideout()) {
                if (sync.scanWanted !== "waiting") {
                    sync.scanWanted = "waiting";
                    scanStatus("waiting");
                }
            } else if (scanIdle()) {
                sync.scanWanted = false;
                afresh(startScan);
            }
        }
        workOn();
        checkGuesses();
        if (sync.optedIn && !sync.refused) {
            try {
                const key = seenStamp();
                if (key !== sync.seenKey) {
                    sync.seenKey = key;
                    sync.nextAt = Math.min(sync.nextAt, t + 1000);
                }
            } catch (e) {}
            const ed = editing();
            if (ed !== sync.wasEditing) {
                sync.wasEditing = ed;
                if (sync.pushed && sync.lastIntents.length) sync.nextAt = Math.min(sync.nextAt, t + 500);
            }
            const state = playedState();
            if (state !== sync.lastState) {
                sync.lastState = state;
                if (!(sync.pushed && sync.toldState === state)) sync.nextAt = Math.min(sync.nextAt, t + 1000);
            }
            if (heardSel && /\|0$/.test(state) && inUseForSync()) sync.nextAt = Math.min(sync.nextAt, heardSel.at + SEL_TRUST_MS + 100);
        }
        if (!sync.out && !sync.fetch && !sync.refused && t >= sync.nextAt && !scan) syncSend();
    }

    let browserSeenAt = 0;
    let lastId = 0;
    let shopWasOpen = false;
    let sessionAsked = false;
    function shopOpen() {
        if (memo && memo.shopOpen !== undefined) return memo.shopOpen;
        const s = heroShop();
        const open = valid(s) && !!s.visible;
        if (memo) memo.shopOpen = open;
        return open;
    }
    function retired() {
        return !life.live();
    }
    const QUIET_LOOKS = 1;
    const STATE_LOOKS = 3;
    const SLEEP_MAX_MS = 15000;
    let quietNeed = QUIET_LOOKS;
    let beatAt = 0;
    function beatAfter(t) {
        const ms = TICK_S * 1000;
        const at = beatAt + (Math.floor((t - beatAt) / ms) + 1) * ms;
        return at - t < 100 ? at + ms : at;
    }
    function beatAtOrPast(t) {
        const ms = TICK_S * 1000;
        return beatAt + Math.max(0, Math.ceil((t - beatAt) / ms)) * ms;
    }
    let asleep = false;
    let quietLooks = 0;
    let lookQuiet = 0;
    let tickTimer = null;
    let tickTurn = 0;
    let byDeadline = false;
    let started = false;
    let ear = null;
    let earWas = false;
    let shopBy = "";
    let listening = false;
    let handles = [];
    let shopSaid = null;
    let shopSaidAt = 0;
    function tick() {
        asleep = false;
        started = true;
        if (!beatAt) beatAt = Date.now();
        if (retired()) {
            hideStrip();
            if (valid(strip)) strip.DeleteAsync(0);
            hideTip();
            unlisten();
            try {
                dropSelector();
                dropView();
            } catch (e) {}
            return;
        }
        if (!listening) listen();
        if (shopBy === "ear" && !valid(ear)) {
            shopBy = makeEar() ? "ear" : "";
        }
        if (shopBy === "ear" && !valid(editEar)) makeEditEar();
        lookOnce();
        const play = inPlay();
        quietLooks = lookQuiet ? quietLooks + 1 : 0;
        const atMoment = momentLook;
        momentLook = false;
        if (quietLooks >= (byDeadline || play || atMoment ? 1 : quietNeed)) {
            quietNeed = QUIET_LOOKS;
            if (lookQuiet === Infinity) {
                asleep = true;
                return;
            }
            const now = Date.now();
            const due = beatAtOrPast(lookQuiet);
            if (due - now > TICK_S * 1000 + 100) {
                asleep = byDeadline = true;
                tickIn((due - now) / 1000);
                return;
            }
        }
        tickIn((beatAfter(Date.now()) - Date.now()) / 1000);
    }
    function tickIn(seconds) {
        const turn = ++tickTurn;
        tickTimer = life.schedule(seconds, () => {
            if (turn === tickTurn) {
                tickTimer = null;
                tick();
            }
        });
    }
    function wake(looks) {
        quietLooks = 0;
        if (looks > quietNeed) quietNeed = looks;
        byDeadline = false;
        if (!asleep) return;
        asleep = false;
        if (tickTimer !== null) {
            try {
                life.cancel(tickTimer);
            } catch (e) {}
            tickTimer = null;
        }
        const now = Date.now();
        tickIn(beatAt ? (beatAfter(now) - now) / 1000 : TICK_S);
    }
    let lookSoon = false;
    function lookNextFrame() {
        if (lookSoon) return;
        lookSoon = true;
        life.schedule(0, () => {
            lookSoon = false;
            lookNow();
        });
    }
    function lookNow() {
        if (retired()) return;
        if (!started) {
            lookOnce();
            return;
        }
        if (tickTimer !== null) {
            try {
                life.cancel(tickTimer);
            } catch (e) {}
            tickTimer = null;
        }
        tickTurn++;
        tick();
    }
    let selectHeard = false;
    function hideBarTillLooked() {
        try {
            if (valid(strip)) strip.visible = false;
        } catch (e) {}
    }
    function shopSays(open) {
        shopSaid = open;
        shopSaidAt = Date.now();
        takeoverShop();
        if (!open && !selectHeard) hideBarTillLooked();
        wake();
        if (!started) return;
        lookNextFrame();
        if (open) {
            const at = shopSaidAt;
            life.schedule(OPEN_SETTLE_MS / 1000 + 0.02, () => {
                if (shopSaid === true && shopSaidAt === at) lookNow();
            });
        }
    }
    let takeoverShown = false;
    let takeoverFollow = 0;
    const TAKEOVER_FOLLOW_S = 0.5;
    const TAKEOVER_FOLLOW_FRAMES = 120;
    function followTakeover() {
        const was = takeoverShown;
        const until = Date.now() + TAKEOVER_FOLLOW_S * 1000;
        let frames = 0;
        const turn = ++takeoverFollow;
        (function frame() {
            if (turn !== takeoverFollow) return;
            takeoverShop();
            if (takeoverShown === was && shopSaid === true && Date.now() < until && ++frames < TAKEOVER_FOLLOW_FRAMES)
                life.schedule(0, frame);
        })();
    }
    function takeoverShop() {
        const h = hud();
        const want = shopSaid === true && hasClass(h, "HudTakeoverEnabled");
        if (want === takeoverShown || !valid(h)) return;
        let core = null;
        let takeovers = null;
        try {
            for (let i = 0, n = h.GetChildCount(); i < n; i++) {
                const c = h.GetChild(i);
                if (!core && hasClass(c, "HudCore")) core = c;
                else if (!takeovers && hasClass(c, "HudTakeovers")) takeovers = c;
            }
        } catch (e) {}
        if (!core || !takeovers) return;
        takeoverShown = want;
        try {
            if (want) {
                core.style.opacity = "1";
                takeovers.style.zIndex = "-1";
            } else {
                core.ClearPropertyFromCode("opacity");
                takeovers.ClearPropertyFromCode("z-index");
            }
        } catch (e) {}
    }
    function shopSettled(t) {
        return shopSaid !== true || t - shopSaidAt >= OPEN_SETTLE_MS;
    }
    const SETTLE_MOMENTS_S = [0.15, 2.2];
    let momentLook = false;
    const POPUP_MOMENTS_S = [0.6];
    const ONE_MOMENT_S = [0.15];
    const momentGroups = {};
    function settleMoments(moments, group) {
        const g = group || "select";
        (momentGroups[g] || []).forEach(t => {
            try {
                life.cancel(t);
            } catch (e) {}
        });
        momentGroups[g] = (moments || SETTLE_MOMENTS_S).map(sec =>
            life.schedule(sec, () => {
                if (!started) return;
                momentLook = true;
                lookNow();
            })
        );
    }
    const HUD_SETTLE_S = 1.5;
    let heardSel = null;
    let settleTimer = null;
    function noteSelection(hero, build) {
        hero = Number(hero) || 0;
        build = Number(build) || 0;
        if (!(hero > 0 && build > 0)) return;
        if (heardSel && heardSel.hero === hero && heardSel.build === build && heardSel.fixed) return;
        heardSel = { hero, build, fixed: false, at: Date.now() };
        if (settleTimer !== null) {
            try {
                life.cancel(settleTimer);
            } catch (e) {}
        }
        settleTimer = life.schedule(HUD_SETTLE_S, () => {
            settleTimer = null;
            panelCheck();
        });
    }
    function panelCheck() {
        const h = heardSel;
        if (!h || h.fixed || retired()) return;
        try {
            if (sceneHero() !== h.hero) return;
            const now = afresh(selected);
            if (!now.id || now.id === h.build) return;
            h.fixed = true;
            ownSelect(afresh(builds), h.hero, h.build);
        } catch (e) {
            error("Couldn't check the build panel", e);
        }
    }
    function buildSelected(hero, build) {
        noteSelection(hero, build);
        try {
            requeueSwitch(hero, build);
        } catch (e) {
            error("Couldn't requeue your quickbuy", e);
        }
        if ((Number(hero) || 0) > 0) want(build, hero);
        if (!shopOpen()) hideBarTillLooked();
        settleMoments();
    }
    let editEar = null;
    let editWas = false;
    function makeEditEar() {
        try {
            editEar = life.own($.CreatePanel("Panel", ctx, ""));
            editEar.style.visibility = "collapse";
            const gl = $.CreatePanel("GlobalClassListener", editEar, "", { classes: "gEditingBuilds" });
            if (!valid(gl) || gl.paneltype !== "GlobalClassListener") throw new Error("no GlobalClassListener");
            editWas = hasClass(editEar, "gEditingBuilds");
            life.listen("StyleClassesChanged", editEar, () => {
                const on = hasClass(editEar, "gEditingBuilds");
                if (on === editWas) return;
                editWas = on;
                editorSays();
            });
            return true;
        } catch (e) {
            try {
                if (valid(editEar)) editEar.DeleteAsync(0);
            } catch (e2) {}
            editEar = null;
            return false;
        }
    }
    function editorSays() {
        refreshCategories();
        wake();
        if (!started) return;
        lookNextFrame();
        life.schedule(0.3, lookNow);
    }
    function makeEar() {
        try {
            ear = life.own($.CreatePanel("Panel", ctx, ""));
            ear.style.visibility = "collapse";
            const gl = $.CreatePanel("GlobalClassListener", ear, "", { classes: "gShopOpen" });
            if (!valid(gl) || gl.paneltype !== "GlobalClassListener") throw new Error("no GlobalClassListener");
            earWas = hasClass(ear, "gShopOpen");
            life.listen("StyleClassesChanged", ear, () => {
                const open = hasClass(ear, "gShopOpen");
                if (open === earWas) return;
                earWas = open;
                shopSays(open);
            });
            return true;
        } catch (e) {
            try {
                if (valid(ear)) ear.DeleteAsync(0);
            } catch (e2) {}
            ear = null;
            return false;
        }
    }
    function listen() {
        if (listening || !valid(ctx)) return;
        listening = true;
        shopBy = makeEar() ? "ear" : "";
        if (!shopBy) {
            try {
                handles.push([
                    "GlobalClassChanged",
                    life.subscribe("GlobalClassChanged", (name, state) => {
                        if (name === "gShopOpen") shopSays(!!state);
                        else if (name === "gEditingBuilds") editorSays();
                    })
                ]);
                shopBy = "catch-all listener";
            } catch (e) {}
        }
        if (shopBy === "ear") makeEditEar();
        [
            [
                "CitadelHudHeroBuildsSelectBuild",
                function (hero, build) {
                    buildSelected(hero, build);
                }
            ],
            [
                "CitadelGameStateChanged",
                function () {
                    requeueStateChanged();
                    wake(STATE_LOOKS);
                    if (shopSaid === true) followTakeover();
                }
            ],
            [
                "CitadelHideoutIntroPhaseChanged",
                function () {
                    settleMoments(ONE_MOMENT_S, "title");
                }
            ],
            [
                "CitadelHideoutIntroFinished",
                function () {
                    settleMoments(ONE_MOMENT_S, "title");
                }
            ],
            [
                "CitadelPartyJoined",
                function () {
                    settleMoments(ONE_MOMENT_S, "party");
                }
            ],
            [
                "CitadelPartyLeft",
                function () {
                    settleMoments(ONE_MOMENT_S, "party");
                }
            ]
        ].forEach(w => {
            try {
                handles.push([w[0], life.subscribe(w[0], w[1])]);
                if (w[0] === "CitadelHudHeroBuildsSelectBuild") selectHeard = true;
            } catch (e) {
                error("Couldn't listen to " + w[0]);
            }
        });
        try {
            handles.push([
                "UIPopupManagerVisibilityChanged",
                life.subscribe("UIPopupManagerVisibilityChanged", () => {
                    browserSeen();
                    settleMoments(POPUP_MOMENTS_S, "popup");
                })
            ]);
        } catch (e) {}
        try {
            handles.push(["SetPopupBackgroundBlur", life.subscribe("SetPopupBackgroundBlur", busyBlur)]);
        } catch (e) {}
    }
    function unlisten() {
        handles.forEach(h => {
            try {
                life.unsubscribe(h[0], h[1]);
            } catch (e) {}
        });
        handles = [];
        try {
            if (valid(ear)) ear.DeleteAsync(0);
        } catch (e) {}
        try {
            if (valid(editEar)) editEar.DeleteAsync(0);
        } catch (e) {}
        ear = editEar = null;
    }
    function shopDue(t) {
        return Infinity;
    }
    function askedDue() {
        return !asked || editing() ? Infinity : lastSentAt + CHECK_SPACING_MS;
    }
    let autoWas = null;
    function takeAsked(now) {
        const b = selected();
        if (b.id !== asked.id) {
            const was = asked;
            asked = null;
            pressedOver(was, "failed", WHY.changed);
            return;
        }
        if (job || askedDue() > now) return;
        const a = asked;
        asked = null;
        check({ id: b.id, ver: b.ver, name: b.name }, a);
        showStatus();
    }
    function quietUntil(t) {
        if (job || sync.out || sync.queue.length) return 0;
        let due = askedDue();
        if (valid(sel)) due = Math.min(due, selUsedAt + SEL_IDLE_MS + 50);
        if (due <= t) return 0;
        if (shopOpen()) {
            const shopAt = shopDue(t);
            if (!shopAt) return 0;
            due = Math.min(due, shopAt);
        }
        if (valid(sync.holder) && !(sync.key && sync.optedIn && !sync.refused))
            due = Math.min(due, (sync.viewUsedAt || 0) + VIEW_IDLE_MS + 50);
        if (!(SYNC_URL && RELAY_URL)) return due;
        if (
            (!sync.keyLook && !(sync.keyAfterMatch && inMatch())) ||
            sync.keyLook === "looking" ||
            sync.keyLook === "waiting" ||
            (!sync.key && sync.candidates.length)
        )
            return 0;
        if (syncAtWork() || scan || (sync.scanWanted && sync.scanWanted !== "waiting")) return 0;
        if (!sync.key) return due;
        if (
            sync.work.length ||
            sync.fetch ||
            sync.peek ||
            sync.acting ||
            sync.woken ||
            (copies.moment && !inMatch()) ||
            copies.reading ||
            priv.reading ||
            (priv.toRead.length && !inMatch())
        )
            return 0;
        if (sync.guessIdle == null) {
            for (const g in sync.guesses) return 0;
        }
        if (sync.pushed) return Math.min(due, sync.nextAt);
        return sync.refused ? t + SLEEP_MAX_MS : Math.min(sync.nextAt, t + SLEEP_MAX_MS);
    }
    try {
        listen();
    } catch (e) {
        error("Couldn't listen to the game", e);
    }
    let changeWaiters = [];
    function lookOnce() {
        if (changeWaiters.length) {
            const ws = changeWaiters;
            changeWaiters = [];
            ws.forEach(fn => {
                try {
                    fn();
                } catch (e) {
                    error("Couldn't sync", e);
                }
            });
        }
        memo = {};
        try {
            lookBody();
        } finally {
            memo = null;
        }
    }
    function lookBody() {
        readJobVer();
        takeoverShop();
        try {
            syncTick();
        } catch (e) {
            error("Couldn't sync", e);
        }
        try {
            if (REFRESH_ON && hasClass(hud(), "connectedToGame")) {
                const open = shopOpen();
                const now = Date.now();
                if (browserOpen()) browserSeenAt = now;
                const auto = autoMode();
                if (autoWas !== null && auto !== autoWas) {
                    if (auto) sessionAsked = false;
                    else wanted = null;
                }
                autoWas = auto;
                if (asked) takeAsked(now);
                const b = selected();
                if (b.id && b.ver) seenVer[b.id] = b.ver;
                if (!open) {
                    if (shopWasOpen && inPlay()) leaveShop();
                    if (valid(strip) && strip.visible && lastId && b.id !== lastId) hideBarTillLooked();
                } else showStatus();
                lastId = b.id;
                shopWasOpen = open;
                if (auto && !sessionAsked && b.id >= PUBLISHED_FROM && b.ver > 0) {
                    sessionAsked = true;
                    want(b.id);
                }
                pump();
            }
        } catch (e) {
            error("Couldn't check for updates", e);
        }
        try {
            const t = Date.now();
            if (selectorIdle(t)) dropSelector();
            if (viewIdle(t)) dropView();
        } catch (e) {
            error("Couldn't clean up", e);
        }
        try {
            lookQuiet = quietUntil(Date.now());
        } catch (e) {
            lookQuiet = 0;
        }
    }
    function selectorFree() {
        return (
            valid(sel) &&
            !job &&
            !checkComing() &&
            !sync.fetch &&
            !sync.peek &&
            !sync.acting &&
            !sync.work.length &&
            !priv.reading &&
            !copies.reading &&
            !scan &&
            !syncAtWork()
        );
    }
    function selectorIdle(t) {
        return selectorFree() && t - selUsedAt >= SEL_IDLE_MS;
    }
    function checkOver(pressedCheck) {
        try {
            if (!selectorFree()) return;
            const open = shopOpen();
            if (pressedCheck || !open || shopSettled(Date.now())) dropSelector();
        } catch (e) {}
    }
    function syncAtWork() {
        try {
            return flowBusy() || popBusy();
        } catch (e) {
            return false;
        }
    }
    let prefsAsked = false;
    function askPrefs() {
        if (prefsAsked || !RELAY_URL) return;
        const pm = popups();
        if (!valid(hudRoot()) || !valid(pm)) {
            life.schedule(1.0, askPrefs);
            return;
        }
        prefsAsked = true;
        function apply(view) {
            if (!view || typeof view !== "object") return;
            const { setClass } = QOL.core.panel;
            setClass(root, "GemAutoUpdate", view.autoUpdate === true);
            setClass(root, "GemAutoRequeue", view.autoRequeue === true);
            setClass(root, "GemRequeueChange", view.autoRequeue === true && view.requeueChange === true);
            setClass(root, "GemWholeOff", view.wholeCats === false);
            if (view.wholeCats === false) refreshCategories();
            if (view.autoUpdate === true) {
                wake();
                if (started) lookNextFrame();
            }
        }
        // A newly loaded shop can share the previous popup's saved view.
        const saved = pm.GetAttributeString("build_gem_view", "");
        if (saved) {
            try {
                apply(JSON.parse(saved));
                return;
            } catch (e) {
                error("Couldn't read saved browser settings", e);
            }
        }
        pageAsk({ v: 1, cmd: "prefs" }, answer => {
            const view = answer?.prefs?.view;
            if (!view || typeof view !== "object" || pm !== popups() || pm.GetAttributeString("build_gem_view", "")) return;
            pm.SetAttributeString("build_gem_view", JSON.stringify(view));
            apply(view);
        });
        life.schedule(SYNC_ANSWER_MS / 1000, () => {
            if (sync.out && sync.out.cmd && sync.out.cmd.cmd === "prefs") pageDone(null, "no answer from the page");
        });
    }
    life.onDispose(() => {
        sendOverlay({ v: 1, show: "retire" });
        const manager = popups();
        if (manager) manager.SetAttributeString("build_gem_sync_gate", "");
    });
    life.onDispose(() => {
        hideStrip();
        hideTip();
        shopSaid = false;
        if (takeoverShown) takeoverShop();
        unlisten();
        dropSelector();
        dropView();
    });
    life.schedule(0.5, askPrefs);

    tickIn(3.0);
})();
