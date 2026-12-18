// OWNS: Self and top-bar health warning colors with cached panel handles.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel, U = Q.utils;
    const MISS_BACKOFF_MS = 1000;
    const PULSE_POLL_SECONDS = 0.2;
    const IDLE_POLL_SECONDS = 0.3;
    const channels = {
        self: {
            enabled: "ENABLE_COLORED_HEALTHBAR",
            warnings: ["ENABLE_COLOR_WARNING_25", "ENABLE_COLOR_WARNING_65", "ENABLE_COLOR_WARNING_75"],
            base: U.ToRgbString(U.COLORED_HEALTHBAR_COLOR_WHITE),
            mid: U.ToRgbString(U.COLORED_HEALTHBAR_COLOR_ORANGE),
            pulse: U.COLORED_HEALTHBAR_COLOR_RED,
            dark: U.COLORED_HEALTHBAR_COLOR_DARK_RED
        },
        enemy: {
            enabled: "ENABLE_ENEMY_COLORED_HEALTHBAR",
            warnings: ["ENABLE_TOPBAR_ENEMY_HP_WARNING_25", "ENABLE_TOPBAR_ENEMY_HP_WARNING_65", "ENABLE_TOPBAR_ENEMY_HP_WARNING_75"],
            base: U.ToRgbString([255, 86, 86]),
            mid: U.ToRgbString([255, 123, 0]),
            pulse: [225, 97, 97],
            dark: [85, 28, 28]
        },
        ally: {
            enabled: "ENABLE_ALLY_COLORED_HEALTHBAR",
            warnings: ["ENABLE_TOPBAR_ALLY_HP_WARNING_25", "ENABLE_TOPBAR_ALLY_HP_WARNING_65", "ENABLE_TOPBAR_ALLY_HP_WARNING_75"],
            base: U.ToRgbString(U.COLORED_HEALTHBAR_COLOR_WHITE),
            mid: U.ToRgbString(U.COLORED_HEALTHBAR_COLOR_ORANGE),
            pulse: U.COLORED_HEALTHBAR_COLOR_RED,
            dark: U.COLORED_HEALTHBAR_COLOR_DARK_RED
        }
    };
    const yellow = U.ToRgbString(U.COLORED_HEALTHBAR_COLOR_YELLOW);
    const thresholds = [U.COLORED_HEALTHBAR_LOW_HP_THRESHOLD, U.COLORED_HEALTHBAR_MID_HP_THRESHOLD, U.COLORED_HEALTHBAR_HIGH_HP_THRESHOLD];
    const healthClipRe = /^rect\(\s*(\d+(?:\.\d+)?)%\s*,\s*100(?:\.0+)?%\s*,\s*100(?:\.0+)?%\s*,\s*0(?:\.0+)?%?\s*\)$/i;

    function readModel(cfg) {
        const out = {};
        for (const [name, ch] of Object.entries(channels)) {
            const warnings = ch.warnings.map(k => U.IsCfgEnabled(cfg, k));
            out[name] = { enabled: U.IsCfgEnabled(cfg, ch.enabled) || warnings.some(Boolean), warnings };
        }
        return out;
    }

    function createPulse() {
        let value = 0, dir = 1;
        return {
            advance() {
                value = Math.max(0, Math.min(1, value + dir * U.COLORED_HEALTHBAR_PULSE_STEP));
                if (value === 1) dir = -1;
                else if (value === 0) dir = 1;
            },
            reset() { value = 0; dir = 1; },
            color(ch, m, pct) {
                if (m.warnings[0] && pct <= thresholds[0]) return U.ToRgbString(U.BlendRgb(ch.pulse, ch.dark, value));
                if (m.warnings[1] && pct <= thresholds[1]) return ch.mid;
                if (m.warnings[2] && pct <= thresholds[2]) return yellow;
                return ch.base;
            }
        };
    }

    function readTopbarPercent(entry, now = 0, force = false) {
        const fill = entry.fill;
        let raw = "";
        try { raw = String(fill.style.clip || ""); } catch (_) {}
        if (raw) {
            entry.hasStyleClip = true;
            if (entry.rawClip === raw) return entry.percent;
            entry.rawClip = raw;
        } else {
            if (!entry.hasStyleClip) {
                if (!force && entry.rawAttr === "" && now && now < (entry.nextEmptyAttrCheckMs || 0)) {
                    return entry.percent;
                }
                const attr = U.SafeGetAttribute(fill, "style", "");
                if (attr === "" && now) entry.nextEmptyAttrCheckMs = now + 1000;
                if (entry.rawAttr === attr) return entry.percent;
                entry.rawAttr = attr;
                raw = /clip\s*:\s*([^;]+)/i.exec(attr)?.[1] || "";
            } else {
                if (entry.rawClip === "") return entry.percent;
                entry.rawClip = "";
            }
        }
        const clip = raw.replace(/;+$/, "").trim();
        if (entry.clip !== clip) {
            const m = healthClipRe.exec(clip);
            entry.clip = clip;
            entry.percent = m && Number(m[1]) <= 100 ? 100 - Number(m[1]) : NaN;
        }
        return entry.percent;
    }

    const createTopbarFillResolver = () => Q.panelCache.createIdResolver("HealthBar_Fill", {
        ownerPath: ["HeroContents", { className: "HeroInnerContent" }, "HealthBar", "HealthBar_Contents"],
        validateOwnerPath: true, refreshMs: 5000
    });

    function createSelfWarnings() {
        const pulse = createPulse();
        const owner = P.createNativeStyleOwner();
        let src = null, nextScanMs = 0;

        function release() {
            owner.clear();
            pulse.reset();
            src = null; nextScanMs = 0;
        }

        function resolve(hudRoot, now, force) {
            if (!force && src && P.isAlive(src.container) && (P.isAlive(src.fill) || P.isAlive(src.currentHealth))) {
                return src;
            }
            if (!force && now < nextScanMs) return null;
            nextScanMs = now + MISS_BACKOFF_MS;
            const core = P.findChildByClass(hudRoot, "HudCore");
            const container = P.findChild(P.findChild(core, "gameplay_hud"), "health_and_abilities_container");
            if (!P.isAlive(container)) {
                if (src) release();
                return null;
            }
            if (src && src.container !== container) { owner.clear(); pulse.reset(); }
            const canvas = P.findChild(container, "QOLHealthbarGeometry") || container;
            const content = P.findChild(canvas, "HealthBarContent");
            const regen = P.findChild(canvas, "HealthRegenAndTotal") || P.findChild(content, "HealthRegenAndTotal");
            const group = P.findChildByClass(regen, "healthContainer");
            const currentHealth = P.findChildByClass(group, "currentHealthLabel");
            const totalHealth = P.findChildByClass(group, "totalHealthLabel");
            const bars = P.findChild(content, "hud_health_bars");
            const border = P.findChildByClass(P.findChildByClass(bars, "health_bar_line"), "health_bar_border");
            const bar = P.findChild(border, "health_bar");
            const fill = P.findChild(bar, "health_bar_Left");
            src = { container, currentHealth, totalHealth, bar, fill, lastCurRaw: undefined, lastTotRaw: undefined, lastPct: NaN, lastColor: null };
            return src;
        }

        function readPercent(s) {
            const curText = s.currentHealth?.text, totText = s.totalHealth?.text;
            const curRaw = typeof curText === "string" ? curText : P.readTextDeep(s.currentHealth, 0);
            const totRaw = typeof totText === "string" ? totText : P.readTextDeep(s.totalHealth, 0);
            if (curRaw !== s.lastCurRaw || totRaw !== s.lastTotRaw) {
                s.lastCurRaw = curRaw;
                s.lastTotRaw = totRaw;
                const cur = parseInt(curRaw.replace(/[^0-9]/g, ""), 10);
                const tot = parseInt(totRaw.replace(/[^0-9]/g, ""), 10);
                s.lastPct = Number.isFinite(cur) && Number.isFinite(tot) && tot > 0 ? cur / tot * 100 : NaN;
            }
            if (Number.isFinite(s.lastPct)) return s.lastPct;
            const progress = P.isAlive(s.fill) ? s.bar : null;
            const val = Number(progress?.value), max = Number(progress?.max);
            return Number.isFinite(val) && Number.isFinite(max) && max > 0 ? val / max * 100 : NaN;
        }

        return {
            update(hudRoot, m, now, force) {
                if (!m.enabled) { release(); return false; }
                const s = resolve(hudRoot, now, force);
                const pct = s ? readPercent(s) : NaN;
                if (!Number.isFinite(pct)) {
                    if (s) s.lastColor = null;
                    owner.clear();
                    return false;
                }
                const pulsing = !!(m.warnings[0] && pct <= thresholds[0]);
                if (pulsing) pulse.advance();
                const color = pulse.color(channels.self, m, Math.max(0, Math.min(100, pct)));
                if (!force && s.lastColor === color) return pulsing;
                s.lastColor = color;
                const keep = [];
                if (P.isAlive(s.fill)) {
                    keep.push(s.fill);
                    owner.apply(s.fill, { washColor: color, backgroundColor: "#FFEFD7" });
                }
                if (P.isAlive(s.currentHealth)) {
                    keep.push(s.currentHealth);
                    owner.apply(s.currentHealth, { color });
                }
                owner.retain(keep);
                return pulsing;
            },
            release
        };
    }

    function createTopbarWarnings() {
        const owner = P.createNativeStyleOwner();
        const pulses = { enemy: createPulse(), ally: createPulse() };
        const values = { enemy: [], ally: [] };
        let source = null;
        let fills = new Map();
        let lastKeepCount = -1;

        function release() {
            owner.clear();
            pulses.enemy.reset();
            pulses.ally.reset();
            fills.clear();
            source = null;
            lastKeepCount = -1;
        }

        return {
            update(hudRoot, m, force, refreshRoster, now) {
                if (!m.enemy.enabled && !m.ally.enabled) { release(); return false; }
                const next = Q.core.hud.getTopBarRosters(hudRoot, refreshRoster);
                const recheck = next !== source || force;
                const current = recheck ? new Map() : fills;
                values.enemy.length = values.ally.length = 0;
                let membershipChanged = recheck;
                for (const { team, players } of next.teams) {
                    if (!P.isAlive(team)) continue;
                    const enemy = team.BHasClass("enemy");
                    const ally = team.BHasClass("friend");
                    const name = enemy ? "enemy" : "ally";
                    if (enemy === ally || !m[name].enabled) continue;
                    for (const row of players) {
                        if (!row.details) continue;
                        let entry = fills.get(row);
                        const needsFillCheck = recheck || !entry || !entry.fill || !P.isAlive(entry.fill) || now >= entry.nextFillCheckMs;
                        if (needsFillCheck) {
                            if (!entry) entry = { resolver: createTopbarFillResolver(), lastColor: null, nextFillCheckMs: 0 };
                            const fill = entry.resolver.resolve(row.details, force && !!entry.fill);
                            entry.nextFillCheckMs = now + (fill ? 5000 : 1000);
                            if (entry.fill !== fill) {
                                entry.fill = fill;
                                entry.clip = undefined;
                                entry.rawClip = undefined;
                                entry.rawAttr = undefined;
                                entry.nextEmptyAttrCheckMs = 0;
                                entry.hasStyleClip = false;
                                entry.lastColor = null;
                                membershipChanged = true;
                            }
                            current.set(row, entry);
                        }
                        if (!entry.fill) continue;
                        const pct = readTopbarPercent(entry, now, force);
                        if (Number.isFinite(pct)) values[name].push(entry);
                    }
                }
                source = next;
                fills = current;
                let anyPulsing = false;
                const keep = membershipChanged ? [] : null;
                let validCount = 0;
                for (const name of ["enemy", "ally"]) {
                    const cm = m[name], p = pulses[name];
                    if (cm.enabled) {
                        const pulsing = !!(cm.warnings[0] && values[name].some(v => v.percent <= thresholds[0]));
                        if (pulsing) { p.advance(); anyPulsing = true; }
                        for (let i = 0; i < values[name].length; i++) {
                            const v = values[name][i];
                            validCount++;
                            if (keep) keep.push(v.fill);
                            const color = p.color(channels[name], cm, v.percent);
                            if (membershipChanged || v.lastColor !== color) {
                                v.lastColor = color;
                                owner.apply(v.fill, { backgroundColor: color });
                            }
                        }
                    } else {
                        p.reset();
                    }
                }
                if (membershipChanged || validCount !== lastKeepCount) {
                    const retainList = keep || [...values.enemy, ...values.ally].map(v => v.fill);
                    owner.retain(retainList);
                    lastKeepCount = validCount;
                }
                return anyPulsing;
            },
            release
        };
    }

    Q.core.FeatureRegistry.register({
        id: "ql_color_warnings",
        enableKeys: Object.values(channels).flatMap(ch => [ch.enabled, ...ch.warnings]),
        enabledByDefault: false,
        settings: Object.values(channels).flatMap(ch => [ch.enabled, ...ch.warnings]).map(key => ({ key, type: "toggle" })),
        create(ctx) {
            const self = createSelfWarnings(), topbar = createTopbarWarnings();
            let model = null, loop = null, root = null, currentRate = IDLE_POLL_SECONDS;

            function syncLoop(wanted, pulsing = false) {
                const desiredRate = pulsing ? PULSE_POLL_SECONDS : IDLE_POLL_SECONDS;
                if (wanted) {
                    if (!loop) {
                        currentRate = desiredRate;
                        loop = Q.core.Scheduler.createPollLoop(() => update(false), currentRate, ctx.id);
                    } else if (currentRate !== desiredRate) {
                        currentRate = desiredRate;
                        loop.reschedule(currentRate);
                    }
                } else if (loop) {
                    loop.stop();
                    loop = null;
                    currentRate = IDLE_POLL_SECONDS;
                }
            }

            function update(force, refreshRoster = false) {
                const hud = P.findHud($.GetContextPanel());
                if (hud !== root) { self.release(); topbar.release(); root = hud; }
                if (!model || !P.isAlive(hud) || QOL.core.hud.isInHideout(hud)) {
                    self.release(); topbar.release(); syncLoop(false); return;
                }
                const now = U.PerfNowMs();
                const selfPulsing = self.update(hud, model.self, now, force);
                const topbarPulsing = topbar.update(hud, model, force, refreshRoster, now);
                syncLoop(true, selfPulsing || topbarPulsing);
            }

            function onStateChanged() { update(true); }
            function refresh() { model = readModel(ctx.config.view()); update(true, true); }

            return {
                onEnable() {
                    ctx.events.on("engine:game_state_changed", onStateChanged);
                    refresh();
                },
                onSettingsChanged: refresh,
                onDisable() {
                    ctx.events.off("engine:game_state_changed", onStateChanged);
                    syncLoop(false);
                    self.release(); topbar.release();
                    model = root = null;
                }
            };
        },
        test() {
            const source = Q.core.hud.getTopBarRosters(P.findHud(), true);
            const fillResolver = createTopbarFillResolver();
            for (const { players } of source.teams) {
                for (const { details } of players) {
                    const fill = fillResolver.resolve(details, true);
                    if (P.isAlive(fill) && Number.isFinite(readTopbarPercent({ fill }))) {
                        return { passed: true, name: "Top-bar health clip found", message: "",
                            assertions: [{ passed: true, name: "Native roster fill has a readable health clip" }] };
                    }
                }
            }
            return null;
        }
    });
})();
