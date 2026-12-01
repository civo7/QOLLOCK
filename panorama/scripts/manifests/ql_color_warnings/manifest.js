// OWNS: Self and top-bar health warning colors, pulse phases and native source binding.
// DOES NOT OWN: Native health values, healthbar geometry or shared runtime state.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel, U = Q.utils;
    const channels = {
        self: { enabled: "ENABLE_COLORED_HEALTHBAR", warnings: ["ENABLE_COLOR_WARNING_25", "ENABLE_COLOR_WARNING_65", "ENABLE_COLOR_WARNING_75"],
            base: U.COLORED_HEALTHBAR_COLOR_WHITE, mid: U.COLORED_HEALTHBAR_COLOR_ORANGE,
            pulse: U.COLORED_HEALTHBAR_COLOR_RED, dark: U.COLORED_HEALTHBAR_COLOR_DARK_RED },
        enemy: { enabled: "ENABLE_ENEMY_COLORED_HEALTHBAR", warnings: ["ENABLE_TOPBAR_ENEMY_HP_WARNING_25", "ENABLE_TOPBAR_ENEMY_HP_WARNING_65", "ENABLE_TOPBAR_ENEMY_HP_WARNING_75"],
            base: [255, 86, 86], mid: [255, 123, 0], pulse: [225, 97, 97], dark: [85, 28, 28] },
        ally: { enabled: "ENABLE_ALLY_COLORED_HEALTHBAR", warnings: ["ENABLE_TOPBAR_ALLY_HP_WARNING_25", "ENABLE_TOPBAR_ALLY_HP_WARNING_65", "ENABLE_TOPBAR_ALLY_HP_WARNING_75"],
            base: U.COLORED_HEALTHBAR_COLOR_WHITE, mid: U.COLORED_HEALTHBAR_COLOR_ORANGE,
            pulse: U.COLORED_HEALTHBAR_COLOR_RED, dark: U.COLORED_HEALTHBAR_COLOR_DARK_RED }
    };
    for (const channel of Object.values(channels)) {
        channel.base = U.ToRgbString(channel.base);
        channel.mid = U.ToRgbString(channel.mid);
    }
    const yellow = U.ToRgbString(U.COLORED_HEALTHBAR_COLOR_YELLOW);
    const thresholds = [U.COLORED_HEALTHBAR_LOW_HP_THRESHOLD, U.COLORED_HEALTHBAR_MID_HP_THRESHOLD, U.COLORED_HEALTHBAR_HIGH_HP_THRESHOLD];
    const readModel = cfg => Object.fromEntries(Object.entries(channels).map(([name, channel]) => {
        const warnings = channel.warnings.map(key => U.IsCfgEnabled(cfg, key));
        return [name, { enabled: U.IsCfgEnabled(cfg, channel.enabled) || warnings.some(Boolean), warnings }];
    }));
    const createPulse = () => {
        let value = 0, direction = 1;
        return {
            advance() {
                value = Math.max(0, Math.min(1, value + direction * U.COLORED_HEALTHBAR_PULSE_STEP));
                if (value === 1) direction = -1;
                else if (value === 0) direction = 1;
            },
            reset() { value = 0; direction = 1; },
            color(channel, model, percent) {
                if (model.warnings[0] && percent <= thresholds[0]) return U.ToRgbString(U.BlendRgb(channel.pulse, channel.dark, value));
                if (model.warnings[1] && percent <= thresholds[1]) return channel.mid;
                if (model.warnings[2] && percent <= thresholds[2]) return yellow;
                return channel.base;
            }
        };
    };
    const createPresentation = () => {
        const owner = P.createNativeStyleOwner();
        return {
            render(desired) {
                owner.retain(desired.keys());
                for (const [panel, styles] of desired) owner.apply(panel, styles);
            },
            release() { owner.clear(); }
        };
    };
    const OWNER_ORDER_CHECK_MS = 500;
    const bindChild = id => {
        let panel = null, nextOrderCheck = 0;
        return (owner, now, force) => {
            if (!owner) { panel = null; return null; }
            if (force || now >= nextOrderCheck || !P.isAlive(panel) || panel.GetParent() !== owner || panel.id !== id) {
                panel = P.findChild(owner, id);
                nextOrderCheck = now + OWNER_ORDER_CHECK_MS;
            }
            return panel;
        };
    };
    const createSelfWarnings = () => {
        const pulse = createPulse(), presentation = createPresentation();
        const gameplay = bindChild("gameplay_hud"), health = bindChild("health_and_abilities_container");
        let container = null;
        const release = () => {
            presentation.release();
            pulse.reset();
            container = null;
            gameplay(null); health(null);
        };
        const readSources = (core, now, force) => {
            const current = health(gameplay(core, now, force), now, force);
            if (current !== container) {
                presentation.release();
                pulse.reset();
                container = current;
            }
            if (!P.isAlive(container)) return null;
            // Shipped canvas and captured native layout have the same local
            // owners; the native number group is inside HealthBarContent.
            const canvas = P.findChild(container, "QOLHealthbarGeometry") || container;
            const content = P.findChild(canvas, "HealthBarContent");
            const regen = P.findChild(canvas, "HealthRegenAndTotal") || P.findChild(content, "HealthRegenAndTotal");
            const group = P.findChildByClass(regen, "healthContainer");
            const currentHealth = P.findChildByClass(group, "currentHealthLabel");
            const totalHealth = P.findChildByClass(group, "totalHealthLabel");
            const bars = P.findChild(content, "hud_health_bars");
            const border = P.findChildByClass(P.findChildByClass(bars, "health_bar_line"), "health_bar_border");
            const bar = P.findChild(border, "health_bar");
            return { currentHealth, totalHealth, bar, fill: P.findChild(bar, "health_bar_Left") };
        };
        const readPercent = sources => {
            const current = parseInt(P.readTextDeep(sources.currentHealth, 0).replace(/[^0-9]/g, ""), 10);
            const total = parseInt(P.readTextDeep(sources.totalHealth, 0).replace(/[^0-9]/g, ""), 10);
            if (Number.isFinite(current) && Number.isFinite(total) && total > 0) return current / total * 100;
            const progress = P.isAlive(sources.fill) ? sources.bar : null;
            const value = Number(progress?.value), max = Number(progress?.max);
            return Number.isFinite(value) && Number.isFinite(max) && max > 0 ? value / max * 100 : NaN;
        };
        return {
            update(core, model, now, force) {
                if (!model.enabled) { release(); return; }
                const sources = readSources(core, now, force);
                const percent = sources ? readPercent(sources) : NaN;
                if (!Number.isFinite(percent)) { presentation.release(); return; }
                if (model.warnings[0] && percent <= thresholds[0]) pulse.advance();
                const color = pulse.color(channels.self, model, Math.max(0, Math.min(100, percent)));
                const desired = new Map();
                // Tint render leaves, not wrappers whose scaled/rotated children
                // extend beyond their layout bounds. Group washes flatten them.
                // Native .healthMid switches background-color to green (#00994D),
                // which zeroes red/orange washColor multiplication unless held neutral.
                if (P.isAlive(sources.fill)) desired.set(sources.fill, { washColor: color, backgroundColor: "#FFEFD7" });
                if (P.isAlive(sources.currentHealth)) desired.set(sources.currentHealth, { color });
                presentation.render(desired);
            },
            release
        };
    };
    // Native top-bar player XML and the November 27 Debugger show a full-size
    // masked panel. The native clip removes the missing health from the top.
    // Panorama C++ often leaves panel.style.clip empty and exposes it only on the style attribute.
    const healthClip = /^rect\(\s*(\d+(?:\.\d+)?)%\s*,\s*100(?:\.0+)?%\s*,\s*100(?:\.0+)?%\s*,\s*0(?:\.0+)?%?\s*\)$/i;
    const readClipText = fill => {
        let clip = "";
        try { clip = String(fill.style.clip || ""); } catch (_) {}
        if (!clip) {
            const attribute = U.SafeGetAttribute(fill, "style", "");
            clip = /clip\s*:\s*([^;]+)/i.exec(attribute)?.[1] || "";
        }
        return clip.replace(/;+$/, "").trim();
    };
    const readTopbarPercent = entry => {
        const clip = readClipText(entry.fill);
        if (entry.clip !== clip) {
            const match = healthClip.exec(clip);
            entry.clip = clip;
            entry.percent = match && Number(match[1]) <= 100 ? 100 - Number(match[1]) : NaN;
        }
        return entry.percent;
    };
    const teamIds = ["TeamFriendly", "TeamEnemy"];
    const rosterOf = team => P.findChild(P.findChild(team, "PlayerContents"), "PlayersContainer");
    const resolveFill = slot => {
        const details = P.findChild(slot, "PlayerDetailsContainer");
        const hero = P.findChild(details, "HeroContents");
        const inner = P.findChildByClass(hero, "HeroInnerContent");
        return P.findChild(P.findChild(P.findChild(inner, "HealthBar"), "HealthBar_Contents"), "HealthBar_Fill");
    };
    const rosterFills = roster => {
        const entries = [];
        for (const slot of roster.Children()) {
            if (!P.isAlive(slot) || slot.paneltype !== "CitadelHudTopBarPlayer") continue;
            const fill = resolveFill(slot);
            if (fill) entries.push({ slot, fill, clip: undefined, percent: NaN });
        }
        return entries;
    };
    // Check the short owner chain while sampling. Rediscover first-child
    // ordering and late slots periodically even when all cached handles live.
    const isBound = ({ slot, fill }, roster) => {
        if (!P.isAlive(slot) || slot.GetParent() !== roster || !P.isAlive(fill) || fill.id !== "HealthBar_Fill") return false;
        const contents = fill.GetParent();
        const bar = contents?.GetParent();
        const inner = bar?.GetParent();
        const hero = inner?.GetParent();
        const details = hero?.GetParent();
        return contents?.id === "HealthBar_Contents" && bar?.id === "HealthBar" && inner?.BHasClass("HeroInnerContent") &&
            hero?.id === "HeroContents" && details?.id === "PlayerDetailsContainer" && details.GetParent() === slot;
    };
    const createTopbarWarnings = () => {
        const presentation = createPresentation();
        const top = bindChild("TopBar"), teamContainer = bindChild("TeamsContainer");
        const pulses = { enemy: createPulse(), ally: createPulse() };
        const rosters = new Map();
        const release = () => {
            presentation.release();
            pulses.enemy.reset();
            pulses.ally.reset();
            rosters.clear();
            top(null); teamContainer(null);
        };
        return {
            update(core, model, now, force) {
                if (!model.enemy.enabled && !model.ally.enabled) { release(); return; }
                const teams = teamContainer(top(core, now, force), now, force);
                const values = { enemy: [], ally: [] };
                for (const id of teamIds) {
                    const team = P.findChild(teams, id);
                    const enemy = team && team.BHasClass("enemy"), ally = team && team.BHasClass("friend");
                    const name = enemy ? "enemy" : "ally";
                    if (enemy === ally || !model[name].enabled) { rosters.delete(id); continue; }
                    const roster = rosterOf(team);
                    if (!roster) { rosters.delete(id); continue; }
                    let binding = rosters.get(id);
                    if (force || binding?.roster !== roster || now >= binding.nextScan ||
                        !binding.entries.every(entry => isBound(entry, roster))) {
                        const entries = rosterFills(roster);
                        binding = { roster, entries, nextScan: now + (entries.length ? 1200 : 2000) };
                        rosters.set(id, binding);
                    }
                    for (const entry of binding.entries) {
                        const percent = readTopbarPercent(entry);
                        if (Number.isFinite(percent)) values[name].push({ panel: entry.fill, percent });
                    }
                }
                const desired = new Map();
                for (const name of ["enemy", "ally"]) {
                    const channelModel = model[name], pulse = pulses[name];
                    if (channelModel.enabled) {
                        if (channelModel.warnings[0] && values[name].some(value => value.percent <= thresholds[0])) pulse.advance();
                        for (const value of values[name]) desired.set(value.panel, { backgroundColor: pulse.color(channels[name], channelModel, value.percent) });
                    } else pulse.reset();
                }
                presentation.render(desired);
            },
            release
        };
    };

    Q.core.FeatureRegistry.register({
        id: "ql_color_warnings",
        enableKeys: Object.values(channels).flatMap(channel => [channel.enabled, ...channel.warnings]),
        enabledByDefault: false,
        settings: Object.values(channels).flatMap(channel => [channel.enabled, ...channel.warnings]).map(key => ({ key, type: "toggle" })),
        create(ctx) {
            const self = createSelfWarnings(), topbar = createTopbarWarnings();
            let model = null, loop = null;
            const update = force => {
                const hud = P.findHud($.GetContextPanel());
                if (!model || !P.isAlive(hud)) { self.release(); topbar.release(); return; }
                const core = P.findChildByClass(hud, "HudCore");
                const now = U.PerfNowMs();
                self.update(core, model.self, now, force);
                topbar.update(core, model, now, force);
            };
            const refresh = () => { model = readModel(ctx.config.view()); update(true); };
            return {
                onEnable() {
                    refresh();
                    // rate-exempt: warning pulses retain their native 0.16s update cadence.
                    loop = Q.core.Scheduler.createPollLoop(() => update(false), 0.16, ctx.id);
                },
                onSettingsChanged: refresh,
                onDisable() {
                    if (loop) loop.stop();
                    loop = null;
                    self.release();
                    topbar.release();
                    model = null;
                }
            };
        },
        test() {
            const core = P.findChildByClass(P.findHud($.GetContextPanel()), "HudCore");
            const teams = P.findChild(P.findChild(core, "TopBar"), "TeamsContainer");
            for (const id of teamIds) {
                const roster = rosterOf(P.findChild(teams, id));
                if (roster && rosterFills(roster).some(entry => Number.isFinite(readTopbarPercent(entry)))) {
                    return { passed: true, name: "Top-bar health clip found", message: "",
                        assertions: [{ passed: true, name: "Native roster fill has a readable health clip" }] };
                }
            }
            return null;
        }
    });
})();
