// OWNS: Unsecured-souls conversion range and its overlay (cached gold & topbar panels).
(() => {
    "use strict";
    const P = QOL.core.panel;
    const ECONOMY_SAMPLE_MS = 1000;
    const SOURCE_REFRESH_MS = 1000;
    const BINDING_REFRESH_MS = 5000;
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

    function currentChild(owner, id, cached) {
        if (!owner) return null;
        if (P.isAlive(cached) && cached.id === id && cached.GetParent() === owner) return cached;
        return P.findChild(owner, id);
    }

    function syncRoster(teams, side) {
        side.team = currentChild(teams, side.id, side.team);
        side.contents = currentChild(side.team, "PlayerContents", side.contents);
        const roster = currentChild(side.contents, "PlayersContainer", side.roster);
        if (side.roster !== roster) {
            side.roster = roster;
            side.players.length = 0;
        }
        // A fixed roster size doesn't guarantee the same players or the same team.
        const count = P.isAlive(roster) ? roster.GetChildCount() : 0;
        let slot = 0;
        for (let i = 0; i < count; i++) {
            const player = roster.GetChild(i);
            if (!P.isAlive(player) || player.paneltype !== "CitadelHudTopBarPlayer") continue;
            if (side.players[slot]?.player !== player) side.players[slot] = { player };
            slot++;
        }
        side.players.length = slot;
    }

    function readPlayerWorth(row, nativeOnly) {
        if (!nativeOnly) {
            row.names = currentChild(row.player, "PlayerNameNWContainer", row.names);
            row.hidden = currentChild(row.names, "HiddenGoldValue", row.hidden);
            const worth = P.isAlive(row.hidden) ? parseSouls(row.hidden.text) : null;
            if (worth) return worth;
        }
        row.details = currentChild(row.player, "PlayerDetailsContainer", row.details);
        row.hero = currentChild(row.details, "HeroContents", row.hero);
        if (!row.hero || !P.hasClassToken(row.container, "SoulsValueContainer") || row.container.GetParent() !== row.hero) {
            row.container = P.findChildByClass(row.hero, "SoulsValueContainer");
        }
        row.native = currentChild(row.container, "SoulsValue", row.native);
        return P.isAlive(row.native) ? parseSouls(row.native.text) : null;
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
            let scoreLabel = null, nextScoreCheck = 0;
            let economy = null;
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
                overlay = title = stateLabel = null;
                lastFontSize = null;
                lastRenderedStatus = undefined;
                lastDanger = -1;
                lastVisOverlay = null;
                lastVisModel = null;
                lastVisHidden = null;
                nextVisCheckMs = 0;
            }

            let lastFontSize = null, lastRenderedStatus = undefined, lastDanger = -1;
            let lastVisOverlay = null, lastVisModel = null, lastVisHidden = null, nextVisCheckMs = 0, cachedVisHidden = false;

            function release() {
                releaseOverlay();
                coreCache = gameplayCache = goldOwner = goldDeathContainer = goldLabel = rootOwner = null;
                topBarCache = scoreLabel = economy = null;
                nextScanMs = nextScoreCheck = 0;
                lastAmountText = undefined; lastGameSeconds = null;
                souls = multipliers = null; status = "--"; nextEconomySample = 0;
            }
            let coreCache = null, goldDeathContainer = null;

            function ensureOverlay() {
                if (!P.isAlive(gameplayCache)) return false;
                if (P.isAlive(overlay) && P.isAlive(title) && P.isAlive(stateLabel)) return true;
                releaseOverlay();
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

            function refreshSources(hudRoot, now) {
                const detached = (goldLabel && goldDeathContainer && goldLabel.GetParent() !== goldDeathContainer) ||
                    (gameplayCache && (!P.isAlive(coreCache) || gameplayCache.GetParent() !== coreCache || coreCache.GetParent() !== hudRoot));
                if (!detached && now < nextScanMs) return;
                const core = P.findChildByClass(hudRoot, "HudCore");
                coreCache = core;
                const gameplay = P.findChild(core, "gameplay_hud");
                if (gameplayCache !== gameplay || !tree.sweep()) releaseOverlay();
                gameplayCache = gameplay;
                const stats = P.findChild(core, "StatsAndModsContainer");
                goldOwner = P.findChild(P.findChild(stats, "LowerLeft"), "gold_and_ap_container");
                const body = P.findChild(goldOwner, "hudGoldContainer");
                goldDeathContainer = P.findChildByClass(body, "hudDeathGoldContainer");
                goldLabel = P.findChild(goldDeathContainer, "hudDeathGoldLabel");
                const top = P.findChild(core, "TopBar");
                if (top !== topBarCache) {
                    topBarCache = top;
                    scoreLabel = economy = null;
                    nextScoreCheck = nextEconomySample = 0;
                }
                const allBound = P.isAlive(gameplayCache) && P.isAlive(goldOwner) && P.isAlive(goldLabel) && P.isAlive(topBarCache);
                nextScanMs = now + (allBound ? 2000 : SOURCE_REFRESH_MS);
            }

            function resolveScoreLabel(top, side, now) {
                if (now < nextScoreCheck && P.hasClassToken(scoreLabel, "ScoreLabel")) {
                    const container = scoreLabel.GetParent();
                    const score = container?.GetParent();
                    const networth = score?.GetParent();
                    if (P.hasClassToken(container, "ScoreContainer") && P.hasClassToken(score, side) &&
                        P.hasClassToken(networth, "TeamNetworth") && networth.GetParent() === top) return scoreLabel;
                }
                const nw = P.findChildByClass(top, "TeamNetworth");
                const score = P.findChildByClass(nw, side);
                scoreLabel = P.findChildByClass(P.findChildByClass(score, "ScoreContainer"), "ScoreLabel");
                nextScoreCheck = now + BINDING_REFRESH_MS;
                return scoreLabel;
            }

            function readBaselineFromTeamScore(topBar, opponents, own, now) {
                const team = opponents.team;
                if (!P.isAlive(team)) return null;
                const t1 = team.BHasClass("team1"), t2 = team.BHasClass("team2");
                if (t1 === t2) return null;
                const label = resolveScoreLabel(topBar, t1 ? "team1" : "team2", now);
                const total = parseSouls(label?.text);
                if (!total || (total.max === 0 && opponents.players.length)) return null;
                return total.max <= own.min ? BASE_SECURE_MULTIPLIERS : null;
            }

            function readSecureMultipliers(topBar, now) {
                // Recheck first-sibling priority separately from live text and roster membership.
                if (!economy || now >= economy.refreshAt) {
                    economy = {
                        refreshAt: now + BINDING_REFRESH_MS,
                        sides: [{ id: "TeamFriendly", players: [] }, { id: "TeamEnemy", players: [] }]
                    };
                }
                economy.teams = currentChild(topBar, "TeamsContainer", economy.teams);
                const { sides } = economy;
                for (const side of sides) syncRoster(economy.teams, side);
                let local = null, opponents = null;
                for (const side of sides) {
                    for (const row of side.players) {
                        if (row.player.BHasClass("LocalPlayer")) {
                            if (local) return null;
                            local = row;
                            opponents = side === sides[0] ? sides[1] : sides[0];
                        } else if (row.player.BHasClass("SpectatorTarget")) return null;
                    }
                }
                if (!local) return null;
                const emptyLocal = local.player.BHasClass("Empty");
                const own = readPlayerWorth(local, emptyLocal);
                if (!own || (emptyLocal && own.min <= 0)) return null;
                const count = opponents.players.length;
                if (!count) return readBaselineFromTeamScore(topBar, opponents, own, now);
                let enemyMin = 0, enemyMax = 0;
                for (const row of opponents.players) {
                    const worth = row.player.BHasClass("Empty") ? null : readPlayerWorth(row, false);
                    if (!worth) return readBaselineFromTeamScore(topBar, opponents, own, now);
                    enemyMin += worth.min;
                    enemyMax += worth.max;
                }
                return {
                    min: secureMultiplier(own.max, Math.floor(enemyMin / count)),
                    max: secureMultiplier(own.min, Math.floor(enemyMax / count))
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
                const now = QOL.utils.PerfNowMs();
                refreshSources(root, now);
                if (!ensureOverlay()) return;

                P.setClass(overlay, "qol-hidden", false);
                if (now >= nextVisCheckMs || lastVisOverlay !== overlay || lastVisModel !== model) {
                    cachedVisHidden = QOL.presentation.shouldHide("unsecuredTimer", QOL.presentation.visibilityConfig(ctx), root);
                    nextVisCheckMs = now + 500;
                }
                if (lastVisOverlay !== overlay || lastVisModel !== model || lastVisHidden !== cachedVisHidden) {
                    presentation.apply(overlay, cachedVisHidden ? { ...model.styles, opacity: "0.00" } : model.styles);
                    lastVisOverlay = overlay;
                    lastVisModel = model;
                    lastVisHidden = cachedVisHidden;
                }
                if (lastFontSize !== model.fontSize) {
                    stateLabel.style.fontSize = model.fontSize;
                    lastFontSize = model.fontSize;
                }

                const hasGold = P.isAlive(goldOwner) && P.isAlive(goldLabel);
                const amountText = hasGold ? goldLabel.text : undefined;
                const amountChanged = amountText !== lastAmountText;
                if (amountChanged) {
                    lastAmountText = amountText;
                    souls = parseSouls(amountText);
                }

                const gameSeconds = souls?.max > 0 && P.isAlive(topBarCache) ?
                    QOL.core.time.readObservedGameTimeSample(topBarCache) : null;
                const prevMult = multipliers;
                if (gameSeconds === null) {
                    multipliers = null; nextEconomySample = 0;
                } else if (now >= nextEconomySample || gameSeconds < lastGameSeconds) {
                    nextEconomySample = now + ECONOMY_SAMPLE_MS;
                    const cur = readSecureMultipliers(topBarCache, now);
                    if (cur?.min !== multipliers?.min || cur?.max !== multipliers?.max) multipliers = cur;
                }
                if (amountChanged || gameSeconds !== lastGameSeconds || multipliers !== prevMult) {
                    lastGameSeconds = gameSeconds;
                    status = conversionStatus(souls, gameSeconds, multipliers);
                }

                const danger = !hasGold ? 0 : (!amountChanged && souls?.max === 0 && lastDanger === 0 ? 0 : dangerLevel(goldOwner, souls?.value ?? 0));
                if (danger !== lastDanger) {
                    for (let level = 1; level <= 4; level++) P.setClass(overlay, "danger_" + level, danger === level);
                    lastDanger = danger;
                }
                if (lastRenderedStatus !== status || amountChanged) {
                    P.setClass(overlay, "has_souls", souls?.max > 0);
                    P.setClass(overlay, "is_safe", status === "");
                    P.setClass(overlay, "is_syncing", status === "--");
                    if (lastRenderedStatus !== status) {
                        stateLabel.text = status;
                        lastRenderedStatus = status;
                    }
                }
            }

            function refreshSettings() { model = readModel(); nextVisCheckMs = 0; update(); }
            function onVisibilityEvent() { nextVisCheckMs = 0; update(); }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    running = true;
                    model = readModel();
                    ctx.events.on("engine:game_state_changed", onVisibilityEvent);
                    update();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    running = false;
                    ctx.events.off("engine:game_state_changed", onVisibilityEvent);
                    syncLoop(false);
                    release(); model = null; tree.dispose();
                }
            }, onVisibilityEvent);
        },
        test() {
            const gp = P.findChild(P.findChildByClass(P.findHud($.GetContextPanel()), "HudCore"), "gameplay_hud");
            if (!gp) return null;
            return { passed: true, name: "Unsecured souls anchor panel exists", message: "",
                assertions: [{ passed: true, name: "gameplay_hud panel exists" }] };
        }
    });
})();
