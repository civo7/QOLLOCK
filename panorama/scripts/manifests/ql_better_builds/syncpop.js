"use strict";

// Better Build Browser 2.0.0 by paul lock, adapted for QOLLOCK.
(() => {
    const feature = QOL.features.betterBuilds;
    const { BuildGemRes, BuildGemSyncProgress, BuildGemI18n } = feature;
    const STALE_MS = 45000;
    const DONE_HOLD_MS = 1500;
    const QUEUE_LOOK_MS = 250;
    const TICK_S = 1.0;
    const QUEUE_TICK_MS = 2500;
    const LAYOUT = "file://{resources}/layout/ql_better_builds/syncpop.xml";
    const BUTTONS = [
        ["GemSyncPopGo", "go"],
        ["GemSyncPopCancel", "cancel"],
        ["GemSyncPopClose", "close"],
        ["GemSyncPopRunCancel", "cancel"]
    ];
    function hand(panel) {
        try {
            panel.style.cursor = "pointer";
        } catch (e) {}
    }
    const LIST_LINE = /^\s*(\d+\.|\u2022)\s+(.*)$/;
    const BUTTON_TOKEN = /\[\[button:(resync)\]\]/;
    function textParts(words) {
        const out = [];
        let plain = [];
        const flush = function () {
            if (plain.length) {
                out.push({ text: plain.join("\n") });
                plain = [];
            }
        };
        String(words)
            .split("\n")
            .forEach(line => {
                const m = LIST_LINE.exec(line);
                const b = !m && BUTTON_TOKEN.exec(line);
                if (b) {
                    flush();
                    out.push({
                        button: b[1],
                        before: line.slice(0, b.index).replace(/\s+$/, ""),
                        after: line.slice(b.index + b[0].length).replace(/^\s+/, "")
                    });
                    return;
                }
                if (!m) {
                    plain.push(line);
                    return;
                }
                flush();
                out.push({ mark: m[1], text: m[2] });
            });
        flush();
        return out;
    }
    const BUTTON_WORDS = { resync: "syncpage.scan.button" };
    function drawRich(box, words, fill) {
        if (box.gemWords === words) return false;
        box.gemWords = words;
        box.RemoveAndDeleteChildren();
        box.gemButtons = [];
        let listed = false;
        textParts(words).forEach(p => {
            let at = box;
            if (p.button) {
                box.gemButtons.push(buttonRow(box, p, fill, listed));
                return;
            }
            if (p.mark) {
                at = $.CreatePanel("Panel", box, "");
                at.AddClass("GemListRow");
                const mark = $.CreatePanel("Label", at, "");
                mark.AddClass("GemListMark");
                if (p.mark === "•") mark.AddClass("GemListDot");
                mark.text = p.mark;
                listed = true;
            }
            const l = $.CreatePanel("Label", at, "", {});
            l.AddClass(p.mark ? "GemListText" : "GemRichText");
            if (!p.mark && listed) l.AddClass("GemRichAfter");
            fill(l, p.text);
        });
        return true;
    }
    const END_MARK = '&#8288;<img src="s2r://panorama/images/qollock/better_builds/slot_dot.vsvg">';
    function buttonRow(box, p, fill, listed) {
        const row = $.CreatePanel("Panel", box, "");
        row.AddClass("GemSyncPopBtnRow");
        if (listed) row.AddClass("GemRichAfter");
        const before = $.CreatePanel("Label", row, "");
        before.AddClass("GemSyncPopBtnWords");
        if (p.before) {
            before.html = true;
            before.text = bright(p.before) + END_MARK;
        } else before.style.visibility = "collapse";
        const copy = $.CreatePanel("Panel", row, "");
        copy.AddClass("GemSmallButton");
        copy.AddClass("GemSyncPopBtnCopy");
        copy.hittest = false;
        const words = $.CreatePanel("Label", copy, "");
        words.hittest = false;
        words.text = tr(BUTTON_WORDS[p.button]);
        const after = $.CreatePanel("Label", row, "");
        after.AddClass("GemSyncPopBtnWords");
        after.AddClass("GemSyncPopBtnAfter");
        fill(after, p.after);
        return { row, before, copy, words, after, gap: p.before ? GAP_PX : 0 };
    }
    const GAP_PX = 4;
    const BUTTON_H = 16;
    const BUTTON_PAD = 6;
    const WORDS_BASE = { 720: 8, 768: 9, 900: 10, 1050: 12, 1080: 13, 1200: 14, 1440: 18, 1600: 20, 1664: 21, 2160: 27 };
    const COPY_BASE = { 720: 7, 768: 7, 900: 9, 1050: 10, 1080: 10, 1200: 12, 1440: 14, 1600: 16, 1664: 17, 2160: 21 };
    function rows(table, sc) {
        const h = BuildGemRes.bucket(sc);
        const at = 1080 * sc;
        let near = 0;
        if (h && table[h] !== undefined) return table[h];
        Object.keys(table).forEach(k => {
            k = Number(k);
            if (!near || Math.abs(k - at) < Math.abs(near - at)) near = k;
        });
        return Math.round((table[near] * at) / near);
    }
    function endMark(l) {
        try {
            const n = l.GetChildCount();
            const m = n ? l.GetChild(n - 1) : null;
            return m && m.paneltype === "Image" && m.actuallayoutwidth > 0 ? m : null;
        } catch (e) {
            return null;
        }
    }
    function placeButtons(list) {
        let done = true;
        (list || []).forEach(b => {
            if (!valid(b.row)) return;
            const sc = Number(b.row.actualuiscale_y) || 0;
            let at;
            let from;
            try {
                at = b.row.GetPositionWithinWindow();
                from = b.before.GetPositionWithinWindow();
            } catch (e) {
                at = null;
            }
            if (!(sc > 0) || !at || !(b.copy.actuallayoutwidth > 0) || !(b.row.actuallayoutheight > 0)) {
                done = false;
                return;
            }
            const pad = Math.round(BUTTON_PAD * sc) / sc;
            const h = Math.ceil(BUTTON_H * sc - 0.01);
            const gap = Math.round(GAP_PX * sc);
            const set = function (p, k, v) {
                const t = v.toFixed(4) + "px";
                const was = p.gemSet || (p.gemSet = {});
                if (was[k] !== t) {
                    was[k] = t;
                    p.style[k] = t;
                    done = false;
                }
            };
            set(b.words, "paddingLeft", pad);
            set(b.words, "paddingRight", pad);
            set(b.copy, "height", (h - 0.01) / sc);
            const boxEnd = b.gap && b.before.actuallayoutwidth > 0 ? from.x + b.before.actuallayoutwidth : at.x;
            let end = boxEnd;
            if (b.gap) {
                const mark = endMark(b.before);
                if (mark) end = from.x + mark.actualxoffset;
                else done = false;
            }
            const left = b.gap ? Math.round(end) + gap : Math.round(at.x);
            set(b.copy, "marginLeft", (left - boxEnd) / sc);
            const right = left + b.copy.actuallayoutwidth;
            set(b.after, "marginLeft", (Math.round(right) + gap - right) / sc);
            const top = Math.round(at.y) + rows(WORDS_BASE, sc) - rows(COPY_BASE, sc);
            const lineH = Math.max(b.before.actuallayoutheight || 0, b.after.actuallayoutheight || 0) || b.row.actuallayoutheight;
            set(b.copy, "marginTop", (top - at.y) / sc);
            set(b.copy, "marginBottom", -Math.max(0, top + h - (at.y + lineH)) / sc);
        });
        return done;
    }

    const LEAVE_S = 0.2;
    const BUSY_FROM_MS = 90000;
    function bright(words) {
        return String(words)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/\[\[([\s\S]+?)\]\]/g, '<font color="#FFEFD7">$1</font>')
            .replace(/\n/g, "<br>");
    }
    function tr(key, values) {
        return BuildGemI18n.t(key, values);
    }
    const WORDS = {
        get title() {
            return {
                on: tr("syncpop.title.on"),
                off: tr("syncpop.title.off"),
                scan: tr("syncpop.title.scan"),
                clean: tr("syncpop.title.clean"),
                privOn: tr("syncpop.title.privOn"),
                privOff: tr("syncpop.title.privOff")
            };
        },
        get ask() {
            return {
                on: tr("syncpop.ask.on"),
                off: tr("syncpop.ask.off"),
                scan: tr("syncpop.ask.scan"),
                privOn: tr("syncpop.ask.privOn"),
                privOff: tr("syncpop.ask.privOff")
            };
        },
        get confirm() {
            return {
                on: tr("syncpop.confirm.on"),
                off: tr("syncpop.confirm.off"),
                scan: tr("syncpop.confirm.scan"),
                privOn: tr("syncpop.confirm.privOn"),
                privOff: tr("syncpop.confirm.privOff")
            };
        },
        confirmTime: function (about) {
            return tr("syncpop.confirm.time", { about });
        },
        confirmBusy: function (about, little) {
            return tr("syncpop.confirm.busy", { busy: little ? "little" : "very", about });
        },
        confirmBack: function (about) {
            return tr("syncpop.confirm.back", { about });
        },
        get go() {
            return {
                on: tr("syncpop.button.turnOn"),
                off: tr("syncpop.button.turnOff"),
                scan: tr("syncpop.button.forceResync"),
                privOn: tr("syncpop.button.switch"),
                privOff: tr("syncpop.button.switch")
            };
        },
        get cancel() {
            return tr("syncpop.button.cancel");
        },
        get close() {
            return tr("syncpop.button.close");
        },
        get dontTouch() {
            return tr("syncpop.run.dontTouch");
        },
        get waiting() {
            return tr("syncpop.step.waiting");
        },
        get runCancel() {
            return tr("syncpop.run.cancel");
        },
        get steps() {
            return {
                on: {
                    challenge: tr("syncpop.step.challenge"),
                    copy: tr("syncpop.step.copy"),
                    publish: tr("syncpop.step.publish"),
                    publicid: tr("syncpop.step.publicId"),
                    verify: tr("syncpop.step.verify"),
                    key: tr("syncpop.step.key")
                },
                off: { delete: tr("syncpop.step.deleteKey"), putback: tr("syncpop.step.putBack") },
                scan: {},
                clean: { delete: tr("syncpop.step.deleteCheck") },
                privOn: this.privSteps,
                privOff: this.privSteps
            };
        },
        get privSteps() {
            return {
                key: tr("syncpop.step.privKey"),
                delete: tr("syncpop.step.deleteOldKey"),
                putback: tr("syncpop.step.putBack"),
                site: tr("syncpop.step.privSite")
            };
        },
        heroes: function (done, of) {
            return tr("syncpop.step.heroes", { done, total: of });
        },
        left: function (ms) {
            const s = Math.ceil(ms / 1000);
            if (s < 60) return tr("syncpop.run.left", { seconds: String(s) });
            if (s < 3600) return tr("syncpop.run.leftMinutes", { minutes: String(Math.floor(s / 60)), seconds: String(s % 60) });
            return tr("syncpop.run.leftHours", { hours: String(Math.floor(s / 3600)), minutes: String(Math.floor((s % 3600) / 60)) });
        },
        get done() {
            return {
                on: tr("syncpop.done.on"),
                off: tr("syncpop.done.off"),
                scan: tr("syncpop.done.scan"),
                clean: tr("syncpop.done.clean"),
                privOn: tr("syncpop.done.privOn"),
                privOff: tr("syncpop.done.privOff")
            };
        },
        get partialTitle() {
            return { on: tr("syncpop.done.partialOn") };
        },
        get failedTitle() {
            return {
                on: tr("syncpop.failedTitle.on"),
                off: tr("syncpop.failedTitle.off"),
                scan: tr("syncpop.failedTitle.scan"),
                clean: tr("syncpop.failedTitle.clean"),
                privOn: tr("syncpop.failedTitle.privOn"),
                privOff: tr("syncpop.failedTitle.privOff")
            };
        },
        get failed() {
            return tr("syncpop.failed.generic");
        },
        get leftNone() {
            return tr("syncpop.left.none");
        },
        leftLater: function (n) {
            return tr("syncpop.left.later", { count: n });
        },
        get stale() {
            return tr("syncpop.failed.lost");
        }
    };

    function stepId(m) {
        const list = BuildGemSyncProgress.STEPS[m.flow] || [];
        const s = list[Math.max(0, Math.min(list.length - 1, Math.floor(m.step) || 0))];
        return s ? s.id : "";
    }
    function flowWord(table, flow) {
        return table[flow] || table.on;
    }
    function joinLine(a, b) {
        return !b ? a : !a ? b : tr("syncpop.failed.withNote", { reason: a, note: b, ended: /[.!?…]$/.test(a) ? "yes" : "no" });
    }
    function failedView(m, line, note, final, prevBar) {
        return {
            visible: true,
            locked: !final,
            title: flowWord(WORDS.failedTitle, m.flow),
            line: final ? joinLine(line, note) : line,
            note: "",
            bar: prevBar || 0,
            left: final ? "" : WORDS.cleaning,
            tone: "warn",
            buttons: final ? [{ id: "close", label: WORDS.close }] : [],
            closeAtMs: 0
        };
    }

    function view(m, now, prevBar) {
        prevBar = prevBar || 0;
        if (!m || !m.show || m.show === "hide")
            return { visible: false, locked: false, title: "", line: "", note: "", bar: 0, left: "", tone: "", buttons: [], closeAtMs: 0 };
        const title = flowWord(WORDS.title, m.flow);
        if (m.show === "confirm") {
            const waitLeft = m.flow === "on" && m.wait ? Math.max(0, Number(m.wait.leftMs) || 0) : 0;
            const wholeMs = (m.estimateMs || 0) + waitLeft;
            const about = BuildGemSyncProgress.friendly(wholeMs);
            const busy = waitLeft > 0 && wholeMs >= BUSY_FROM_MS;
            const first =
                busy && m.wait.back === true
                    ? WORDS.confirmBack(about)
                    : busy
                      ? WORDS.confirmBusy(about, Math.round(wholeMs / 60000) === 2)
                      : WORDS.confirmTime(about);
            return {
                visible: true,
                locked: false,
                title: flowWord(WORDS.ask, m.flow),
                line: first + "\n" + flowWord(WORDS.confirm, m.flow),
                note: "",
                bar: 0,
                left: "",
                tone: "",
                buttons: [
                    { id: "go", label: flowWord(WORDS.go, m.flow) },
                    { id: "cancel", label: WORDS.cancel }
                ],
                closeAtMs: 0
            };
        }
        if (m.show === "waiting") {
            if (now - (m.at || now) > STALE_MS) return failedView(m, WORDS.stale, "", true, prevBar);
            const wp = BuildGemSyncProgress.at(m, now);
            return {
                visible: true,
                locked: true,
                run: true,
                title,
                line: WORDS.waiting,
                note: "",
                bar: Math.max(prevBar, wp.bar),
                left: WORDS.left(wp.leftMs),
                tone: "",
                buttons: [{ id: "cancel", label: WORDS.runCancel }],
                closeAtMs: 0
            };
        }
        if (m.show === "done") {
            if (m.why)
                return {
                    visible: true,
                    locked: false,
                    title: WORDS.partialTitle[m.flow] || flowWord(WORDS.done, m.flow),
                    line: m.why,
                    note: "",
                    bar: 1,
                    left: "",
                    tone: "partial",
                    buttons: [{ id: "close", label: WORDS.close }],
                    closeAtMs: 0
                };
            return {
                visible: true,
                locked: true,
                title: flowWord(WORDS.done, m.flow),
                line: "",
                note: "",
                bar: 1,
                left: "",
                tone: "ok",
                buttons: [],
                closeAtMs: (m.at || now) + DONE_HOLD_MS
            };
        }
        if (m.show === "failed") {
            const final = m.final !== false;
            const n = Math.max(0, Math.floor(m.leftover) || 0);
            if (!final && now - (m.at || now) > STALE_MS) return failedView(m, m.why || WORDS.failed, WORDS.stale, true, prevBar);
            const none = m.flow === "on" && m.ran !== false ? WORDS.leftNone : "";
            return failedView(m, m.why || WORDS.failed, n > 0 ? WORDS.leftLater(n) : none, final, prevBar);
        }
        if (now - (m.at || now) > STALE_MS) return failedView(m, WORDS.stale, "", true, prevBar);
        const id = stepId(m);
        const p = BuildGemSyncProgress.at(m, now);
        const line =
            id === "heroes"
                ? WORDS.heroes(Math.max(0, Math.floor(m.done) || 0), m.of > 0 ? m.of : BuildGemSyncProgress.HEROES_GUESS)
                : flowWord(WORDS.steps, m.flow)[id] || "";
        return {
            visible: true,
            locked: true,
            title,
            line,
            note: WORDS.dontTouch,
            bar: Math.max(prevBar, p.bar),
            left: WORDS.left(p.leftMs),
            tone: "",
            buttons: [],
            closeAtMs: 0
        };
    }

    const valid = QOL.core.panel.isAlive;
    function start(overlay, life) {
        try {
            BuildGemI18n.bind(overlay);
        } catch (e) {}
        let msg = null;
        let shown = null;
        let prevBar = 0;
        let host = null;
        let pop = null;
        let box = null;
        let holding = false;
        let ticking = false;
        let closeAt = 0;
        let leaving = null;
        let swapFrom = null;
        let mm = null;
        let queueTold = null;
        let queueLookAt = 0;
        let timerWas = null;
        let timerMovedAt = 0;
        function readQueue() {
            try {
                if (!valid(mm)) {
                    mm = QOL.core.panel.findChild(QOL.core.panel.findChild(overlay, "ClientStatus"), "MatchmakingStatus");
                    hearQueue();
                }
                if (!valid(mm)) return false;
                const t = "" + ($.Localize("{s:desc}", mm) || "");
                const now = Date.now();
                if (timerWas !== null && t && t !== timerWas) timerMovedAt = now;
                timerWas = t;
                return mm.BHasClass("ShowStatus") || (timerMovedAt > 0 && now - timerMovedAt < QUEUE_TICK_MS);
            } catch (e) {
                return false;
            }
        }
        let mmHeard = null;
        function hearQueue() {
            if (!valid(mm) || mmHeard === mm) return;
            mmHeard = mm;
            const heard = mm;
            try {
                life.listen("StyleClassesChanged", heard, q => {
                    if (q !== heard) return;
                    if (!heard.BHasClass("ShowStatus")) {
                        timerMovedAt = 0;
                        timerWas = null;
                    }
                    tellQueue(false);
                });
            } catch (e) {}
        }
        function tellQueue(always) {
            const q = readQueue();
            if (always || q !== queueTold) {
                queueTold = q;
                send({ cmd: "queue", queued: q });
            }
        }
        function send(cmd) {
            try {
                cmd.v = 1;
                cmd.at = Date.now();
                const carrier = $.CreatePanel("Panel", overlay, "QolBuildsReply");
                carrier.style.visibility = "collapse";
                carrier.SetAttributeString("bb_syncpop_cmd", JSON.stringify(cmd));
                $.DispatchEvent("Activated", carrier, "mouse");
                carrier.DeleteAsync(1.0);
            } catch (e) {
                try {
                    $.Msg("[BetterBuildBrowser] Couldn't send the sync popup's answer (" + e + ")");
                } catch (x) {}
            }
        }
        function child(id) {
            return valid(pop) ? pop.FindChildTraverse(id) : null;
        }
        function make(hold) {
            if (valid(host) && host.gemHold === hold) return true;
            const wasUp = valid(host);
            const was = shown;
            dropLeaving();
            if (valid(host)) {
                try {
                    host.DeleteAsync(0);
                } catch (e) {}
                host = pop = null;
            }
            host = $.CreatePanel("Panel", overlay, "GemSyncPopHost", hold ? { acceptsfocus: "true" } : {});
            if (hold) {
                const mine = host;
                try {
                    life.listen("InputFocusLost", mine, () => {
                        if (mine === host && holding && valid(mine)) {
                            try {
                                mine.SetFocus();
                            } catch (e) {}
                        }
                    });
                } catch (e) {}
            }
            BuildGemRes.tag(host, overlay);
            let loaded = false;
            try {
                loaded = host.BLoadLayout(LAYOUT, false, false);
            } catch (e) {}
            if (!loaded) {
                try {
                    host.DeleteAsync(0);
                } catch (e) {}
                host = null;
                return false;
            }
            host.gemHold = hold;
            holding = false;
            host.AddClass("GemSyncPopHost");
            host.hittest = hold;
            pop = $.CreatePanel("Panel", host, "");
            if (!pop.BLoadLayoutSnippet("GemSyncPop")) {
                try {
                    host.DeleteAsync(0);
                } catch (e) {}
                host = pop = null;
                return false;
            }
            box = null;
            try {
                const boxes = pop.FindChildrenWithClassTraverse ? pop.FindChildrenWithClassTraverse("GemSyncPopBox") : [];
                const made = boxes && boxes[0];
                if (made) {
                    box = made;
                    made.hittest = true;
                    if (wasUp) made.RemoveClass("Hidden");
                    else
                        life.schedule(0, () => {
                            if (valid(made)) made.RemoveClass("Hidden");
                        });
                }
            } catch (e) {}
            if (wasUp && was) swapFrom = { locked: was.locked, run: isRun(was) };
            else {
                const coming = pop;
                coming.SetHasClass("GemSyncPopEnter", true);
                life.schedule(0, () => {
                    if (valid(coming)) coming.SetHasClass("GemSyncPopEnter", false);
                });
            }
            host.SetPanelEvent("onactivate", () => {});
            host.SetPanelEvent("oncancel", () => {
                press(shown && shown.buttons.some(b => b.id === "cancel") ? "cancel" : "close");
            });
            BUTTONS.forEach(b => {
                const p = child(b[0]);
                if (!p) return;
                hand(p);
                p.SetPanelEvent("onactivate", () => {
                    press(b[1]);
                });
            });
            return true;
        }
        function isRun(v) {
            return v.run === true || !v.buttons.length;
        }
        function press(id) {
            if (!shown || !shown.buttons.some(b => b.id === id)) return;
            if (id === "go") {
                send({ cmd: "go", nonce: (msg && msg.nonce) || "", queued: readQueue() });
                return;
            }
            send({ cmd: id === "cancel" ? "cancel" : "closed", nonce: (msg && msg.nonce) || "" });
            msg = null;
            draw();
        }
        function dropLeaving() {
            if (valid(leaving)) {
                try {
                    leaving.DeleteAsync(0);
                } catch (e) {}
            }
            leaving = null;
        }
        function hide() {
            shown = null;
            swapFrom = null;
            if (valid(host)) {
                const going = host;
                dropLeaving();
                leaving = going;
                try {
                    pop.SetHasClass("GemSyncPopLeaving", true);
                    going.hittest = false;
                } catch (e) {}
                life.schedule(LEAVE_S, () => {
                    if (leaving === going) dropLeaving();
                });
            }
            host = pop = box = null;
        }
        function draw() {
            const now = Date.now();
            const v = view(msg, now, prevBar);
            if (!v.visible) {
                hide();
                return;
            }
            if (v.closeAtMs && now >= v.closeAtMs) {
                send({ cmd: "closed", nonce: (msg && msg.nonce) || "" });
                msg = null;
                hide();
                return;
            }
            if (v.closeAtMs && closeAt !== v.closeAtMs) {
                closeAt = v.closeAtMs;
                life.schedule((v.closeAtMs - now) / 1000 + 0.01, () => {
                    if (shown) draw();
                });
            }
            const hold = v.locked || v.buttons.some(b => b.id === "go") || (!!(msg && msg.menu) && v.buttons.some(b => b.id === "close"));
            if (!make(hold)) return;
            prevBar = v.bar;
            shown = v;
            host.style.visibility = "visible";
            const run = isRun(v);
            const from = swapFrom;
            const canCancel = run && v.buttons.some(b => b.id === "cancel");
            swapFrom = null;
            if (from)
                life.schedule(0.0, () => {
                    if (shown) draw();
                });
            pop.SetHasClass("GemSyncPopWarn", v.tone === "warn");
            pop.SetHasClass("GemSyncPopPartial", v.tone === "partial");
            pop.SetHasClass("GemSyncPopLocked", from ? from.locked : v.locked);
            pop.SetHasClass("GemSyncPopRunning", from ? from.run : run);
            pop.SetHasClass("GemSyncPopCanCancel", canCancel);
            if (valid(box)) box.hittestchildren = !(from ? from.run : run);
            if (run) {
                child("GemSyncPopRunTitle").text = v.title;
                child("GemSyncPopStep").text = v.line;
                child("GemSyncPopLeft").text = v.left;
                child("GemSyncPopTouch").text = v.note;
                child("GemSyncPopFill").style.width = Math.round(v.bar * 10000) / 100 + "%";
                if (canCancel) child("GemSyncPopRunCancelLabel").text = v.buttons[0].label;
            } else {
                child("GemSyncPopTitle").text = v.title;
                const lineBox = child("GemSyncPopLine");
                if (
                    drawRich(lineBox, v.line || "", (l, text) => {
                        if (text.indexOf("[[") < 0) {
                            l.text = text;
                            return;
                        }
                        l.html = true;
                        l.text = bright(text);
                    }) &&
                    lineBox.gemButtons.length
                )
                    holdFor(lineBox.gemButtons);
                child("GemSyncPopLine").style.visibility = v.line ? "visible" : "collapse";
                child("GemSyncPopNote").text = v.note;
                child("GemSyncPopNote").style.visibility = v.note ? "visible" : "collapse";
                const has = function (id) {
                    return v.buttons.some(b => b.id === id);
                };
                [
                    ["GemSyncPopGo", "go"],
                    ["GemSyncPopCancel", "cancel"],
                    ["GemSyncPopClose", "close"]
                ].forEach(b => {
                    const p = child(b[0]);
                    if (!p) return;
                    p.style.visibility = has(b[1]) ? "visible" : "collapse";
                    const label = child(b[0] + "Label");
                    v.buttons.forEach(x => {
                        if (x.id === b[1] && label) label.text = x.label;
                    });
                });
            }
            if (hold && !holding) {
                try {
                    host.SetFocus();
                } catch (e) {}
            }
            holding = hold;
            if (now - queueLookAt >= QUEUE_LOOK_MS) {
                queueLookAt = now;
                tellQueue(false);
            }
            if (!ticking) {
                ticking = true;
                life.schedule(TICK_S, tick);
            }
        }
        function tick() {
            ticking = false;
            if (shown) draw();
        }
        const HOLD_FRAMES = 10;
        const PLACE_FRAMES = 240;
        function holdFor(list) {
            const held = box;
            if (!valid(held)) return;
            held.AddClass("GemSyncPopHeld");
            let frames = 0;
            const seq = (held.gemHoldSeq = (held.gemHoldSeq || 0) + 1);
            (function look() {
                life.schedule(0, () => {
                    if (!valid(held) || held !== box || held.gemHoldSeq !== seq) return;
                    const placed = placeButtons(list);
                    if (placed || ++frames === HOLD_FRAMES) held.RemoveClass("GemSyncPopHeld");
                    if (!placed && frames < PLACE_FRAMES) look();
                });
            })();
        }
        life.onDispose(() => {
            dropLeaving();
            QOL.core.panel.delete(host);
            host = pop = shown = null;
            holding = false;
        });
        return m => {
            if (typeof m.lang === "string") BuildGemI18n.store(overlay, m.lang);
            if (m.show === "queue?") {
                tellQueue(true);
                return;
            }
            if (!msg || m.nonce !== msg.nonce || m.show === "confirm") {
                prevBar = 0;
                holding = false;
            }
            msg = m;
            draw();
        };
    }

    const overlay = $.GetContextPanel();
    let current = null;
    feature.receiveSync = carrier => {
        const raw = carrier.GetAttributeString("bb_syncpop", "");
        if (raw.charAt(0) !== "{") return;
        carrier.SetAttributeString("bb_syncpop", "taken");
        const message = JSON.parse(raw);
        if (message?.v !== 1) return;
        if (message.show === "retire") {
            current?.life.dispose();
            current = null;
            return;
        }
        if (!current) {
            const life = feature.createLifetime(() => valid(overlay), "ql_better_builds_sync_popup");
            current = { life, receive: start(overlay, life) };
        }
        current.receive(message);
    };
})();
