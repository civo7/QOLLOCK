"use strict";

// Better Build Browser 2.0.0 by paul lock, adapted for QOLLOCK.
(() => {
    const feature = QOL.features.betterBuilds;
    const { BuildGemI18n, life } = feature;
    const sources = feature.sources(QOL.core.panel.findRoot());
    const KEY_NAME = "Better Build Browser sync key";
    const PROOF_NAME = "Better Build Browser verification";
    const KEY_LINE = /(?:^|\s)key: ([23456789BCDFGHJKLMNPQRSTVWXZ]{40})(?=\s|$)/;
    const FULL_MARK = " private builds: full";
    const KEY_FULL = /(?:^|\s)key: [23456789BCDFGHJKLMNPQRSTVWXZ]{40} private builds: full(?=\s|$)/;
    const CODE_FORM = /^[23456789BCDFGHJKLMNPQRSTVWXZ]{20}$/;
    const READ_GAP_S = 0.1;
    const EMPTY_RUN = 40;
    const SHOW_LOOKS = 10;

    function dv(panel, key) {
        try {
            const r = $.Localize(key, panel);
            return r === key ? "" : String(r);
        } catch (e) {
            return "";
        }
    }
    function idShown(sel) {
        return Number(dv(sel, "{i:r:selected_hero_build_id}").replace(/[^0-9]/g, "")) || 0;
    }

    function parseKey(description) {
        const m = KEY_LINE.exec(String(description == null ? "" : description));
        return m ? m[1] : "";
    }
    function parseFull(description) {
        return KEY_FULL.test(String(description == null ? "" : description));
    }
    const KEY_GAP = 40;
    function keyText(key, full) {
        return WORDS.keyDesc + new Array(KEY_GAP + 1).join("\n") + "key: " + key + (full ? FULL_MARK : "");
    }

    function ownBuild(det, id, env) {
        if (!(id > 0 && id < PUBLISHED_FROM)) return false;
        if (digits(dv(det, "{i:selected_hero_build_version}")) !== 0) return false;
        let av = null;
        try {
            av = det.FindChildTraverse("AuthorAvatar");
        } catch (e) {}
        const author = valid(av) ? digits(av.accountid) : 0;
        return author > 0 && author === digits(env.account());
    }

    function find(env, hintId, done, early) {
        const root = env.hudRoot();
        let sel = null;
        try {
            sel = life.own($.CreatePanel("CitadelHeroBuildsSelector", root, ""));
            sel.style.visibility = "collapse";
        } catch (e) {
            env.error("Couldn't create a build selector", e);
            done(null);
            return;
        }
        let finished = false;
        const det = sel.FindChildTraverse("BuildDetails") || sel;
        function end(found) {
            if (finished) return;
            finished = true;
            try {
                sel.DeleteAsync(0);
            } catch (e) {}
            done(found, checks);
        }
        function read(id, then) {
            $.DispatchEvent("CitadelBuildBrowserSelectBuild", sel, id, 0);
            life.schedule(READ_GAP_S, () => {
                if (finished) return;
                if (idShown(det) !== id) {
                    then({ empty: true });
                    return;
                }
                const name = dv(det, "{s:selected_hero_build_name}");
                const own = (name === KEY_NAME || name === PROOF_NAME) && ownBuild(det, id, env);
                const desc = own && name === KEY_NAME ? dv(det, "{s:selected_hero_build_description}") : "";
                const key = parseKey(desc);
                then(key ? { id, key, full: parseFull(desc) } : { empty: false, check: own && name === PROOF_NAME });
            });
        }
        let id = 0;
        let emptyRun = 0;
        const found = [];
        const checks = [];
        function next() {
            if (finished) return;
            id++;
            if (id === hintId) {
                emptyRun = 0;
                next();
                return;
            }
            read(id, got => {
                if (got.key) found.push(got);
                if (got.check) checks.push(id);
                emptyRun = got.empty ? emptyRun + 1 : 0;
                if (emptyRun >= EMPTY_RUN) {
                    end(found);
                    return;
                }
                next();
            });
        }
        if (hintId > 0 && hintId < PUBLISHED_FROM)
            read(hintId, hit => {
                if (hit.key) {
                    found.push(hit);
                    if (early) early(hit);
                } else if (hit.check) checks.push(hintId);
                next();
            });
        else next();
    }

    function ownChecks(env, ids, done) {
        const list = (ids || []).filter(id => id >= PUBLISHED_FROM);
        const account = digits(env.account());
        let unsure = false;
        if (!list.length || !account || typeof env.fetchBuild !== "function") {
            done(false);
            return;
        }
        let sel = null;
        try {
            sel = life.own($.CreatePanel("CitadelHeroBuildsSelector", env.hudRoot(), ""));
            sel.style.visibility = "collapse";
        } catch (e) {
            env.error("Couldn't create a build selector", e);
            done(null);
            return;
        }
        const det = sel.FindChildTraverse("BuildDetails") || sel;
        function end(yes) {
            try {
                sel.DeleteAsync(0);
            } catch (e) {}
            done(yes);
        }
        (function next() {
            if (!list.length) {
                end(unsure ? null : false);
                return;
            }
            const id = list.shift();
            env.fetchBuild(id, found => {
                if (found !== true) {
                    if (found === null) unsure = true;
                    next();
                    return;
                }
                $.DispatchEvent("CitadelBuildBrowserSelectBuild", sel, id, 0);
                let looks = 0;
                (function look() {
                    life.schedule(READ_GAP_S, () => {
                        if (idShown(det) !== id) {
                            if (++looks < SHOW_LOOKS) look();
                            else {
                                unsure = true;
                                next();
                            }
                            return;
                        }
                        let av = null;
                        try {
                            av = det.FindChildTraverse("AuthorAvatar");
                        } catch (e) {}
                        const ours =
                            dv(det, "{s:selected_hero_build_name}") === PROOF_NAME && valid(av) && digits(av.accountid) === account;
                        if (ours) end(true);
                        else next();
                    });
                })();
            });
        })();
    }

    function readKey(env, id, done) {
        if (!(id > 0 && id < PUBLISHED_FROM)) {
            done(null);
            return;
        }
        const root = env.hudRoot();
        let sel = null;
        try {
            sel = life.own($.CreatePanel("CitadelHeroBuildsSelector", root, ""));
            sel.style.visibility = "collapse";
        } catch (e) {
            done(null);
            return;
        }
        const det = sel.FindChildTraverse("BuildDetails") || sel;
        $.DispatchEvent("CitadelBuildBrowserSelectBuild", sel, id, 0);
        life.schedule(READ_GAP_S, () => {
            const desc =
                idShown(det) === id && dv(det, "{s:selected_hero_build_name}") === KEY_NAME && ownBuild(det, id, env)
                    ? dv(det, "{s:selected_hero_build_description}")
                    : "";
            const key = parseKey(desc);
            try {
                sel.DeleteAsync(0);
            } catch (e) {}
            done(key ? { id, key, full: parseFull(desc) } : null);
        });
    }

    const WORDS = {
        get account() {
            return BuildGemI18n.t("syncpop.setup.account");
        },
        get publish() {
            return BuildGemI18n.t("syncpop.setup.publish");
        },
        get keySave() {
            return BuildGemI18n.t("syncpop.setup.keySave");
        },
        get reach() {
            return BuildGemI18n.t("syncpop.setup.reach");
        },
        get failed() {
            return BuildGemI18n.t("syncpop.setup.failed");
        },
        get queued() {
            return BuildGemI18n.t("syncpop.setup.queued");
        },
        get party() {
            return BuildGemI18n.t("syncpop.setup.party");
        },
        get left() {
            return BuildGemI18n.t("syncpop.setup.left");
        },
        get hero() {
            return BuildGemI18n.t("syncpop.setup.hero");
        },
        get privSave() {
            return BuildGemI18n.t("syncpop.setup.privSave");
        },
        get refuseMatch() {
            return BuildGemI18n.t("syncpop.refuse.match");
        },
        get refuseHideout() {
            return BuildGemI18n.t("syncpop.refuse.hideout");
        },
        get refuseQueued() {
            return BuildGemI18n.t("syncpop.refuse.queued");
        },
        get refuseParty() {
            return BuildGemI18n.t("syncpop.refuse.party");
        },
        get daily() {
            return BuildGemI18n.t("syncpop.refuse.daily");
        },
        get proof() {
            return BuildGemI18n.t("syncpop.refuse.proof");
        },
        get proofDesc() {
            return BuildGemI18n.t("syncbuild.check.description") + " code: ";
        },
        get keyDesc() {
            return BuildGemI18n.t("syncbuild.key.description");
        }
    };
    const STEP_S = 10;
    const PUBLIC_FIRST_S = 6;
    const PUBLIC_EVERY_S = 3;
    const PUBLIC_MAX_S = 30;
    const VERIFY_EVERY_S = 3;
    const VERIFY_MAX_S = 30;
    const VERIFY_CEILING_S = 150;
    const LINE_AGAIN_S = 3;
    const LINE_MAX_S = 30;
    const LOOK_S = 1;
    const PUBLISHED_FROM = 10000;
    let running = false;
    let waiting = null;
    function busy() {
        return running;
    }
    function cancel() {
        if (!waiting) return false;
        waiting.end("");
        return true;
    }

    function digits(s) {
        return Number(String(s || "").replace(/[^0-9]/g, "")) || 0;
    }
    const valid = QOL.core.panel.isAlive;
    function hb(env) {
        const r = env.hudRoot();
        return valid(r) ? sources.builds() : null;
    }
    function hudId(env) {
        return digits(dv(hb(env), "{d:selected_hero_build_id}"));
    }
    function heroName(env) {
        return dv(hb(env), "{s:hero_name}");
    }
    function browsers(env, closing) {
        const r = env.hudRoot();
        const pm = valid(r) ? sources.popups() : null;
        if (!valid(pm)) return null;
        for (let i = pm.GetChildCount() - 1; i >= 0; i--) {
            const c = pm.GetChild(i);
            if (valid(c) && c.paneltype === "PopupBuildBrowser" && c.BHasClass("Hidden") === !!closing) return c;
        }
        return null;
    }
    function popup(env) {
        return browsers(env, false);
    }
    function shownRow(p, r) {
        if (!valid(r)) return false;
        const sel = p.FindChildTraverse("HeroBuildSelector");
        const my = valid(sel) && sel.BHasClass("ShowMyBuilds");
        const pub = valid(sel) && sel.BHasClass("ShowPublicBuilds");
        if (!my && !pub) return true;
        if (my && (r.BHasClass("ActiveBuild") || r.BHasClass("MyBuild") || r.BHasClass("DefaultBuild") || r.BHasClass("Favorite")))
            return true;
        return pub && r.BHasClass("PublicBuild") && !r.BHasClass("HidePublic");
    }
    function rowWhere(p, test) {
        const list = valid(p) ? p.FindChildTraverse("HeroBuildList") : null;
        if (!valid(list)) return null;
        for (let i = 0; i < list.GetChildCount(); i++) {
            const r = list.GetChild(i);
            if (shownRow(p, r) && test(r)) return r;
        }
        return null;
    }
    function rowWithClass(p, cls) {
        return rowWhere(p, r => r.BHasClass(cls));
    }
    function activate(panel) {
        $.DispatchEvent("Activated", panel, "mouse");
    }
    function rowWithCode(p, name, code, then) {
        const list = valid(p) ? p.FindChildTraverse("HeroBuildList") : null;
        const det = valid(p) ? p.FindChildTraverse("BuildDetails") : null;
        let i = 0;
        if (!valid(list) || !valid(det) || !code) {
            then(null, 0, !valid(list) || !valid(det));
            return;
        }
        (function next() {
            let r;
            let l;
            if (!valid(list) || !valid(det)) {
                then(null, 0, true);
                return;
            }
            for (; i < list.GetChildCount(); i++) {
                ((r = list.GetChild(i)), (l = shownRow(p, r) ? r.FindChildrenWithClassTraverse("BuildName")[0] : null));
                if (!l || l.text !== name) continue;
                i++;
                activate(r);
                life.schedule(0.4, () => {
                    if (!valid(list) || !valid(det)) {
                        then(null, 0, true);
                        return;
                    }
                    const desc = dv(det, "{s:selected_hero_build_description}");
                    const ours = code === "*" ? desc.indexOf(WORDS.proofDesc) === 0 : desc.indexOf("code: " + code) >= 0;
                    if (dv(det, "{s:selected_hero_build_name}") === name && ours) then(r, digits(dv(det, "{i:r:selected_hero_build_id}")));
                    else next();
                });
                return;
            }
            then(null);
        })();
    }
    function waitFor(cond, limit, ok, fail) {
        let until = 0;
        (function look() {
            let got = false;
            try {
                got = !!cond();
            } catch (e) {}
            if (got) {
                ok();
                return;
            }
            until += 0.1;
            if (until > limit) {
                fail();
                return;
            }
            life.schedule(0.1, look);
        })();
    }
    function pressTab(sel, tab) {
        const t = sel.FindChildrenWithClassTraverse(tab === 1 ? "MyBuilds" : "PublicBuilds")[0];
        if (valid(t)) activate(t);
        $.DispatchEvent("CitadelBuildBrowserSetTabFilter", sel, tab);
    }
    function openMyBuilds(env, ok, fail) {
        function onTab(p) {
            const sel = p.FindChildTraverse("HeroBuildSelector");
            if (!valid(sel)) {
                fail("HeroBuildSelector");
                return;
            }
            pressTab(sel, 1);
            waitFor(
                () => sel.BHasClass("ShowMyBuilds") || !sel.BHasClass("ShowPublicBuilds"),
                STEP_S,
                () => {
                    life.schedule(0.8, () => {
                        ok(p);
                    });
                },
                () => {
                    fail("ShowMyBuilds");
                }
            );
        }
        const open = popup(env);
        if (open) {
            onTab(open);
            return;
        }
        if (browsers(env, true)) {
            waitFor(
                () => !browsers(env, true),
                STEP_S,
                () => {
                    openMyBuilds(env, ok, fail);
                },
                () => {
                    fail("PopupBuildBrowser");
                }
            );
            return;
        }
        $.DispatchEvent("CitadelConCommand", "citadel_open_hero_sheet");
        life.schedule(0.8, () => {
            const r = env.hudRoot();
            const browse = valid(r) ? sources.button("BrowseBuildsButton") : null;
            if (!valid(browse)) {
                fail("BrowseBuildsButton");
                return;
            }
            activate(browse);
            waitFor(
                () => popup(env),
                STEP_S,
                () => {
                    onTab(popup(env));
                },
                () => {
                    fail("PopupBuildBrowser");
                }
            );
        });
    }
    function closeBrowser(env) {
        const p = popup(env);
        if (p) $.DispatchEvent("Cancelled", p, "keyboard");
    }
    function tabShown(p) {
        if (!p) return "";
        let st = null;
        try {
            st = JSON.parse(p.GetParent().GetAttributeString("build_gem_state", "") || "null");
        } catch (e) {
            st = null;
        }
        if (st && st.tab === true) return "mmr";
        const sel = p.FindChildTraverse("HeroBuildSelector");
        if (!valid(sel)) return "";
        return sel.BHasClass("ShowMyBuilds") ? "my" : sel.BHasClass("ShowPublicBuilds") ? "pub" : "";
    }
    function paneShown(p) {
        const det = p ? p.FindChildTraverse("BuildDetails") : null;
        return valid(det) ? digits(dv(det, "{i:r:selected_hero_build_id}")) : 0;
    }
    function browserBack(env, was, gone) {
        const p = popup(env);
        if (!p || !was) return;
        const sel = p.FindChildTraverse("HeroBuildSelector");
        if (was.tab && tabShown(p) !== was.tab) {
            const button =
                was.tab === "mmr"
                    ? p.FindChildrenWithClassTraverse("GemTab")[0]
                    : valid(sel)
                      ? sel.FindChildrenWithClassTraverse(was.tab === "my" ? "MyBuilds" : "PublicBuilds")[0]
                      : null;
            if (valid(button)) {
                try {
                    activate(button);
                } catch (e) {
                    env.error("Couldn't reopen the tab", e);
                }
            }
        }
        if (was.pane > 0 && (gone || []).indexOf(was.pane) < 0 && paneShown(p) !== was.pane && valid(sel)) {
            try {
                selectInBrowser(env, sel, was.pane);
            } catch (e) {
                env.error("Couldn't reselect the build", e);
            }
        }
    }
    function browserNow(p) {
        return { tab: tabShown(p), pane: paneShown(p) };
    }
    function deleteSelected(env, p, ok, fail) {
        const del = p.FindChildTraverse("DeleteBuildButton");
        if (!valid(del)) {
            fail("DeleteBuildButton");
            return;
        }
        activate(del);
        const r = env.hudRoot();
        const warning = function () {
            const w = valid(r) ? QOL.core.panel.findChild(sources.popups(), "DeleteHeroBuildWarning") : null;
            return valid(w) ? w : null;
        };
        waitFor(
            warning,
            STEP_S,
            () => {
                const okButton = warning().FindChildTraverse("Button0");
                if (!valid(okButton)) {
                    fail("Button0");
                    return;
                }
                activate(okButton);
                life.schedule(1.0, ok);
            },
            () => {
                fail("DeleteHeroBuildWarning");
            }
        );
    }
    function heldNow(env) {
        return hudId(env) + "|" + dv(hb(env), "{s:selected_hero_build_name}");
    }
    function saveNew(env, press, name, desc, ok, fail) {
        const before = heldNow(env);
        press();
        saveEditor(
            env,
            name,
            desc,
            ok,
            m => {
                if (heldNow(env) === before) {
                    try {
                        $.DispatchEvent("CitadelHudHeroBuildsDiscardEditsConfirmed", hb(env));
                    } catch (e) {
                        env.error("Couldn't close the build editor", e);
                    }
                }
                fail(m);
            },
            before
        );
    }
    function saveEditor(env, name, desc, ok, fail, before) {
        const r = env.hudRoot();
        const entry = function (id) {
            const e = valid(r) ? QOL.core.panel.findChild(QOL.core.panel.findChild(sources.builds(), "EditBuildSection"), id) : null;
            return valid(e) ? e : null;
        };
        const privateNow = function () {
            const id = hudId(env);
            return id > 0 && id < PUBLISHED_FROM;
        };
        waitFor(
            () => {
                const b = hb(env);
                return (
                    valid(b) &&
                    b.visible &&
                    entry("BuildNameTextEntry") &&
                    entry("BuildDescriptionTextEntry") &&
                    privateNow() &&
                    heldNow(env) !== before
                );
            },
            STEP_S,
            () => {
                entry("BuildNameTextEntry").text = name;
                entry("BuildDescriptionTextEntry").text = desc;
                life.schedule(0.3, () => {
                    $.DispatchEvent("CitadelHudHeroBuildsSaveEdits", hb(env));
                    waitFor(
                        () => dv(hb(env), "{s:selected_hero_build_name}") === name && privateNow(),
                        STEP_S,
                        () => {
                            ok(hudId(env));
                        },
                        () => {
                            fail("CitadelHudHeroBuildsSaveEdits");
                        }
                    );
                });
            },
            () => {
                fail("BuildNameTextEntry");
            }
        );
    }
    const PUT_BACK_TRIES = 4;
    function putBackWhenBack(env, heroId, noted) {
        if (!(noted > 0)) return;
        const since = Date.now();
        let sawAway = false;
        (function look() {
            const t = Date.now();
            const here = (typeof env.inHideout !== "function" || env.inHideout()) && !env.inMatch();
            if (!here) sawAway = true;
            if (here && sawAway && !running) {
                putBack(env, heroId, noted, () => {});
                return;
            }
            if (t - since > (sawAway ? 600000 : 60000)) return;
            whenChanged(env, look);
        })();
    }
    function whenChanged(env, fn) {
        if (typeof env.onChange === "function") env.onChange(fn);
        else life.schedule(1.0, fn);
    }
    function putBack(env, heroId, noted, done, tries, fetched) {
        tries = tries || 0;
        if (!(noted > 0) || env.inMatch() || (hudId(env) === noted && tries > 0)) {
            done();
            return;
        }
        if (tries >= PUT_BACK_TRIES && !fetched && typeof env.fetchBuild === "function") {
            let once = false;
            const again = function () {
                if (once) return;
                once = true;
                putBack(env, heroId, noted, done, 0, true);
            };
            try {
                env.fetchBuild(noted, again);
            } catch (e) {
                again();
            }
            return;
        }
        if (tries >= PUT_BACK_TRIES) {
            env.error("Couldn't switch back to build " + noted);
            done();
            return;
        }
        if (hudId(env) !== noted) {
            const panel = hb(env);
            try {
                panel.SetAttributeString("bb_own_select", (Number(heroId) || 0) + ":" + (Number(noted) || 0));
            } catch (e) {}
            try {
                $.DispatchEvent("CitadelHudHeroBuildsSelectBuild", panel, Number(heroId) || 0, noted);
            } finally {
                try {
                    panel.SetAttributeString("bb_own_select", "");
                } catch (e) {}
            }
        }
        life.schedule(1.0, () => {
            putBack(env, heroId, noted, done, tries + 1, fetched);
        });
    }
    function clock(env) {
        return env.now ? env.now() : Date.now();
    }
    function selectInBrowser(env, sel, id) {
        try {
            const r = env.hudRoot();
            const pm = valid(r) ? sources.popups() : null;
            if (valid(pm)) pm.SetAttributeString("build_gem_selecting", String(Date.now()));
        } catch (e) {}
        $.DispatchEvent("CitadelBuildBrowserSelectBuild", sel, id, 0);
    }
    function deleteById(env, id, name, ok, fail) {
        if (!(id > 0)) {
            ok();
            return;
        }
        openMyBuilds(
            env,
            p => {
                const sel = p.FindChildTraverse("HeroBuildSelector");
                const det = p.FindChildTraverse("BuildDetails");
                if (!valid(sel) || !valid(det)) {
                    fail("BuildDetails");
                    return;
                }
                selectInBrowser(env, sel, id);
                life.schedule(0.3, () => {
                    if (digits(dv(det, "{i:r:selected_hero_build_id}")) !== id || dv(det, "{s:selected_hero_build_name}") !== name) {
                        ok();
                        return;
                    }
                    deleteSelected(env, p, ok, fail);
                });
            },
            fail
        );
    }
    function deleteAll(env, ids, name, done) {
        const left = [];
        const list = (ids || []).slice();
        (function next() {
            if (!list.length) {
                done(left);
                return;
            }
            const id = list.shift();
            deleteById(env, id, name, next, m => {
                env.error("Couldn't delete build " + id, "no " + m);
                left.push(id);
                next();
            });
        })();
    }
    function ask(env, cmd, done) {
        cmd.v = 1;
        try {
            env.pageAsk(cmd, done);
        } catch (e) {
            done(null, String(e));
        }
    }

    function turnOn(env, opts, status) {
        if (running) return;
        const account = digits(env.account());
        if (!account) {
            status({ state: "off", why: WORDS.account, ran: false });
            return;
        }
        if (env.inMatch()) {
            status({ state: "off", why: WORDS.refuseMatch, ran: false });
            return;
        }
        running = true;
        status({ state: "checking", why: "" });
        const hero0 = heroName(env);
        const noted = hudId(env);
        const proof = { priv: 0, pub: 0 };
        let key = "";
        let code = "";
        let orphaned = false;
        let turned = false;
        let turnAt = 0;
        const heroCls = function () {
            try {
                return typeof env.heroClass === "function" ? String(env.heroClass() || "") : "";
            } catch (e) {
                return "";
            }
        };
        const cls0 = heroCls();
        const proofHero = { name: hero0, cls: cls0 };
        const progress = function (id) {
            try {
                if (opts && typeof opts.progress === "function") opts.progress(id);
            } catch (e) {}
        };
        const tellWaiting = function (w) {
            try {
                if (opts && typeof opts.waiting === "function") opts.waiting(w);
            } catch (e) {}
        };
        const alive = function () {
            try {
                if (opts && typeof opts.alive === "function") opts.alive();
            } catch (e) {}
        };
        function away() {
            if (typeof env.queued === "function" && env.queued()) return WORDS.queued;
            if (typeof env.party === "function" && env.party()) return WORDS.party;
            if (typeof env.inHideout === "function" && !env.inHideout()) return WORDS.left;
            return env.inMatch() ? WORDS.left : "";
        }
        function interrupted() {
            const why = away();
            if (why) return why;
            const clsNow = heroCls();
            return heroName(env) !== hero0 || (cls0 && clsNow && clsNow !== cls0) ? WORDS.hero : "";
        }
        function leaveLine() {
            ask(env, { cmd: "sync-line-leave", account, base: env.base }, () => {});
        }
        const mine = [];
        function note(change) {
            (change.add || []).forEach(id => {
                if (id > 0 && mine.indexOf(id) < 0) mine.push(id);
            });
            noteChange(env, change);
        }
        const except = function (list, kept) {
            return list.filter(id => kept.indexOf(id) < 0);
        };
        function noteRestore() {
            ask(
                env,
                { cmd: "sync-note", restore: { heroId: Number(opts && opts.heroId) || 0, buildId: noted, hero: hero0, cls: cls0 } },
                () => {}
            );
        }
        function finish(st) {
            if (!env.inMatch()) closeBrowser(env);
            putBack(env, opts && opts.heroId, noted, () => {
                running = false;
                ask(env, { cmd: "sync-note", restore: null }, () => {});
                status(st);
            });
        }
        function fail(why, missing) {
            if (missing) env.error("Couldn't turn sync on", "no " + missing);
            if (turned) {
                turned = false;
                leaveLine();
            }
            if (orphaned) {
                orphaned = false;
                tellOff(env, account, key);
            }
            const cut = interrupted();
            const reason = cut || why;
            const ids = [proof.pub, proof.priv].filter(x => x > 0);
            if (!ids.length) {
                finish({ state: "off", why: reason, leftover: 0 });
                return;
            }
            const byRow = proof.published && !proof.pub;
            const builds = function (left) {
                return left.length || byRow ? 1 : 0;
            };
            const restore = { heroId: opts && opts.heroId, noted };
            const later = function (left) {
                if (left.length || byRow)
                    cleanUp(
                        env,
                        left,
                        (still, codeLeft, codeAgain) => {
                            noteChange(env, { drop: except(left, still), dropCode: byRow && !codeLeft && !codeAgain ? code : "" });
                        },
                        PROOF_NAME,
                        byRow ? code : "",
                        restore,
                        proofHero
                    );
            };
            putBackWhenBack(env, restore.heroId, noted);
            if (env.inMatch() || (typeof env.inHideout === "function" && !env.inHideout())) {
                later(ids);
                finish({ state: "off", why: reason, leftover: builds(ids) });
                return;
            }
            deleteAll(env, ids, PROOF_NAME, left => {
                note(
                    byRow
                        ? { keyId: 0, drop: except(mine, left), add: left, code, hero: proofHero }
                        : { keyId: 0, drop: except(mine, left), add: left, dropCode: code }
                );
                later(left);
                finish({ state: "off", why: reason, leftover: builds(left) });
            });
        }
        function step(next) {
            const why = interrupted();
            if (why) fail(why);
            else next();
        }

        const wait = { failingSince: 0 };
        waiting = wait;
        wait.end = function (why, noPlace) {
            if (waiting !== wait) return;
            waiting = null;
            if (!noPlace) leaveLine();
            running = false;
            status({ state: "off", why, ran: false });
        };
        function look() {
            if (waiting !== wait) return;
            const why = away();
            if (why) {
                wait.end(why);
                return;
            }
            life.schedule(LOOK_S, look);
        }
        function lineAsk(fresh) {
            ask(env, { cmd: "sync-line", account, hero: Number(opts && opts.heroId) || 0, base: env.base, fresh }, (a, why) => {
                if (waiting !== wait) return;
                const state = a && a.state;
                if (state === "wait") {
                    wait.failingSince = 0;
                    tellWaiting({ leftMs: Math.max(0, Math.floor(Number(a.leftMs)) || 0), back: a.back === true, still: a.still === true });
                    lineAsk(false);
                    return;
                }
                if (state === "refused") {
                    env.error("Couldn't confirm your account's identity", a.why);
                    wait.end(a.why === "daily" ? WORDS.daily : WORDS.proof, true);
                    return;
                }
                if (state === "turn") {
                    waiting = null;
                    turned = true;
                    turnAt = clock(env);
                    if (typeof a.code !== "string" || !CODE_FORM.test(a.code) || parseKey("key: " + a.key) !== a.key) {
                        env.error("Failed to load the verification code");
                        fail(WORDS.reach);
                        return;
                    }
                    code = a.code;
                    key = a.key;
                    orphaned = true;
                    ask(env, { cmd: "sync-note", orphan: key }, () => {});
                    step(copyDefault);
                    return;
                }
                env.error("Couldn't connect to the site", why || state);
                const t = clock(env);
                if (!wait.failingSince) wait.failingSince = t;
                if (t - wait.failingSince + LINE_AGAIN_S * 1000 > LINE_MAX_S * 1000) {
                    wait.end(WORDS.reach);
                    return;
                }
                alive();
                life.schedule(LINE_AGAIN_S, () => {
                    if (waiting === wait) lineAsk(false);
                });
            });
        }
        function orphanFirst(then) {
            ask(env, { cmd: "sync-note" }, a => {
                if (waiting !== wait) return;
                const orphan = a && a.note && typeof a.note.orphan === "string" ? a.note.orphan : "";
                if (!orphan || parseKey("key: " + orphan) !== orphan) {
                    then();
                    return;
                }
                tellOff(env, account, orphan, told => {
                    if (waiting !== wait) return;
                    if (told) then();
                    else wait.end(WORDS.reach, true);
                });
            });
        }
        progress("challenge");
        orphanFirst(() => {
            lineAsk(true);
        });
        life.schedule(LOOK_S, look);
        function copyDefault() {
            progress("copy");
            noteRestore();
            const elsewhere = opts && typeof opts.browserHero === "number" && opts.browserHero !== opts.heroId && popup(env);
            if (!elsewhere) {
                copyFrom();
                return;
            }
            closeBrowser(env);
            life.schedule(0.5, copyFrom);
        }
        function copyFrom() {
            openMyBuilds(
                env,
                p => {
                    const row = rowWithClass(p, "DefaultBuild");
                    if (row) {
                        copyRow(p, row);
                        return;
                    }
                    const sel = p.FindChildTraverse("HeroBuildSelector");
                    let seen = false;
                    if (!valid(sel)) {
                        fail(WORDS.publish, "HeroBuildSelector");
                        return;
                    }
                    pressTab(sel, 2);
                    waitFor(
                        () => {
                            const l = sel.BHasClass("BuildsLoading");
                            if (l) seen = true;
                            return sel.BHasClass("ShowPublicBuilds") && seen && !l;
                        },
                        STEP_S,
                        pick,
                        pick
                    );
                    function pick() {
                        const pub = rowWhere(p, r => {
                            const l = r.FindChildrenWithClassTraverse("BuildName")[0];
                            const n = l ? l.text : "";
                            return r.BHasClass("PublicBuild") && n !== KEY_NAME && n !== PROOF_NAME;
                        });
                        if (!pub) {
                            fail(WORDS.publish, "DefaultBuild or a Public build");
                            return;
                        }
                        copyRow(p, pub);
                    }
                },
                m => {
                    fail(WORDS.publish, m);
                }
            );
        }
        function copyRow(p, row) {
            activate(row);
            life.schedule(0.6, () => {
                const copy = p.FindChildTraverse("CopyBuildButton");
                if (!valid(copy)) {
                    fail(WORDS.publish, "CopyBuildButton");
                    return;
                }
                saveNew(
                    env,
                    () => {
                        activate(copy);
                    },
                    PROOF_NAME,
                    WORDS.proofDesc + code,
                    id => {
                        proof.priv = id;
                        note({ keyId: 0, add: [id] });
                        step(publish);
                    },
                    m => {
                        fail(WORDS.publish, m);
                    }
                );
            });
        }
        function publish() {
            progress("publish");
            openMyBuilds(
                env,
                p => {
                    rowWithCode(p, PROOF_NAME, code, row => {
                        if (!row) {
                            fail(WORDS.publish, "the check build's row");
                            return;
                        }
                        const pub = p.FindChildTraverse("PublishBuildButton");
                        if (!valid(pub)) {
                            fail(WORDS.publish, "PublishBuildButton");
                            return;
                        }
                        activate(pub);
                        proof.published = true;
                        progress("publicid");
                        note({ keyId: 0, add: [proof.priv], code, hero: proofHero });
                        const since = clock(env);
                        life.schedule(PUBLIC_FIRST_S, () => {
                            step(() => {
                                readPublic(since);
                            });
                        });
                    });
                },
                m => {
                    fail(WORDS.publish, m);
                }
            );
        }
        function readPublic(since) {
            closeBrowser(env);
            life.schedule(0.5, () => {
                openMyBuilds(
                    env,
                    p => {
                        const again = function () {
                            if (clock(env) - since + PUBLIC_EVERY_S * 1000 > PUBLIC_MAX_S * 1000) {
                                fail(WORDS.publish);
                                return;
                            }
                            life.schedule(PUBLIC_EVERY_S, () => {
                                step(() => {
                                    readPublic(since);
                                });
                            });
                        };
                        rowWithCode(p, PROOF_NAME, code, (row, id) => {
                            if (!row || !(id >= PUBLISHED_FROM)) {
                                again();
                                return;
                            }
                            proof.pub = id;
                            note({ keyId: 0, add: [proof.priv, id], dropCode: code });
                            progress("verify");
                            verify(clock(env));
                        });
                    },
                    m => {
                        fail(WORDS.publish, m);
                    }
                );
            });
        }
        function verify(since) {
            let heardAt = since;
            (function check() {
                ask(env, { cmd: "sync-verify", account, key, build: proof.pub, base: env.base }, (a, why) => {
                    const state = a && a.state;
                    if (state === "on") {
                        step(deleteProof);
                        return;
                    }
                    if (state === "failed") {
                        env.error("Couldn't confirm your account's identity", a.why);
                        fail(a.why === "bots" || a.why === "late" ? WORDS.proof : WORDS.failed);
                        return;
                    }
                    if (turnAt && clock(env) - turnAt > VERIFY_CEILING_S * 1000) {
                        env.error("Couldn't confirm your account's identity", "no answer in " + VERIFY_CEILING_S + " s");
                        fail(WORDS.proof);
                        return;
                    }
                    if (state === "pending") {
                        heardAt = clock(env);
                        alive();
                    } else {
                        if (why) env.error("Couldn't connect to the site", why);
                        if (clock(env) - heardAt + VERIFY_EVERY_S * 1000 > VERIFY_MAX_S * 1000) {
                            fail(WORDS.reach);
                            return;
                        }
                    }
                    life.schedule(VERIFY_EVERY_S, () => {
                        step(check);
                    });
                });
            })();
        }
        function deleteProof() {
            progress("key");
            deleteAll(env, [proof.pub], PROOF_NAME, left => {
                if (!left.length) proof.priv = proof.pub = 0;
                closeBrowser(env);
                life.schedule(0.5, saveKey);
            });
        }
        function saveKey() {
            saveNew(
                env,
                () => {
                    $.DispatchEvent("CitadelHudHeroBuildsCreateNewBuild", hb(env));
                },
                KEY_NAME,
                keyText(key, false),
                id => {
                    const leftover = proof.pub ? [proof.pub] : [];
                    const old = ((opts && opts.oldKeyIds) || []).filter(x => x > 0 && x !== id);
                    deleteAll(env, old, KEY_NAME, stillOld => {
                        if (stillOld.length) cleanUp(env, stillOld, () => {}, KEY_NAME);
                        note({ keyId: id, drop: except(mine, leftover), add: leftover, dropCode: code });
                        if (leftover.length)
                            cleanUp(
                                env,
                                leftover,
                                still => {
                                    noteChange(env, { drop: except(leftover, still) });
                                },
                                PROOF_NAME
                            );
                        orphaned = false;
                        ask(env, { cmd: "sync-note", orphan: null }, () => {});
                        finish({ state: "on", why: "", key, keyId: id, leftover: leftover.length });
                    });
                },
                m => {
                    fail(WORDS.keySave, m);
                }
            );
        }
    }

    function turnOff(env, have, status) {
        if (running) return;
        running = true;
        status({ state: "checking", why: "" });
        const progress = function (id) {
            try {
                if (have && typeof have.progress === "function") have.progress(id);
            } catch (e) {}
        };
        progress("delete");
        const key = (have && have.key) || "";
        const account = digits(env.account());
        let noted = have && have.noted > 0 ? have.noted : hudId(env);
        if (have && noted === have.keyId) noted = 0;
        function told() {
            noteChange(env, { keyId: 0 });
            if (!key || !account) {
                done();
                return;
            }
            tellOff(env, account, key, done);
        }
        function done() {
            closeBrowser(env);
            progress("putback");
            putBack(env, have && have.heroId, noted, () => {
                running = false;
                status({ state: "off", why: "" });
            });
        }
        const ids = [have && have.keyId].concat((have && have.otherKeyIds) || []).filter(x => x > 0);
        if (key && account) ask(env, { cmd: "sync-note", orphan: key }, () => {});
        if (env.inMatch()) {
            cleanUp(env, ids, () => {}, KEY_NAME);
            told();
            return;
        }
        deleteAll(env, ids, KEY_NAME, left => {
            if (left.length) cleanUp(env, left, () => {}, KEY_NAME);
            told();
        });
    }

    function switchPriv(env, have, status) {
        if (running) return;
        const account = digits(env.account());
        const key = (have && have.key) || "";
        const full = !!(have && have.full);
        const keyIds = [have && have.keyId].concat((have && have.otherKeyIds) || []).filter(x => x > 0);
        let refused = !account
            ? WORDS.account
            : env.inMatch()
              ? WORDS.refuseMatch
              : typeof env.queued === "function" && env.queued()
                ? WORDS.refuseQueued
                : typeof env.party === "function" && env.party()
                  ? WORDS.refuseParty
                  : typeof env.inHideout === "function" && !env.inHideout()
                    ? WORDS.refuseHideout
                    : "";
        if (!refused && (!parseKey("key: " + key) || !keyIds.length)) refused = WORDS.privSave;
        if (refused) {
            status({ state: "failed", why: refused });
            return;
        }
        running = true;
        status({ state: "checking", why: "" });
        const progress = function (id) {
            try {
                if (have && typeof have.progress === "function") have.progress(id);
            } catch (e) {}
        };
        const heroId = Number(have && have.heroId) || 0;
        let noted = hudId(env);
        if (keyIds.indexOf(noted) >= 0) noted = 0;
        let cls0 = "";
        try {
            cls0 = typeof env.heroClass === "function" ? String(env.heroClass() || "") : "";
        } catch (e) {
            cls0 = "";
        }
        function end(st) {
            closeBrowser(env);
            putBack(env, heroId, noted, () => {
                running = false;
                ask(env, { cmd: "sync-note", restore: null }, () => {});
                status(st);
            });
        }
        ask(env, { cmd: "sync-note", restore: { heroId, buildId: noted, hero: heroName(env), cls: cls0 } }, () => {});
        progress("key");
        closeBrowser(env);
        life.schedule(0.5, () => {
            saveNew(
                env,
                () => {
                    $.DispatchEvent("CitadelHudHeroBuildsCreateNewBuild", hb(env));
                },
                KEY_NAME,
                keyText(key, full),
                id => {
                    noteKey(env, id);
                    progress("delete");
                    deleteAll(
                        env,
                        keyIds.filter(x => x !== id),
                        KEY_NAME,
                        left => {
                            if (left.length) cleanUp(env, left, () => {}, KEY_NAME);
                            closeBrowser(env);
                            progress("putback");
                            putBack(env, heroId, noted, () => {
                                progress("site");
                                ask(env, { cmd: "sync-private-setting", account, key, base: env.base, on: full }, (a, why) => {
                                    const told = !!(a && a.state === "on" && a.on === full);
                                    if (!told) env.error("Couldn't connect to the site", why || (a && a.state));
                                    running = false;
                                    ask(env, { cmd: "sync-note", restore: null }, () => {});
                                    status({ state: "on", why: "", keyId: id, full, told, leftover: left.length });
                                });
                            });
                        }
                    );
                },
                m => {
                    env.error("Couldn't save your new sync key", "no " + m);
                    end({ state: "failed", why: WORDS.privSave });
                }
            );
        });
    }

    const noteLine = [];
    let noteOut = false;
    function noteChange(env, change) {
        noteLine.push({ env, change: change || {} });
        if (!noteOut) noteNext();
    }
    function noteNext() {
        const job = noteLine.shift();
        noteOut = !!job;
        if (!job) return;
        ask(job.env, { cmd: "sync-note" }, a => {
            if (!a) {
                job.env.error("Couldn't read the sync note");
                noteNext();
                return;
            }
            const n = a.note && typeof a.note === "object" ? a.note : {};
            const c = job.change;
            const drop = c.drop || [];
            const ids = [];
            (Array.isArray(n.proofIds) ? n.proofIds : []).concat(c.add || []).forEach(id => {
                id = Number(id);
                if (id > 0 && ids.indexOf(id) < 0 && drop.indexOf(id) < 0) ids.push(id);
            });
            let keyId = Number(n.keyId) || 0;
            if ("keyId" in c) keyId = Number(c.keyId) || 0;
            else if (c.dropKey > 0 && keyId === c.dropKey) keyId = 0;
            const set = { keyId, proofIds: ids };
            let code = codeOk(n.proofCode) && n.proofCode !== c.dropCode ? n.proofCode : "";
            let hero = code ? n.proofHero : null;
            if (!code && codeOk(c.code)) {
                code = c.code;
                hero = c.hero;
            }
            if (code) {
                set.proofCode = code;
                if (hero && typeof hero === "object") set.proofHero = hero;
            }
            ask(job.env, { cmd: "sync-note", set }, () => {
                noteNext();
            });
        });
    }
    function noteKey(env, keyId) {
        noteChange(env, { keyId });
    }

    function tellOff(env, account, key, done) {
        ask(env, { cmd: "sync-off", account, key, base: env.base }, (a, why) => {
            if (a) ask(env, { cmd: "sync-note", orphan: null }, () => {});
            else env.error("Couldn't connect to the site", why);
            if (typeof done === "function") done(!!a);
        });
    }

    const SEARCH_S = 8;
    const CLEAN_PASSES = 3;
    function cleanUp(env, ids, done, name, byRowCode, restore, codeHero, opts) {
        const launchOnly = !!(opts && opts.launchOnly);
        const stayOnHero = !!(opts && opts.stayOnHero);
        let wentAway = false;
        let codeLeft = "";
        let codeGone = false;
        let left = (ids || []).slice();
        let kept = [];
        const want = name || PROOF_NAME;
        let rowToFind = byRowCode ? String(byRowCode) : "";
        let shown = false;
        let removed = false;
        let was = null;
        let opened = false;
        const gone = [];
        const fetched = {};
        let passes = 0;
        let heroTried = false;
        let ended = false;
        let sheetWas = null;
        function onCodeHero() {
            if (!codeHero) return true;
            let c = "";
            try {
                c = typeof env.heroClass === "function" ? String(env.heroClass() || "") : "";
            } catch (e) {}
            if (codeHero.cls && c) return c === codeHero.cls;
            return !codeHero.name || heroName(env) === codeHero.name;
        }
        function searchCode(p, then) {
            const sel = p.FindChildTraverse("HeroBuildSelector");
            const entry = valid(sel) ? sel.FindChildTraverse("SearchTextEntry") : null;
            if (!valid(entry)) {
                then(null, 0, true);
                return;
            }
            function loaded(next) {
                let seen = false;
                waitFor(
                    () => {
                        if (!valid(sel)) return true;
                        const l = sel.BHasClass("BuildsLoading");
                        if (l) seen = true;
                        return seen && !l;
                    },
                    SEARCH_S,
                    next,
                    next
                );
            }
            function search() {
                if (!valid(sel)) {
                    then(null, 0, true);
                    return;
                }
                entry.text = rowToFind;
                $.DispatchEvent("CitadelBuildBrowserRefresh", sel, true);
                loaded(() => {
                    if (!valid(sel)) {
                        then(null, 0, true);
                        return;
                    }
                    life.schedule(1.0, () => {
                        rowWithCode(p, want, rowToFind, then);
                    });
                });
            }
            if (sel.BHasClass("ShowPublicBuilds")) {
                search();
                return;
            }
            $.DispatchEvent("CitadelBuildBrowserSetTabFilter", sel, 2);
            loaded(() => {
                life.schedule(1.0, search);
            });
        }
        function endSearch(p) {
            try {
                const sel = p.FindChildTraverse("HeroBuildSelector");
                const e = p.FindChildTraverse("SearchTextEntry");
                if (valid(e)) e.text = "";
                if (valid(sel)) $.DispatchEvent("CitadelBuildBrowserClearSearch", sel);
            } catch (x) {}
        }
        function away() {
            return (
                env.inMatch() ||
                (typeof env.inHideout === "function" && !env.inHideout()) ||
                (typeof env.queued === "function" && env.queued()) ||
                (typeof env.party === "function" && env.party())
            );
        }
        function browserAsFound() {
            if (!opened) {
                browserBack(env, was, gone);
                return;
            }
            closeBrowser(env);
            if (sheetWas === false)
                life.schedule(0.5, () => {
                    try {
                        if (env.heroSheetOpen()) $.DispatchEvent("CitadelConCommand", "citadel_open_hero_sheet");
                    } catch (e) {}
                });
        }
        function finish() {
            if (ended) return;
            ended = true;
            const l = kept.concat(left);
            if (l.length && !wentAway) env.error("Couldn't clean up", "build " + l.join(", "));
            if (shown) {
                browserAsFound();
                if (typeof env.popClean === "function") env.popClean(false, l, !removed && !l.length);
            }
            const r = restore;
            restore = null;
            const codeAgain = byRowCode && !codeLeft && !codeGone ? String(byRowCode) : "";
            const told = function () {
                try {
                    if (r && typeof r.settled === "function" && !codeLeft) r.settled();
                } catch (e) {}
                done(l, codeLeft, codeAgain);
            };
            if (r && r.noted > 0 && !codeLeft && !(r.ifFound && !gone.length)) putBack(env, r.heroId, r.noted, told);
            else told();
        }
        function cutShort() {
            if (shown) {
                if (!opened) browserBack(env, was, gone);
                if (typeof env.popClean === "function") env.popClean(false, [], !removed);
            }
            shown = false;
            if (passes >= CLEAN_PASSES) {
                finish();
                return;
            }
            whenChanged(env, look);
        }
        function look() {
            try {
                pass();
            } catch (e) {
                try {
                    env.error("Couldn't clean up", e);
                } catch (x) {}
                finish();
            }
        }
        look();
        function pass() {
            if (ended) return;
            if (!left.length && !rowToFind) {
                finish();
                return;
            }
            if (launchOnly && (env.inMatch() || (typeof env.inHideout === "function" && !env.inHideout()))) wentAway = true;
            if (launchOnly && wentAway && !shown) {
                kept = kept.concat(left);
                left = [];
                rowToFind = "";
                finish();
                return;
            }
            let why = running
                ? "another sync flow"
                : env.inMatch()
                  ? "the match"
                  : typeof env.atTitle === "function" && env.atTitle()
                    ? "the title screen"
                    : typeof env.inHideout === "function" && !env.inHideout()
                      ? "the hideout"
                      : typeof env.queued === "function" && env.queued()
                        ? "the queue"
                        : typeof env.party === "function" && env.party()
                          ? "the party"
                          : "";
            if (!why && stayOnHero && rowToFind && !onCodeHero() && !left.length) {
                codeLeft = rowToFind;
                rowToFind = "";
                finish();
                return;
            }
            if (!why && typeof env.popClean === "function" && !env.popClean(true)) why = "the popup";
            if (why) {
                whenChanged(env, look);
                return;
            }
            shown = true;
            removed = false;
            passes++;
            const mine = popup(env);
            opened = !mine;
            try {
                sheetWas = typeof env.heroSheetOpen === "function" ? !!env.heroSheetOpen() : null;
            } catch (e) {
                sheetWas = null;
            }
            was = mine ? browserNow(mine) : null;
            if (rowToFind && !onCodeHero() && !heroTried && !stayOnHero && typeof env.switchHero === "function") {
                heroTried = true;
                if (mine) closeBrowser(env);
                opened = true;
                env.switchHero(codeHero, () => {
                    if (away()) {
                        cutShort();
                        return;
                    }
                    work();
                });
                return;
            }
            work();
        }
        function work() {
            openMyBuilds(
                env,
                p => {
                    const sel = p.FindChildTraverse("HeroBuildSelector");
                    const det = p.FindChildTraverse("BuildDetails");
                    if (!valid(sel) || !valid(det)) {
                        finish();
                        return;
                    }
                    (function next() {
                        if (away() || !popup(env)) {
                            cutShort();
                            return;
                        }
                        if (left.length) {
                            byId(p, sel, det, next);
                            return;
                        }
                        if (!rowToFind || !onCodeHero()) {
                            finish();
                            return;
                        }
                        searchCode(p, (row, id, went) => {
                            if (!row && went) {
                                cutShort();
                                return;
                            }
                            if (!row) {
                                endSearch(p);
                                rowToFind = "";
                                finish();
                                return;
                            }
                            rowToFind = "";
                            deleteSelected(
                                env,
                                p,
                                () => {
                                    removed = true;
                                    codeGone = true;
                                    gone.push(id);
                                    endSearch(p);
                                    finish();
                                },
                                () => {
                                    endSearch(p);
                                    finish();
                                }
                            );
                        });
                    })();
                },
                m => {
                    env.error("Couldn't clean up", "no " + m);
                    finish();
                }
            );
        }
        function byId(p, sel, det, next) {
            const id = left[0];
            selectInBrowser(env, sel, id);
            life.schedule(0.3, () => {
                const shownId = digits(dv(det, "{i:r:selected_hero_build_id}"));
                if (shownId === id) {
                    if (dv(det, "{s:selected_hero_build_name}") !== want) {
                        left.shift();
                        next();
                        return;
                    }
                    deleteSelected(
                        env,
                        p,
                        () => {
                            removed = true;
                            gone.push(id);
                            left.shift();
                            next();
                        },
                        () => {
                            kept = kept.concat(left);
                            left = [];
                            rowToFind = "";
                            finish();
                        }
                    );
                    return;
                }
                if (id < PUBLISHED_FROM) {
                    left.shift();
                    next();
                    return;
                }
                if (fetched[id] || typeof env.fetchBuild !== "function") {
                    kept.push(left.shift());
                    next();
                    return;
                }
                fetched[id] = true;
                env.fetchBuild(id, found => {
                    if (found === false) left.shift();
                    next();
                });
            });
        }
    }

    try {
        BuildGemI18n.bind($.GetContextPanel());
    } catch (e) {}

    function codeOk(code) {
        return typeof code === "string" && CODE_FORM.test(code);
    }
    feature.BuildGemSyncKey = {
        KEY_NAME,
        PROOF_NAME,
        WORDS,
        parseKey,
        parseFull,
        keyText,
        codeOk,
        noteKey,
        noteChange,
        find,
        ownChecks,
        readKey,
        turnOn,
        turnOff,
        switchPriv,
        cleanUp,
        putBack,
        tellOff,
        busy,
        cancel
    };
})();
