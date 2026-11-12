// OWNS: QOL ultimate cooldown labels and ult_cooldowns_active presentation.
// DOES NOT OWN: Native ultimate status classes, cooldown bindings or player data.
// Paths: citadel_hud_top_bar{,_team,_player}.xml.
(() => {
    "use strict";
    const FEATURE_ID = "ql_ult_cooldowns";
    const CLASS_NAME = "ult_cooldowns_active";
    QOL.core.FeatureRegistry.register({
        id: FEATURE_ID,
        enableKey: "ENABLE_ULT_COOLDOWNS",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_ULT_COOLDOWNS", type: "toggle" }],
        create(ctx) {
            const P = QOL.core.panel;
            const resolver = (id, ownerPath = []) => QOL.panelCache.createIdResolver(id, { ownerPath, retryMs: 1000, refreshMs: 2000 });
            const teamsResolver = resolver("TeamsContainer");
            const teamResolvers = new Map();
            const shownPanels = new Map();
            let active = false, enabled = false, loop = null, root = null, topBar = null;
            let ownedPlayers = new Set();

            function releasePlayer(player) {
                P.setClass(player, CLASS_NAME, false);
                clearShown(shownPanels.get(player));
                shownPanels.delete(player);
            }

            function clearShown(panel) {
                if (!P.isAlive(panel)) return;
                try { if (panel.text !== "") panel.text = ""; } catch (_) { /* owner may disappear during cleanup */ }
            }

            function release() {
                for (const player of ownedPlayers) releasePlayer(player);
                ownedPlayers.clear();
                P.setClass(topBar, CLASS_NAME, false);
                teamResolvers.clear(); shownPanels.clear();
                teamsResolver.reset();
                topBar = null;
            }

            function readPlayers(top) {
                const teams = teamsResolver.resolve(top);
                const list = [];
                const currentTeams = new Set();
                if (P.isAlive(teams)) {
                    const teamCount = Math.min(4, teams.GetChildCount());
                    for (let i = 0; i < teamCount; i++) {
                        const team = teams.GetChild(i);
                        if (!P.isAlive(team)) continue;
                        currentTeams.add(team);
                        if (!teamResolvers.has(team)) teamResolvers.set(team, resolver("PlayersContainer", ["PlayerContents"]));
                        const players = teamResolvers.get(team).resolve(team);
                        if (!P.isAlive(players)) continue;
                        const playerCount = Math.min(12, players.GetChildCount());
                        for (let j = 0; j < playerCount; j++) {
                            const player = players.GetChild(j);
                            if (P.isAlive(player) && !list.includes(player)) list.push(player);
                        }
                    }
                }
                for (const team of teamResolvers.keys()) if (!currentTeams.has(team)) teamResolvers.delete(team);
                return list;
            }

            function readSlot(player) {
                // Current native top-bar XML and the Debugger capture verify
                // these owners; custom labels are declared in our player XML.
                const details = P.findChild(player, "PlayerDetailsContainer");
                const status = P.findChild(details, "StatusRow");
                const ultimate = P.findChild(status, "UltimateStatus");
                const background = P.findChild(ultimate, "UltimateStatusBG");
                const hidden = P.findChild(background, "UltimateCooldownTextHidden");
                const shown = P.findChild(status, "UltimateCooldownTextShown");
                const previous = shownPanels.get(player);
                if (shown !== previous) clearShown(previous);
                if (P.isAlive(shown)) shownPanels.set(player, shown);
                else shownPanels.delete(player);
                if (!P.isAlive(shown)) return;
                const raw = P.isAlive(hidden) ? hidden.text : "";
                const text = raw === null || raw === undefined ? "" : String(raw).trim();
                const content = text === "0" ? "" : text;
                if (shown.text !== content) shown.text = content;
            }

            function update() {
                if (!active) return;
                const currentRoot = P.findHud($.GetContextPanel());
                const core = P.isAlive(currentRoot) && (currentRoot.id === "Hud" || currentRoot.paneltype === "CitadelHud") ?
                    P.findChildByClass(currentRoot, "HudCore") : null;
                const currentTop = P.findChild(core, "TopBar");
                if (currentRoot !== root || currentTop !== topBar) {
                    release(); root = currentRoot; topBar = currentTop;
                }
                if (!enabled || !P.isAlive(topBar)) return;
                const players = readPlayers(topBar);
                const currentPlayers = new Set(players);
                for (const player of ownedPlayers) if (!currentPlayers.has(player)) releasePlayer(player);
                ownedPlayers = currentPlayers;
                P.setClass(topBar, CLASS_NAME, true);
                for (const player of players) {
                    P.setClass(player, CLASS_NAME, true);
                    readSlot(player);
                }
            }

            function refreshSettings() {
                enabled = Number(ctx.config.view().ENABLE_ULT_COOLDOWNS) === 1;
                QOL.core.hud.refreshRootClasses($.GetContextPanel());
                if (!enabled) release();
                update();
            }

            return {
                onEnable() {
                    active = true;
                    refreshSettings();
                    loop = QOL.core.Scheduler.createPollLoop(update, 0.25, FEATURE_ID);
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    if (loop) { loop.stop(); loop = null; }
                    release(); root = null;
                }
            };
        },
        test() {
            const P = QOL.core.panel;
            const root = P.findHud($.GetContextPanel());
            const top = P.findChild(P.findChildByClass(root, "HudCore"), "TopBar");
            if (!top) return null;
            return { passed: true, name: "Ult cooldown top bar check", message: "", assertions: [{ passed: true, name: "TopBar exists" }] };
        }
    });
})();
