// OWNS: Ammo digits/geometry/color, native magazine enable and container rotation,
// and the Ammo Visual element (own position/color, Default ring or QOLLOCK Flat Bar).
// Native ring/bullet transforms are engine-owned and must remain intact.
// DOES NOT OWN: Reload cooldown, crosshair stats or native weapon/ammo state.
// Sources: hud.xml, element_gun.xml, element_tokamak_custom_semi_circles.xml/css and debugger gun ancestry.
(() => {
    "use strict";
    QOL.core.FeatureRegistry.register({
        id: "ql_ammo",
        enabledByDefault: false,
        enableKeys: ["ENABLE_AMMO_STATUS", "ENABLE_HIDE_MAGAZINE", "ENABLE_HIDE_AMMO_ALL"],
        isEnabled(cfg) {
            if (!cfg) return false;
            if (QOL.presentation.hasStateHiding("ammo", cfg)) return true;
            if (cfg.AMMO_HUD_OPACITY != null && Number(cfg.AMMO_HUD_OPACITY) !== 1) return true;
            const isTrue = value => value === true || value === 1 || String(value) === "true";
            if (isTrue(cfg.ENABLE_AMMO_STATUS) || isTrue(cfg.ENABLE_HIDE_MAGAZINE) || isTrue(cfg.ENABLE_HIDE_AMMO_ALL)) return true;
            for (const key of ["AMMO_CURRENT_SCALE", "AMMO_TOTAL_SCALE", "AMMO_PANEL_SCALE", "AMMO_HUD_SCALE", "AMMO_VISUAL_SCALE"]) {
                if (cfg[key] != null && Number(cfg[key]) !== 100) return true;
            }
            for (const key of ["AMMO_PANEL_X_OFFSET", "AMMO_PANEL_Y_OFFSET", "AMMO_CURRENT_X_OFFSET", "AMMO_CURRENT_Y_OFFSET",
                "AMMO_MAX_X_OFFSET", "AMMO_MAX_Y_OFFSET", "AMMO_CLIP_ANGLE", "AMMO_TEXT_COLOR", "AMMO_CURRENT_FONT_STYLE", "AMMO_TOTAL_FONT_STYLE",
                "AMMO_VISUAL_X_OFFSET", "AMMO_VISUAL_Y_OFFSET", "AMMO_VISUAL_COLOR", "AMMO_VISUAL_STYLE"]) {
                if (cfg[key] != null && Number(cfg[key]) !== 0) return true;
            }
            return false;
        },
        settings: [
            ...QOL.presentation.stateSettings("ql_ammo"),
            { key: "ENABLE_AMMO_STATUS", type: "toggle" },
            { key: "ENABLE_HIDE_MAGAZINE", type: "toggle" },
            { key: "ENABLE_HIDE_AMMO_ALL", type: "toggle" },
            ...["AMMO_CURRENT_FONT_STYLE", "AMMO_TOTAL_FONT_STYLE", "AMMO_VISUAL_STYLE"].map(key => ({ key, type: "dropdown", options: QOL.settings.get(key).options.map(([value]) => value) })),
            { key: "AMMO_PANEL_SCALE", type: "slider" },
            { key: "AMMO_HUD_SCALE", type: "slider" },
            { key: "AMMO_HUD_OPACITY", type: "slider" },
            { key: "AMMO_CURRENT_SCALE", type: "slider" },
            { key: "AMMO_TOTAL_SCALE", type: "slider" },
            { key: "AMMO_PANEL_X_OFFSET", type: "slider" },
            { key: "AMMO_PANEL_Y_OFFSET", type: "slider" },
            { key: "AMMO_CURRENT_X_OFFSET", type: "slider" },
            { key: "AMMO_CURRENT_Y_OFFSET", type: "slider" },
            { key: "AMMO_MAX_X_OFFSET", type: "slider" },
            { key: "AMMO_MAX_Y_OFFSET", type: "slider" },
            { key: "AMMO_CLIP_ANGLE", type: "slider" },
            { key: "AMMO_VISUAL_X_OFFSET", type: "slider" },
            { key: "AMMO_VISUAL_Y_OFFSET", type: "slider" },
            { key: "AMMO_VISUAL_COLOR", type: "palette" },
            { key: "AMMO_VISUAL_SCALE", type: "slider" },
            { key: "AMMO_TEXT_COLOR", type: "palette" }
        ],
        create(ctx) {
            const panelAPI = QOL.core.panel;
            const geometry = panelAPI.createNativeStyleOwner({ resetValues: { x: "0px", y: "0px" }, releasePosition: true });
            // Native ammo_panel flows right: position is ignored for its digits.
            // Balanced margins move a label without displacing its siblings.
            // Neutralize the resolved font before releasing its code property.
            // The standard and Tokamak native layouts use different baselines.
            const textStyles = new Map([16, 18].map(fontSize => [fontSize,
                panelAPI.createNativeStyleOwner({ resetValues: { marginLeft: "0px", marginRight: "0px", marginTop: "0px", marginBottom: "0px", fontSize: fontSize + "px" } })]));
            const clipStyles = new Map([0, 90, 180].map(baseline => [baseline,
                panelAPI.createNativeStyleOwner({ resetValues: { transform: "rotateZ(" + baseline + "deg)" } })]));
            // Flat Bar style: a QOLLOCK-owned bar fed by the ammo digits. The native
            // ring's radial clip is engine-owned and cannot be flattened with CSS.
            const FLAT_BAR_ID = "QOLAmmoFlatBar";
            const FLAT_FILL_ID = "QOLAmmoFlatBarFill";
            const FLAT_BAR_BASE_Y = 62;
            const VISUAL_POLL_SECONDS = 0.2;
            const ringColors = panelAPI.createNativeStyleOwner({ resetValues: {} });
            const flatColors = panelAPI.createNativeStyleOwner({ resetValues: {} });
            const gunResolver = QOL.panelCache.createIdResolver("gun_data", {
                ownerPath: [{ className: "HudCore" }, "gameplay_hud", "gameplay_hud_alive", "crosshair", "gun"],
                validateOwnerPath: true,
                retryMs: 0 // The mount loop already bounds missing-source retries.
            });
            let panel = null;
            let model = null;
            let loop = null;
            let fastLoop = null;
            let active = false;
            let nativeVisual = null;
            let flatPanel = null;
            let flatFill = null;
            let ammoLabel = null;
            let maxLabel = null;
            let flatWidth = null;
            let flatRotation = null;
            let lastFlatCurRaw = undefined;
            let lastFlatMaxRaw = undefined;
            let lastFlatFrac = 1;
            let visualState = null;
            // Customize delivers a drag's final color after a brief canonical revert. Hold the last
            // ring color for a couple of refreshes so that revert never flashes the native color.
            const RING_COLOR_HOLD = 2;
            let heldRingColor = null;
            let ringColorHold = 0;

            function setNativeVisual(enabled) {
                if (nativeVisual === enabled) return;
                if (enabled) $.DispatchEvent("CitadelConCommand", "citadel_crosshair_enable_clip_status 1");
                else $.DispatchEvent("CitadelConCommand", "citadel_crosshair_enable_clip_status 0");
                nativeVisual = enabled;
            }

            function readModel() {
                const cfg = QOL.presentation.captureVisibility(ctx, ctx.config.view());
                const number = key => QOL.settings.readNumber(key, cfg[key]);
                const current = QOL.settings.readNumber("AMMO_CURRENT_SCALE", cfg.AMMO_CURRENT_SCALE ?? cfg.AMMO_PANEL_SCALE);
                const total = QOL.settings.readNumber("AMMO_TOTAL_SCALE", cfg.AMMO_TOTAL_SCALE ?? cfg.AMMO_PANEL_SCALE);
                const color = panelAPI.resolvePaletteColor(cfg.AMMO_TEXT_COLOR);
                // Native citadel_base_styles.css numericOracle fallback chain.
                // Code ownership also reaches hero-specific gun stylesheets.
                const numericFont = "Gulim, VALVEOracle, Reaver, Noto Sans, sans-serif";
                const neutralFont = { fontFamily: null, fontWeight: null, textShadow: null, opacity: null };
                const currentStyles = { ...neutralFont, fontSize: null, width: null, color: color || null };
                const totalStyles = { ...neutralFont, fontSize: null, width: null, marginLeft: null, color: color || null };
                const currentFont = number("AMMO_CURRENT_FONT_STYLE"), totalFont = number("AMMO_TOTAL_FONT_STYLE");
                if (currentFont === 1) Object.assign(currentStyles, { fontFamily: numericFont, fontWeight: "bold", textShadow: "0px 0px 0px 5.0 #10130d" });
                if (currentFont === 2) Object.assign(currentStyles, { fontFamily: "Radiance", fontWeight: "bold" });
                if (totalFont === 1) Object.assign(totalStyles, { fontFamily: numericFont, textShadow: "0px 0px 0px 5.0 #10130d", color: color || "rgba(255, 255, 255, 0.1)" });
                if (totalFont === 2) Object.assign(totalStyles, { fontWeight: "bold", textShadow: "0px 0px 0px 2.0 #aaaaaa", color: color || "#10130d", opacity: "0.95" });
                if (totalFont === 3) Object.assign(totalStyles, { fontFamily: "Radiance", fontWeight: "normal", color: color || "rgba(255, 255, 255, 0.1)" });
                const infiniteStyles = { color: color || null };
                if (current !== 100) {
                    currentStyles.fontSize = Math.max(8, Math.round(16 * current / 100)) + "px";
                    currentStyles.width = Math.max(16, Math.round(32 * current / 100)) + "px";
                }
                if (total !== 100) {
                    totalStyles.fontSize = Math.max(8, Math.round(16 * total / 100)) + "px";
                    totalStyles.width = Math.max(25, Math.round(50 * total / 100)) + "px";
                    totalStyles.marginLeft = Math.max(0, Math.round(2 * total / 100)) + "px";
                }
                const groupScale = number("AMMO_HUD_SCALE");
                const opacity = QOL.utils.NormalizeOpacityNumber(cfg.AMMO_HUD_OPACITY ?? 1, 1);
                const opacityStyles = opacity !== 1 ? { opacity: opacity.toFixed(2) } : {};
                const xOffset = number("AMMO_PANEL_X_OFFSET");
                const yOffset = number("AMMO_PANEL_Y_OFFSET");
                // Ammo Visual is its own element: it no longer follows the counter's offsets.
                const visualX = number("AMMO_VISUAL_X_OFFSET");
                const visualY = number("AMMO_VISUAL_Y_OFFSET");
                const visualScale = number("AMMO_VISUAL_SCALE");
                const visualStyle = number("AMMO_VISUAL_STYLE") === 1 ? 1 : 0;
                const visualColor = panelAPI.resolvePaletteColor(cfg.AMMO_VISUAL_COLOR) || null;
                const textPosition = prefix => {
                    const x = number(prefix + "X_OFFSET");
                    const y = number(prefix + "Y_OFFSET");
                    return { x, y };
                };
                const roles = [["weapon_ammo", currentStyles, textPosition("AMMO_CURRENT_"), current],
                    ["weapon_ammo_max", totalStyles, textPosition("AMMO_MAX_"), total], ["weapon_ammo_infinite", infiniteStyles, {}, 100]];
                const textPlans = new Map([16, 18].map(fontSize => [fontSize, roles.map(([className, plan, position, scale]) => {
                    const styles = { ...plan };
                    if (fontSize === 18) {
                        if (scale !== 100) styles.fontSize = Math.max(8, Math.round(fontSize * scale / 100)) + "px";
                        // Tokamak's digits have native content widths and no gap.
                        delete styles.width;
                        delete styles.marginLeft;
                    }
                    if (position.x) {
                        const gap = Number.parseFloat(styles.marginLeft ?? (className === "weapon_ammo_max" && fontSize === 16 ? 2 : 0));
                        styles.marginLeft = gap + position.x + "px";
                        styles.marginRight = -position.x + "px";
                    }
                    if (position.y) {
                        styles.marginTop = -position.y + "px";
                        styles.marginBottom = position.y + "px";
                    }
                    return { className, styles };
                })]));
                return { visualEnabled: Number(cfg.ENABLE_AMMO_STATUS) === 1, angle: number("AMMO_CLIP_ANGLE"), textPlans,
                    visualStyle, visualColor,
                    clipStyles: {
                        ...opacityStyles,
                        ...(visualScale !== 100 ? { uiScale: visualScale + "%" } : {}),
                        ...(visualX ? { x: visualX + "px" } : {}),
                        ...(visualY ? { y: -visualY + "px" } : {})
                    },
                    flatStyles: {
                        ...opacityStyles,
                        ...(visualScale !== 100 ? { uiScale: visualScale + "%" } : {}),
                        x: visualX + "px",
                        y: (FLAT_BAR_BASE_Y - visualY) + "px"
                    },
                    panelStyles: {
                        ...opacityStyles,
                        ...(xOffset ? { marginLeft: xOffset + "px", marginRight: -xOffset + "px" } : {}),
                        ...(yOffset ? { marginTop: -yOffset + "px", marginBottom: yOffset + "px" } : {}),
                        ...(groupScale !== 100 ? { uiScale: groupScale + "%" } : {})
                    }
                };
            }

            function releaseMain() {
                for (const owner of textStyles.values()) owner.clear();
                if (panelAPI.isAlive(panel)) panelAPI.setClass(panel, "qol-hidden", false);
                ammoLabel = maxLabel = null;
            }

            function discoverTexts() {
                const sources = new Map();
                const fontSize = panelAPI.findChild(panel.GetParent(), "clip_status_mirrored") ? 18 : 16;
                for (const { className, styles } of model.textPlans.get(fontSize)) {
                    for (const target of QOL.utils.FindPanelsByClass(panel, className)) {
                        // Keep native multi-class precedence: a later role may
                        // replace shared properties, without dropping earlier ones.
                        sources.set(target, { styles: Object.assign({}, sources.get(target)?.styles, styles), fontSize });
                    }
                }
                return sources;
            }

            function renderTexts(sources) {
                const retained = new Map([...textStyles.keys()].map(fontSize => [fontSize, []]));
                for (const [target, { fontSize }] of sources) retained.get(fontSize).push(target);
                // Retire the previous layout before the new owner claims the
                // same native composite font/margin properties.
                for (const [fontSize, owner] of textStyles) owner.retain(retained.get(fontSize));
                for (const [target, { styles: plan, fontSize }] of sources) {
                    const styles = Object.fromEntries(Object.entries(plan).filter(([, value]) => value !== null));
                    textStyles.get(fontSize).apply(target, styles);
                }
            }

            function discoverClips(owner) {
                const sources = new Map();
                // Native XML and Debugger place both rings directly in gun_data,
                // including layouts without digits. Missing sources retry here.
                const clip = panelAPI.findChild(owner, "clip_status");
                if (!clip) return sources;
                const mirrored = panelAPI.findChild(owner, "clip_status_mirrored");
                if (mirrored) {
                    // Tokamak's centered heat halves start at 90 and 180 degrees.
                    sources.set(clip, { angle: 90 - model.angle, baseline: 90 });
                    sources.set(mirrored, { angle: 180 - model.angle, baseline: 180 });
                } else {
                    // C++ centers the live arc using the native crosshair offset;
                    // CSS's static 0..90 clip is not its live orientation.
                    sources.set(clip, { angle: -model.angle, baseline: 0 });
                }
                return sources;
            }

            function renderClips(sources, root, ringVisible) {
                const retained = new Map([...clipStyles.keys()].map(baseline => [baseline, []]));
                for (const [target, source] of sources) {
                    geometry.apply(target, QOL.presentation.visibilityStyles("ammo", QOL.presentation.visibilityConfig(ctx), root, model.clipStyles));
                    clipStyles.get(source.baseline).apply(target,
                        source.angle !== source.baseline ? { transform: "rotateZ(" + source.angle + "deg)" } : {},
                        { "qol-ammo-visual-enabled": ringVisible, "qol-ammo-visual-disabled": !ringVisible });
                    retained.get(source.baseline).push(target);
                }
                for (const [baseline, owner] of clipStyles) owner.retain(retained.get(baseline));
            }

            function firstByClass(root, className) {
                for (const target of QOL.utils.FindPanelsByClass(root, className)) return target;
                return null;
            }

            function readLabelNumber(label) {
                const match = /\d+/.exec(String(label.text));
                return match ? Number(match[0]) : NaN;
            }

            function releaseFlat() {
                flatColors.clear();
                if (panelAPI.isAlive(flatPanel)) flatPanel.DeleteAsync(0);
                flatPanel = flatFill = ammoLabel = maxLabel = null;
                flatWidth = flatRotation = null;
                lastFlatCurRaw = lastFlatMaxRaw = undefined;
                lastFlatFrac = 1;
            }

            function releaseSources() {
                releaseMain();
                for (const owner of clipStyles.values()) owner.clear();
                ringColors.clear();
                releaseFlat();
                geometry.clear();
                panel = visualState = null;
                heldRingColor = null;
                ringColorHold = 0;
            }

            function ensureFlat(gun) {
                if (panelAPI.isAlive(flatPanel) && flatPanel.GetParent() === gun) return;
                releaseFlat();
                flatPanel = $.CreatePanel("Panel", gun, FLAT_BAR_ID);
                flatFill = $.CreatePanel("Panel", flatPanel, FLAT_FILL_ID);
            }

            // Custom ring color keeps priority over the native infinite-ammo (slide) green: the
            // game flips that class instantly, so yielding to it flashed the default color when it
            // ended. Native low-clip and bonus colors still win.
            function renderRingColor(gun, clips, visible) {
                const targets = [];
                let color = model.visualColor;
                if (color) {
                    heldRingColor = color;
                    ringColorHold = 0;
                } else if (heldRingColor && ringColorHold < RING_COLOR_HOLD) {
                    ringColorHold++;
                    color = heldRingColor;
                } else if (heldRingColor) {
                    heldRingColor = null;
                    ringColorHold = 0;
                    syncVisualLoop();
                }
                if (visible && color) {
                    for (const clip of clips.keys()) {
                        if (!panelAPI.isAlive(clip)) continue;
                        const count = clip.GetChildCount();
                        for (let i = 0; i < count; i++) {
                            const child = clip.GetChild(i);
                            if (!panelAPI.isAlive(child) || child.BHasClass("low_clip")) continue;
                            const id = child.id;
                            if (id === "clip_progress_bar" ||
                                (id === "clip_bullet" && child.BHasClass("bullet_present") && !child.BHasClass("is_bonus_bullet"))) {
                                targets.push(child);
                            }
                        }
                    }
                }
                for (const target of targets) ringColors.apply(target, { borderColor: color });
                ringColors.retain(targets);
            }

            function renderFlat() {
                if (!panelAPI.isAlive(ammoLabel) || !panelAPI.isAlive(maxLabel)) {
                    ammoLabel = panelAPI.isAlive(panel) ? firstByClass(panel, "weapon_ammo") : null;
                    maxLabel = panelAPI.isAlive(panel) ? firstByClass(panel, "weapon_ammo_max") : null;
                    lastFlatCurRaw = lastFlatMaxRaw = undefined;
                }
                let fraction = 1;
                if (ammoLabel && maxLabel) {
                    const curRaw = ammoLabel.text, maxRaw = maxLabel.text;
                    if (curRaw === lastFlatCurRaw && maxRaw === lastFlatMaxRaw) {
                        fraction = lastFlatFrac;
                    } else {
                        lastFlatCurRaw = curRaw;
                        lastFlatMaxRaw = maxRaw;
                        const current = readLabelNumber(ammoLabel);
                        const total = readLabelNumber(maxLabel);
                        fraction = total > 0 && Number.isFinite(current) ? Math.min(1, Math.max(0, current / total)) : 1;
                        lastFlatFrac = fraction;
                    }
                }
                const width = Math.round(fraction * 100) + "%";
                if (width !== flatWidth) {
                    flatFill.style.width = width;
                    flatWidth = width;
                }
                const rotation = "rotateZ(" + (-model.angle) + "deg)";
                if (rotation !== flatRotation) {
                    flatPanel.style.transform = rotation;
                    flatRotation = rotation;
                }
                let low = false, bonus = false, infinite = false;
                for (let cur = ammoLabel, depth = 0; panelAPI.isAlive(cur) && depth < 8; depth++, cur = cur.GetParent?.()) {
                    if (!low && cur.BHasClass("lowAmmo")) low = true;
                    if (!bonus && cur.BHasClass("has_bonus_clip")) bonus = true;
                    if (!infinite && cur.BHasClass("infinite_ammo")) infinite = true;
                }
                panelAPI.setClass(flatFill, "qol-ammo-flat-low", low);
                panelAPI.setClass(flatFill, "qol-ammo-flat-bonus", bonus);
                panelAPI.setClass(flatFill, "qol-ammo-flat-infinite", infinite);
                if (model.visualColor && !low && !bonus && !infinite) flatColors.apply(flatFill, { backgroundColor: model.visualColor });
                else flatColors.retain([]);
            }

            function renderVisual() {
                if (!active || !model || !visualState) return;
                const { gun, clips, ringVisible, flatActive } = visualState;
                if (!panelAPI.isAlive(gun)) return;
                const hud = panelAPI.findHud($.GetContextPanel());
                if (panelAPI.isAlive(hud) && QOL.core.hud.isInHideout(hud)) return;
                renderRingColor(gun, clips, ringVisible);
                if (flatActive && panelAPI.isAlive(flatPanel)) renderFlat();
            }

            function syncVisualLoop() {
                const wanted = active && visualState && model.visualEnabled &&
                    (visualState.flatActive || !!model.visualColor || !!heldRingColor);
                if (wanted && !fastLoop) fastLoop = QOL.core.Scheduler.createPollLoop(renderVisual, VISUAL_POLL_SECONDS, ctx.id);
                else if (!wanted && fastLoop) { fastLoop.stop(); fastLoop = null; }
            }

            function stopMountRetry() { if (loop) { loop.stop(); loop = null; } }
            function ensureMountRetry() { if (!loop && active) loop = QOL.core.Scheduler.createPollLoop(update, 0.5, ctx.id); }

            function update() {
                if (!active || !model) return;
                const candidate = panelAPI.findHud($.GetContextPanel());
                const root = panelAPI.isAlive(candidate) && (candidate.id === "Hud" || candidate.paneltype === "CitadelHud") ? candidate : null;
                const gun = gunResolver.resolve(root);
                if (visualState && visualState.gun !== gun) releaseSources();
                if (!gun) { syncVisualLoop(); ensureMountRetry(); return; }
                const current = panelAPI.isAlive(panel) && panel.GetParent() === gun ? panel : panelAPI.findChild(gun, "ammo_panel");
                if (current !== panel) {
                    releaseMain();
                    panel = current;
                }
                stopMountRetry();
                const clipSources = discoverClips(gun);
                const flatActive = model.visualEnabled && model.visualStyle === 1 &&
                    panelAPI.isAlive(gun) && !panelAPI.findChild(gun, "clip_status_mirrored");
                const ringVisible = model.visualEnabled && !flatActive;
                renderClips(clipSources, root, ringVisible);
                if (flatActive) {
                    ensureFlat(gun);
                    geometry.apply(flatPanel, QOL.presentation.visibilityStyles("ammo", QOL.presentation.visibilityConfig(ctx), root, model.flatStyles));
                } else if (flatPanel) {
                    releaseFlat();
                }
                visualState = { gun, clips: clipSources, ringVisible, flatActive };
                const textSources = panel ? discoverTexts() : new Map();
                renderTexts(textSources);
                geometry.retain([panel, flatPanel, ...clipSources.keys()]);
                renderVisual();
                syncVisualLoop();
                if (!panel) { ensureMountRetry(); return; }
                panelAPI.setClass(panel, "qol-hidden", false);
                geometry.apply(panel, QOL.presentation.visibilityStyles("ammo", QOL.presentation.visibilityConfig(ctx), root, model.panelStyles));
            }

            function refreshSettings() {
                if (!active) return;
                model = readModel();
                setNativeVisual(model.visualEnabled);
                update();
                QOL.core.hud.refreshRootClasses(panelAPI.findHud($.GetContextPanel()));
            }

            return QOL.presentation.bindVisibility(ctx, {
                onEnable() {
                    active = true;
                    ctx.events.on("engine:game_state_changed", update);
                    refreshSettings();
                },
                onSettingsChanged: refreshSettings,
                onDisable() {
                    active = false;
                    ctx.events.off("engine:game_state_changed", update);
                    stopMountRetry();
                    if (fastLoop) { fastLoop.stop(); fastLoop = null; }
                    QOL.core.Scheduler.cancelAllForFeature(ctx.id);
                    releaseSources();
                    gunResolver.reset();
                    model = null;
                    if (nativeVisual !== null) setNativeVisual(false);
                    nativeVisual = null;
                }
            }, update);
        },
        test() {
            try {
                const root = $.GetContextPanel();
                const panel = QOL.core.panel.findTraverse(root, "ammo_panel") || QOL.core.panel.findTraverse(root, "clip_status");
                if (!panel) return null;
                return { passed: true, name: "Ammo panel exists", message: "", assertions: [{ passed: true, name: "ammo_panel or clip_status exists" }] };
            } catch (e) { return { passed: false, name: "Ammo panel check", message: (e && e.message ? e.message : String(e)) }; }
        }
    });
})();
