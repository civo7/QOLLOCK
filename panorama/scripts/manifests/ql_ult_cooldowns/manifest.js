// OWNS: QOL ultimate cooldown labels and ult_cooldowns_active presentation (cached roster).
(() => {
    "use strict";
    const FEATURE_ID = "ql_ult_cooldowns";
    const CLASS_NAME = "ult_cooldowns_active";
    const MISS_BACKOFF_MS = 1000;

    QOL.core.FeatureRegistry.register({
        id: FEATURE_ID,
        enableKey: "ENABLE_ULT_COOLDOWNS",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_ULT_COOLDOWNS", type: "toggle" }],
        create(ctx) {
            const P = QOL.core.panel;
            let active = false, enabled = false, loop = null;
            let root = null, topBar = null, teams = null, nextScanMs = 0;
            let teamCaches = []; // [{ roster, count, entries: [{ player, hidden, shown }] }]

            function clearShown(panel) {
                if (!P.isAlive(panel)) return;
                try { if (panel.text !== "") panel.text = ""; } catch (_) {}
            }

            function releaseEntries(entries) {
                for (let i = 0; i < entries.length; i++) {
                    P.setClass(entries[i].player, CLASS_NAME, false);
                    clearShown(entries[i].shown);
                }
            }

            function release() {
                for (let i = 0; i < teamCaches.length; i++) releaseEntries(teamCaches[i].entries);
                teamCaches = [];
                P.setClass(topBar, CLASS_NAME, false);
                topBar = teams = null; nextScanMs = 0;
            }

            function resolveSlotLabels(entry) {
                const details = P.findChild(entry.player, "PlayerDetailsContainer");
                const status = P.findChild(details, "StatusRow");
                const ultimate = P.findChild(status, "UltimateStatus");
                const bg = P.findChild(ultimate, "UltimateStatusBG");
                entry.hidden = P.findChild(bg, "UltimateCooldownTextHidden");
                entry.shown = P.findChild(status, "UltimateCooldownTextShown");
                return P.isAlive(entry.shown) && P.isAlive(entry.hidden);
            }

            function scanTeamRoster(roster, count) {
                const entries = [];
                const n = Math.min(12, count);
                for (let j = 0; j < n; j++) {
                    const player = roster.GetChild(j);
                    if (!P.isAlive(player)) continue;
                    entries.push({ player, hidden: null, shown: null, nextRetryMs: 0 });
                    P.setClass(player, CLASS_NAME, true);
                }
                return entries;
            }

            function hasRetiredPlayer(team) {
                for (let i = 0; i < team.entries.length; i++) {
                    const player = team.entries[i].player;
                    if (!P.isAlive(player) || player.GetParent() !== team.roster) return true;
                }
                return false;
            }

            function syncTeams(now) {
                if (!P.isAlive(topBar) || !P.isAlive(teams)) {
                    if (now < nextScanMs) return false;
                    nextScanMs = now + MISS_BACKOFF_MS;
                    const core = P.findChildByClass(root, "HudCore");
                    const nextTop = P.findChild(core, "TopBar");
                    if (nextTop !== topBar) { release(); topBar = nextTop; }
                    if (!P.isAlive(topBar)) return false;
                    teams = P.findChild(topBar, "TeamsContainer");
                    if (!P.isAlive(teams)) return false;
                    teamCaches = [];
                    const teamCount = Math.min(4, teams.GetChildCount());
                    for (let i = 0; i < teamCount; i++) {
                        const team = teams.GetChild(i);
                        const roster = P.findChild(P.findChild(team, "PlayerContents"), "PlayersContainer");
                        if (P.isAlive(roster)) teamCaches.push({ roster, count: -1, entries: [] });
                    }
                    P.setClass(topBar, CLASS_NAME, true);
                }
                return true;
            }

            function update() {
                if (!active || !enabled) return;
                const currentRoot = P.findHud($.GetContextPanel());
                if (currentRoot !== root) { release(); root = currentRoot; }
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") || QOL.core.hud.isInHideout(root)) {
                    release();
                    return;
                }
                const now = QOL.utils.PerfNowMs();
                if (!syncTeams(now)) return;

                for (let t = 0; t < teamCaches.length; t++) {
                    const tc = teamCaches[t];
                    if (!P.isAlive(tc.roster)) { release(); return; }
                    const count = tc.roster.GetChildCount();
                    if (count !== tc.count || hasRetiredPlayer(tc)) {
                        releaseEntries(tc.entries);
                        tc.entries = scanTeamRoster(tc.roster, count);
                        tc.count = count;
                    }
                    for (let i = 0; i < tc.entries.length; i++) {
                        const e = tc.entries[i];
                        if (!P.isAlive(e.shown) || !P.isAlive(e.hidden)) {
                            if (now < e.nextRetryMs) continue;
                            if (!resolveSlotLabels(e)) {
                                e.nextRetryMs = now + 2000;
                                clearShown(e.shown);
                                continue;
                            }
                            e.nextRetryMs = 0;
                        }
                        const raw = e.hidden.text;
                        const text = raw === null || raw === undefined ? "" : String(raw).trim();
                        const content = text === "0" ? "" : text;
                        if (e.shown.text !== content) e.shown.text = content;
                    }
                }
            }

            function refreshSettings() {
                enabled = Number(ctx.config.view().ENABLE_ULT_COOLDOWNS) === 1;
                QOL.core.hud.refreshRootClasses($.GetContextPanel());
                if (!enabled) release();
                else update();
            }

            return {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:game_state_changed", update);
                    refreshSettings();
                    loop = QOL.core.time.subscribeGameSecond(update, 1);
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", update);
                    if (loop) { loop(); loop = null; }
                    release(); root = null;
                }
            };
        },
        test() {
            const P = QOL.core.panel;
            const top = P.findChild(P.findChildByClass(P.findHud($.GetContextPanel()), "HudCore"), "TopBar");
            if (!top) return null;
            return { passed: true, name: "Ult cooldown top bar check", message: "", assertions: [{ passed: true, name: "TopBar exists" }] };
        }
    });
})();
