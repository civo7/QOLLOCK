// OWNS: Optional hitsound and killsound playback, selected per sound type.
// DOES NOT OWN: Native hit-marker and Damage Impact timing, or the audio assets
// (sounds/hitsounds, sounds/killsounds and soundevents/).
// Hits: element_gun.css shows .show_hit_marker / .show_crit_hit_marker on an ancestor
// of #hit_markers.
// Kills: hud_damage_impact.xml / .css (the game's own files) build each Damage Impact
// popup as a .damageImpactInstance inside HudCore > damage_impact > #damageImpactInfo.
// A kill is .killed; the game shows ASSIST instead when .assist is also set, so your own
// hero kill is .killed without .assist. Crit, heal and crowd control popups are other
// classes, and trooper and neutral kills never use this panel. Neither source has a
// verified event source, so the enabled sounds share a single poll.
(() => {
    "use strict";
    const P = QOL.core.panel;
    const U = QOL.utils;
    // rate-exempt: short native hit states and delayed assist flags need a 50 ms sample.
    const POLL_SEC = 0.05;
    const REBIND_MS = 500;
    const HIT_REPEAT_MS = 100;
    const KILL_CONFIRM_POLLS = 2;
    const KILL_MIN_GAP_MS = 300;

    function soundEvent(cfg, key, prefix) {
        if (!U.IsCfgEnabled(cfg, "ENABLE_" + key)) return null;
        const type = key + "_TYPE";
        const volume = key + "_VOLUME";
        const index = QOL.settings.readNumber(type, cfg[type]);
        const label = QOL.settings.get(type).options.find(([value]) => value === index)[1];
        return prefix + label.replace(/[^A-Za-z0-9]/g, "") + "_V" + QOL.settings.readNumber(volume, cfg[volume]);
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
            let host = null, info = null;
            let nextBind = 0, nextHit = 0, nextKill = 0;
            const popups = new Map();
            let generation = 0;

            function bind(now) {
                nextBind = now + REBIND_MS;
                const root = P.findHud($.GetContextPanel());
                const core = P.isAlive(root) && (root.id === "Hud" || root.paneltype === "CitadelHud")
                    ? P.findChildByClass(root, "HudCore") : null;
                const marker = hitEvent ? QOL.core.hitState.resolve(core) : null;
                if (host !== marker) {
                    host = marker;
                    nextHit = 0;
                }
                const source = killEvent ? P.findChild(P.findChild(core, "damage_impact"), "damageImpactInfo") : null;
                if (info !== source) {
                    info = source;
                    popups.clear();
                    generation = 0;
                    nextKill = 0;
                }
            }

            function pollKills(now) {
                generation++;
                let confirmed = false;
                for (const popup of info.Children()) {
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
                if (now >= nextBind || (host && !P.isAlive(host)) || (info && !P.isAlive(info))) bind(now);
                if (host) {
                    // The native class stays on across consecutive rapid hits.
                    if (!QOL.core.hitState.read(host)) nextHit = 0;
                    else if (now >= nextHit) {
                        nextHit = now + HIT_REPEAT_MS;
                        $.DispatchEvent("PlaySoundEffect", hitEvent);
                    }
                }
                if (info) pollKills(now);
            }

            function refresh() {
                const cfg = ctx.config.view();
                hitEvent = soundEvent(cfg, "HITSOUND", "QOL.Hitsound.");
                killEvent = soundEvent(cfg, "KILLSOUND", "QOL.Killsound.");
                bind(U.PerfNowMs());
            }

            return {
                onEnable() {
                    refresh();
                    poll();
                    loop = QOL.core.Scheduler.createPollLoop(poll, POLL_SEC, ctx.id);
                },
                onSettingsChanged() { if (loop) refresh(); },
                onDisable() {
                    if (loop) loop.stop();
                    loop = null;
                    host = info = null;
                    hitEvent = killEvent = null;
                    nextHit = nextKill = generation = 0;
                    popups.clear();
                }
            };
        }
    });
})();
