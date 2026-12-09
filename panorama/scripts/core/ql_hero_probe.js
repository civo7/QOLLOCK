// =============================================================================
// QOLLOCK — core/ql_hero_probe.js
// =============================================================================
// OWNS: Cached read-only native hero identification for the FG portrait.
// =============================================================================

(() => {
    "use strict";

    const P = QOL.core.panel;
    const aliases = {
        airheart: 0, inferno: 1, gigawatt: 2, hornet: 3, ghost: 4, atlas: 6, wraith: 7, forge: 8,
        chrono: 10, dynamo: 11, kelvin: 12, haze: 13, astro: 14, bebop: 15, nano: 16, orion: 17,
        krill: 18, shiv: 19, tengu: 20, kali: 21, warden: 25, yamato: 27, lash: 31, viscous: 35,
        gunslinger: 38, yakuza: 39, genericperson: 46, tokamak: 0, wrecker: 48, rutger: 49, synth: 50,
        thumper: 51, mirage: 52, slork: 53, cadence: 54, targetdummy: 55, bomber: 56, shieldguy: 57,
        viper: 58, vandal: 59, magician: 60, trapper: 61, operative: 62, vampirebat: 63, drifter: 64,
        priest: 65, frank: 66, bookworm: 67, boho: 68, doorman: 69, skyrunner: 70, swan: 71,
        punkgoat: 72, druid: 73, graf: 74, fortuna: 75, necro: 76, fencer: 77, familiar: 79,
        werewolf: 80, unicorn: 81, opera: 82
    };

    const heroAliases = Object.keys(aliases);
    const heroesById = new Map(heroAliases.filter(a => aliases[a] > 0).map(a => [aliases[a], "hero_" + a]));

    function currentHud(root) {
        if (root && !P.isAlive(root)) return null;
        const hud = P.findHud(root || $.GetContextPanel());
        return P.isAlive(hud) && (hud.id === "Hud" || hud.paneltype === "CitadelHud") ? hud : null;
    }

    function createReader() {
        const cache = QOL.panelCache;
        const crosshairSource = cache.createIdResolver("crosshair", {
            ownerPath: [{ className: "HudCore" }, "gameplay_hud", "gameplay_hud_alive"]
        });
        const pregameSource = cache.createIdResolver("Pregame", { ownerPath: [{ className: "HudTakeovers" }] });
        const abilitiesSource = cache.createIdResolver("HeroAbilities", {
            ownerPath: ["PregameSimple", { className: "HeroDetails" }, { className: "HeroInfo" }]
        });
        const topBarSource = cache.createIdResolver("TopBar", { ownerPath: [{ className: "HudCore" }] });

        let dashRoot = null;
        let dashSources = [];
        let dashChildCount = -1;
        let nextDashSearchMs = 0;

        let cachedTopBarHero = "";
        let nextTopBarReadMs = 0;

        function reset() {
            crosshairSource.reset();
            pregameSource.reset();
            abilitiesSource.reset();
            topBarSource.reset();
            dashRoot = null;
            dashSources = [];
            dashChildCount = -1;
            nextDashSearchMs = 0;
            cachedTopBarHero = "";
            nextTopBarReadMs = 0;
        }

        function readHeroFromTopBar(root) {
            const now = Date.now();
            if (now < nextTopBarReadMs) return cachedTopBarHero;
            nextTopBarReadMs = now + 500;

            const top = topBarSource.resolve(currentHud(root));
            if (!P.isAlive(top)) { cachedTopBarHero = ""; return ""; }
            const teams = P.findChild(top, "TeamsContainer");
            if (!P.isAlive(teams) || !teams.GetChildCount) { cachedTopBarHero = ""; return ""; }

            const targets = [];
            const locals = [];
            const teamCount = teams.GetChildCount();
            for (let t = 0; t < teamCount; t++) {
                const roster = P.findChild(P.findChild(teams.GetChild(t), "PlayerContents"), "PlayersContainer");
                if (!P.isAlive(roster) || !roster.GetChildCount) continue;
                const pCount = roster.GetChildCount();
                for (let p = 0; p < pCount; p++) {
                    const player = roster.GetChild(p);
                    if (!P.isAlive(player)) continue;
                    if (player.BHasClass("SpectatorTarget")) targets.push(player);
                    if (player.BHasClass("LocalPlayer")) locals.push(player);
                }
            }
            const players = targets.length ? targets : locals;
            if (players.length !== 1 || !P.isAlive(players[0]) || players[0].BHasClass("Empty")) {
                cachedTopBarHero = "";
                return "";
            }
            const badge = P.findTraverse(players[0], "HeroBadge");
            cachedTopBarHero = P.isAlive(badge) ? (heroesById.get(Number(badge.heroid)) || "") : "";
            return cachedTopBarHero;
        }

        function readHeroFromCrosshair(root) {
            const crosshair = crosshairSource.resolve(currentHud(root));
            if (!P.isAlive(crosshair)) return "";
            try {
                const now = Date.now();
                const childCount = crosshair.GetChildCount();
                const staleDash = dashSources.some(panel => !P.isAlive(panel));
                if (crosshair !== dashRoot || childCount !== dashChildCount || staleDash || now >= nextDashSearchMs) {
                    dashSources = crosshair.FindChildrenWithClassTraverse("citadel_ability_dash") || [];
                    dashRoot = crosshair;
                    dashChildCount = childCount;
                    nextDashSearchMs = now + 1000;
                }
                let found = "";
                const checkPanel = (panel) => {
                    if (!P.isAlive(panel)) return true;
                    for (let i = 0; i < heroAliases.length; i++) {
                        const alias = heroAliases[i];
                        if (!panel.BHasClass("hero_" + alias) && !panel.BHasClass(alias)) continue;
                        const hero = "hero_" + alias;
                        if (found && found !== hero) { found = ""; return false; }
                        found = hero;
                    }
                    return true;
                };
                if (!checkPanel(crosshair)) return "";
                for (let i = 0; i < dashSources.length; i++) {
                    if (!checkPanel(dashSources[i])) return "";
                }
                return found;
            } catch (_) { return ""; }
        }

        function readHeroFromPregame(root) {
            const hud = currentHud(root);
            if (!hud) return "";
            try {
                if (!hud.BHasClass("GameStatePreGame") && !hud.BHasClass("GameStatePreGameWait") &&
                    !hud.BHasClass("connectedToHeroTesting")) return "";
                const abilities = abilitiesSource.resolve(pregameSource.resolve(hud));
                if (!P.isAlive(abilities) || !abilities.BHasClass("ShowingHero")) return "";
                let found = "";
                for (let i = 0; i < heroAliases.length; i++) {
                    const alias = heroAliases[i];
                    if (!abilities.BHasClass("hero_" + alias)) continue;
                    const hero = "hero_" + alias;
                    if (found && found !== hero) return "";
                    found = hero;
                }
                return found;
            } catch (_) { return ""; }
        }

        return { readHeroFromCrosshair, readHeroFromPregame, readHeroFromTopBar, reset };
    }

    let reader = null;
    const shared = () => reader || (reader = createReader());

    QOL.core.heroProbe = {
        createReader,
        readHeroFromCrosshair: root => shared().readHeroFromCrosshair(root),
        readHeroFromPregame: root => shared().readHeroFromPregame(root)
    };
})();
