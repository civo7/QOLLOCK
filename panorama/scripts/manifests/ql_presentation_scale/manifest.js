// OWNS: Overall ui-scale, opacity and offset controls for presentation elements (0 Hz event-driven).
(() => {
    "use strict";
    const Q = QOL;
    const P = Q.core.panel;
    const scaled = new Set(["souls", "items", "stamina", "playerStats", "statsList", "speed", "abilityPoints", "damageReport", "quickbuy", "shopQuickbuy"]);
    const opacityOwners = ["abilityPoints", "stamina", "playerStats", "statsList", "compass", "speed", "keyboard", "shopQuickbuy"];
    const positions = new Set(["abilityPoints", "stamina", "statsList", "quickbuy", "shopQuickbuy"]);
    const elements = [...new Set([...scaled, ...opacityOwners, ...positions])].map(id => Q.presentation.elements.find(element => element.id === id));
    const opacityKeys = new Map(opacityOwners.map(id => [id,
        elements.find(element => element.id === id).fields.find(field => Q.settings.get(field.key).role === "opacity").key]));

    function basePercent(element, root) {
        const has = name => !!root?.BHasClass(name);
        if (element.id === "items") return has("support_16_10_active") ? 90 : 120;
        if (element.id === "abilityPoints" && has("fg_healthbar_active") && !has("minimalist_healthbar_active")) return 70;
        if (element.id === "damageReport" && has("disable_damage_report_active")) return 0;
        return 100;
    }

    Q.core.FeatureRegistry.register({
        id: "ql_presentation_scale",
        enabledByDefault: true,
        settings: [{ key: "DISABLE_QUICK_BUY", type: "toggle" }, ...Q.presentation.stateSettings("ql_presentation_scale"), ...elements.flatMap(element => [
            ...(scaled.has(element.id) ? [{ key: element.scaleKey, type: "slider" }] : []),
            ...(opacityKeys.has(element.id) ? [{ key: opacityKeys.get(element.id), type: "slider" }] : []),
            ...(positions.has(element.id) ? element.fields.filter(field => field.axis).map(field => ({
                key: field.key, type: "slider"
            })) : [])
        ])],
        create(ctx) {
            const geometryStyles = P.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px" }, releasePosition: true });
            const opacityStyles = P.createNativeStyleOwner({ resetValues: { opacity: "1.00" } });
            let shopUpdate = null, retry = null, active = false;

            function stopRetry() { if (retry) { retry.stop(); retry = null; } }

            function update() {
                if (!active) return;
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const candidate = P.findHud($.GetContextPanel());
                const hud = P.isAlive(candidate) && (candidate.id === "Hud" || candidate.paneltype === "CitadelHud") ? candidate : null;
                const shopOpen = hud?.BHasClass("gShopOpen");
                const opacityPanels = [];
                const geometryPanels = [];
                let anyWanted = false;
                let anyMissing = false;

                for (const element of elements) {
                    if (element.id === "quickbuy" && shopOpen) continue;
                    if (element.id === "shopQuickbuy" && (!hud || !element.available(hud, cfg))) continue;
                    const value = scaled.has(element.id) ? QOL.settings.readNumber(element.scaleKey, cfg[element.scaleKey]) / 100 : 1;
                    const alpha = opacityKeys.has(element.id) ?
                        QOL_UTILS.NormalizeOpacityNumber(cfg[opacityKeys.get(element.id)] ?? 1, 1) : 1;
                    const moved = positions.has(element.id) && element.fields.some(field => field.axis && Number(cfg[field.key]));
                    const hidden = positions.has(element.id) && Q.presentation.shouldHide(element.id, cfg, hud);
                    if (value === 1 && !moved && alpha === 1 && !hidden) continue;
                    anyWanted = true;
                    if (!hud) { anyMissing = true; continue; }

                    const owner = Q.presentation.resolve(element, hud, cfg);
                    const panel = Q.presentation.scaleTarget(element, owner);
                    if (!P.isAlive(panel)) { anyMissing = true; continue; }

                    const shopQuickbuy = element.id === "shopQuickbuy" ? element.presentationPanels(owner) : null;
                    if (alpha !== 1 || hidden) {
                        const targets = shopQuickbuy || (element.id === "playerStats" ? [P.findChild(owner, "HudStatBlock")] : [panel]);
                        for (const target of targets.filter(P.isAlive)) {
                            opacityStyles.apply(target, { opacity: (hidden ? 0 : alpha).toFixed(2) });
                            opacityPanels.push(target);
                        }
                    }

                    const styles = {};
                    if (value !== 1) styles.uiScale = Number((basePercent(element, hud) * value).toFixed(2)) + "%";
                    if (positions.has(element.id)) {
                        for (const field of element.fields) {
                            if (!field.axis) continue;
                            const offset = QOL.settings.readNumber(field.key, cfg[field.key]);
                            if (offset) styles[field.axis] = offset * (field.direction || 1) + "px";
                        }
                    }
                    if (Object.keys(styles).length) {
                        const targets = shopQuickbuy || (element.id === "playerStats" ? [panel, P.findChild(owner, "CoreStatFXLayer")] : [panel]);
                        for (const target of targets.filter(P.isAlive)) {
                            let targetStyles = styles;
                            if (element.id === "playerStats" && target !== panel) {
                                const blockBottom = shopOpen ? 250 : 220;
                                targetStyles = value > 1.35 ? { opacity: "0" } : {
                                    ...styles, minWidth: "300px", minHeight: "500px",
                                    marginLeft: Number((20 * (1 - value)).toFixed(2)) + "px",
                                    marginBottom: Number((blockBottom + (280 - blockBottom) * value).toFixed(2)) + "px"
                                };
                            }
                            geometryStyles.apply(target, targetStyles);
                            geometryPanels.push(target);
                        }
                    }
                }

                opacityStyles.retain(opacityPanels);
                geometryStyles.retain(geometryPanels);

                if (anyWanted && anyMissing) {
                    if (!retry) retry = Q.core.Scheduler.scheduleOnce(() => { retry = null; update(); }, 0.75, ctx.id);
                } else {
                    stopRetry();
                }
            }

            function queueUpdate() {
                if (!active || shopUpdate) return;
                shopUpdate = Q.core.Scheduler.scheduleOnce(() => { shopUpdate = null; update(); }, 0, ctx.id);
            }

            return Q.presentation.bindVisibility(ctx, {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:shop_opened", queueUpdate);
                    ctx.events.on("engine:shop_closed", queueUpdate);
                    ctx.events.on("engine:game_state_changed", queueUpdate);
                    ctx.events.on("engine:scoreboard_toggle", queueUpdate);
                    update();
                },
                onSettingsChanged: update,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:shop_opened", queueUpdate);
                    ctx.events.off("engine:shop_closed", queueUpdate);
                    ctx.events.off("engine:game_state_changed", queueUpdate);
                    ctx.events.off("engine:scoreboard_toggle", queueUpdate);
                    if (shopUpdate) { shopUpdate.stop(); shopUpdate = null; }
                    stopRetry();
                    geometryStyles.clear();
                    opacityStyles.clear();
                }
            }, update);
        }
    });
})();
