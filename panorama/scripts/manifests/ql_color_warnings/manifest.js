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
    const createSelfWarnings = () => {
        const pulse = createPulse(), presentation = createPresentation();
        let container = null;
        const release = () => {
            presentation.release();
            pulse.reset();
            container = null;
        };
        const readSources = root => {
            const core = P.findChildByClass(P.findHud(root), "HudCore");
            const current = P.findChild(P.findChild(core, "gameplay_hud"), "health_and_abilities_container");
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
            return { currentHealth, totalHealth, bars, bar, fill: P.findChild(bar, "health_bar_Left") };
        };
        const readPercent = sources => {
            const current = parseInt(P.readTextDeep(sources.currentHealth, 0).replace(/[^0-9]/g, ""), 10);
            const total = parseInt(P.readTextDeep(sources.totalHealth, 0).replace(/[^0-9]/g, ""), 10);
            if (Number.isFinite(current) && Number.isFinite(total) && total > 0) return current / total * 100;
            const progress = P.isAlive(sources.fill) ? sources.fill.GetParent() : null;
            const value = Number(progress?.value), max = Number(progress?.max);
            return Number.isFinite(value) && Number.isFinite(max) && max > 0 ? value / max * 100 : NaN;
        };
        return {
            update(root, model) {
                if (!model.enabled) { release(); return; }
                const sources = readSources(root);
                const percent = sources ? readPercent(sources) : NaN;
                if (!Number.isFinite(percent)) { presentation.release(); return; }
                if (model.warnings[0] && percent <= thresholds[0]) pulse.advance();
                const color = pulse.color(channels.self, model, Math.max(0, Math.min(100, percent)));
                const desired = new Map();
                // Tint render leaves, not wrappers whose scaled/rotated children
                // extend beyond their layout bounds. Group washes flatten them.
                if (P.isAlive(sources.fill)) desired.set(sources.fill, { washColor: color });
                if (P.isAlive(sources.currentHealth)) desired.set(sources.currentHealth, { color });
                presentation.render(desired);
            },
            release
        };
    };
    const belongsTo = (panel, root) => {
        for (let depth = 0; depth < 64 && P.isAlive(panel); depth++) {
            if (panel === root) return true;
            panel = panel.GetParent();
        }
        return false;
    };
    const createTopbarWarnings = () => {
        const topbarResolver = Q.panelCache.createIdResolver("TopBar", { ownerPath: [{ className: "HudCore" }] });
        const presentation = createPresentation();
        const pulses = { enemy: createPulse(), ally: createPulse() };
        let rootOwner = null, entries = [], nextScanMs = 0;
        const release = () => {
            presentation.release();
            for (const pulse of Object.values(pulses)) pulse.reset();
            rootOwner = null;
            entries = [];
            nextScanMs = 0;
            topbarResolver.reset();
        };
        const isCurrent = (entry, root) => P.isAlive(entry.parent) && entry.parent.id === "HeroHealth" &&
            P.isAlive(entry.owner) && entry.owner.id === "HealthBar" && P.findChild(entry.parent, "HeroHealth_Left") === entry.fill &&
            entry.fill.BHasClass("ProgressBarLeft") && entry.parent.GetParent() === entry.owner && belongsTo(entry.owner, root);
        const discover = (root, now, force) => {
            const scope = topbarResolver.resolve(P.findHud(root));
            if (rootOwner !== scope) { release(); rootOwner = scope; }
            if (!P.isAlive(scope)) return;
            if (!force && now < nextScanMs && entries.every(entry => isCurrent(entry, scope))) return;
            entries = [];
            for (const fill of U.FindPanelsByClass(scope, "ProgressBarLeft")) {
                if (!P.isAlive(fill) || fill.id !== "HeroHealth_Left") continue;
                const parent = fill.GetParent(), owner = P.isAlive(parent) ? parent.GetParent() : null;
                if (!P.isAlive(parent) || parent.id !== "HeroHealth" || !P.isAlive(owner) || owner.id !== "HealthBar") continue;
                const entry = { fill, parent, owner };
                if (isCurrent(entry, scope)) entries.push(entry);
            }
            nextScanMs = now + (entries.length ? 1200 : 2000);
        };
        const readPercent = entry => {
            const value = Number(entry.parent.value), max = Number(entry.parent.max);
            if (Number.isFinite(value) && Number.isFinite(max) && max > 0) return Math.max(0, Math.min(100, value / max * 100));
            const height = Number(entry.parent.actuallayoutheight), filled = Number(entry.fill.actuallayoutheight);
            return Number.isFinite(height) && Number.isFinite(filled) && height > 0 ? Math.max(0, Math.min(100, filled / height * 100)) : NaN;
        };
        return {
            update(root, model, now, force) {
                if (!model.enemy.enabled && !model.ally.enabled) { release(); return; }
                discover(root, now, force);
                const values = { enemy: [], ally: [] };
                for (const entry of entries) {
                    const enemy = U.HasClassInHierarchy(entry.fill, "enemy"), ally = U.HasClassInHierarchy(entry.fill, "friend");
                    if (enemy === ally) continue;
                    const name = enemy ? "enemy" : "ally", percent = readPercent(entry);
                    if (Number.isFinite(percent)) values[name].push({ panel: entry.fill, percent });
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
                const root = $.GetContextPanel();
                if (!model || !P.isAlive(root)) { self.release(); topbar.release(); return; }
                self.update(root, model.self);
                topbar.update(root, model, U.PerfNowMs(), force);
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
            const bars = U.FindPanelsByClass(P.findChild(core, "TopBar"), "ProgressBarLeft");
            if (!bars.length) return null;
            return { passed: true, name: "Color warning progress bars found", message: "Found " + bars.length + " ProgressBarLeft panels",
                assertions: [{ passed: true, name: "ProgressBarLeft traversal succeeded (" + bars.length + " found)" }] };
        }
    });
})();
