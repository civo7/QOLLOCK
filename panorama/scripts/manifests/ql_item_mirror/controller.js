(() => {
    "use strict";
    const N = QOL.features.itemMirror;
    const { FEATURE_ID, ITEM_MIRROR_RENDER_INTERVAL_MS_ACTIVE, ITEM_MIRROR_RENDER_INTERVAL_MS_IDLE,
        ITEM_MIRROR_PROBE_SCAN_MS, ITEM_MIRROR_TARGETS } = N.data;
    const Q = QOL, alive = Q.utils.IsPanelValid, now = Q.utils.PerfNowMs;
    N.createController = ctx => {
        let running = false, loop = null, hudOwner = null, model = null;
        let overlay = null, row = null, overlayParent = null, slots = [], inventoryOwner = null;
        let sampleSlot = null;
        let nextScanMs = 0, rootLayoutSig = null, rowLayoutSig = null, lastShopOpen = false;
        let overlayVis = "", tickCount = 0;
        const emptyInventory = () => ({ sources: [], slotStates: {}, runtimePanelIds: new WeakMap(),
            exceptionGroupAssignments: {}, nextSourceId: 0, nextAcquireOrder: 0 });
        let _mirror = emptyInventory();
        const native = N.createSources(() => _mirror);
        const renderer = N.createRenderer(ctx, () => _mirror, native);
        const hudSources = Q.core.hud;

        function gameplayParent(hud, preview) {
            return preview ? hudSources.resolveCachedPanel(hud, "gameplayHud", hudSources.PANEL_ID_GAMEPLAY_HUD)
                : hudSources.findShownGameplayHud(hud);
        }
        function deriveSettings() {
            const cfg = Q.presentation.captureVisibility(ctx, ctx.config.view ? ctx.config.view() : ctx.config.all());
            const number = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
            const scale = Q.settings.readNumber("PASSIVE_COOLDOWN_SIZE", cfg.PASSIVE_COOLDOWN_SIZE) / 40;
            const opacity = Math.max(0, Math.min(1, number(cfg.PASSIVE_COOLDOWN_OPACITY, 0.5))).toFixed(2);
            const x = number(cfg.PASSIVE_COOLDOWN_X, 0), y = number(cfg.PASSIVE_COOLDOWN_Y, -2);
            return {
                enabled: Number(cfg.ENABLE_PASSIVE_COOLDOWN) === 1 && Number(cfg.ENABLE_OLD_ITEM_COOLDOWNS) !== 1,
                filters: Object.fromEntries(["ITEM_FILTER_DEF_PASSIVE", "ITEM_FILTER_OFF_PASSIVE",
                    "ITEM_FILTER_DEF_ACTIVE", "ITEM_FILTER_OFF_ACTIVE"].filter(key => Object.hasOwn(cfg, key)).map(key => [key, cfg[key]])),
                rootStyles: { uiScale: Number((scale * 100).toFixed(2)) + "%",
                    // Keep the fit-content row's available size unchanged while
                    // moving its centered owner by the full parent percentage.
                    marginLeft: x + "%", marginRight: -x + "%", marginTop: -y + "%", marginBottom: y + "%" },
                rowStyles: { opacity }
            };
        }
        function releasePresentation() {
            renderer.releaseSlot(sampleSlot); sampleSlot = null;
            renderer.release();
            for (const slot of slots) renderer.releaseSlot(slot);
            slots = [];
            if (alive(row)) row.DeleteAsync(0);
            if (alive(overlay)) overlay.DeleteAsync(0);
            overlay = null; row = null; overlayParent = null;
            rootLayoutSig = null; rowLayoutSig = null; overlayVis = "";
        }
        function release() {
            releasePresentation();
            native.reset();
            _mirror = emptyInventory(); inventoryOwner = null;
            hudOwner = null; nextScanMs = 0; lastShopOpen = false;
        }
        function ensureOverlay(parent) {
            if (overlayParent !== parent || !alive(overlay) || overlay.GetParent() !== parent) releasePresentation();
            if (!overlay) {
                const abandoned = parent.FindChild("QOLItemMirrorRoot");
                if (alive(abandoned)) abandoned.DeleteAsync(0);
                overlay = $.CreatePanel("Panel", parent, "QOLItemMirrorRoot", { hittest: "false", hittestchildren: "false" });
                overlayParent = parent;
                try {
                    Object.assign(overlay.style, { horizontalAlign: "center", verticalAlign: "center", flowChildren: "down",
                        width: "fit-children", height: "fit-children", overflow: "noclip", x: "0px", y: "150px", visibility: "collapse" });
                } catch (error) { releasePresentation(); throw error; }
            }
            if (!alive(row) || row.GetParent() !== overlay) {
                renderer.releaseSlot(sampleSlot); sampleSlot = null;
                renderer.release();
                for (const slot of slots) renderer.releaseSlot(slot);
                slots = [];
                if (alive(row)) row.DeleteAsync(0);
                row = null; rowLayoutSig = null;
                const abandoned = overlay.FindChild("QOLItemMirrorRow");
                if (alive(abandoned)) abandoned.DeleteAsync(0);
                row = $.CreatePanel("Panel", overlay, "QOLItemMirrorRow", { hittest: "false", hittestchildren: "false" });
                try {
                    Object.assign(row.style, { flowChildren: "right", horizontalAlign: "center", verticalAlign: "center",
                        width: "fit-children", height: "fit-children", overflow: "noclip" });
                } catch (error) { releasePresentation(); throw error; }
            }
            rootLayoutSig = Q.core.panel.syncStyles(overlay, model.rootStyles, rootLayoutSig).sig;
            rowLayoutSig = Q.core.panel.syncStyles(row, model.rowStyles, rowLayoutSig).sig;
            _mirror.visualOpacityText = model.rowStyles.opacity;
        }
        function ensureSlot(index, fullCheck) {
            const existing = slots[index];
            const ok = existing && (fullCheck
                ? renderer.slotIsCurrent(existing, row)
                : (alive(existing.icon) && existing.icon.GetParent() === row));
            if (!ok) {
                renderer.releaseSlot(existing);
                slots[index] = null;
                slots[index] = renderer.createSlot(row, index);
            }
            return slots[index];
        }
        function idle() {
            if (loop) loop.reschedule(ITEM_MIRROR_RENDER_INTERVAL_MS_IDLE / 1000);
        }
        function tick() {
            if (!running) return;
            const hud = Q.core.panel.findHud($.GetContextPanel());
            if (!alive(hud) || !model.enabled) { release(); idle(); return; }
            const preview = Q.presentation.preview.selected(hud, "cooldowns");
            const parent = gameplayParent(hud, preview);
            if (!alive(parent)) { release(); idle(); return; }
            const ownerChanged = hudOwner !== hud;
            if (ownerChanged) { release(); hudOwner = hud; }
            const abilityOwner = hudSources.getAbilitiesContainer(hud, ownerChanged);
            const shopOpen = !!(abilityOwner && Q.utils.HasClassInHierarchy(abilityOwner, "gShopOpen"));
            const shopJustClosed = lastShopOpen && !shopOpen;
            lastShopOpen = shopOpen;
            if (shopOpen && !preview) {
                renderer.release();
                if (alive(overlay) && overlayVis !== "collapse") {
                    overlay.style.visibility = "collapse";
                    overlayVis = "collapse";
                }
                idle(); return;
            }
            const time = now(), inventory = native.inventoryOwner(hud);
            const inventoryChanged = inventory !== inventoryOwner;
            inventoryOwner = inventory;
            let sources = _mirror.sources;
            let rescanned = false;
            if (inventoryChanged || shopJustClosed || time >= nextScanMs || sources.some(source => !native.sourceIsCurrent(source, inventory))) {
                const scan = native._buildItemMirrorSourcesMulti(inventory, null);
                nextScanMs = time + (scan.matches.length ? ITEM_MIRROR_PROBE_SCAN_MS : 1500);
                sources = native._reconcileItemMirrorSourcesMulti(scan.matches);
                rescanned = true;
            }
            ensureOverlay(parent);
            const visible = sources.filter(source => native._ownerMatchesMirrorCategory(source.ownerIcon, ITEM_MIRROR_TARGETS[source.targetIndex] || source.fallbackTarget, model.filters));
            const visibility = (preview || visible.length) && !Q.presentation.shouldHide("cooldowns", QOL.presentation.visibilityConfig(ctx), hud) ? "visible" : "collapse";
            if (overlayVis !== visibility) {
                overlay.style.visibility = visibility;
                overlayVis = visibility;
            }
            const fullSlotCheck = rescanned || (++tickCount % 5 === 0);
            for (let i = 0; i < visible.length; i++) {
                const slot = ensureSlot(i, fullSlotCheck);
                if (slot.iconVisibility !== "visible") {
                    slot.icon.style.visibility = "visible";
                    slot.iconVisibility = "visible";
                }
                slot.sourceKey = visible[i].key;
                native.refreshNativeChildren(visible[i]);
                renderer._syncMirrorItemFromSourceMulti(slot, visible[i]);
            }
            for (let i = visible.length; i < slots.length; i++) {
                const slot = slots[i];
                if (!slot) continue;
                renderer._clearReadyFlash(slot.readyOverlay);
                if (alive(slot.icon) && slot.iconVisibility !== "collapse") {
                    slot.icon.style.visibility = "collapse";
                    slot.iconVisibility = "collapse";
                }
            }
            if (preview) {
                // Use the production slot tree, independent of inventory and
                // ready-flash deadlines. Do not inject a native item/source.
                if (!renderer.slotIsCurrent(sampleSlot, row)) {
                    renderer.releaseSlot(sampleSlot); sampleSlot = null;
                    sampleSlot = renderer.createSlot(row, "Customize");
                    sampleSlot.icon.AddClass("QOLCustomizeSample");
                }
                if (!sampleSlot.image.BHasClass("QOLCustomizeSample")) {
                    sampleSlot.image.SetImage("s2r://panorama/images/items/spirit/mystic_burst_psd.vtex");
                    sampleSlot.image.AddClass("QOLCustomizeSample");
                }
                if (sampleSlot.cooldownText.text !== "8") sampleSlot.cooldownText.text = "8";
                for (const slot of slots) if (alive(slot?.icon)) Q.utils.SetStyleIfChanged(slot.icon, "visibility", "collapse");
                Q.utils.SetStyleIfChanged(sampleSlot.image, "visibility", "visible");
                Q.utils.SetStyleIfChanged(sampleSlot.cooldownText, "visibility", "visible");
                Q.utils.SetStyleIfChanged(sampleSlot.readyOverlay, "visibility", "collapse");
            } else if (sampleSlot) {
                renderer.releaseSlot(sampleSlot); sampleSlot = null;
            }
            const activeKeys = new Set(sources.map(source => source.key));
            for (const key of Object.keys(_mirror.slotStates)) if (!activeKeys.has(key)) delete _mirror.slotStates[key];
            if (loop) loop.reschedule((time < (_mirror.fastModeUntilMs || 0)
                ? ITEM_MIRROR_RENDER_INTERVAL_MS_ACTIVE : ITEM_MIRROR_RENDER_INTERVAL_MS_IDLE) / 1000);
        }
        function onGameStateChanged() {
            native.reset();
            nextScanMs = 0;
            if (running) tick();
        }
        return Q.presentation.bindVisibility(ctx, {
            onEnable: function() {
                model = deriveSettings(); running = true;
                ctx.events?.on?.("engine:game_state_changed", onGameStateChanged);
                tick();
                if (!loop && running) loop = Q.core.Scheduler.createPollLoop(tick, ITEM_MIRROR_RENDER_INTERVAL_MS_ACTIVE / 1000, FEATURE_ID);
            },
            onDisable() {
                running = false;
                ctx.events?.off?.("engine:game_state_changed", onGameStateChanged);
                if (loop) loop.stop();
                loop = null; release(); model = null;
            },
            onSettingsChanged() {
                model = deriveSettings(); nextScanMs = 0;
                if (running) tick();
            }
        }, tick);
    };
})();
