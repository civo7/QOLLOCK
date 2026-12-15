// OWNS: Automatic party lane selection and its retry policy.
// DOES NOT OWN: Native dropdowns, options or shared runtime state.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel;
    const optionId = "lanepreference_1";
    const intervals = { apply: 650, hidden: 2630, selected: 4870 };

    Q.core.FeatureRegistry.register({
        id: "ql_lane_with_party",
        enableKey: "ENABLE_LANE_WITH_PARTY",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_LANE_WITH_PARTY", type: "toggle" }],
        create(ctx) {
            const selectorResolver = Q.panelCache.createIdResolver("LanePreferenceSelector", { retryMs: intervals.hidden });
            let selector = null, model = null, nextApplyMs = 0, loop = null;

            const readModel = () => ({ enabled: Q.utils.IsCfgEnabled(ctx.config.view(), "ENABLE_LANE_WITH_PARTY") });
            const isSelected = panel => {
                if (!P.isAlive(panel) || typeof panel.GetSelected !== "function") return false;
                const selected = panel.GetSelected();
                return P.readId(selected) === optionId || P.readTextDeep(selected, 24).toLowerCase().includes("with party");
            };
            const select = (panel, id) => {
                if (typeof panel.SetSelected === "function") panel.SetSelected(id);
            };
            const applySelection = () => {
                select(selector, optionId);
                P.activate(selector);
                // Dropdown contents can move into a native popup. The selector
                // still owns the selected option through its own API.
                const selected = selector.GetSelected?.();
                const option = P.readId(selected) === optionId ? selected : P.findChild(selector, optionId);
                if (!P.isAlive(option)) return false;
                const id = P.readId(option) || optionId;
                select(selector, id);
                P.activate(option);
                select(selector, id);
                return true;
            };
            const release = () => {
                selector = null;
                nextApplyMs = 0;
                selectorResolver.reset();
            };
            const syncLoop = wanted => {
                if (wanted) {
                    if (!loop) loop = Q.core.Scheduler.createPollLoop(update, 0.5, ctx.id);
                } else if (loop) {
                    loop.stop();
                    loop = null;
                }
            };
            const update = () => {
                if (!model?.enabled) { release(); syncLoop(false); return; }
                const root = $.GetContextPanel();
                // Party lane preference popup only exists in hideout/lobby — 0 Hz during matches.
                if (!Q.core.hud.isInHideout(root)) { release(); syncLoop(false); return; }
                syncLoop(true);
                const popups = P.findChild(root, "PopupManager");
                let current = selectorResolver.resolve(popups);
                if (current && !P.isWithin(current, popups)) current = selectorResolver.resolve(popups, true);
                if (selector !== current) {
                    selector = current;
                    nextApplyMs = 0;
                }
                const now = Q.utils.PerfNowMs();
                if (now < nextApplyMs) return;
                if (!P.isAlive(selector) || !P.isVisible(selector)) {
                    nextApplyMs = now + intervals.hidden;
                    return;
                }
                if (isSelected(selector)) {
                    nextApplyMs = now + intervals.selected;
                    return;
                }
                const hasOption = applySelection();
                nextApplyMs = now + (isSelected(selector) ? intervals.selected : hasOption ? intervals.apply : intervals.hidden);
            };
            return {
                onEnable() {
                    model = readModel();
                    ctx.events.on("engine:game_state_changed", update);
                    update();
                },
                onSettingsChanged() {
                    model = readModel();
                    nextApplyMs = 0;
                    update();
                },
                onDisable() {
                    ctx.events.off("engine:game_state_changed", update);
                    syncLoop(false);
                    release();
                    model = null;
                }
            };
        },
        test() {
            const selector = P.findTraverse(P.findChild($.GetContextPanel(), "PopupManager"), "LanePreferenceSelector");
            if (!selector) return null;
            return { passed: true, name: "Lane preference selector exists", message: "",
                assertions: [{ passed: true, name: "LanePreferenceSelector exists" }] };
        }
    });
})();
