// OWNS: HUD rank badge presentation, account resolution (native match summary, then scoreboard probes) and rank publication.
// DOES NOT OWN: Native player identities, the hidden match summary (match_ranks.js), profile-card contexts or remote rank images.
// Sources: match_ranks.js; hud.xml EscapeMenu & inline QOLRankTeamAverages; players_list_entry.xml; shared QOL.core.hud.getTopBarRosters.
// Profile-card communication uses document attributes, never shared JavaScript state.
(() => {
    "use strict";
    const API_URL = "https://api.deadlock-api.com/v1/players/";
    const imageUrl = account => API_URL + account + "/rank/image?format=webp";
    const nameKey = name => String(name || "").toLowerCase().split("%").join("%25").split("|").join("%7C");
    const teams = ["TeamFriendly", "TeamEnemy"];
    const sampleBadge = "s2r://panorama/images/ranked/badges/rank0/badge_sm_psd.vtex";
    const isPreview = hud => QOL.presentation.preview.selected(hud, "teamAverageRank");

    QOL.core.FeatureRegistry.register({
        id: "ql_showrank", enableKey: "SHOW_RANK", enabledByDefault: false,
        isEnabled(cfg) {
            return Number(cfg.SHOW_RANK) === 1 ||
                (Number(cfg.SHOW_RANK_TEAM_AVERAGE) === 1 && isPreview(QOL.core.panel.findHud($.GetContextPanel())));
        },
        settings: [
            { key: "SHOW_RANK", type: "toggle" },
            { key: "SHOW_RANK_TOPBAR", type: "toggle" },
            { key: "SHOW_RANK_TEAM_AVERAGE", type: "toggle" },
            { key: "TEAM_AVERAGE_RANK_X_OFFSET", type: "slider" },
            { key: "TEAM_AVERAGE_RANK_Y_OFFSET", type: "slider" },
            { key: "TEAM_AVERAGE_RANK_SCALE", type: "slider" }
        ],
        create(ctx) {
            const P = QOL.core.panel, U = QOL.utils, S = QOL.core.Scheduler;
            const matcher = QOL.features.showRank.createMatchRanks();
            const escapeResolver = QOL.panelCache.createIdResolver("EscapeMenu", {
                retryMs: 500, validateOwnerPath: true, ownerPath: []
            });
            const listResolver = QOL.panelCache.createIdResolver("PlayersList", {
                validateOwnerPath: true,
                ownerPath: ["RightSide", { className: "FriendsOrPlayersContents" }, "PlayersTabContents"]
            });
            let root = null, doc = null, model = null, loop = null, deferred = null;
            let enabled = false, lifecycle = 0, generation = "", probeSerial = 0, probe = null;
            let hideout = false, scoreboardOpen = false, ranksDirty = false, showingSample = false;
            let rankByHero = new Map(), rankByName = new Map(), lastGameRanksSig = "";
            const rows = new Map(), players = new Map();
            const averages = teams.map(() => ({ panel: null, box: null, url: "" }));
            const averageStyles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px" }, releasePosition: true });

            const belongs = (panel, owner) => P.isWithin(panel, owner, 80);
            const attr = (panel, key, fallback = "") => U.SafeGetAttribute(panel, key, fallback);
            function writeAttr(panel, key, value) {
                if (P.isAlive(panel) && attr(panel, key) !== String(value)) panel.SetAttributeString(key, String(value));
            }
            function text(panel) { try { return P.isAlive(panel) ? String(panel.text || "").trim() : ""; } catch (_) { return ""; } }
            function rowDetails(main) {
                return P.findChildByClass(main, "Details");
            }
            function readRowIdentity(details) {
                return { name: text(P.findChildByClass(details, "PlayerName")), hero: text(P.findChildByClass(details, "PlayerHeroHidden")) };
            }
            function readTopIdentity(source, main) {
                const details = P.findChildByClass(main, "PlayerInfoContainer");
                return {
                    name: text(P.findChildByClass(details, "PlayerName")) || text(P.findChildByClass(source, "AlwaysPlayerName")),
                    hero: text(P.findChildByClass(source, "HeroNameHidden")) || text(P.findChildByClass(details, "HeroName"))
                };
            }
            function makeRecord(source) {
                return {
                    source, identity: null, account: "", failed: false,
                    base: null, overlay: null, game: null, accountLabel: null, imageAccount: "",
                    cachedRefs: null
                };
            }
            function clearPresentation(record) {
                P.setClass(record.base, "ShowRankVisible", false);
                P.setClass(record.overlay, "ShowRankVisible", false);
                P.setClass(record.game, "ShowRankVisible", false);
                setBadgeImage(record, "");
                if (P.isAlive(record.accountLabel) && text(record.accountLabel)) record.accountLabel.text = "";
            }
            function releaseRecord(record) {
                record.tree?.clear();
                record.cachedRefs = null;
                try { clearPresentation(record); } catch (_) { /* native generation retiring */ }
            }
            function resolveTopRefs(record) {
                const source = record.source;
                const c = record.cachedRefs;
                if (c && P.isAlive(c.owner) && P.isAlive(c.base) && P.isAlive(c.overlay) &&
                    (!c.game || P.isAlive(c.game)) && (!c.main || P.isAlive(c.main))) {
                    return c;
                }
                const main = P.findChild(source, "PlayerNameNWContainer");
                const owner = P.findChildByClass(P.findChild(P.findChild(source, "PlayerDetailsContainer"), "HeroContents"), "HeroInnerContent");
                const tree = record.tree ??= P.createOwnedTree();
                if (c?.owner !== owner) tree.clear();
                const base = P.findChild(owner, "RankPredictionBadgeTopBar") ||
                    tree.child(owner, "Image", "RankPredictionBadgeTopBar", {
                        src: "s2r://panorama/images/ranked/badges/rank0/badge_sm_psd.vtex",
                        hittest: "false"
                    });
                const overlay = P.findChild(owner, "RankPredictionBadgeTopBarOverlay") ||
                    tree.child(owner, "Image", "RankPredictionBadgeTopBarOverlay", { hittest: "false" });
                let game = P.findChild(owner, "RankPredictionBadgeTopBarGame");
                if (!P.isAlive(game) && P.isAlive(owner)) {
                    game = tree.child(owner, "Panel", "RankPredictionBadgeTopBarGame", {
                        hittest: "false", hittestchildren: "false"
                    });
                    if (P.isAlive(game) && !game.GetChildCount()) {
                        const mini = P.createPanel("CitadelRankedBadgeMini", game, "");
                        if (P.isAlive(mini)) {
                            mini.AddClass("QOLGameRankBadge");
                            mini.style.uiScale = "14.5%";
                        }
                    }
                }
                const info = P.findChildByClass(main, "PlayerInfoContainer");
                const refs = {
                    main, owner, base, overlay, game,
                    infoName: P.findChildByClass(info, "PlayerName"),
                    alwaysName: P.findChildByClass(source, "AlwaysPlayerName"),
                    heroHidden: P.findChildByClass(source, "HeroNameHidden"),
                    infoHero: P.findChildByClass(info, "HeroName")
                };
                record.cachedRefs = refs;
                return refs;
            }
            function refreshRecord(record, isRow) {
                const source = record.source;
                let base, overlay, game, accountLabel, identity;
                if (isRow) {
                    const main = P.findChild(source, "MainContents");
                    const details = rowDetails(main);
                    base = P.findChild(main, "RankPredictionBadge");
                    overlay = P.findChild(main, "RankPredictionBadgeOverlay");
                    game = P.findChild(main, "RankPredictionBadgeGame");
                    accountLabel = P.findChildByClass(details, "PlayerAccountHidden");
                    identity = readRowIdentity(details);
                } else {
                    const refs = resolveTopRefs(record);
                    base = refs.base;
                    overlay = refs.overlay;
                    game = refs.game;
                    accountLabel = null;
                    identity = {
                        name: text(refs.infoName) || text(refs.alwaysName),
                        hero: text(refs.heroHidden) || text(refs.infoHero)
                    };
                }
                if (base !== record.base || overlay !== record.overlay || game !== record.game || accountLabel !== record.accountLabel) {
                    clearPresentation(record);
                    record.base = base; record.overlay = overlay; record.game = game; record.accountLabel = accountLabel;
                }
                if (!record.identity || identity.name !== record.identity.name || identity.hero !== record.identity.hero) {
                    clearPresentation(record);
                    if (isRow && record.account) ranksDirty = true;
                    record.identity = identity; record.account = ""; record.failed = false;
                    if (probe?.record === record) abortProbe();
                }
            }
            function setBadgeImage(record, account) {
                if (!P.isAlive(record.overlay) || record.imageAccount === account) return;
                record.overlay.SetImage(account ? imageUrl(account) : "");
                record.imageAccount = account;
            }
            // False leaves the remote image in charge: no native rank, or no badge box available.
            function showGameRank(box, rank) {
                const badge = P.isAlive(box) && box.GetChildCount && box.GetChildCount() > 0 ? box.GetChild(0) : null;
                const shown = !!rank && P.isAlive(badge) && U.PaintRankBadge(badge, rank);
                P.setClass(box, "ShowRankVisible", shown);
                return shown;
            }
            function render(record, visible) {
                const game = showGameRank(record.game, visible && record.account ? matcher.rankOf(record.account) : null);
                const imageAccount = game ? "" : record.account;
                P.setClass(record.base, "ShowRankVisible", visible && !game);
                if (record.imageAccount !== imageAccount) {
                    P.setClass(record.overlay, "ShowRankVisible", false);
                    setBadgeImage(record, imageAccount);
                }
                if (P.isAlive(record.accountLabel)) {
                    const value = record.failed ? "-" : record.account;
                    if (text(record.accountLabel) !== value) record.accountLabel.text = value;
                }
                P.setClass(record.overlay, "ShowRankVisible", visible && !!imageAccount);
            }

            function escapeRows() {
                const escape = escapeResolver.resolve(root);
                const list = listResolver.resolve(escape);
                if (!P.isAlive(list)) return [];
                const queue = [], out = [];
                for (let i = 0; i < Math.min(200, list.GetChildCount()); i++) queue.push(list.GetChild(i));
                for (let i = 0; i < queue.length && i < 2000; i++) {
                    const panel = queue[i];
                    if (!P.isAlive(panel)) continue;
                    if (panel.paneltype === "CitadelPlayersListEntry") { out.push(panel); continue; }
                    for (let j = 0; j < panel.GetChildCount() && queue.length < 2000; j++) queue.push(panel.GetChild(j));
                }
                return out;
            }
            function reconcile(records, sources, isRow) {
                const current = new Set(sources);
                for (const [source, record] of records) if (!current.has(source)) {
                    if (probe?.record === record) abortProbe();
                    releaseRecord(record); records.delete(source);
                    if (isRow && record.account) ranksDirty = true;
                }
                for (const source of sources) {
                    if (!records.has(source)) records.set(source, makeRecord(source));
                    refreshRecord(records.get(source), isRow);
                }
            }

            function clearPublication(target = doc) {
                rankByHero.clear(); rankByName.clear();
                ranksDirty = false;
                lastGameRanksSig = "";
                if (!P.isAlive(target)) return;
                for (const [list, prefix] of [["qol_sr_ranked_heroes", "qol_sr_rank_"], ["qol_sr_ranked_names", "qol_sr_rankp_"], ["qol_sr_game_ranks", "qol_sr_game_rank_"]]) {
                    for (const key of attr(target, list).split("|")) if (key) writeAttr(target, prefix + key, "");
                    writeAttr(target, list, "");
                }
            }
            function writeList(list, prefix, values) {
                for (const key of attr(doc, list).split("|")) if (key && !values.has(key)) writeAttr(doc, prefix + key, "");
                for (const [key, value] of values) writeAttr(doc, prefix + key, value);
                writeAttr(doc, list, Array.from(values.keys()).join("|"));
            }
            function publishGameRanks(seats) {
                const values = new Map();
                for (const { account } of [...rows.values(), ...seats]) {
                    const rank = account ? matcher.rankOf(account) : null;
                    if (rank) values.set(account, rank.rank + "." + rank.subRank);
                }
                const sig = Array.from(values, ([k, v]) => k + "=" + v).join("|");
                if (sig === lastGameRanksSig) return;
                lastGameRanksSig = sig;
                writeList("qol_sr_game_ranks", "qol_sr_game_rank_", values);
            }
            function publishRanks() {
                if (!ranksDirty) return;
                const heroes = new Map(), names = new Map();
                function add(map, key, record) {
                    if (!key) return;
                    if (!map.has(key)) map.set(key, record);
                    else if (map.get(key)?.account !== record.account) map.set(key, null);
                }
                for (const record of rows.values()) if (record.account) {
                    add(heroes, record.identity.hero.toLowerCase(), record);
                    add(names, nameKey(record.identity.name), record);
                }
                for (const [list, prefix, records] of [["qol_sr_ranked_heroes", "qol_sr_rank_", heroes], ["qol_sr_ranked_names", "qol_sr_rankp_", names]]) {
                    writeList(list, prefix, new Map(Array.from(records, ([key, record]) => [key, record?.account || ""])));
                }
                rankByHero = heroes; rankByName = names;
                ranksDirty = false;
            }
            function playerRank(identity) {
                const name = nameKey(identity.name), hero = identity.hero.toLowerCase();
                const byHero = rankByHero.get(hero), byName = rankByName.get(name);
                if (byHero && (!name || nameKey(byHero.identity.name) === name)) return byHero.account;
                if (byName && (!hero || !byName.identity.hero || byName.identity.hero.toLowerCase() === hero)) return byName.account;
                return "";
            }
            // Accounts per screen side, left first, only for two complete and distinct teams.
            // TeamFriendly is always team 1; Deadlock classes it "enemy" when drawing it on the right.
            function averageSides(snapshot, seats) {
                if (seats.length !== teams.length || !seats.every(side => side.length === 6)) return null;
                const sides = seats.map(side => side.map(seat => seat.account));
                if (!sides.every(side => side.every(Boolean)) || new Set(sides.flat()).size !== 12) return null;
                const friendly = snapshot?.teams?.find(side => side.team?.id === "TeamFriendly")?.team || null;
                return friendly?.BHasClass("enemy") ? sides.reverse() : sides;
            }
            function adoptAverage(state, panel, box) {
                if (panel !== state.panel) {
                    P.setClass(state.panel, "ShowRankVisible", false);
                    if (P.isAlive(state.panel) && state.url) state.panel.SetImage("");
                    state.panel = panel; state.url = "";
                }
                if (box !== state.box) {
                    P.setClass(state.box, "ShowRankVisible", false);
                    state.box = box;
                }
            }
            function renderAverage(state, accounts, preview) {
                const game = showGameRank(state.box, accounts ? matcher.averageOf(accounts) : null);
                if (!P.isAlive(state.panel)) return;
                let url = "";
                if (preview) url = sampleBadge;
                else if (accounts && !game) url = API_URL + "rank/image?account_ids=" + [...accounts].sort().join(",") + "&format=webp";
                if (url !== state.url) {
                    P.setClass(state.panel, "ShowRankVisible", false);
                    state.panel.SetImage(url);
                    state.url = url;
                }
                P.setClass(state.panel, "ShowRankVisible", !!url);
            }
            function updateAverages(top, snapshot, seats = [], preview = false) {
                const owner = P.findChild(top, "QOLRankTeamAverages");
                if (!owner && averages.every(state => !state.panel && !state.box) && averageStyles.isReleased()) return;
                averageStyles.retain(owner ? [owner] : []);
                if (P.isAlive(owner)) averageStyles.apply(owner, model.averageStyles, { QOLRankAveragePreview: preview });
                const sides = !preview && P.isAlive(owner) ? averageSides(snapshot, seats) : null;
                for (const [i, state] of averages.entries()) {
                    const id = "QOLRankAverage" + teams[i];
                    adoptAverage(state, P.findChild(owner, id), P.findChild(owner, id + "Game"));
                    renderAverage(state, sides?.[i], preview);
                }
            }
            function dismissCard() {
                try { if (typeof DismissAllContextMenus === "function") DismissAllContextMenus(); else $.DispatchEvent("DismissAllContextMenus"); } catch (_) {}
                try { if (typeof DropInputFocus === "function") DropInputFocus(); else $.DispatchEvent("DropInputFocus"); } catch (_) {}
            }
            function cancelDeferred() { if (deferred) { deferred.stop(); deferred = null; } }
            function clearProbeAttributes(target = doc) {
                for (const key of ["qol_sr_fill_token", "qol_sr_probe_token", "qol_sr_probe_name", "qol_sr_probe_hero", "qol_sr_probe_account", "qol_sr_probe_result_token", "qol_sr_probe_hidden"]) writeAttr(target, key, "");
            }
            function abortProbe() {
                cancelDeferred();
                const active = !!probe;
                const selfHidden = active && attr(doc, "qol_sr_probe_hidden") === probe.token;
                probe = null;
                clearProbeAttributes();
                if (active && !selfHidden && !settingsOpen()) dismissCard();
            }
            function defer(callback, seconds) {
                cancelDeferred();
                const activeLifecycle = lifecycle;
                deferred = S.scheduleOnce(() => {
                    deferred = null;
                    if (enabled && lifecycle === activeLifecycle) callback();
                }, seconds, ctx.id);
            }
            function isOpen() {
                return P.isAlive(root) && root.BHasClass("ShowEscapeMenu");
            }
            function settingsOpen() {
                return P.findChild(escapeResolver.resolve(root), "SettingsWindow")?.BHasClass("Visible") === true;
            }
            function isHideout() {
                return P.isAlive(root) && ["InHideout", "inHideoutIntro", "connectedToHideout"].some(name => root.BHasClass(name));
            }
            function finishProbe(account, failed) {
                const record = probe.record;
                record.account = account; record.failed = failed;
                if (account) ranksDirty = true;
                abortProbe();
                publishRanks();
                defer(startNextProbe, 0.1);
                render(record, true);
            }
            function pollProbe() {
                if (!probe) return;
                const source = probe.record.source;
                const list = listResolver.resolve(escapeResolver.resolve(root));
                if (P.findHud($.GetContextPanel()) !== root || !model.showRanks || isPreview(root) || !isOpen() || settingsOpen() || isHideout() || !P.isAlive(list) || !belongs(source, list) ||
                    attr(doc, "qol_sr_probe_token") !== probe.token || P.findChild(source, "MainContents") !== probe.main) {
                    abortProbe(); return;
                }
                const identity = readRowIdentity(rowDetails(probe.main));
                if (identity.name !== probe.name || identity.hero !== probe.hero) { abortProbe(); return; }
                const account = attr(doc, "qol_sr_probe_result_token") === probe.token ? U.ParseAccountId(attr(doc, "qol_sr_probe_account")) : "";
                if (account || U.PerfNowMs() >= probe.deadline) { finishProbe(account, !account); return; }
                defer(pollProbe, 0.1);
            }
            const pending = row => !row.account && !row.failed && P.isAlive(row.accountLabel) && !!row.identity.name && matcher.settled();
            function startNextProbe() {
                if (probe || !enabled || !model.showRanks || isPreview(root) || P.findHud($.GetContextPanel()) !== root || !isOpen() || settingsOpen() || isHideout()) return;
                const record = Array.from(rows.values()).find(pending);
                if (!record) return;
                const list = listResolver.resolve(escapeResolver.resolve(root));
                const main = P.findChild(record.source, "MainContents");
                if (!P.isAlive(list) || !belongs(record.source, list) || !P.isAlive(main)) return;
                const identity = readRowIdentity(rowDetails(main));
                if (identity.name !== record.identity.name || identity.hero !== record.identity.hero) return;
                const token = generation + ":" + lifecycle + ":" + (++probeSerial);
                probe = { record, main, token, ...identity, deadline: U.PerfNowMs() + 2000 };
                writeAttr(doc, "qol_sr_fill_token", token); writeAttr(doc, "qol_sr_probe_token", token);
                writeAttr(doc, "qol_sr_probe_name", probe.name); writeAttr(doc, "qol_sr_probe_hero", probe.hero);
                writeAttr(doc, "qol_sr_probe_account", ""); writeAttr(doc, "qol_sr_probe_result_token", "");
                dismissCard();
                try { $.DispatchEvent("Activated", main, "mouse"); }
                catch (_) { finishProbe("", true); return; }
                defer(pollProbe, 0.1);
            }
            function resetGeneration() {
                abortProbe(); clearPublication(); matcher.reset();
                generation = String((parseInt(attr(doc, "qol_sr_generation", "0"), 10) || 0) + 1);
                writeAttr(doc, "qol_sr_generation", generation);
                for (const record of [...rows.values(), ...players.values()]) {
                    clearPresentation(record); record.account = ""; record.failed = false;
                }
                updateAverages(null, null);
            }
            const seatNames = seats => seats.map(seat => seat.identity.name);
            const seatAccount = (seat, names) => playerRank(seat.identity) || matcher.accountFor(seat.identity.name, names);

            function topSeats(snapshot) {
                const rosters = snapshot
                    ? teams.map(id => snapshot.teams.find(side => side.team?.id === id)?.players.map(row => row.player) || [])
                    : [];
                reconcile(players, model.topbar ? rosters.flat() : [], false);
                return rosters.map(roster => roster.map(player => players.get(player) ??
                    { identity: readTopIdentity(player, P.findChild(player, "PlayerNameNWContainer")), account: "" }));
            }
            function refreshMatch(top, shownRows, seats) {
                const names = seatNames(seats);
                const missing = [
                    ...shownRows.filter(record => !record.account),
                    ...seats.filter(seat => !seat.account && !seatAccount(seat, names))
                ];
                matcher.refresh(top, P.isAlive(top) ? seatNames(missing) : []);
            }
            function resolveRows() {
                const records = Array.from(rows.values()), names = seatNames(records);
                for (const record of records) {
                    const account = record.account ? "" : matcher.accountFor(record.identity.name, names);
                    if (!account) continue;
                    record.account = account; record.failed = false; ranksDirty = true;
                    if (probe?.record === record) abortProbe();
                }
            }
            function updateRows() {
                resolveRows();
                publishRanks();
                for (const record of rows.values()) render(record, true);
                if (!probe && !deferred && !settingsOpen() && Array.from(rows.values()).some(pending)) defer(startNextProbe, scoreboardOpen ? 0.1 : 0.2);
            }
            function updateMatch() {
                const open = isOpen();
                if (open) reconcile(rows, escapeRows(), true);
                else if (probe || deferred) abortProbe();
                const snapshot = open || model.topbar || model.teamAverage ? QOL.core.hud.getTopBarRosters(root) : null;
                const top = snapshot?.topBar || null;
                const seats = topSeats(snapshot), allSeats = seats.flat();
                refreshMatch(top, open ? Array.from(rows.values()) : [], allSeats);
                if (open) updateRows();
                scoreboardOpen = open;
                const names = seatNames(allSeats);
                let resolvedTop = 0;
                for (const seat of allSeats) {
                    seat.account = seatAccount(seat, names);
                    if (seat.account) resolvedTop++;
                }
                if (!open && allSeats.length && resolvedTop === allSeats.length) matcher.refresh(top, []);
                for (const record of players.values()) render(record, true);
                updateAverages(model.teamAverage ? top : null, snapshot, seats);
                publishGameRanks(allSeats);
                if (loop) {
                    const allDone = !open && !probe && allSeats.length >= 12 && resolvedTop >= 12 && matcher.settled();
                    loop.reschedule(allDone ? 4.0 : open ? 0.5 : 1.0);
                }
            }
            function update() {
                if (!enabled || !model) return;
                const currentRoot = P.findHud($.GetContextPanel()), currentDoc = P.findRoot(currentRoot);
                if (currentRoot !== root || currentDoc !== doc) {
                    abortProbe(); clearPublication();
                    for (const record of [...rows.values(), ...players.values()]) releaseRecord(record);
                    rows.clear(); players.clear(); P.setClass(root, "HideShowRankTopBar", false);
                    root = currentRoot; doc = currentDoc; resetGeneration();
                    scoreboardOpen = false; hideout = false;
                }
                if (!P.isAlive(root) || !P.isAlive(doc)) return;
                P.setClass(root, "HideShowRankTopBar", !model.showRanks || !model.topbar);
                showingSample = model.teamAverage && isPreview(root);
                if (showingSample) {
                    if (probe || deferred) abortProbe();
                    updateAverages(QOL.core.hud.getTopBar(root), null, [], true);
                    return;
                }
                if (!model.showRanks) { updateAverages(null, null); return; }
                const inHideout = isHideout();
                if (inHideout && !hideout) resetGeneration();
                hideout = inHideout;
                writeAttr(doc, "qol_sr_hideout", inHideout ? "1" : "0");
                if (inHideout) { scoreboardOpen = false; return; }
                updateMatch();
            }
            function onPreviewChanged() {
                if (model && (model.teamAverage && isPreview(root)) !== showingSample) update();
            }
            function refreshSettings() {
                const cfg = ctx.config.view();
                const x = QOL.settings.readNumber("TEAM_AVERAGE_RANK_X_OFFSET", cfg.TEAM_AVERAGE_RANK_X_OFFSET);
                const y = QOL.settings.readNumber("TEAM_AVERAGE_RANK_Y_OFFSET", cfg.TEAM_AVERAGE_RANK_Y_OFFSET);
                const scale = QOL.settings.readNumber("TEAM_AVERAGE_RANK_SCALE", cfg.TEAM_AVERAGE_RANK_SCALE);
                const averageStyles = {};
                if (x) averageStyles.x = x + "px";
                if (y) averageStyles.y = -y + "px";
                if (scale !== 100) averageStyles.uiScale = scale + "%";
                model = {
                    showRanks: Number(cfg.SHOW_RANK) === 1,
                    topbar: Number(cfg.SHOW_RANK_TOPBAR) === 1,
                    teamAverage: Number(cfg.SHOW_RANK_TEAM_AVERAGE) === 1,
                    averageStyles
                };
                update();
            }
            return {
                onEnable() {
                    enabled = true; lifecycle++;
                    refreshSettings();
                    ctx.events.on("presentation:preview_changed", onPreviewChanged);
                    ctx.events.on("engine:game_state_changed", update);
                    loop = S.createPollLoop(update, 0.5, ctx.id);
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    enabled = false; lifecycle++;
                    ctx.events.off("presentation:preview_changed", onPreviewChanged);
                    ctx.events.off("engine:game_state_changed", update);
                    if (loop) { loop.stop(); loop = null; }
                    abortProbe(); clearPublication(); matcher.reset();
                    for (const record of [...rows.values(), ...players.values()]) releaseRecord(record);
                    rows.clear(); players.clear();
                    updateAverages(null, null);
                    averageStyles.clear();
                    P.setClass(root, "HideShowRankTopBar", false);
                    escapeResolver.reset(); listResolver.reset();
                    root = doc = model = null;
                    scoreboardOpen = hideout = showingSample = false;
                }
            };
        }
    });
})();
