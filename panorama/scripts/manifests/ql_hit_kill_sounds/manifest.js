// OWNS: Optional hitsound and killsound playback, selected per sound type.
// DOES NOT OWN: Native hit-marker and Damage Impact timing, or audio assets.
// Hits: shared QOL.core.hitState cached chain (gun > gun_data > hit_markers) — zero GetParent() on steady ticks.
// Kills: HudCore > damage_impact > #damageImpactInfo > .damageImpactInstance.killed:not(.assist).
(() => {
    "use strict";
    const Q = QOL;
    const P = Q.core.panel;
    const U = Q.utils;
    // rate-exempt: short native hit states and delayed assist flags need a 50 ms sample.
    const POLL_SEC = 0.05;
    const MISS_BACKOFF_MS = 500;
    const HIT_REPEAT_MS = 100;
    const KILL_CONFIRM_POLLS = 2;
    const KILL_MIN_GAP_MS = 300;

    function soundEvent(cfg, key, prefix) {
        if (!U.IsCfgEnabled(cfg, "ENABLE_" + key)) return null;
        const type = key + "_TYPE";
        const volume = key + "_VOLUME";
        const index = QOL.settings.readNumber(type, cfg[type]);
        const field = QOL.settings.get(type);
        const picked = field && Array.isArray(field.options)
            ? field.options.find(([value]) => value === index)
            : null;
        if (!picked) return null;
        return prefix + String(picked[1]).replace(/[^A-Za-z0-9]/g, "") + "_V" + QOL.settings.readNumber(volume, cfg[volume]);
    }

    function resolveDamageImpactInfo(hud) {
        const core = P.isAlive(hud) && (hud.id === "Hud" || hud.paneltype === "CitadelHud")
            ? P.findChildByClass(hud, "HudCore") : null;
        return P.findChild(P.findChild(core, "damage_impact"), "damageImpactInfo");
    }

    QOL.core.FeatureRegistry.register({
        id: "ql_hit_kill_sounds",
        enableKeys: ["ENABLE_HITSOUND", "ENABLE_KILLSOUND"],
        enabledByDefault: false,
        settings: [
            { key: "ENABLE_HITSOUND", type: "toggle" },
            { key: "HITSOUND_TYPE", type: "dropdown", options: QOL.settings.get("HITSOUND_TYPE").options.map(([value]) => value) },
            { key: "HITSOUND_VOLUME", type: "slider" },
            { key: "ENABLE_KILLSOUND", type: "toggle" },
            { key: "KILLSOUND_TYPE", type: "dropdown", options: QOL.settings.get("KILLSOUND_TYPE").options.map(([value]) => value) },
            { key: "KILLSOUND_VOLUME", type: "slider" }
        ],
        create(ctx) {
            let loop = null;
            let hitEvent = null, killEvent = null;
            let hud = null, hitChain = null, info = null;
            let nextHitResolve = 0, nextKillResolve = 0, nextHit = 0, nextKill = 0;
            const popups = new Map();
            let generation = 0;

            function clearHit() {
                hitChain = null;
                nextHit = 0;
                nextHitResolve = 0;
            }

            function clearKill() {
                info = null;
                popups.clear();
                generation = 0;
                nextKill = 0;
                nextKillResolve = 0;
            }

            function ensureSources(now, force = false) {
                const currentHud = P.findHud($.GetContextPanel());
                if (currentHud !== hud) {
                    hud = currentHud;
                    clearHit();
                    clearKill();
                }
                if (!P.isAlive(hud)) return;

                if (!hitEvent) {
                    if (hitChain) clearHit();
                } else if (force || (!QOL.core.hitState.isChainAlive(hitChain) && now >= nextHitResolve)) {
                    const nextChain = QOL.core.hitState.resolveChain(hud, force);
                    if (!nextChain || nextChain.host !== hitChain?.host) {
                        hitChain = nextChain;
                        nextHit = 0;
                    }
                    nextHitResolve = hitChain ? Infinity : now + MISS_BACKOFF_MS;
                }

                if (!killEvent) {
                    if (info) clearKill();
                } else if (force || (!P.isAlive(info) && now >= nextKillResolve)) {
                    const nextInfo = resolveDamageImpactInfo(hud);
                    if (nextInfo !== info) {
                        clearKill();
                        info = nextInfo;
                    }
                    nextKillResolve = P.isAlive(info) ? Infinity : now + MISS_BACKOFF_MS;
                }
            }

            function pollKills(now) {
                const count = info.GetChildCount ? info.GetChildCount() : 0;
                if (count === 0) {
                    if (popups.size) popups.clear();
                    if (generation === 0) generation = 1;
                    return;
                }
                generation++;
                let confirmed = false;
                for (let i = 0; i < count; i++) {
                    const popup = info.GetChild(i);
                    if (!P.isAlive(popup) || !popup.BHasClass("damageImpactInstance")) continue;
                    const killed = popup.BHasClass("killed") && !popup.BHasClass("assist");
                    if (!killed) continue;
                    let state = popups.get(popup);
                    if (!state) {
                        // Ignore existing kills when adopting a new native owner.
                        state = { polls: generation === 1 ? KILL_CONFIRM_POLLS : 0 };
                        popups.set(popup, state);
                    }
                    state.seen = generation;
                    if (state.polls < KILL_CONFIRM_POLLS && ++state.polls === KILL_CONFIRM_POLLS) confirmed = true;
                }
                for (const [popup, state] of popups) {
                    if (state.seen !== generation) popups.delete(popup);
                }
                if (confirmed && now >= nextKill) {
                    nextKill = now + KILL_MIN_GAP_MS;
                    $.DispatchEvent("PlaySoundEffect", killEvent);
                }
            }

            function poll() {
                const now = U.PerfNowMs();
                ensureSources(now, false);
                if (hitEvent && hitChain) {
                    // The native class stays on across consecutive rapid hits.
                    if (!QOL.core.hitState.readChain(hitChain)) nextHit = 0;
                    else if (now >= nextHit) {
                        nextHit = now + HIT_REPEAT_MS;
                        $.DispatchEvent("PlaySoundEffect", hitEvent);
                    }
                }
                if (killEvent && P.isAlive(info)) pollKills(now);
            }

            function refresh(force = true) {
                const cfg = ctx.config.view();
                hitEvent = soundEvent(cfg, "HITSOUND", "QOL.Hitsound.");
                killEvent = soundEvent(cfg, "KILLSOUND", "QOL.Killsound.");
                ensureSources(U.PerfNowMs(), force);
            }

            function onGameStateChanged() {
                if (!loop) return;
                clearHit();
                clearKill();
                ensureSources(U.PerfNowMs(), true);
            }

            return {
                onEnable() {
                    ctx.events.on("engine:game_state_changed", onGameStateChanged);
                    refresh(true);
                    poll();
                    loop = Q.core.Scheduler.createPollLoop(poll, POLL_SEC, ctx.id);
                },
                onSettingsChanged() { if (loop) refresh(false); },
                onDisable() {
                    ctx.events.off("engine:game_state_changed", onGameStateChanged);
                    if (loop) loop.stop();
                    loop = null;
                    hud = null;
                    hitEvent = killEvent = null;
                    clearHit();
                    clearKill();
                }
            };
        },
        test() {
            const hud = P.findHud($.GetContextPanel());
            const chain = QOL.core.hitState.resolveChain(hud, true);
            const info = resolveDamageImpactInfo(hud);
            return {
                passed: Boolean(chain?.host || info),
                name: "Hit/kill sound native sources exist",
                message: (chain?.host || info) ? "" : "Neither hit_markers nor damageImpactInfo found in HUD tree",
                assertions: [
                    { passed: Boolean(chain?.host), name: "hit_markers found" },
                    { passed: Boolean(info), name: "damageImpactInfo found" }
                ]
            };
        }
    });
})();
