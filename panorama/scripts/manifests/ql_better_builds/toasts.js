"use strict";

// Better Build Browser 2.0.0 by paul lock, adapted for QOLLOCK.
(() => {
    const feature = QOL.features.betterBuilds;
    const { BuildGemI18n } = feature;
    const context = $.GetContextPanel();
    const overlay = context.paneltype === "CitadelOverlay";
    const life = overlay ? feature.createLifetime(() => QOL.core.panel.isAlive(context), "ql_better_builds_overlay") : feature.life;
    const MADE_S = 5;
    const FAILED_S = 8;
    function tr(key, values) {
        return BuildGemI18n.t(key, values);
    }
    const WORDS = {
        use: ["toast.change.useMade", "toast.change.useFailed"],
        fav: ["toast.change.favMade", "toast.change.favFailed"],
        unfav: ["toast.change.unfavMade", "toast.change.unfavFailed"]
    };

    function capital(s) {
        s = String(s || "");
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
    }
    function count(v) {
        return typeof v === "number" && isFinite(v) && v > 0 ? Math.floor(v) : 0;
    }
    function nameOf(it, name) {
        return name || it.buildName || tr("toast.build.anyFallback");
    }
    function lineOf(l) {
        if (!l || typeof l !== "object") return null;
        return {
            name: String(l.name || ""),
            region: String(l.region || ""),
            place: count(l.place),
            games: count(l.games),
            dlns: count(l.dlns),
            nightGames: count(l.nightGames),
            staff: String(l.staff || ""),
            tag: String(l.tag || ""),
            pills: "region" in l
        };
    }
    function one(h) {
        const it = h.it;
        const kind = WORDS[it.kind] ? it.kind : "use";
        const author = count(Number(it.author));
        return {
            kind,
            failed: h.failed,
            cat: tr(WORDS[kind][h.failed ? 1 : 0]),
            name: nameOf(it, h.name),
            build: it.valve === true ? 0 : count(Number(it.build)),
            author,
            line: author ? lineOf(it.authorLine) : null,
            why: h.failed ? capital(h.why) : "",
            heroCls: String(it.heroCls || ""),
            hero: Number(it.hero) || 0,
            seconds: h.failed ? FAILED_S : MADE_S
        };
    }

    function checked(c) {
        const failed = c.outcome === "failed";
        const latest = c.outcome === "latest";
        return {
            kind: failed ? "check" : latest ? "latest" : "update",
            failed,
            cat: tr(failed ? "toast.check.failed" : latest ? "toast.check.latest" : "toast.check.updated"),
            detail: failed
                ? ""
                : latest
                  ? tr("toast.check.version", { version: String(count(c.to)) })
                  : tr("toast.check.versions", { from: String(count(c.from)), to: String(count(c.to)) }),
            name: String(c.name || "") || tr("toast.build.anyFallback"),
            build: count(Number(c.build)),
            author: 0,
            line: null,
            why: failed ? capital(c.why) : "",
            heroCls: "",
            hero: Number(c.hero) || 0,
            seconds: failed ? FAILED_S : MADE_S
        };
    }

    function requeued(c) {
        return {
            kind: "requeue",
            failed: false,
            cat: tr("toast.requeue.title"),
            detail: tr("toast.check.version", { version: String(count(c.to)) }),
            name: String(c.name || "") || tr("toast.build.anyFallback"),
            build: count(Number(c.build)),
            author: 0,
            line: null,
            why: "",
            heroCls: "",
            hero: Number(c.hero) || 0,
            seconds: MADE_S
        };
    }

    function create(opts) {
        const post = opts.post;
        const seen = {};
        const filter =
            typeof opts.filter === "function"
                ? opts.filter
                : function (s) {
                      return s;
                  };
        function send(toast) {
            try {
                post(toast);
            } catch (e) {
                try {
                    $.Msg("[BetterBuildBrowser] Couldn't show the toast (" + e + ")");
                } catch (x) {}
            }
        }
        function shown(name) {
            try {
                return name ? String(filter(name)) : "";
            } catch (e) {
                return name;
            }
        }
        return {
            settled: function (it, outcome, why, name) {
                if (!it || seen[it.id] || !WORDS[it.kind]) return;
                seen[it.id] = true;
                const h = { it, failed: outcome === "failed", why: why || "", name: shown(name || it.buildName || "") };
                send(one(h));
            }
        };
    }
    const COMMEND_LAYOUT = "file://{resources}/layout/commend_toast.xml";
    const PARTS_LAYOUT = "file://{resources}/layout/ql_better_builds/toast.xml";
    const MADE_SOUND = "UI.Shop.Mod.Starred.Click";
    const FAILED_SOUND = "UI.Settings.Error";
    const CREAM = "#FFEFD7";
    const FAILED = "#F07A58";
    let seq = 0;
    const ICONS = {
        use: "BBToastIconUse",
        fav: "BBToastIconFav",
        unfav: "BBToastIconUnfav",
        update: "BBToastIconUpdate",
        latest: "BBToastIconUse",
        requeue: "BBToastIconRequeue"
    };
    const REGIONS = ["NA", "EU", "ASIA", "SA", "OCE"];
    function esc(s) {
        return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }
    function deliver(toast, root) {
        toast.lang = String(BuildGemI18n.language());
        const carrier = $.CreatePanel("Panel", root, "QolBuildsToast");
        carrier.style.visibility = "collapse";
        carrier.SetAttributeString("bb_toast", JSON.stringify(toast));
        $.DispatchEvent("Activated", carrier, "mouse");
        try {
            carrier.DeleteAsync(1.0);
        } catch (e) {}
        return carrier;
    }
    function piece(parent, type, cls, text) {
        const p = $.CreatePanel(type, parent, "");
        String(cls)
            .split(" ")
            .forEach(c => {
                if (c) p.AddClass(c);
            });
        if (text !== undefined) p.text = String(text);
        return p;
    }
    function thumbsUp(face) {
        const icon = $.CreatePanel("Panel", face, "BBToastIcon");
        const is = icon.style;
        is.width = "100%";
        is.height = "100%";
        is.backgroundImage = 'url("s2r://panorama/images/icons/icon_thumbsup.vsvg")';
        is.backgroundSize = "50% 50%";
        is.backgroundPosition = "center";
        is.backgroundRepeat = "no-repeat";
        is.washColor = CREAM;
    }
    function headOn(box, id, games, hero) {
        box.SetHasClass("GemHeroOn", games > 0 && hero > 0);
        if (!(games > 0 && hero > 0)) return;
        box.FindChildTraverse(id).text = tr("toast.pill.games", { games: String(games) });
        let over = null;
        for (let i = 0; i < box.GetChildCount(); i++) if (box.GetChild(i).BHasClass("GemHeadOver")) over = box.GetChild(i);
        if (!over) return;
        try {
            $.CreatePanel("CitadelHeroImage", over, "", { heroimagestyle: "small", heroid: hero }).AddClass("GemHeroHead");
        } catch (e) {}
    }
    function pillsOf(row, line, hero) {
        const pills = $.CreatePanel("Panel", row, "");
        if (!pills.BLoadLayoutSnippet("GemByline")) {
            pills.DeleteAsync(0);
            return null;
        }
        BuildGemI18n.fill(pills);
        pills.AddClass("BBToastPills");
        const board = pills.FindChildTraverse("GemBoard");
        const placed = line.place > 0;
        board.AddClass("GemShown");
        REGIONS.concat("None").forEach(r => {
            board.SetHasClass("GemRegion" + r, r === (line.region || "None"));
        });
        board.SetHasClass("GemBoardUnplaced", !placed);
        pills.FindChildTraverse("GemBoardRegion").text = line.region
            ? BuildGemI18n.has("format.region." + line.region)
                ? tr("format.region." + line.region)
                : line.region
            : tr("toast.pill.noRegion");
        pills.FindChildTraverse("GemBoardSpot").text = placed ? tr("toast.pill.place", { place: String(line.place) }) : "";
        headOn(board, "GemBoardGames", line.games, hero);
        const dlns = pills.FindChildTraverse("GemDlns");
        dlns.SetHasClass("GemShown", line.dlns > 0);
        if (line.dlns > 0) {
            pills.FindChildTraverse("GemDlnsWins").text = tr("toast.pill.wins", { wins: String(line.dlns) });
            headOn(dlns, "GemDlnsGames", line.nightGames, hero);
        }
        pills.FindChildTraverse("GemStaffText").text = line.staff;
        pills.FindChildTraverse("GemStaffPill").SetHasClass("GemShown", !!line.staff);
        pills.FindChildTraverse("GemTagText").text = line.tag;
        pills.FindChildTraverse("GemTagPill").SetHasClass("GemShown", !!line.tag);
        return pills;
    }
    function htmlText(t) {
        return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }
    const LAYOUT_FRAMES = 60;
    const LAYOUT_LOOK_S = 0.25;
    const LAYOUT_WAIT_S = 120;
    const TOAST_H = 64;
    function toastOf(p) {
        for (let n = 0; p && n < 12; n++) {
            if (String(p.id || "").indexOf("BBToast") === 0) return p;
            p = p.GetParent();
        }
        return null;
    }
    function fullHeight(box) {
        return !!box && box.actuallayoutheight >= Math.round(TOAST_H * (box.actualuiscale_y || 1)) - 1;
    }
    function laidOut(p, read, act, gaveUp, tries, prev, since) {
        tries = tries || 0;
        since = since || Date.now();
        const look = function () {
            try {
                if (!p.IsValid()) return;
                const v = fullHeight(toastOf(p)) ? read() : null;
                const key = v ? v.join(",") : null;
                if (key !== null && key === prev) {
                    act(v);
                    return;
                }
                if (Date.now() - since > LAYOUT_WAIT_S * 1000) {
                    if (gaveUp) gaveUp();
                    return;
                }
                laidOut(p, read, act, gaveUp, tries + 1, key, since);
            } catch (e) {}
        };
        if (tries < LAYOUT_FRAMES) life.schedule(0, look);
        else life.schedule(LAYOUT_LOOK_S, look);
    }
    function joinFit(row, name, id, plain) {
        laidOut(
            row,
            () => {
                const room = row.actuallayoutwidth;
                const want = name.desiredlayoutwidth;
                return room > 0 && want > 0 ? [room, want] : null;
            },
            v => {
                if (v[1] <= v[0]) return;
                name.text = plain;
                id.visible = true;
                fit(row, name, id);
            }
        );
    }
    const MARK = '<img src="s2r://panorama/images/qollock/better_builds/slot_dot.vsvg">';
    function marked(label, text) {
        label.html = true;
        label.text = htmlText(text) + "&#8288;" + MARK;
    }
    function xIn(p, row) {
        let x = 0;
        let n = 0;
        while (p && p !== row && n++ < 8) {
            x += Number(p.actualxoffset) || 0;
            p = p.GetParent();
        }
        return x;
    }
    function startOf(next) {
        const p = firstDrawn(next);
        return p ? xIn(p, next.GetParent()) : null;
    }
    function firstDrawn(next) {
        if (!next.BHasClass("BBToastPills")) return next.actuallayoutwidth > 0 ? next : null;
        const row = next.GetParent();
        let best = null;
        let x = null;
        for (let i = 0; i < next.GetChildCount(); i++) {
            const c = next.GetChild(i);
            if (c.visible && c.actuallayoutwidth > 0) {
                const cx = xIn(c, row);
                if (x === null || cx < x) {
                    x = cx;
                    best = c;
                }
            }
        }
        return best;
    }
    const GAPS_BY_HEIGHT = {
        900: { by: 3.6 },
        1080: { by: 4 },
        1200: { by: 2.9, name: 7.1 },
        1440: { by: 3, name: 6.75 },
        1600: { by: 3.35, name: 7.325 },
        2160: { by: 3.5, name: 7 }
    };
    function heightBucket(sc) {
        const h = 1080 * sc;
        const list = [720, 768, 900, 1050, 1080, 1200, 1440, 1600, 1664, 2160];
        for (let i = 0; i < list.length; i++) if (Math.abs(h / list[i] - 1) <= 0.015) return list[i];
        return 0;
    }
    function resClass(box) {
        let sc = 0;
        try {
            sc = Number(box.actualuiscale_y) || Number($.GetContextPanel().actualuiscale_y) || 0;
        } catch (e) {}
        const h = sc > 0 ? heightBucket(sc) : 0;
        return h ? "BBToastRes" + h : "";
    }
    function gapFor(kind, sc) {
        const t = GAPS_BY_HEIGHT[heightBucket(sc)];
        if (t && t[kind] !== undefined) return t[kind];
        return kind === "by" ? BY_GAP : kind === "name" ? NAME_GAP : Number(kind) || 0;
    }
    function gapAfter(label, next, gap, mr, then, sizeless) {
        const row = next.GetParent();
        const ends = function () {
            if (!next.IsValid()) return null;
            const n = label.GetChildCount();
            const mark = n ? label.GetChild(n - 1) : null;
            const start = startOf(next);
            if (
                !mark ||
                mark.paneltype !== "Image" ||
                !(sizeless || mark.actuallayoutwidth > 0) ||
                !(label.actuallayoutwidth > 0) ||
                start === null
            )
                return null;
            return [start, xIn(mark, row) + mark.actuallayoutwidth, label.actualuiscale_x || 1];
        };
        laidOut(
            label,
            ends,
            v => {
                const px = Math.round(gapFor(gap, v[2]) * v[2]);
                const whole = Math.round(mr * v[2] + px - (v[0] - v[1]));
                try {
                    label.style.marginRight = (whole / v[2]).toFixed(4) + "px";
                } catch (e) {}
                laidOut(
                    label,
                    ends,
                    () => {
                        if (then) then();
                    },
                    then
                );
            },
            then
        );
    }
    const VERSION_SEP = "»";
    const SEP_GAP = 3.9;
    function versionLine(words, text) {
        const row = piece(words, "Panel", "BBToastBy");
        const parts = String(text).split(" " + VERSION_SEP + " ");
        if (parts.length !== 2) {
            piece(row, "Label", "BBToastAuthor BBToastVersion", text);
            return;
        }
        const held = function (text, cls) {
            const hold = piece(row, "Panel", "BBToastVersionHold");
            const shown = piece(hold, "Label", "BBToastAuthor BBToastVersion" + cls, text);
            const twin = piece(hold, "Label", "BBToastAuthor BBToastVersionGhost" + cls);
            marked(twin, text);
            return { shown, twin };
        };
        const before = held(parts[0], "");
        const sep = piece(row, "Label", "BBToastAuthor BBToastVersion BBToastVersionSep", VERSION_SEP);
        piece(row, "Label", "BBToastAuthor BBToastVersion BBToastVersionAfter", parts[1]);
        gapAfter(before.twin, sep, SEP_GAP, 0, null, true);
    }
    const BY_GAP = 2;
    const NAME_GAP = 8;
    function fit(row, give, last) {
        laidOut(
            row,
            () => {
                const room = row.actuallayoutwidth;
                return room > 0 && last.actuallayoutwidth > 0
                    ? [room, last.actualxoffset + last.actuallayoutwidth, give.actuallayoutwidth, row.actualuiscale_x || 1]
                    : null;
            },
            v => {
                if (v[1] > v[0]) give.style.maxWidth = Math.max(0, Math.floor(v[2] - (v[1] - v[0]))) / v[3] + "px";
            }
        );
    }
    function parts(parent, cls) {
        const p = $.CreatePanel("Panel", parent, "");
        let loaded = false;
        try {
            loaded = p.BLoadLayout(PARTS_LAYOUT, false, false);
        } catch (e) {}
        if (!loaded) {
            try {
                p.DeleteAsync(0);
            } catch (e) {}
            return null;
        }
        p.AddClass(cls);
        return p;
    }
    function fill(box, toast, stock, label) {
        const words = parts(box, "BBToastWords");
        const res = resClass(box);
        if (words && res) words.AddClass(res);
        if (!words) {
            try {
                $.Msg("[BetterBuildBrowser] Failed to load the toast's layout");
            } catch (x) {}
            fillPlain(
                box,
                {
                    hero: toast.hero,
                    line1: tr("toast.plain.line", { what: toast.cat, name: toast.name }),
                    line2: toast.failed ? toast.why : ""
                },
                stock,
                label
            );
            return;
        }
        const tint = toast.failed ? "BBToastFailed" : toast.kind === "unfav" || toast.kind === "latest" ? "BBToastUnfav" : "BBToastMade";
        const face = $.CreatePanel("Panel", box, "HeroImage");
        face.style.overflow = "noclip";
        if (toast.hero > 0) {
            const hero = $.CreatePanel("CitadelHeroImage", face, "", { heroimagestyle: "small", heroid: toast.hero });
            hero.style.width = "100%";
            hero.style.height = "100%";
        } else thumbsUp(face);
        const marks = parts(face, "BBToastMarks");
        if (marks && res) marks.AddClass(res);
        if (marks) {
            if (toast.failed) piece(marks, "Panel", "BBToastAlert");
            else {
                piece(marks, "Panel", "BBToastBadge " + tint);
                piece(marks, "Panel", "BBToastIcon " + (ICONS[toast.kind] || ICONS.use) + " " + tint);
            }
        }
        box.MoveChildBefore(face, stock);
        stock.DeleteAsync(0);
        box.MoveChildBefore(words, label);
        label.DeleteAsync(0);
        piece(words, "Label", "BBToastCat" + (toast.failed ? " BBToastFailedWords" : ""), toast.cat || "");
        const title = piece(words, "Panel", "BBToastTitle");
        const name = $.CreatePanel("Label", title, "", { html: "true" });
        name.AddClass("BBToastName");
        const plain =
            toast.name === tr("toast.build.anyFallback")
                ? '<span class="BBToastUnknown">' + htmlText(toast.name) + "</span>"
                : htmlText(toast.name || "");
        if (toast.build > 0) {
            const id = piece(title, "Label", "GemBuildId BBToastId", String(toast.build));
            name.text = plain + ' <span class="GemNameId">' + toast.build + "</span>";
            id.visible = false;
            joinFit(title, name, id, plain);
        } else name.text = plain;
        if (toast.failed) {
            if (toast.why) piece(words, "Label", "BBToastWhy", toast.why);
            return;
        }
        if (toast.detail) {
            versionLine(words, toast.detail);
            return;
        }
        if (!(toast.author > 0)) return;
        const row = piece(words, "Panel", "BBToastBy");
        const by = piece(row, "Label", "BBToastByWord");
        marked(by, tr("toast.author.by"));
        const avatar = piece(row, "CitadelAvatarImage", "BBToastAvatar");
        try {
            avatar.SetAccountID(toast.author);
        } catch (e) {}
        gapAfter(by, avatar, "by", 1);
        const line = toast.line;
        const who = piece(row, "Label", "BBToastAuthor");
        marked(who, (line && line.name) || tr("toast.author.unknown"));
        who.SetHasClass("BBToastUnknown", !(line && line.name));
        const pills = line && line.pills ? pillsOf(row, line, toast.hero) : null;
        if (pills)
            gapAfter(who, pills, "name", 0, () => {
                fit(row, who, pills);
            });
    }
    function fillPlain(box, toast, stock, label) {
        const face =
            toast.hero > 0
                ? $.CreatePanel("CitadelHeroImage", box, "HeroImage", { heroimagestyle: "small", heroid: toast.hero })
                : $.CreatePanel("Panel", box, "HeroImage");
        if (!(toast.hero > 0)) thumbsUp(face);
        box.MoveChildBefore(face, stock);
        stock.DeleteAsync(0);
        label.html = true;
        label.text = esc(toast.line1) + (toast.line2 ? '<br><font color="' + FAILED + '">' + esc(toast.line2) + "</font>" : "");
    }
    function build(toast, parent) {
        const box = $.CreatePanel("Panel", parent, "BBToast" + ++seq);
        let label = null;
        let stock = null;
        try {
            if (box.BLoadLayout(COMMEND_LAYOUT, false, false)) {
                label = box.FindChildTraverse("CommendLabel");
                stock = box.FindChildTraverse("HeroImage");
            }
        } catch (e) {}
        if (!label || !stock) {
            try {
                box.DeleteAsync(0);
            } catch (e) {}
            try {
                $.Msg("[BetterBuildBrowser] Failed to load the toast's layout");
            } catch (x) {}
            return null;
        }
        box.AddClass("AlreadyCommended");
        box.SetAttributeString("toast_appear_sound", toast.failed ? FAILED_SOUND : MADE_SOUND);
        fill(box, toast, stock, label);
        const close = box.FindChildTraverse("DismissButton");
        if (close)
            close.SetPanelEvent("onactivate", () => {
                $.DispatchEvent("DismissToast", box);
            });
        box.SetAttributeString("toast_duration_override", (toast.seconds || MADE_S) + "s");
        if (toast.failed) box.SetAttributeString("bb_keep", "1");
        return box;
    }
    function usable(toast) {
        return !!toast && !!toast.cat;
    }
    function receive(overlay) {
        life.subscribe("Activated", p => {
            try {
                if (!p) return;
                if (p.id === "QolBuildsSync") {
                    feature.receiveSync(p);
                    return;
                }
                if (p.id !== "QolBuildsToast") return;
                const raw = p.GetAttributeString("bb_toast", "");
                if (raw.charAt(0) !== "{") return;
                p.SetAttributeString("bb_toast", "taken");
                const toast = JSON.parse(raw);
                const tm = QOL.core.panel.findChild(overlay, "ToastManager");
                if (typeof toast.lang === "string") BuildGemI18n.store(overlay, toast.lang);
                const box = tm && usable(toast) ? build(toast, overlay) : null;
                if (box) {
                    box.bbQueuedAt = Date.now();
                    tm.QueueToast(box);
                    startCycle(tm);
                }
            } catch (e) {
                try {
                    $.Msg("[BetterBuildBrowser] Couldn't show the toast (" + e + ")");
                } catch (x) {}
            }
        });
    }
    const MAX_SHOWN = 3;
    const CYCLE_MIN_S = 1.5;
    const CYCLE_FLOOR_S = 0.5;
    const CYCLE_LOOK_S = 0.1;
    const SHOWN_AFTER_MS = 250;
    let cycling = false;
    let lastShown = null;
    const LOOK_SLACK_MS = 150;
    function ours(panel) {
        return String(panel.id || "").indexOf("BBToast") === 0;
    }
    function kept(panel) {
        try {
            return panel.GetAttributeString("bb_keep", "") === "1";
        } catch (e) {
            return true;
        }
    }
    function startCycle(tm) {
        if (!cycling) {
            cycling = true;
            life.schedule(0, () => {
                cycleLook(tm);
            });
        }
    }
    function cycleLook(tm) {
        const now = Date.now();
        const waiting = [];
        const shown = [];
        try {
            for (let i = 0; i < tm.GetChildCount(); i++) {
                const t = tm.GetChild(i);
                if (!t.BHasClass("ToastVisible")) {
                    t.bbWaited = true;
                    waiting.push(t);
                    continue;
                }
                if (!t.bbShownAt) {
                    t.bbShownAt = ours(t) && t.bbQueuedAt && !t.bbWaited ? Math.min(now, t.bbQueuedAt + SHOWN_AFTER_MS) : now;
                    if (ours(t) && t.bbQueuedAt && (!lastShown || t.bbQueuedAt >= lastShown.queuedAt)) {
                        const letIn = t.bbLetAt || t.bbShownAt - SHOWN_AFTER_MS;
                        lastShown = { queuedAt: t.bbQueuedAt, base: Math.max(t.bbDue || t.bbQueuedAt, letIn - LOOK_SLACK_MS) };
                    }
                }
                shown.push(t);
            }
        } catch (e) {
            cycling = false;
            return;
        }
        const mine = shown.filter(ours);
        if (!waiting.length || !(mine.length || waiting.some(ours))) {
            cycling = false;
            return;
        }
        const cut = mine.filter(t => !kept(t));
        if (shown.length >= MAX_SHOWN && cut.length) {
            cut.sort((a, b) => a.bbShownAt - b.bbShownAt);
            const next = waiting[0];
            let due;
            if (ours(next) && next.bbQueuedAt && lastShown)
                due = Math.max(next.bbQueuedAt, lastShown.base + Math.max(CYCLE_FLOOR_S * 1000, next.bbQueuedAt - lastShown.queuedAt));
            else due = cut[0].bbShownAt + CYCLE_MIN_S * 1000;
            if (now >= due && now - cut[0].bbShownAt >= CYCLE_FLOOR_S * 1000) {
                if (ours(next)) {
                    next.bbDue = due;
                    next.bbLetAt = now;
                }
                try {
                    $.DispatchEvent("DismissToast", cut[0]);
                } catch (e) {}
            }
        }
        life.schedule(CYCLE_LOOK_S, () => {
            cycleLook(tm);
        });
    }
    BuildGemI18n.bind(context);
    if (overlay) receive(context);
    feature.BuildGemToasts = { create, deliver, checked, requeued };
})();
