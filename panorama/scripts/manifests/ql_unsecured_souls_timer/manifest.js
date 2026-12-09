// OWNS: Unsecured-souls conversion range and its overlay (cached gold & topbar panels).
(() => {
    "use strict";
    const P = QOL.core.panel;
    const ECONOMY_SAMPLE_MS = 1000;
    const MISS_BACKOFF_MS = 1000;
    const COMPACT_UNITS = { k: 1000, m: 1000000, b: 1000000000 };
    const MAX_SECURE_MULTIPLIER = 1.75;
    const BASE_SECURE_MULTIPLIERS = { min: 1, max: 1 };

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
        const precision = suffix ? Math.ceil(unit / 10 ** (fraction?.length ?? 0)) : 0;
        return { value, min: Math.max(0, value - precision), max: Math.min(0x7fffffff, value + precision) };
    }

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
        return multipliers && (slowest > 1 || fastest < MAX_SECURE_MULTIPLIER) ? "≈" + duration : duration;
    }

    function secureMultiplier(playerNetWorth, enemyAverage) {
        if (enemyAverage <= 0) return 1;
        const deficit = (enemyAverage - playerNetWorth) / enemyAverage;
        return 1 + (MAX_SECURE_MULTIPLIER - 1) * Math.max(0, Math.min(1, deficit / 0.2));
    }

    function dangerLevel(gold, souls) {
        if (P.isAlive(gold)) {
            for (let level = 4; level > 0; level--) {
                if (gold.BHasClass("death_penalty_gold_danger_level_" + level)) return level;
            }
        }
        return souls >= 1000 ? 3 : souls >= 400 ? 2 : souls > 0 ? 1 : 0;
    }

    function resolvePlayerGoldLabels(player) {
        const hiddenGold = P.findChild(P.findChild(player, "PlayerNameNWContainer"), "HiddenGoldValue");
        const hero = P.findChild(P.findChild(player, "PlayerDetailsContainer"), "HeroContents");
        const nativeGold = P.findChild(P.findChildByClass(hero, "SoulsValueContainer"), "SoulsValue");
        return { player, hiddenGold, nativeGold };
    }

    function readEntryWorth(entry, nativeOnly) {
        if (!nativeOnly && P.isAlive(entry.hiddenGold)) {
            const parsed = parseSouls(entry.hiddenGold.text);
            if (parsed) return parsed;
        }
        return P.isAlive(entry.nativeGold) ? parseSouls(entry.nativeGold.text) : null;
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
            let overlay = null, title = null, stateLabel = null, gameplayCache = null;
            let goldOwner = null, goldLabel = null, topBarCache = null, nextScanMs = 0;
            let economyCache = null; // { teams, firstTeam, secondTeam, firstRoster, secondRoster, c1, c2, e1, e2 }
            let lastAmountText, lastGameSeconds = null;
            let souls = null, status = "--", multipliers = null, nextEconomySample = 0;

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const scale = QOL.settings.readNumber("UNSECURED_SOUL_TIMER_SCALE", cfg.UNSECURED_SOUL_TIMER_SCALE);
                const x = Math.round(Number(cfg.UNSECURED_SOUL_TIMER_X_OFFSET)) || 0;
                const y = Math.round(Number(cfg.UNSECURED_SOUL_TIMER_Y_OFFSET)) || 0;
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.UNSECURED_SOUL_TIMER_OPACITY ?? 1, 1);
                return {
                    enabled: Number(cfg.ENABLE_UNSECURED_SOUL_TIMER) === 1,
                    styles: {
                        marginLeft: (-520 + x) + "px",
                        marginBottom: (110 + y) + "px",
                        ...(opacity !== 1 ? { opacity: opacity.toFixed(2) } : {})
                    },
                    fontSize: Math.max(1, Math.round(16 * scale / 100)) + "px"
                };
            }

            function releaseOverlay() {
                presentation.clear();
                tree.clear();
                overlay = title = stateLabel = gameplayCache = null;
            }

            function release() {
                releaseOverlay();
                goldOwner = goldLabel = topBarCache = economyCache = rootOwner = null;
                nextScanMs = 0;
                lastAmountText = undefined; lastGameSeconds = null;
                souls = multipliers = null; status = "--"; nextEconomySample = 0;
            }

            function ensureOverlay(hudRoot) {
                if (P.isAlive(overlay) && P.isAlive(title) && P.isAlive(stateLabel)) return true;
                releaseOverlay();
                const core = P.findChildByClass(hudRoot, "HudCore");
                gameplayCache = P.findChild(core, "gameplay_hud");
                if (!P.isAlive(gameplayCache)) return false;
                overlay = tree.child(gameplayCache, "Panel", "QOLUnsecuredSoulsOverlay");
                if (!P.isAlive(overlay)) return false;
                const icon = tree.child(overlay, "Panel", "QOLUnsecuredSoulsIcon");
                const text = tree.child(overlay, "Panel", "QOLUnsecuredSoulsTextContainer");
                title = tree.child(text, "Label", "QOLUnsecuredSoulsLabel");
                stateLabel = tree.child(text, "Label", "QOLUnsecuredSoulsState");
                if (!P.isAlive(icon) || !P.isAlive(title) || !P.isAlive(stateLabel)) return false;
                title.text = "Unsecured Souls";
                return true;
            }

            function resolveGoldSource(hudRoot, now) {
                if (P.isAlive(goldOwner) && P.isAlive(goldLabel)) return true;
                if (now < nextScanMs) return false;
                nextScanMs = now + MISS_BACKOFF_MS;
                const core = P.findChildByClass(hudRoot, "HudCore");
                const stats = P.findChild(core, "StatsAndModsContainer");
                goldOwner = P.findChild(P.findChild(stats, "LowerLeft"), "gold_and_ap_container");
                const body = P.findChild(goldOwner, "hudGoldContainer");
                goldLabel = P.findChild(P.findChildByClass(body, "hudDeathGoldContainer"), "hudDeathGoldLabel");
                return P.isAlive(goldOwner) && P.isAlive(goldLabel);
            }

            function scanTeamEntries(roster) {
                if (!P.isAlive(roster)) return [];
                const out = [];
                const n = roster.GetChildCount();
                for (let i = 0; i < n; i++) {
                    const p = roster.GetChild(i);
                    if (P.isAlive(p) && p.paneltype === "CitadelHudTopBarPlayer") out.push(resolvePlayerGoldLabels(p));
                }
                return out;
            }

            function readBaselineFromTeamScore(topBar, team, own, rosterEmpty) {
                if (!P.isAlive(team)) return null;
                const t1 = team.BHasClass("team1"), t2 = team.BHasClass("team2");
                if (t1 === t2) return null;
                const nw = P.findChildByClass(topBar, "TeamNetworth");
                const score = P.findChildByClass(nw, t1 ? "team1" : "team2");
                const lbl = P.findChildByClass(P.findChildByClass(score, "ScoreContainer"), "ScoreLabel");
                const total = parseSouls(lbl?.text);
                if (!total || (total.max === 0 && !rosterEmpty)) return null;
                return total.max <= own.min ? BASE_SECURE_MULTIPLIERS : null;
            }

            function readSecureMultipliers(topBar) {
                if (!economyCache || !P.isAlive(economyCache.teams)) {
                    const teams = P.findChild(topBar, "TeamsContainer");
                    if (!P.isAlive(teams)) return null;
                    const firstTeam = P.findChild(teams, "TeamFriendly");
                    const secondTeam = P.findChild(teams, "TeamEnemy");
                    const firstRoster = P.findChild(P.findChild(firstTeam, "PlayerContents"), "PlayersContainer");
                    const secondRoster = P.findChild(P.findChild(secondTeam, "PlayerContents"), "PlayersContainer");
                    economyCache = { teams, firstTeam, secondTeam, firstRoster, secondRoster, c1: -1, c2: -1, e1: [], e2: [] };
                }
                const ec = economyCache;
                const c1 = P.isAlive(ec.firstRoster) ? ec.firstRoster.GetChildCount() : 0;
                const c2 = P.isAlive(ec.secondRoster) ? ec.secondRoster.GetChildCount() : 0;
                if (c1 !== ec.c1) { ec.e1 = scanTeamEntries(ec.firstRoster); ec.c1 = c1; }
                if (c2 !== ec.c2) { ec.e2 = scanTeamEntries(ec.secondRoster); ec.c2 = c2; }

                const all = ec.e1.concat(ec.e2);
                let local = null, localCount = 0;
                for (let i = 0; i < all.length; i++) {
                    const p = all[i].player;
                    if (!P.isAlive(p)) continue;
                    if (p.BHasClass("LocalPlayer")) { local = all[i]; localCount++; }
                }
                if (localCount !== 1) return null;
                for (let i = 0; i < all.length; i++) {
                    if (all[i] !== local && P.isAlive(all[i].player) && all[i].player.BHasClass("SpectatorTarget")) return null;
                }
                const onFirst = ec.e1.includes(local);
                const opponents = onFirst ? ec.e2 : ec.e1;
                const opposingTeam = onFirst ? ec.secondTeam : ec.firstTeam;
                const emptyLocal = local.player.BHasClass("Empty");
                const own = readEntryWorth(local, emptyLocal);
                if (!own || (emptyLocal && own.min <= 0)) return null;
                if (!opponents.length) return readBaselineFromTeamScore(topBar, opposingTeam, own, true);
                let enemyMin = 0, enemyMax = 0;
                for (let i = 0; i < opponents.length; i++) {
                    const worth = opponents[i].player.BHasClass("Empty") ? null : readEntryWorth(opponents[i], false);
                    if (!worth) return readBaselineFromTeamScore(topBar, opposingTeam, own, false);
                    enemyMin += worth.min;
                    enemyMax += worth.max;
                }
                return {
                    min: secureMultiplier(own.max, Math.floor(enemyMin / opponents.length)),
                    max: secureMultiplier(own.min, Math.floor(enemyMax / opponents.length))
                };
            }

            function syncLoop(wanted) {
                if (wanted) {
                    if (!loop) loop = QOL.core.Scheduler.createPollLoop(update, 0.2, ctx.id);
                } else if (loop) {
                    loop.stop();
                    loop = null;
                }
            }

            function update() {
                if (!running || !model) { syncLoop(false); return; }
                const root = P.findHud($.GetContextPanel());
                if (!P.isAlive(root) || (root.id !== "Hud" && root.paneltype !== "CitadelHud") || !model.enabled) {
                    release(); syncLoop(false); return;
                }
                const preview = QOL.presentation.preview.selected(root, "unsecuredTimer");
                if (QOL.core.hud.isInHideout(root) && !preview) {
                    release(); syncLoop(false); return;
                }
                syncLoop(true);
                if (rootOwner !== root) { release(); rootOwner = root; }
                if (!ensureOverlay(root)) return;

                const now = QOL.utils.PerfNowMs();
                P.setClass(overlay, "qol-hidden", false);
                presentation.apply(overlay, QOL.presentation.visibilityStyles("unsecuredTimer", QOL.presentation.visibilityConfig(ctx), root, model.styles));
                QOL.utils.SetStyleIfChanged(stateLabel, "fontSize", model.fontSize);

                const hasGold = resolveGoldSource(root, now);
                const amountText = hasGold ? goldLabel.text : undefined;
                const amountChanged = amountText !== lastAmountText;
                if (amountChanged) {
                    lastAmountText = amountText;
                    souls = parseSouls(amountText);
                }

                let gameSeconds = null;
                if (souls?.max > 0) {
                    if (!P.isAlive(topBarCache)) topBarCache = P.findChild(P.findChildByClass(root, "HudCore"), "TopBar");
                    if (P.isAlive(topBarCache)) gameSeconds = QOL.core.time.readObservedGameTimeSample(topBarCache);
                }
                const prevMult = multipliers;
                if (gameSeconds === null) {
                    multipliers = null; nextEconomySample = 0;
                } else if (now >= nextEconomySample || gameSeconds < lastGameSeconds) {
                    nextEconomySample = now + ECONOMY_SAMPLE_MS;
                    const cur = readSecureMultipliers(topBarCache);
                    if (cur?.min !== multipliers?.min || cur?.max !== multipliers?.max) multipliers = cur;
                }
                if (amountChanged || gameSeconds !== lastGameSeconds || multipliers !== prevMult) {
                    lastGameSeconds = gameSeconds;
                    status = conversionStatus(souls, gameSeconds, multipliers);
                }

                const danger = hasGold ? dangerLevel(goldOwner, souls?.value ?? 0) : 0;
                for (let level = 1; level <= 4; level++) P.setClass(overlay, "danger_" + level, danger === level);
                P.setClass(overlay, "has_souls", souls?.max > 0);
                P.setClass(overlay, "is_safe", status === "");
                P.setClass(overlay, "is_syncing", status === "--");
                if (stateLabel.text !== status) stateLabel.text = status;
            }

            function refreshSettings() { model = readModel(); update(); }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    running = true;
                    model = readModel();
                    ctx.events.on("engine:game_state_changed", update);
                    update();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    running = false;
                    ctx.events.off("engine:game_state_changed", update);
                    syncLoop(false);
                    release(); model = null; tree.dispose();
                }
            }, update);
        },
        test() {
            const gp = P.findChild(P.findChildByClass(P.findHud($.GetContextPanel()), "HudCore"), "gameplay_hud");
            if (!gp) return null;
            return { passed: true, name: "Unsecured souls anchor panel exists", message: "",
                assertions: [{ passed: true, name: "gameplay_hud panel exists" }] };
        }
    });
})();
