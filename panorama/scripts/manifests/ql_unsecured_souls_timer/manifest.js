// OWNS: Unsecured-souls conversion range and its overlay.
// Source: hud.xml and hud_gold_and_ap_container.xml, confirmed in Panorama Debugger.
// This timer intentionally stays active in hideout and hero testing.
// Overlay parent: native hud.xml HudCore > gameplay_hud.
(() => {
    "use strict";
    const P = QOL.core.panel;
    const OWNER_ORDER_CHECK_MS = 500;
    const ECONOMY_SAMPLE_MS = 500;
    const COMPACT_UNITS = { k: 1000, m: 1000000, b: 1000000000 };
    const MAX_SECURE_MULTIPLIER = 1.75;
    const BASE_SECURE_MULTIPLIERS = { min: 1, max: 1 };
    const inputDisabled = panel => panel.hittest === false && panel.hittestchildren === false;

    function parseSouls(text) {
        const input = String(text || "").replace(/<\/?span\b[^>]*>/gi, "")
            .replace(/&(?:nbsp|thinsp|#160|#8239);|\s/gi, "").toLowerCase();
        const raw = /^\d{1,3}(,\d{3})+$/.test(input) ? input.replace(/,/g, "") : input;
        const match = raw.match(/^(\d+)(?:[.,](\d+))?([kmb])?$/);
        if (!match) return null;
        const [, whole, fraction, suffix] = match;
        if (!suffix && fraction) return null;
        const unit = COMPACT_UNITS[suffix] ?? 1;
        const value = Math.round(Number(fraction ? whole + "." + fraction : whole) * unit);
        if (value > 0x7fffffff) return null;
        // A compact label has lost its low digits. Allow one displayed unit
        // of uncertainty for either rounding or truncation.
        const precision = suffix ? Math.ceil(unit / 10 ** (fraction?.length ?? 0)) : 0;
        return { value, min: Math.max(0, value - precision), max: Math.min(0x7fffffff, value + precision) };
    }

    // Deadlock 6883: citadel_secure_gold_* (GameTracking 2a1c8eab)
    // and the conversion tick in server.dll (RVA 0x870ee0).
    // Each tick floors the transfer and carries the fractional part forward.
    // After subtracting that carry, the balance still used for percentage
    // decay is between remaining and remaining + 1.
    function conversionTicks(remaining, gameSeconds, multiplier, carryAllowance) {
        let ticks = 0;
        while (remaining > 0) {
            const minute = Math.floor((gameSeconds + ticks) / 60);
            const base = 1.2 * (1 + 0.08 * minute);
            remaining -= (base + (remaining + carryAllowance) * 0.00375) * multiplier;
            ticks++;
        }
        return ticks;
    }

    function conversionStatus(souls, gameSeconds, multipliers) {
        if (!souls) return "--";
        if (souls.max === 0) return "";
        if (gameSeconds === null) return "--";
        const fastest = multipliers?.max ?? MAX_SECURE_MULTIPLIER;
        const slowest = multipliers?.min ?? 1;
        const earliest = Math.max(1, conversionTicks(souls.min - 1, gameSeconds + 1, fastest, 1));
        const latest = conversionTicks(souls.max, gameSeconds, slowest, 0);
        if (latest - earliest <= 1) return latest + "s";
        const duration = earliest + "–" + latest + "s";
        // The projection holds the currently observed net-worth bonus constant.
        return multipliers && (slowest > 1 || fastest < MAX_SECURE_MULTIPLIER) ? "≈" + duration : duration;
    }

    function readTeamPlayers(team) {
        const roster = P.findChild(P.findChild(team, "PlayerContents"), "PlayersContainer");
        return roster?.Children().filter(player => P.isAlive(player) && player.paneltype === "CitadelHudTopBarPlayer") ?? null;
    }

    function readNativeNetWorth(player) {
        const details = P.findChild(player, "PlayerDetailsContainer");
        const hero = P.findChild(details, "HeroContents");
        const value = P.findChild(P.findChildByClass(hero, "SoulsValueContainer"), "SoulsValue");
        return parseSouls(value?.text);
    }

    function readPlayerNetWorth(player) {
        // Soul Diff's {s:gold} label is available in the top-bar player override.
        const value = P.findChild(P.findChild(player, "PlayerNameNWContainer"), "HiddenGoldValue");
        return parseSouls(value?.text) ?? readNativeNetWorth(player);
    }

    function secureMultiplier(playerNetWorth, enemyAverage) {
        if (enemyAverage <= 0) return 1;
        const deficit = (enemyAverage - playerNetWorth) / enemyAverage;
        return 1 + (MAX_SECURE_MULTIPLIER - 1) * Math.max(0, Math.min(1, deficit / 0.2));
    }

    function readBaselineFromTeamScore(topBar, team, own, rosterEmpty) {
        if (!team) return null;
        const team1 = team.BHasClass("team1");
        const team2 = team.BHasClass("team2");
        if (team1 === team2) return null;
        const netWorth = P.findChildByClass(topBar, "TeamNetworth");
        const score = P.findChildByClass(netWorth, team1 ? "team1" : "team2");
        const label = P.findChildByClass(P.findChildByClass(score, "ScoreContainer"), "ScoreLabel");
        const total = parseSouls(label?.text);
        if (!total || (total.max === 0 && !rosterEmpty)) return null;
        // Any enemy average is at most the team total. This can establish
        // zero comeback bonus even when individual enemy cards are unreadable.
        return total.max <= own.min ? BASE_SECURE_MULTIPLIERS : null;
    }

    function readSecureMultipliers(topBar) {
        const teams = P.findChild(topBar, "TeamsContainer");
        if (!teams) return null;
        const firstTeam = P.findChild(teams, "TeamFriendly");
        const secondTeam = P.findChild(teams, "TeamEnemy");
        const firstRoster = readTeamPlayers(firstTeam);
        const secondRoster = readTeamPlayers(secondTeam);
        const players = [...(firstRoster ?? []), ...(secondRoster ?? [])];
        const locals = players.filter(player => player.BHasClass("LocalPlayer"));
        if (locals.length !== 1) return null;
        const local = locals[0];
        if (players.some(player => player !== local && player.BHasClass("SpectatorTarget"))) return null;
        const localOnFirstTeam = firstRoster?.includes(local);
        const opponents = localOnFirstTeam ? secondRoster : firstRoster;
        const opposingTeam = localOnFirstTeam ? secondTeam : firstTeam;
        // In the hero-testing Debugger capture, the unique LocalPlayer
        // card is also Empty and has a live native SoulsValue.
        const emptyLocal = local.BHasClass("Empty");
        const own = emptyLocal ? readNativeNetWorth(local) : readPlayerNetWorth(local);
        if (!own || (emptyLocal && own.min <= 0)) return null;
        if (!opponents?.length) return readBaselineFromTeamScore(topBar, opposingTeam, own, opponents?.length === 0);
        let enemyMin = 0, enemyMax = 0;
        for (const player of opponents) {
            const worth = player.BHasClass("Empty") ? null : readPlayerNetWorth(player);
            if (!worth) return readBaselineFromTeamScore(topBar, opposingTeam, own, false);
            enemyMin += worth.min;
            enemyMax += worth.max;
        }
        return {
            min: secureMultiplier(own.max, Math.floor(enemyMin / opponents.length)),
            max: secureMultiplier(own.min, Math.floor(enemyMax / opponents.length))
        };
    }

    function dangerLevel(gold, souls) {
        // The native CitadelHudSoulAPContainer owns these classes.
        if (gold) {
            for (let level = 4; level > 0; level--) {
                if (gold.BHasClass("death_penalty_gold_danger_level_" + level)) return level;
            }
        }
        return souls >= 1000 ? 3 : souls >= 400 ? 2 : souls > 0 ? 1 : 0;
    }

    QOL.core.FeatureRegistry.register({
        id: "ql_unsecured_souls_timer",
        enableKey: "ENABLE_UNSECURED_SOUL_TIMER",
        enabledByDefault: false,
        settings: [
            ...QOL.presentation.stateSettings("ql_unsecured_souls_timer"),
            { key: "ENABLE_UNSECURED_SOUL_TIMER", type: "toggle" },
            { key: "UNSECURED_SOUL_TIMER_OPACITY", type: "slider" },
            { key: "UNSECURED_SOUL_TIMER_X_OFFSET", type: "slider" },
            { key: "UNSECURED_SOUL_TIMER_Y_OFFSET", type: "slider" },
            { key: "UNSECURED_SOUL_TIMER_SCALE", type: "slider" }
        ],
        create(ctx) {
            const tree = P.createOwnedTree();
            const presentation = P.createNativeStyleOwner();
            let running = false, loop = null, rootOwner = null, model = null;
            let overlay = null, overlayParent = null, overlayParts = null, title = null, stateLabel = null, nextOverlayCheck = 0;
            let statsOwner = null, nextStatsCheck = 0;
            let lastAmountText, lastGameSeconds = null;
            let souls = null, status = "--";
            let multipliers = null, nextEconomySample = 0;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const scale = QOL.settings.readNumber("UNSECURED_SOUL_TIMER_SCALE", cfg.UNSECURED_SOUL_TIMER_SCALE);
                const x = Math.round(Number(cfg.UNSECURED_SOUL_TIMER_X_OFFSET)) || 0;
                const y = Math.round(Number(cfg.UNSECURED_SOUL_TIMER_Y_OFFSET)) || 0;
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.UNSECURED_SOUL_TIMER_OPACITY ?? 1, 1);
                return { enabled: Number(cfg.ENABLE_UNSECURED_SOUL_TIMER) === 1,
                    // Saved offsets predate Customize and adjust the centered
                    // margin, whose horizontal movement is half its value.
                    styles: { marginLeft: (-520 + x) + "px", marginBottom: (110 + y) + "px",
                        ...(opacity !== 1 ? { opacity: opacity.toFixed(2) } : {}) },
                    fontSize: Math.max(1, Math.round(16 * scale / 100)) + "px" };
            }

            function releaseOverlay() {
                presentation.clear();
                tree.clear();
                overlay = overlayParent = overlayParts = title = stateLabel = null;
                nextOverlayCheck = 0;
            }

            function release() {
                releaseOverlay();
                statsOwner = rootOwner = null;
                nextStatsCheck = 0;
                lastAmountText = undefined;
                lastGameSeconds = null;
                souls = multipliers = null;
                status = "--";
                nextEconomySample = 0;
            }

            function ensureOverlay(parent, now) {
                if (!P.isAlive(parent)) {
                    releaseOverlay();
                    return false;
                }
                if (overlayParent && overlayParent !== parent) releaseOverlay();
                overlayParent = parent;
                if (overlayParts) {
                    const checkOrder = now >= nextOverlayCheck;
                    if (checkOrder) nextOverlayCheck = now + OWNER_ORDER_CHECK_MS;
                    if (tree.sweep(checkOrder) && overlayParts.every(inputDisabled)) return true;
                    overlayParts = null;
                }
                const previous = overlay;
                overlay = tree.child(parent, "Panel", "QOLUnsecuredSoulsOverlay");
                if (previous && overlay !== previous) presentation.clear();
                if (!P.isAlive(overlay)) return false;
                const icon = tree.child(overlay, "Panel", "QOLUnsecuredSoulsIcon");
                const text = tree.child(overlay, "Panel", "QOLUnsecuredSoulsTextContainer");
                title = tree.child(text, "Label", "QOLUnsecuredSoulsLabel");
                stateLabel = tree.child(text, "Label", "QOLUnsecuredSoulsState");
                if (!P.isAlive(icon) || !P.isAlive(title) || !P.isAlive(stateLabel)) return false;
                overlayParts = [overlay, icon, text, title, stateLabel];
                nextOverlayCheck = now + OWNER_ORDER_CHECK_MS;
                return true;
            }

            function readGoldOwner(core, now) {
                if (now >= nextStatsCheck || !P.isAlive(statsOwner) || statsOwner.GetParent() !== core || statsOwner.id !== "StatsAndModsContainer") {
                    statsOwner = P.findChild(core, "StatsAndModsContainer");
                    nextStatsCheck = now + OWNER_ORDER_CHECK_MS;
                }
                const lowerLeft = P.findChild(statsOwner, "LowerLeft");
                return P.findChild(lowerLeft, "gold_and_ap_container");
            }

            function updateEstimate(core, amountText, now) {
                const amountChanged = amountText !== lastAmountText;
                if (amountChanged) {
                    lastAmountText = amountText;
                    souls = parseSouls(amountText);
                }
                const topBar = souls?.max > 0 ? P.findChild(core, "TopBar") : null;
                const gameSeconds = topBar ? QOL.core.time.readObservedGameTimeSample(topBar) : null;
                const previousMultipliers = multipliers;
                if (gameSeconds === null) {
                    multipliers = null;
                    nextEconomySample = 0;
                } else if (now >= nextEconomySample || gameSeconds < lastGameSeconds) {
                    nextEconomySample = now + ECONOMY_SAMPLE_MS;
                    const current = readSecureMultipliers(topBar);
                    if (current?.min !== multipliers?.min || current?.max !== multipliers?.max) multipliers = current;
                }
                if (amountChanged || gameSeconds !== lastGameSeconds || multipliers !== previousMultipliers) {
                    lastGameSeconds = gameSeconds;
                    status = conversionStatus(souls, gameSeconds, multipliers);
                }
            }

            function update() {
                if (!running) return;
                const root = P.findHud($.GetContextPanel());
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") || !model.enabled) { release(); return; }
                if (rootOwner !== root) { release(); rootOwner = root; }
                const now = QOL.utils.PerfNowMs();
                const core = P.findChildByClass(root, "HudCore");
                if (!ensureOverlay(P.findChild(core, "gameplay_hud"), now)) return;
                if (title.text !== "Unsecured Souls") title.text = "Unsecured Souls";
                P.setClass(overlay, "qol-hidden", false);
                presentation.apply(overlay, QOL.presentation.visibilityStyles("unsecuredTimer", QOL.presentation.visibilityConfig(ctx), root, model.styles));
                QOL.utils.SetStyleIfChanged(stateLabel, "fontSize", model.fontSize);
                const gold = readGoldOwner(core, now);
                const goldBody = P.findChild(gold, "hudGoldContainer");
                const source = P.findChild(P.findChildByClass(goldBody, "hudDeathGoldContainer"), "hudDeathGoldLabel");
                updateEstimate(core, source?.text, now);
                const danger = source ? dangerLevel(gold, souls?.value ?? 0) : 0;
                for (let level = 1; level <= 4; level++) P.setClass(overlay, "danger_" + level, danger === level);
                P.setClass(overlay, "has_souls", souls?.max > 0);
                P.setClass(overlay, "is_safe", status === "");
                P.setClass(overlay, "is_syncing", status === "--");
                if (stateLabel.text !== status) stateLabel.text = status;
            }

            function refreshSettings() {
                model = readModel();
                update();
            }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    running = true;
                    model = readModel();
                    loop = QOL.core.Scheduler.createPollLoop(update, 0.2, ctx.id);
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    running = false;
                    if (loop) { loop.stop(); loop = null; }
                    release();
                    model = null;
                    tree.dispose();
                }
            }, update);
        },
        test() {
            try {
                const root = P.findHud($.GetContextPanel());
                const gp = P.findChild(P.findChildByClass(root, "HudCore"), "gameplay_hud");
                if (!gp) return null;
                return { passed: true, name: "Unsecured souls anchor panel exists", message: "",
                    assertions: [{ passed: true, name: "gameplay_hud panel exists" }] };
            } catch (e) {
                return { passed: false, name: "Unsecured souls panel check", message: e.message || String(e) };
            }
        }
    });
})();
