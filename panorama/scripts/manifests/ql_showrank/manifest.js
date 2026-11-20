// OWNS: HUD rank badge presentation, scoreboard account probes and rank publication.
// DOES NOT OWN: Native player identities, profile-card contexts or remote rank images.
// Sources: hud.xml EscapeMenu; players_list_entry.xml; citadel_hud_top_bar_team/player.xml.
// Profile-card communication uses document attributes, never shared JavaScript state.
(() => {
    "use strict";
    const API_URL = "https://api.deadlock-api.com/v1/players/";
    const imageUrl = account => API_URL + account + "/rank/image?format=webp";
    const nameKey = name => String(name || "").toLowerCase().split("%").join("%25").split("|").join("%7C");
    const teams = ["TeamFriendly", "TeamEnemy"];

    QOL.core.FeatureRegistry.register({
        id: "ql_showrank", enableKey: "SHOW_RANK", enabledByDefault: false,
        settings: [{ key: "SHOW_RANK", type: "toggle" }, { key: "SHOW_RANK_TOPBAR", type: "toggle" }],
        create(ctx) {
            const P = QOL.core.panel, U = QOL.utils, S = QOL.core.Scheduler;
            const topResolver = QOL.panelCache.createIdResolver("TopBar", { retryMs: 500, ownerPath: [{ className: "HudCore" }] });
            const escapeResolver = QOL.panelCache.createIdResolver("EscapeMenu", { retryMs: 500, ownerPath: [] });
            const listResolver = QOL.panelCache.createIdResolver("PlayersList", {
                ownerPath: ["RightSide", { className: "FriendsOrPlayersContents" }, "PlayersTabContents"]
            });
            let root = null, doc = null, model = null, loop = null, deferred = null;
            let enabled = false, lifecycle = 0, generation = "", probeSerial = 0, probe = null;
            let hideout = false, scoreboardOpen = false, ranksDirty = false;
            let rankByHero = new Map(), rankByName = new Map();
            const rows = new Map(), players = new Map();
            const averages = teams.map(() => ({ panel: null, url: "" }));

            function parent(panel) { try { return P.isAlive(panel) ? panel.GetParent() : null; } catch (_) { return null; } }
            function belongs(panel, owner) {
                for (let depth = 0; depth < 80 && P.isAlive(panel); depth++, panel = parent(panel)) if (panel === owner) return true;
                return false;
            }
            const attr = (panel, key, fallback = "") => U.SafeGetAttribute(panel, key, fallback);
            function writeAttr(panel, key, value) {
                if (P.isAlive(panel) && attr(panel, key) !== String(value)) panel.SetAttributeString(key, String(value));
            }
            function text(panel) { try { return P.isAlive(panel) ? String(panel.text || "").trim() : ""; } catch (_) { return ""; } }
            function rowDetails(main) {
                return P.findChildByClass(main, "Details");
            }
            function readRowIdentity(main) {
                const details = rowDetails(main);
                return { name: text(P.findChildByClass(details, "PlayerName")), hero: text(P.findChildByClass(details, "PlayerHeroHidden")) };
            }
            function makeRecord(source) {
                return { source, identity: null, account: "", failed: false, base: null, overlay: null, accountLabel: null, imageAccount: "" };
            }
            function clearPresentation(record) {
                P.setClass(record.base, "ShowRankVisible", false);
                P.setClass(record.overlay, "ShowRankVisible", false);
                setBadgeImage(record, "");
                if (P.isAlive(record.accountLabel) && text(record.accountLabel)) record.accountLabel.text = "";
            }
            function releaseRecord(record) {
                try { clearPresentation(record); } catch (_) { /* native generation retiring */ }
            }
            function refreshRecord(record, isRow) {
                const source = record.source;
                const main = isRow ? P.findChild(source, "MainContents") : P.findChild(source, "PlayerNameNWContainer");
                const details = isRow ? rowDetails(main) : P.findChildByClass(main, "PlayerInfoContainer");
                const owner = isRow ? main : P.findChildByClass(P.findChild(P.findChild(source, "PlayerDetailsContainer"), "HeroContents"), "HeroInnerContent");
                const suffix = isRow ? "" : "TopBar";
                const base = P.findChild(owner, "RankPredictionBadge" + suffix);
                const overlay = P.findChild(owner, "RankPredictionBadge" + suffix + "Overlay");
                const accountLabel = isRow ? P.findChildByClass(details, "PlayerAccountHidden") : P.findChildByClass(main, "PlayerAccountHiddenTopBar");
                const name = text(P.findChildByClass(details, "PlayerName")) || (!isRow ? text(P.findChildByClass(source, "AlwaysPlayerName")) : "");
                const hero = isRow ? text(P.findChildByClass(details, "PlayerHeroHidden")) :
                    text(P.findChildByClass(source, "HeroNameHidden")) || text(P.findChildByClass(details, "HeroName"));
                if (base !== record.base || overlay !== record.overlay || accountLabel !== record.accountLabel) {
                    clearPresentation(record);
                    record.base = base; record.overlay = overlay; record.accountLabel = accountLabel;
                }
                if (!record.identity || name !== record.identity.name || hero !== record.identity.hero) {
                    clearPresentation(record);
                    if (isRow && record.account) ranksDirty = true;
                    record.identity = { name, hero }; record.account = ""; record.failed = false;
                    if (probe?.record === record) abortProbe();
                }
            }
            function setBadgeImage(record, account) {
                if (!P.isAlive(record.overlay) || record.imageAccount === account) return;
                record.overlay.SetImage(account ? imageUrl(account) : "");
                record.imageAccount = account;
            }
            function render(record, visible) {
                P.setClass(record.base, "ShowRankVisible", visible);
                if (record.imageAccount !== record.account) {
                    P.setClass(record.overlay, "ShowRankVisible", false);
                    setBadgeImage(record, record.account);
                }
                if (P.isAlive(record.accountLabel)) {
                    const value = record.failed ? "-" : record.account;
                    if (text(record.accountLabel) !== value) record.accountLabel.text = value;
                }
                P.setClass(record.overlay, "ShowRankVisible", visible && !!record.account);
            }

            // The roster is read from verified direct children each pass; a cached
            // player count cannot establish membership after native replacement.
            function teamPlayers(container, teamId) {
                const contents = P.findChild(P.findChild(container, teamId), "PlayerContents");
                const roster = P.findChild(contents, "PlayersContainer");
                return P.isAlive(roster) ? roster.Children().filter(P.isAlive) : [];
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
                if (!P.isAlive(target)) return;
                for (const [list, prefix] of [["qol_sr_ranked_heroes", "qol_sr_rank_"], ["qol_sr_ranked_names", "qol_sr_rankp_"]]) {
                    for (const key of attr(target, list).split("|")) if (key) writeAttr(target, prefix + key, "");
                    writeAttr(target, list, "");
                }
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
                for (const [list, prefix, values] of [["qol_sr_ranked_heroes", "qol_sr_rank_", heroes], ["qol_sr_ranked_names", "qol_sr_rankp_", names]]) {
                    for (const key of attr(doc, list).split("|")) if (key && !values.has(key)) writeAttr(doc, prefix + key, "");
                    for (const [key, record] of values) writeAttr(doc, prefix + key, record?.account || "");
                    writeAttr(doc, list, Array.from(values.keys()).join("|"));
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
            function updateAverages(top, rosters) {
                const owner = P.findChild(top, "QOLRankTeamAverages");
                let accounts = null;
                if (P.isAlive(owner) && rosters.every(roster => roster.length === 6)) {
                    const sides = rosters.map(roster => roster.map(player => players.get(player)?.account));
                    if (sides.every(side => side.every(Boolean)) && new Set(sides.flat()).size === 12) accounts = sides;
                }
                for (const [i, state] of averages.entries()) {
                    const panel = P.findChild(owner, "QOLRankAverage" + teams[i]);
                    if (panel !== state.panel) {
                        P.setClass(state.panel, "ShowRankVisible", false);
                        if (P.isAlive(state.panel) && state.url) state.panel.SetImage("");
                        state.panel = panel; state.url = "";
                    }
                    if (!P.isAlive(panel)) continue;
                    const url = accounts ? API_URL + "rank/image?account_ids=" + accounts[i].sort().join(",") + "&format=webp" : "";
                    if (url !== state.url) {
                        P.setClass(panel, "ShowRankVisible", false);
                        panel.SetImage(url);
                        state.url = url;
                    }
                    P.setClass(panel, "ShowRankVisible", !!url);
                }
            }
            function dismissCard() {
                try { if (typeof DismissAllContextMenus === "function") DismissAllContextMenus(); else $.DispatchEvent("DismissAllContextMenus"); } catch (_) {}
                try { if (typeof DropInputFocus === "function") DropInputFocus(); else $.DispatchEvent("DropInputFocus"); } catch (_) {}
            }
            function cancelDeferred() { if (deferred) { deferred.stop(); deferred = null; } }
            function clearProbeAttributes(target = doc) {
                for (const key of ["qol_sr_fill_token", "qol_sr_probe_token", "qol_sr_probe_name", "qol_sr_probe_hero", "qol_sr_probe_account", "qol_sr_probe_result_token"]) writeAttr(target, key, "");
            }
            function abortProbe() {
                cancelDeferred();
                const active = !!probe;
                probe = null;
                clearProbeAttributes();
                if (active && !settingsOpen()) dismissCard();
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
                if (P.findHud($.GetContextPanel()) !== root || !isOpen() || settingsOpen() || isHideout() || !P.isAlive(list) || !belongs(source, list) ||
                    attr(doc, "qol_sr_probe_token") !== probe.token || P.findChild(source, "MainContents") !== probe.main) {
                    abortProbe(); return;
                }
                const identity = readRowIdentity(probe.main);
                if (identity.name !== probe.name || identity.hero !== probe.hero) { abortProbe(); return; }
                const account = attr(doc, "qol_sr_probe_result_token") === probe.token ? U.ParseAccountId(attr(doc, "qol_sr_probe_account")) : "";
                if (account || U.PerfNowMs() >= probe.deadline) { finishProbe(account, !account); return; }
                defer(pollProbe, 0.1);
            }
            const pending = row => !row.account && !row.failed && P.isAlive(row.accountLabel) && !!row.identity.name;
            function startNextProbe() {
                if (probe || !enabled || P.findHud($.GetContextPanel()) !== root || !isOpen() || settingsOpen() || isHideout()) return;
                const record = Array.from(rows.values()).find(pending);
                if (!record) return;
                const list = listResolver.resolve(escapeResolver.resolve(root));
                const main = P.findChild(record.source, "MainContents");
                if (!P.isAlive(list) || !belongs(record.source, list) || !P.isAlive(main)) return;
                const identity = readRowIdentity(main);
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
                abortProbe(); clearPublication();
                generation = String((parseInt(attr(doc, "qol_sr_generation", "0"), 10) || 0) + 1);
                writeAttr(doc, "qol_sr_generation", generation);
                for (const record of [...rows.values(), ...players.values()]) {
                    clearPresentation(record); record.account = ""; record.failed = false;
                }
                updateAverages(null, []);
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
                P.setClass(root, "HideShowRankTopBar", !model.topbar);
                const inHideout = isHideout();
                if (inHideout && !hideout) resetGeneration();
                hideout = inHideout;
                writeAttr(doc, "qol_sr_hideout", inHideout ? "1" : "0");
                if (inHideout) { scoreboardOpen = false; return; }
                const open = isOpen();
                if (open) {
                    reconcile(rows, escapeRows(), true);
                    publishRanks();
                    for (const record of rows.values()) render(record, true);
                    if (!probe && !deferred && !settingsOpen() && Array.from(rows.values()).some(pending)) defer(startNextProbe, scoreboardOpen ? 0.1 : 0.2);
                } else if (probe || deferred) abortProbe();
                scoreboardOpen = open;
                if (!model.topbar) {
                    reconcile(players, [], false);
                    updateAverages(null, []);
                    return;
                }
                const top = topResolver.resolve(root);
                const container = P.findChild(top, "TeamsContainer");
                const rosters = teams.map(id => teamPlayers(container, id));
                reconcile(players, rosters.flat(), false);
                for (const record of players.values()) {
                    record.account = playerRank(record.identity);
                    render(record, true);
                }
                updateAverages(top, rosters);
            }
            function refreshSettings() {
                model = { topbar: Number(ctx.config.view().SHOW_RANK_TOPBAR) === 1 };
                update();
            }
            return {
                onEnable() { enabled = true; lifecycle++; refreshSettings(); loop = S.createPollLoop(update, 0.5, ctx.id); },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    enabled = false; lifecycle++;
                    if (loop) { loop.stop(); loop = null; }
                    abortProbe(); clearPublication();
                    updateAverages(null, []);
                    for (const record of [...rows.values(), ...players.values()]) releaseRecord(record);
                    rows.clear(); players.clear();
                    P.setClass(root, "HideShowRankTopBar", true);
                    topResolver.reset(); escapeResolver.reset(); listResolver.reset();
                    root = null; doc = null; model = null;
                }
            };
        },
        test() {
            const P = QOL.core.panel;
            const top = P.findChild(P.findChildByClass(P.findHud($.GetContextPanel()), "HudCore"), "TopBar");
            return top ? { passed: true, name: "ShowRank native TopBar", message: "Observed current source" } : null;
        }
    });
})();
