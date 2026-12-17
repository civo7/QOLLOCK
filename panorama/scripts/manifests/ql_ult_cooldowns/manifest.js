// OWNS: QOL ultimate cooldown labels and ult_cooldowns_active presentation (cached roster).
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
            let active = false, enabled = false, loop = null;
            let root = null, topBar = null, source = null;
            const entries = new Map();

            function clearShown(panel) {
                if (!P.isAlive(panel)) return;
                try { if (panel.text !== "") panel.text = ""; } catch (_) {}
            }

            function releasePlayer(player, entry) {
                P.setClass(player, CLASS_NAME, false);
                clearShown(entry.shown);
                entries.delete(player);
            }

            function release() {
                for (const [player, entry] of entries) releasePlayer(player, entry);
                P.setClass(topBar, CLASS_NAME, false);
                topBar = source = null;
            }

            function bindPlayer(row) {
                P.setClass(row.player, CLASS_NAME, true);
                const options = { retryMs: 2000, refreshMs: 5000, validateOwnerPath: true };
                return {
                    row,
                    statusRow: QOL.panelCache.createIdResolver("StatusRow", {
                        ...options, retryMs: 1000, ownerPath: []
                    }),
                    input: QOL.panelCache.createIdResolver("UltimateCooldownTextHidden", {
                        ...options, ownerPath: ["UltimateStatus", "UltimateStatusBG"]
                    }),
                    output: QOL.panelCache.createIdResolver("UltimateCooldownTextShown", {
                        ...options, ownerPath: []
                    })
                };
            }

            function update(force = false, refreshRoster = false) {
                if (!active || !enabled) return;
                const currentRoot = P.findHud($.GetContextPanel());
                if (currentRoot !== root) { release(); root = currentRoot; }
                if (!P.isAlive(root) || QOL.core.hud.isInHideout(root)) {
                    release();
                    return;
                }
                const next = QOL.core.hud.getTopBarRosters(root, refreshRoster);
                const nextTop = next.teamsPanel ? next.topBar : null;
                if (nextTop !== topBar) {
                    release();
                    topBar = nextTop;
                    P.setClass(topBar, CLASS_NAME, true);
                }
                const recheck = next !== source || force;
                source = next;
                for (const { players } of source.teams) {
                    for (const row of players) {
                        const { player, details } = row;
                        let entry = entries.get(player);
                        if (entry?.row !== row) {
                            if (entry) releasePlayer(player, entry);
                            entry = bindPlayer(row);
                            entries.set(player, entry);
                        }
                        entry.source = source;
                        if (recheck || entry.status === undefined || (entry.status && !P.isAlive(entry.status))) {
                            entry.status = entry.statusRow.resolve(details, force && !!entry.status);
                        }
                        // Events refresh hits, never bypass a pending label retry.
                        const shown = entry.output.resolve(entry.status, force && !!entry.shown);
                        if (entry.shown !== shown) {
                            clearShown(entry.shown);
                            entry.lastShownText = undefined;
                        }
                        entry.shown = shown;
                        entry.hidden = entry.input.resolve(entry.status, force && !!entry.hidden);
                    }
                }
                // Retire old targets before writing; a living label can switch rows.
                for (const [player, entry] of entries) {
                    if (entry.source !== source) releasePlayer(player, entry);
                }
                for (const entry of entries.values()) {
                    const { shown, hidden } = entry;
                    if (!shown) continue;
                    const text = String(hidden?.text ?? "").trim();
                    const content = text === "0" ? "" : text;
                    if (entry.lastShownText !== content) {
                        shown.text = content;
                        entry.lastShownText = content;
                    }
                }
            }

            function onStateChanged() { update(true); }

            function refreshSettings() {
                enabled = Number(ctx.config.view().ENABLE_ULT_COOLDOWNS) === 1;
                QOL.core.hud.refreshRootClasses($.GetContextPanel());
                if (!enabled) release();
                else update(true, true);
            }

            return {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:game_state_changed", onStateChanged);
                    refreshSettings();
                    loop = QOL.core.time.subscribeGameSecond(() => update(), 1);
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", onStateChanged);
                    if (loop) { loop(); loop = null; }
                    release(); root = null;
                }
            };
        },
        test() {
            const top = QOL.core.hud.getTopBarRosters(QOL.core.panel.findHud(), true).topBar;
            if (!top) return null;
            return { passed: true, name: "Ult cooldown top bar check", message: "", assertions: [{ passed: true, name: "TopBar exists" }] };
        }
    });
})();
