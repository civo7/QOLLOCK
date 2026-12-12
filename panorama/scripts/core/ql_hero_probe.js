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

    function readHeroFromTopBar(root) {
        const hud = currentHud(root);
        if (!hud) return "";

        let target = null, local = null, localCount = 0;
        for (const { players } of QOL.core.hud.getLiveTopBarRosters(hud).teams) {
            for (const row of players) {
                if (row.player.BHasClass("SpectatorTarget")) {
                    if (target) return "";
                    target = row;
                } else if (!target && row.player.BHasClass("LocalPlayer")) {
                    local = row;
                    localCount++;
                }
            }
        }

        const selected = target || (localCount === 1 ? local : null);
        if (!selected || selected.player.BHasClass("Empty")) return "";
        const details = selected.details || P.findChild(selected.player, "PlayerDetailsContainer");
        const hero = P.findChild(details, "HeroContents");
        const area = P.findChild(hero, "HeroImageArea");
        const icon = P.findChildByClass(area, "HeroIconContainer");
        const badge = P.findChild(icon, "HeroBadge");
        return P.isAlive(badge) ? heroesById.get(Number(badge.heroid)) || "" : "";
    }

    function createReader() {
        const cache = QOL.panelCache;
        const crosshairSource = cache.createIdResolver("crosshair", {
            validateOwnerPath: true, refreshMs: 5000,
            ownerPath: [{ className: "HudCore" }, "gameplay_hud", "gameplay_hud_alive"]
        });
        const pregameSource = cache.createIdResolver("Pregame", {
            validateOwnerPath: true, refreshMs: 5000,
            ownerPath: [{ className: "HudTakeovers" }]
        });
        const abilitiesSource = cache.createIdResolver("HeroAbilities", {
            validateOwnerPath: true, refreshMs: 5000,
            ownerPath: ["PregameSimple", { className: "HeroDetails" }, { className: "HeroInfo" }]
        });

        let dashCache = null;
        const dashChildren = [];

        function reset() {
            crosshairSource.reset();
            pregameSource.reset();
            abilitiesSource.reset();
            dashCache = null;
            dashChildren.length = 0;
        }

        function nestedDashes(crosshair, nativeDash) {
            const now = Date.now();
            const same = dashCache && dashCache.crosshair === crosshair && dashCache.nativeDash === nativeDash;
            if (same && now < dashCache.refreshAt && dashCache.nested.every(panel =>
                P.isWithin(panel, crosshair) && panel.BHasClass("citadel_ability_dash"))) {
                return dashCache.nested;
            }

            const matches = crosshair.FindChildrenWithClassTraverse("citadel_ability_dash") || [];
            const nested = matches.filter(panel => P.isAlive(panel) && panel.GetParent() !== crosshair);
            // Back off only after two misses on the same captured charge layout.
            const settled = same && nativeDash && !dashCache.nested.length && !nested.length;
            dashCache = { crosshair, nativeDash, nested, refreshAt: now + (settled ? 5000 : 1000) };
            return nested;
        }

        function readHeroFromCrosshair(root) {
            const crosshair = crosshairSource.resolve(currentHud(root));
            if (!P.isAlive(crosshair)) {
                dashCache = null;
                dashChildren.length = 0;
                return "";
            }
            try {
                let found = "";
                const checkPanel = panel => {
                    for (const alias of heroAliases) {
                        const hero = "hero_" + alias;
                        if (!panel.BHasClass(hero) && !panel.BHasClass(alias)) continue;
                        if (found && found !== hero) return false;
                        found = hero;
                    }
                    return true;
                };
                if (!checkPanel(crosshair)) return "";
                const count = crosshair.GetChildCount();
                if (count !== dashChildren.length) {
                    dashChildren.length = count;
                    dashCache = null;
                }
                let nativeDash = null;
                for (let i = 0; i < count; i++) {
                    const child = crosshair.GetChild(i);
                    if (child !== dashChildren[i]) {
                        dashChildren[i] = child;
                        dashCache = null;
                    }
                    if (!P.isAlive(child)) continue;
                    if (child.id === "dash" && child.paneltype === "Citadel_AbilityHUDElement_Dash" &&
                        child.BHasClass("ability_element_charges")) nativeDash = child;
                    if (child.BHasClass("citadel_ability_dash") && !checkPanel(child)) return "";
                }
                for (const dash of nestedDashes(crosshair, nativeDash)) {
                    if (!checkPanel(dash)) return "";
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
