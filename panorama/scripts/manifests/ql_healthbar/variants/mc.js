// OWNS: Minecraft heart grids, gameplay-derived overlays and their animation schedules.
// DOES NOT OWN: Native health/shield bindings, root CSS or other healthbar variants.
(() => {
    "use strict";
    const H = QOL.healthbar, P = QOL.core.panel, U = QOL.utils;
    H.registerVariant("mc", function(ctx) {
        const stamina = QOL.presentation.elements.find(element => element.id === "stamina");
        const createState = () => ({
            mcHeartsBlinkTimer: null,
            mcLowHealthJiggleTimer: null,
            mcHealingWaveTimer: null,
            mcHeartsBlinking: false,
            mcHeartsBlinkPhase: 0,
            mcLowHealthJiggleActive: false,
            mcHealingWaveActive: false,
            mcHealingWaveCurrentIndex: 0,
            mcLastBlinkHalfSegments: null,
            mcLastIsBlinkOn: null,
            mcLastContainerHeartsNeeded: -1,
            mcLastContainerLastSlotIsHalf: null,
            mcLastFillFullHearts: -1,
            mcLastFillHasHalf: null,
            mcLastFillAfflicted: null,
            mcLastDeferredFullHearts: -1,
            mcLastDeferredHasHalf: null,
            mcLastDeferredStartSlots: -1,
            mcLastHealingFullHearts: -1,
            mcLastHealingHasHalf: null,
            mcLastHealingStartSlots: -1,
            mcLastBarrierFullHearts: -1,
            mcLastBarrierHasHalf: null,
            mcLastBarrierLastSlotIsHalf: null,
            mcLastBarrierHeartsNeeded: -1,
            mcWasEnabled: false,
            mcNextUpdateMs: 0,
            mcHeartSlots: [],
            mcHeartContainerImages: [],
            mcHeartHealingImages: [],
            mcHeartDeferredImages: [],
            mcHeartFillImages: [],
            mcHeartsCapacity: 0,
            mcHeartsRowCount: 0,
            mcLastVisibleHeartsCount: 0,
            mcBarrierHeartsPanels: [],
            mcBarrierHeartContainerImages: [],
            mcBarrierHeartFillImages: [],
            mcBarrierHeartsCapacity: 0,
            mcCheckModifierNextMs: 0,
            mcLastModifierResult: false,
        });
        const state = createState();
        const heartsTree = P.createOwnedTree(), barrierTree = P.createOwnedTree(), armorTree = P.createOwnedTree();
        const armorHearts = [];
        const ownedStyles = new Map(), ownedText = new Map(), imageSignatures = new Map(), fillStates = new Map(), foodOwners = new Set();
        let lastFoodPercent = null, lastBarrierCurRaw = undefined, lastBarrierMaxRaw = undefined, lastBarrierResult = null;
        function setImage(panel, image) {
            if (!P.isAlive(panel) || imageSignatures.get(panel) === image) return;
            panel.SetImage(image);
            imageSignatures.set(panel, image);
        }
        function ownText(panel, text) {
            if (!P.isAlive(panel)) return;
            if (!ownedText.has(panel)) ownedText.set(panel, panel.text);
            if (panel.text !== text) panel.text = text;
        }
        let runtimeRoot = null, contextRoot = null, sourceGeneration = [], sources = null, generation = 0;
        let mountedHeartsRoot = null;
        let modifierCore = null, modifierSources = [];
        const pendingCache = new Map();
        const idBindings = new Map(), classBindings = new Map();
        let healthLabels = null, xpSample = null, dashCache = null, foodCache = null;
        const featureId = ctx && ctx.id || 'ql_healthbar';
        const canvasResolver = QOL.panelCache.createIdResolver('QOLHealthbarGeometry', {
            retryMs: 400, refreshMs: 5000, validateOwnerPath: true,
            ownerPath: [{ className: 'HudCore' }, 'gameplay_hud', 'health_and_abilities_container']
        });
        const rootResolver = QOL.panelCache.createIdResolver('MinecraftHeartsRoot', {
            retryMs: 400, refreshMs: 5000, validateOwnerPath: true,
            ownerPath: [{ className: 'HudCore' }, 'gameplay_hud', 'health_and_abilities_container', 'QOLHealthbarGeometry']
        });
        const IsPanelValid = P.isAlive;
        const belongs = (panel, root) => P.isWithin(panel, root);
        const chargeResolver = QOL.panelCache.createIdResolver("charges_container", {
            retryMs: 400, refreshMs: 5000, validateOwnerPath: true, ownerPath: stamina.path
        });


        function ownStyle(panel, property, value) {
            if (!P.isAlive(panel)) return;
            let properties = ownedStyles.get(panel);
            if (!properties) { properties = new Set(); ownedStyles.set(panel, properties); }
            properties.add(property);
            if (panel.style[property] !== value) panel.style[property] = value;
        }
        function later(delay, callback) {
            const token = generation;
            return QOL.core.Scheduler.scheduleOnce(() => {
                if (token === generation) callback();
            }, delay, featureId);
        }

        // ── Minecraft healthbar constants ──
        const MC_CHARGE_MAX_ANGLES = { 1: 90, 2: 42, 3: 28, 4: 20, 5: 15.5, 6: 13, 7: 10.86 };
        const MC_HP_PER_HALF_SEGMENT = 50;
        const MC_LOW_HEALTH_HALF_SEGMENTS = 4;
        const MC_HEARTS_PER_ROW = 10;
        const MC_MAX_HEART_ROWS = 5;
        // Shield rows stack above HP without its overflow compression. Cap the grid, not the game stat.
        const MC_MAX_BARRIER_HP = MC_MAX_HEART_ROWS * MC_HEARTS_PER_ROW * 2 * MC_HP_PER_HALF_SEGMENT;
        const MC_HEART_ROW_HEIGHT_PX = 22;
        const MC_SOULS_BAR_MAX_HEIGHT_PX = 52;
        const MC_FOOD_PERCENT_PER_HALF = 5;
        const MC_TICK_INTERVAL_MS = 50;
        const MC_MODIFIER_THROTTLE_MS = 500;
        const MC_BLINK_INTERVAL_S = 0.1;
        const MC_BLINK_PHASE_COUNT = 4;
        const MC_JIGGLE_INTERVAL_S = 0.05;
        const MC_JIGGLE_CHANCE = 0.5;
        const MC_HEALING_WAVE_STEP_S = 0.05;
        const MC_HEALING_WAVE_PAUSE_S = 0.5;

        // ── Minecraft Healthbar ──

        function readSources(heartsRoot) {
            const canvas = P.isAlive(heartsRoot) ? heartsRoot.GetParent() : null;
            if (!P.isAlive(canvas)) return null;
            const heartsBox = P.findChild(heartsRoot, "MinecraftHeartsContainer");
            const shieldBox = P.findChild(heartsRoot, "MinecraftShieldHeartsContainer");
            const armorBox = P.findChild(heartsRoot, "MinecraftArmorHeartsContainer");
            const xpBox = P.findChild(heartsRoot, "MinecraftXPBarContainer");
            const hotbar = P.findChild(heartsRoot, "MinecraftHotbarContainer");
            const content = P.findChild(canvas, "HealthBarContent");
            const bars = P.findChild(content || canvas, "hud_health_bars");
            const barLine = P.findChildByClass(bars, "health_bar_line");
            const barBorder = P.findChildByClass(barLine, "health_bar_border");
            const numbersBox = P.findChild(heartsBox, "MinecraftHeartsHealthNumbersContainer");
            const numbers = P.findChild(numbersBox, "MinecraftHeartsHealthNumbers");
            return {
                canvas, heartsRoot, heartsBox, shieldBox, armorBox,
                armor: P.findChild(armorBox, "MinecraftArmorHearts"),
                hearts: P.findChild(heartsBox, "MinecraftHearts") || P.findChild(heartsRoot, "MinecraftHearts"),
                shieldHearts: P.findChild(shieldBox, "MinecraftShieldHearts"),
                food: P.findChild(heartsBox, "MinecraftFoodContainer") || P.findChild(heartsRoot, "MinecraftFoodContainer"),
                nativeNumbers: P.findChild(canvas, "HealthRegenAndTotal"),
                bars, barBorder,
                percent: P.findChild(numbers || heartsBox || canvas, "MinecraftHealthPercent"),
                xpFill: P.findChild(xpBox || heartsRoot, "MinecraftXPBarFill"),
                xpLevel: P.findChild(xpBox || heartsRoot, "MinecraftXPLevelLabel"),
                totem: P.findChild(hotbar || canvas, "MinecraftTotemContainer") || P.findChild(heartsRoot, "MinecraftTotemContainer")
            };
        }

        function mountHeartsRoot(hud) {
            const canvas = canvasResolver.resolve(hud);
            if (!P.isAlive(canvas)) return null;
            const existing = P.findChild(canvas, "MinecraftHeartsRoot");
            if (P.isAlive(existing)) return existing;
            if (mountedHeartsRoot && P.isAlive(mountedHeartsRoot)) {
                mountedHeartsRoot.DeleteAsync(0);
            }
            mountedHeartsRoot = null;
            const panel = $.CreatePanel("Panel", canvas, "MinecraftHeartsRoot", { hittest: "false" });
            if (!P.isAlive(panel)) return null;
            if (typeof panel.BLoadLayoutSnippet === "function") {
                if (!panel.BLoadLayoutSnippet("QolMinecraftHeartsRoot")) {
                    panel.DeleteAsync(0);
                    return null;
                }
            }
            const content = P.findChild(canvas, "HealthBarContent");
            if (P.isAlive(content) && typeof canvas.MoveChildBefore === "function") {
                canvas.MoveChildBefore(panel, content);
            }
            mountedHeartsRoot = panel;
            return rootResolver.resolve(hud, true) || panel;
        }

        function McResolveHudRoot(hud) {
            let heartsRoot = rootResolver.resolve(hud);
            if (!P.isAlive(heartsRoot)) {
                heartsRoot = mountHeartsRoot(hud);
            }
            if (sources && sources.heartsRoot === heartsRoot && heartsRoot.GetParent() === sources.canvas && P.isAlive(sources.canvas) &&
                (!sources.nativeNumbers || (P.isAlive(sources.nativeNumbers) && sources.nativeNumbers.GetParent() === sources.canvas))) {
                return sources.canvas;
            }
            const currentSources = readSources(heartsRoot);
            if (!currentSources) {
                if (sources) McResetRuntime();
                return null;
            }
            const current = Object.values(currentSources);
            if (current.some((owner, index) => owner !== sourceGeneration[index])) {
                McResetRuntime(heartsRoot);
                sourceGeneration = current;
            }
            sources = currentSources;
            return sources.canvas;
        }

        function McResetRuntime(keepHeartsRoot = null) {
            generation++;
            if (state.mcHeartsBlinkTimer !== null) {
                state.mcHeartsBlinkTimer.stop();
                state.mcHeartsBlinkTimer = null;
            }
            if (state.mcLowHealthJiggleTimer !== null) {
                state.mcLowHealthJiggleTimer.stop();
                state.mcLowHealthJiggleTimer = null;
            }
            if (state.mcHealingWaveTimer !== null) {
                state.mcHealingWaveTimer.stop();
                state.mcHealingWaveTimer = null;
            }
            heartsTree.clear();
            barrierTree.clear();
            armorTree.clear();
            armorHearts.length = 0;
            for (const [panel, text] of ownedText) if (P.isAlive(panel)) panel.text = text;
            ownedText.clear();
            releaseFood();
            imageSignatures.clear();
            fillStates.clear();
            lastFoodPercent = null;
            lastBarrierCurRaw = lastBarrierMaxRaw = undefined;
            lastBarrierResult = null;
            if (mountedHeartsRoot && mountedHeartsRoot !== keepHeartsRoot) {
                if (P.isAlive(mountedHeartsRoot)) mountedHeartsRoot.DeleteAsync(0);
                mountedHeartsRoot = null;
            }
            if (!keepHeartsRoot) {
                canvasResolver.reset();
                rootResolver.reset();
            }
            chargeResolver.reset();
            for (const [owner, properties] of ownedStyles) {
                for (const property of properties) P.clearStyleProperty(owner, property);
            }
            ownedStyles.clear();
            sourceGeneration = [];
            modifierCore = null;
            modifierSources = [];
            pendingCache.clear();
            idBindings.clear();
            classBindings.clear();
            healthLabels = xpSample = dashCache = null;
            sources = null;
            contextRoot = null;
            Object.assign(state, createState());
            runtimeRoot = null;
        }

        function McCanAnimate() {
            if (IsPanelValid(runtimeRoot) && (runtimeRoot === contextRoot || runtimeRoot.GetParent() === contextRoot || belongs(runtimeRoot, contextRoot)) &&
                (!QOL.core.hud.isInHideout(contextRoot) || QOL.core.hud.isGameplayHudShown(contextRoot)) &&
                sourceGeneration.every(panel => !panel || panel === runtimeRoot || panel.GetParent() === runtimeRoot || belongs(panel, runtimeRoot)) &&
                sources && rootResolver.resolve(P.findHud(contextRoot)) === sources.heartsRoot &&
                sources.heartsRoot.GetParent() === runtimeRoot) return true;
            McResetRuntime();
            return false;
        }

        function McStartHeartsBlink() {
            if (state.mcHeartsBlinkTimer !== null) {
                state.mcHeartsBlinkTimer.stop();
                state.mcHeartsBlinkTimer = null;
            }
            state.mcHeartsBlinking = true;
            state.mcHeartsBlinkPhase = 0;
            function scheduleNextPhase() {
                state.mcHeartsBlinkTimer = later(MC_BLINK_INTERVAL_S, function () {
                    state.mcHeartsBlinkTimer = null;
                    if (!state.mcHeartsBlinking) { state.mcHeartsBlinkTimer = null; return; }
                    if (!McCanAnimate()) return;
                    state.mcHeartsBlinkPhase += 1;
                    if (state.mcHeartsBlinkPhase >= MC_BLINK_PHASE_COUNT) {
                        state.mcHeartsBlinking = false;
                        state.mcHeartsBlinkTimer = null;
                        return;
                    }
                    scheduleNextPhase();
                });
            }
            scheduleNextPhase();
        }

        function McLowHealthJiggleTick() {
                    let hearts = state.mcHeartSlots;
            if (!hearts || hearts.length === 0) return;
            let visibleCount = Math.min(state.mcLastVisibleHeartsCount, hearts.length);
            for (let i = 0; i < visibleCount; i += 1) {
                let heart = hearts[i];
                if (Math.random() < MC_JIGGLE_CHANCE) {
                    if (heart.BHasClass("LoweredHeart")) heart.RemoveClass("LoweredHeart");
                    else heart.AddClass("LoweredHeart");
                }
            }
        }

        function McResetAllHeartsPosition() {
                    if (!state.mcHeartSlots || state.mcHeartSlots.length === 0) return;
            for (let i = 0; i < state.mcHeartSlots.length; i += 1) {
                state.mcHeartSlots[i].RemoveClass("RaisedHeart");
                state.mcHeartSlots[i].RemoveClass("LoweredHeart");
            }
        }

        function McSetLowHealthJiggleEnabled(enabled) {
            if (enabled) {
                if (state.mcLowHealthJiggleActive) return;
                state.mcLowHealthJiggleActive = true;
                function scheduleNext() {
                    state.mcLowHealthJiggleTimer = later(MC_JIGGLE_INTERVAL_S, function () {
                        state.mcLowHealthJiggleTimer = null;
                        if (!state.mcLowHealthJiggleActive) { state.mcLowHealthJiggleTimer = null; return; }
                        if (!McCanAnimate()) return;
                        McLowHealthJiggleTick();
                        scheduleNext();
                    });
                }
                scheduleNext();
            } else {
                if (!state.mcLowHealthJiggleActive) return;
                state.mcLowHealthJiggleActive = false;
                if (state.mcLowHealthJiggleTimer !== null) {
                    state.mcLowHealthJiggleTimer.stop();
                    state.mcLowHealthJiggleTimer = null;
                }
                McResetAllHeartsPosition();
            }
        }

        function McHealingWaveTick() {
            if (!McCanAnimate()) return;
                    let hearts = state.mcHeartSlots;
            if (!hearts || hearts.length === 0) return;
            let visibleCount = Math.min(state.mcLastVisibleHeartsCount, hearts.length);
            if (visibleCount === 0) return;
            if (state.mcHealingWaveCurrentIndex > visibleCount) state.mcHealingWaveCurrentIndex = 0;
            if (state.mcHealingWaveCurrentIndex > 0) hearts[state.mcHealingWaveCurrentIndex - 1].RemoveClass("RaisedHeart");
            if (state.mcHealingWaveCurrentIndex >= visibleCount) {
                state.mcHealingWaveTimer = later(MC_HEALING_WAVE_PAUSE_S, function () {
                    state.mcHealingWaveTimer = null;
                    if (!state.mcHealingWaveActive) { state.mcHealingWaveTimer = null; return; }
                    state.mcHealingWaveCurrentIndex = 0;
                    McHealingWaveTick();
                });
                return;
            }
            hearts[state.mcHealingWaveCurrentIndex].AddClass("RaisedHeart");
            state.mcHealingWaveCurrentIndex += 1;
            state.mcHealingWaveTimer = later(MC_HEALING_WAVE_STEP_S, function () {
                state.mcHealingWaveTimer = null;
                if (!state.mcHealingWaveActive) { state.mcHealingWaveTimer = null; return; }
                McHealingWaveTick();
            });
        }

        function McSetHealingWaveEnabled(enabled) {
            if (enabled) {
                if (state.mcHealingWaveActive) return;
                if (state.mcLowHealthJiggleActive) return;
                state.mcHealingWaveActive = true;
                state.mcHealingWaveCurrentIndex = 0;
                McResetAllHeartsPosition();
                McHealingWaveTick();
            } else {
                if (!state.mcHealingWaveActive) return;
                state.mcHealingWaveActive = false;
                if (state.mcHealingWaveTimer !== null) {
                    state.mcHealingWaveTimer.stop();
                    state.mcHealingWaveTimer = null;
                }
                McResetAllHeartsPosition();
            }
        }

        function refreshModifierSources(core) {
            if (core === modifierCore && (P.isAlive(modifierSources[0]) || P.isAlive(modifierSources[1]))) return;
            modifierCore = core;
            const gameplay = P.findChild(core, "gameplay_hud");
            const alive = P.findChild(gameplay, "gameplay_hud_alive");
            const center = P.findChild(P.findChild(alive, "status_bars"), "hud_modifiers");
            const aura = P.findChild(P.findChildByClass(gameplay, "clamp_width"), "hud_aura_modifiers");
            if (modifierSources[0] !== center || modifierSources[1] !== aura) {
                modifierSources = [center, aura];
                state.mcCheckModifierNextMs = 0;
            }
        }

        function McCheckModifierActive(name) {
            for (const owner of modifierSources) {
                if (!P.isAlive(owner) || owner.GetChildCount() === 0) continue;
                for (const label of U.FindPanelsByClass(owner, "modifier_name")) {
                    const text = label.text || "";
                    if (text.toUpperCase().includes(name)) return true;
                }
            }
            return false;
        }

        function McEnsureHeartsCapacity(hudRoot, heartsNeeded) {
            const container = sources && sources.hearts;
            if (heartsNeeded <= 0 || !P.isAlive(container)) return false;
            let heartsNeededRowCount = Math.ceil(heartsNeeded / MC_HEARTS_PER_ROW);
            if (state.mcHeartsCapacity >= heartsNeeded && state.mcHeartSlots.length >= state.mcHeartsCapacity && state.mcHeartsRowCount === heartsNeededRowCount) return true;
            heartsTree.clear();
            state.mcHeartSlots = [];
            state.mcHeartContainerImages = [];
            state.mcHeartHealingImages = [];
            state.mcHeartDeferredImages = [];
            state.mcHeartFillImages = [];
            state.mcHeartsCapacity = heartsNeeded;
            state.mcLastVisibleHeartsCount = 0;
            state.mcLastIsBlinkOn = null;
            state.mcLastContainerHeartsNeeded = -1;
            state.mcLastContainerLastSlotIsHalf = null;
            state.mcLastFillFullHearts = -1;
            state.mcLastFillHasHalf = null;
            state.mcLastFillAfflicted = null;
            state.mcLastDeferredFullHearts = -1;
            state.mcLastDeferredHasHalf = null;
            state.mcLastDeferredStartSlots = -1;
            state.mcLastHealingFullHearts = -1;
            state.mcLastHealingHasHalf = null;
            state.mcLastHealingStartSlots = -1;
            let currentRow = null;
            let heartsInCurrentRow = 0;
            let rowPanels = [];
            function ensureRow() {
                if (currentRow === null || heartsInCurrentRow >= MC_HEARTS_PER_ROW) {
                    currentRow = heartsTree.create("Panel", container);
                    currentRow.AddClass("HeartsRow");
                    let firstChild = container.GetChild(0);
                    if (firstChild && firstChild !== currentRow) container.MoveChildBefore(currentRow, firstChild);
                    rowPanels.push(currentRow);
                    heartsInCurrentRow = 0;
                }
            }
            for (let i = 0; i < heartsNeeded; i += 1) {
                ensureRow();
                let slot = heartsTree.create("Panel", currentRow);
                slot.AddClass("HeartSlot");
                let containerImg = heartsTree.create("Image", slot);
                containerImg.AddClass("HeartContainer");
                setImage(containerImg, "s2r://panorama/images/minecraft/container_8x_png.vtex");
                let healingImg = heartsTree.create("Image", slot);
                healingImg.AddClass("HeartHealing");
                healingImg.style.visibility = "collapse";
                let frozenImg = heartsTree.create("Image", slot);
                frozenImg.AddClass("HeartDeferred");
                frozenImg.style.visibility = "collapse";
                let fillImg = heartsTree.create("Image", slot);
                fillImg.AddClass("HeartFill");
                fillImg.style.visibility = "collapse";
                state.mcHeartSlots.push(slot);
                state.mcHeartContainerImages.push(containerImg);
                state.mcHeartHealingImages.push(healingImg);
                state.mcHeartDeferredImages.push(frozenImg);
                state.mcHeartFillImages.push(fillImg);
                heartsInCurrentRow += 1;
            }
            state.mcHeartsRowCount = rowPanels.length;
            if (rowPanels.length > MC_MAX_HEART_ROWS) {
                let marginTop = ((MC_MAX_HEART_ROWS * MC_HEART_ROW_HEIGHT_PX) / rowPanels.length) - MC_HEART_ROW_HEIGHT_PX;
                for (let j = 0; j < rowPanels.length - 1; j += 1) rowPanels[j].style.marginTop = marginTop + "px";
            }
            return true;
        }

        function McEnsureBarrierHeartsCapacity(hudRoot, heartsNeeded) {
            const container = sources && sources.shieldHearts;
            if (heartsNeeded <= 0 || !P.isAlive(container) || !P.isAlive(sources.shieldBox)) return false;
            // >=, not ==. heartsNeeded here is derived from total BARRIER, parsed off the
            // shield bar's max label — and unlike total health that is not stable: bullet
            // armour and shield items change it, and it can differ per shield application.
            // With an equality test, a max that oscillates between two values ran
            // RemoveAndDeleteChildren plus 3 CreatePanel per heart on every oscillation,
            // up to 5 times a second. Panel construction is the most expensive single
            // operation in Panorama, and shields are churning hardest mid-teamfight.
            //
            // The main heart path already gets this right (McEnsureHeartsCapacity uses
            // >=), and over-allocated slots are harmless: the render loop collapses any
            // slot past fullHearts, and isLastSlot compares against heartsNeeded rather
            // than the array length, so a longer array still indexes correctly.
            if (state.mcBarrierHeartsCapacity >= heartsNeeded && state.mcBarrierHeartsPanels.length >= state.mcBarrierHeartsCapacity) return true;
            barrierTree.clear();
            state.mcBarrierHeartsPanels = [];
            state.mcBarrierHeartContainerImages = [];
            state.mcBarrierHeartFillImages = [];
            state.mcBarrierHeartsCapacity = heartsNeeded;
            let currentRow = null;
            let heartsInCurrentRow = 0;
            function ensureRow() {
                if (currentRow === null || heartsInCurrentRow >= MC_HEARTS_PER_ROW) {
                    currentRow = barrierTree.create("Panel", container);
                    currentRow.AddClass("HeartsRow");
                    let firstChild = container.GetChild(0);
                    if (firstChild && firstChild !== currentRow) container.MoveChildBefore(currentRow, firstChild);
                    heartsInCurrentRow = 0;
                }
            }
            for (let i = 0; i < heartsNeeded; i += 1) {
                ensureRow();
                let slot = barrierTree.create("Panel", currentRow);
                slot.AddClass("HeartSlot");
                let containerImg = barrierTree.create("Image", slot);
                containerImg.AddClass("HeartContainer");
                setImage(containerImg, "s2r://panorama/images/minecraft/container_8x_png.vtex");
                let fillImg = barrierTree.create("Image", slot);
                fillImg.AddClass("HeartFill");
                fillImg.style.visibility = "collapse";
                state.mcBarrierHeartsPanels.push(slot);
                state.mcBarrierHeartContainerImages.push(containerImg);
                state.mcBarrierHeartFillImages.push(fillImg);
                heartsInCurrentRow += 1;
            }
            return true;
        }

        function renderHeartFill(fill, index, fullHearts, hasHalfHeart, texturePrefix) {
            const nextKind = index < fullHearts ? "full" : (index === fullHearts && hasHalfHeart ? "half" : "empty");
            const nextKey = nextKind === "empty" ? "empty" : (nextKind + "|" + texturePrefix);
            if (fillStates.get(fill) === nextKey) return;
            fillStates.set(fill, nextKey);
            fill.RemoveClass("full"); fill.RemoveClass("half"); fill.RemoveClass("empty");
            if (nextKind === "full") {
                fill.AddClass("full"); fill.style.visibility = "visible";
                setImage(fill, "s2r://panorama/images/minecraft/" + texturePrefix + "full_8x_png.vtex");
            } else if (nextKind === "half") {
                fill.AddClass("half"); fill.style.visibility = "visible";
                setImage(fill, "s2r://panorama/images/minecraft/" + texturePrefix + "half_8x_png.vtex");
            } else {
                fill.AddClass("empty"); fill.style.visibility = "collapse";
            }
        }

        function McUpdateHearts(trueHp, totalHp, afflicted) {
                    let hudRoot = runtimeRoot;
            if (!hudRoot) return;
            let isBlinkOn = state.mcHeartsBlinking && (state.mcHeartsBlinkPhase % 2 === 0);
            let totalHalfSegments = Math.max(0, Math.ceil(totalHp / MC_HP_PER_HALF_SEGMENT));
            let heartsNeeded = Math.max(1, Math.ceil(totalHalfSegments / 2));
            let currentHalfSegments = Math.ceil(trueHp / MC_HP_PER_HALF_SEGMENT);
            if (currentHalfSegments < 0) currentHalfSegments = 0;
            if (currentHalfSegments > totalHalfSegments) currentHalfSegments = totalHalfSegments;
            let fullHearts = Math.floor(currentHalfSegments / 2);
            let hasHalfHeart = (currentHalfSegments % 2) === 1;
            if (!McEnsureHeartsCapacity(hudRoot, heartsNeeded)) return;
            let lastSlotIsHalf = (totalHalfSegments % 2) === 1;
            if (isBlinkOn !== state.mcLastIsBlinkOn || heartsNeeded !== state.mcLastContainerHeartsNeeded || lastSlotIsHalf !== state.mcLastContainerLastSlotIsHalf) {
                state.mcLastIsBlinkOn = isBlinkOn;
                state.mcLastContainerHeartsNeeded = heartsNeeded;
                state.mcLastContainerLastSlotIsHalf = lastSlotIsHalf;
                for (let i = 0; i < state.mcHeartSlots.length; i += 1) {
                    let slot = state.mcHeartSlots[i];
                    let container = state.mcHeartContainerImages[i];
                    if (i >= heartsNeeded) { slot.style.visibility = "collapse"; continue; }
                    slot.style.visibility = "visible";
                    let isLastSlot = lastSlotIsHalf && (i === heartsNeeded - 1);
                    if (isLastSlot) setImage(container, isBlinkOn ? "s2r://panorama/images/minecraft/container_blinking_half_8x_png.vtex" : "s2r://panorama/images/minecraft/container_half_8x_png.vtex");
                    else setImage(container, isBlinkOn ? "s2r://panorama/images/minecraft/container_blinking_8x_png.vtex" : "s2r://panorama/images/minecraft/container_8x_png.vtex");
                }
            }
            if (fullHearts !== state.mcLastFillFullHearts || hasHalfHeart !== state.mcLastFillHasHalf || afflicted !== state.mcLastFillAfflicted) {
                state.mcLastFillFullHearts = fullHearts;
                state.mcLastFillHasHalf = hasHalfHeart;
                state.mcLastFillAfflicted = afflicted;
                let texturePrefix = afflicted ? "poisoned_" : "";
                for (let i = 0; i < state.mcHeartFillImages.length; i += 1) {
                    renderHeartFill(state.mcHeartFillImages[i], i, fullHearts, hasHalfHeart, texturePrefix);
                }
            }
            state.mcLastVisibleHeartsCount = heartsNeeded;
        }

        function McUpdateDeferredHearts(trueHp, deferredDamage, totalHp) {
                    if (state.mcHeartDeferredImages.length === 0) return;
            let totalHalfSegments = Math.max(0, Math.ceil(totalHp / MC_HP_PER_HALF_SEGMENT));
            let trueHalfSegs = Math.ceil(trueHp / MC_HP_PER_HALF_SEGMENT);
            let deferredHalfSegs = deferredDamage > 0 ? Math.ceil(deferredDamage / MC_HP_PER_HALF_SEGMENT) : 0;
            let orangeHalfSegments = trueHalfSegs + deferredHalfSegs;
            if (orangeHalfSegments < 0) orangeHalfSegments = 0;
            if (orangeHalfSegments > totalHalfSegments) orangeHalfSegments = totalHalfSegments;
            let fullHearts = Math.floor(orangeHalfSegments / 2);
            let hasHalfHeart = (orangeHalfSegments % 2) === 1;
            let fillFullSlots = Math.floor(Math.ceil(trueHp / MC_HP_PER_HALF_SEGMENT) / 2);
            if (fullHearts === state.mcLastDeferredFullHearts && hasHalfHeart === state.mcLastDeferredHasHalf && fillFullSlots === state.mcLastDeferredStartSlots) return;
            state.mcLastDeferredFullHearts = fullHearts;
            state.mcLastDeferredHasHalf = hasHalfHeart;
            state.mcLastDeferredStartSlots = fillFullSlots;
            for (let i = 0; i < state.mcHeartDeferredImages.length; i += 1) {
                let deferred = state.mcHeartDeferredImages[i];
                if (i < fillFullSlots) {
                    if (fillStates.get(deferred) !== "collapsed") {
                        deferred.style.visibility = "collapse";
                        fillStates.set(deferred, "collapsed");
                    }
                    continue;
                }
                renderHeartFill(deferred, i, fullHearts, hasHalfHeart, "orange_");
            }
        }

        function McUpdateHealingHearts(currentHp, healingHp, totalHp) {
                    if (state.mcHeartHealingImages.length === 0) return;
            let totalHalfSegments = Math.max(0, Math.ceil(totalHp / MC_HP_PER_HALF_SEGMENT));
            let healingHalfSegments = Math.ceil(healingHp / MC_HP_PER_HALF_SEGMENT);
            if (healingHalfSegments < 0) healingHalfSegments = 0;
            if (healingHalfSegments > totalHalfSegments) healingHalfSegments = totalHalfSegments;
            let fullHearts = Math.floor(healingHalfSegments / 2);
            let hasHalfHeart = (healingHalfSegments % 2) === 1;
            let healingStartSlots = Math.floor(Math.ceil(currentHp / MC_HP_PER_HALF_SEGMENT) / 2);
            if (fullHearts === state.mcLastHealingFullHearts && hasHalfHeart === state.mcLastHealingHasHalf && healingStartSlots === state.mcLastHealingStartSlots) return;
            state.mcLastHealingFullHearts = fullHearts;
            state.mcLastHealingHasHalf = hasHalfHeart;
            state.mcLastHealingStartSlots = healingStartSlots;
            for (let i = 0; i < state.mcHeartHealingImages.length; i += 1) {
                let healing = state.mcHeartHealingImages[i];
                if (i < healingStartSlots) {
                    if (fillStates.get(healing) !== "collapsed") {
                        healing.style.visibility = "collapse";
                        fillStates.set(healing, "collapsed");
                    }
                    continue;
                }
                renderHeartFill(healing, i, fullHearts, hasHalfHeart, "green_");
            }
        }

        function McUpdateBarrierHearts(currentBarrier, totalBarrier, hasBarrier) {
                    let hudRoot = runtimeRoot;
            if (!hudRoot) return;
            if (!hasBarrier) {
                if ((sources && sources.shieldBox)) ownStyle((sources && sources.shieldBox), 'visibility', "collapse");
                state.mcLastBarrierFullHearts = -1;
                state.mcLastBarrierHasHalf = null;
                state.mcLastBarrierLastSlotIsHalf = null;
                state.mcLastBarrierHeartsNeeded = -1;
                return;
            }
            let totalHalfSegments = Math.ceil(totalBarrier / MC_HP_PER_HALF_SEGMENT);
            let heartsNeeded = Math.ceil(totalHalfSegments / 2);
            if (!McEnsureBarrierHeartsCapacity(hudRoot, heartsNeeded)) return;
            ownStyle((sources && sources.shieldBox), 'visibility', "visible");
            let lastSlotIsHalf = (totalHalfSegments % 2) === 1;
            let currentHalfSegments = Math.ceil(currentBarrier / MC_HP_PER_HALF_SEGMENT);
            let fullHearts = Math.floor(currentHalfSegments / 2);
            let hasHalfHeart = (currentHalfSegments % 2) === 1;
            // heartsNeeded belongs in this signature because the loop below uses it to
            // decide which slots are surplus and must be collapsed. It was left out
            // while capacity was rebuilt on every change of it — the teardown masked
            // the omission. Now that capacity only grows, a barrier maximum that drops
            // within the existing capacity (500→300 while the barrier is empty) leaves
            // fullHearts, hasHalfHeart and lastSlotIsHalf all unchanged, so the early
            // return fires and the two surplus heart outlines stay on screen. The main
            // heart path already includes its own count for the same reason
            // (McUpdateHearts / mcLastContainerHeartsNeeded).
            if (fullHearts === state.mcLastBarrierFullHearts &&
                hasHalfHeart === state.mcLastBarrierHasHalf &&
                lastSlotIsHalf === state.mcLastBarrierLastSlotIsHalf &&
                heartsNeeded === state.mcLastBarrierHeartsNeeded) return;
            state.mcLastBarrierFullHearts = fullHearts;
            state.mcLastBarrierHasHalf = hasHalfHeart;
            state.mcLastBarrierLastSlotIsHalf = lastSlotIsHalf;
            state.mcLastBarrierHeartsNeeded = heartsNeeded;
            for (let i = 0; i < state.mcBarrierHeartsPanels.length; i += 1) {
                let container = state.mcBarrierHeartContainerImages[i];
                let fill = state.mcBarrierHeartFillImages[i];
                // Capacity only grows now (see McEnsureBarrierHeartsCapacity), so the
                // array can be longer than heartsNeeded. Collapse the whole surplus
                // slot: collapsing only its fill would leave a visible empty heart
                // outline from a barrier maximum the player no longer has.
                let slot = state.mcBarrierHeartsPanels[i];
                if (i >= heartsNeeded) {
                    if (slot) slot.style.visibility = "collapse";
                    continue;
                }
                if (slot) slot.style.visibility = "visible";
                let isLastSlot = lastSlotIsHalf && (i === heartsNeeded - 1);
                setImage(container, isLastSlot ? "s2r://panorama/images/minecraft/container_half_8x_png.vtex" : "s2r://panorama/images/minecraft/container_8x_png.vtex");
                renderHeartFill(fill, i, fullHearts, hasHalfHeart, "absorption_");
            }
        }

        // Source: ProgressBarWithMiddle native parents in hud_health.xml and
        // their .ProgressBarMiddle children in native hud_health.css. Historical
        // guessed "*_Middle" IDs are not a Panorama contract.
        function readPendingFraction(hudRoot, id, nowMs) {
            let entry = pendingCache.get(id);
            if (!entry || !P.isAlive(entry.bar) || !P.isAlive(entry.middle)) {
                const bar = P.findChild(sources && sources.barBorder, id);
                const middle = P.findChildByClass(bar, "ProgressBarMiddle");
                entry = { bar, middle, nextMs: 0, value: 0 };
                pendingCache.set(id, entry);
            }
            const { bar, middle } = entry;
            if (!P.isAlive(bar) || !P.isAlive(middle)) return 0;
            const now = Number(nowMs) || 0;
            if (now > 0 && now < entry.nextMs) return entry.value;
            entry.nextMs = now + 100;
            const part = Number(middle.actuallayoutheight);
            const whole = Number(bar.actuallayoutheight);
            if (part >= 0 && whole > 0) {
                entry.value = Math.max(0, Math.min(1, part / whole));
                return entry.value;
            }
            const height = String(middle.style && middle.style.height || "");
            entry.value = height.endsWith("%") ? Math.max(0, Math.min(1, parseFloat(height) / 100 || 0)) : 0;
            return entry.value;
        }
        function McParseDeferredDamage(hudRoot, nowMs) { return readPendingFraction(hudRoot, "pending_incoming_damage", nowMs); }
        function McParseIncomingHeal(hudRoot, nowMs) { return readPendingFraction(hudRoot, "pending_incoming_heal", nowMs); }

        function renderArmor(amount) {
            const box = sources && sources.armorBox, parent = sources && sources.armor;
            if (!P.isAlive(box) || !P.isAlive(parent)) return;
            ownStyle(box, "visibility", amount > 0 ? "visible" : "collapse");
            const halfSegments = Math.max(0, Math.ceil(amount / MC_HP_PER_HALF_SEGMENT));
            const count = Math.ceil(halfSegments / 2);
            for (let i = 0; i < count; i++) {
                if (armorHearts[i]) continue;
                const row = armorTree.child(parent, "Panel", "QOLMcArmorRow" + Math.floor(i / MC_HEARTS_PER_ROW));
                const slot = armorTree.child(row, "Panel", "QOLMcArmorSlot" + i);
                const backer = armorTree.child(slot, "Image", "QOLMcArmorBacker" + i);
                const fill = armorTree.child(slot, "Image", "QOLMcArmorFill" + i);
                if (![row, slot, backer, fill].every(P.isAlive)) throw new Error("Minecraft armor creation failed");
                row.AddClass("HeartsRow"); slot.AddClass("HeartSlot"); slot.AddClass("ArmorHeart");
                backer.AddClass("HeartContainer"); fill.AddClass("HeartFill");
                armorHearts.push({ row, slot, backer, fill, rowVisible: null, slotVisible: null });
            }
            for (let i = 0; i < armorHearts.length; i++) {
                const heart = armorHearts[i];
                const { row, slot, backer, fill } = heart;
                const visible = i < count, half = visible && i === count - 1 && halfSegments % 2 === 1;
                if (i % MC_HEARTS_PER_ROW === 0 && heart.rowVisible !== visible) {
                    row.visible = visible;
                    heart.rowVisible = visible;
                }
                if (heart.slotVisible !== visible) {
                    slot.visible = visible;
                    heart.slotVisible = visible;
                }
                P.setClass(slot, "half", half);
                if (!visible) continue;
                setImage(backer, "s2r://panorama/images/minecraft/" + (half ? "armor_half_empty" : "armor_empty") + "_8x_png.vtex");
                setImage(fill, "s2r://panorama/images/minecraft/" + (half ? "armor_half" : "armor_full") + "_8x_png.vtex");
            }
        }

        function McReadHealthValues() {
            if (!healthLabels || !P.isAlive(healthLabels.current) || !P.isAlive(healthLabels.total)) {
                const group = P.findChildByClass(sources.nativeNumbers, "healthContainer");
                const current = P.findChildByClass(group, "currentHealthLabel");
                const total = P.findChildByClass(group, "totalHealthLabel");
                healthLabels = { current, total, lastCur: undefined, lastTot: undefined, lastVal: null };
            }
            const { current, total } = healthLabels;
            if (!P.isAlive(current) || !P.isAlive(total)) return null;
            const curRaw = current.text, totRaw = total.text;
            if (curRaw === healthLabels.lastCur && totRaw === healthLabels.lastTot) return healthLabels.lastVal;
            healthLabels.lastCur = curRaw;
            healthLabels.lastTot = totRaw;
            const parse = raw => {
                const text = String(raw || "").replace(/[^0-9]/g, "");
                return text ? Number(text) : NaN;
            };
            const hp = parse(curRaw), max = parse(totRaw);
            healthLabels.lastVal = Number.isFinite(hp) && Number.isFinite(max) && max > 0
                ? { currentHealth: hp, totalHealth: max } : null;
            return healthLabels.lastVal;
        }

        function McComputeHealthState(currentHealth, totalHealth, hudRoot, nowMs) {
            let deferredFraction = McParseDeferredDamage(hudRoot, nowMs);
            let deferredDamage = Math.round(deferredFraction * totalHealth);
            let trueCurrentHealth = Math.max(0, currentHealth - deferredDamage);
            let incomingHealFraction = McParseIncomingHeal(hudRoot, nowMs);
            let incomingHealAmount = Math.round(incomingHealFraction * totalHealth);
            let healingHealth = Math.min(totalHealth, currentHealth + incomingHealAmount);
            let currentHalfSegments = Math.ceil(trueCurrentHealth / MC_HP_PER_HALF_SEGMENT);
            let effectiveHalfSegments = Math.ceil(currentHealth / MC_HP_PER_HALF_SEGMENT);
            let hasIncomingHeal = incomingHealAmount > 0;
            return { deferredDamage: deferredDamage, trueCurrentHealth: trueCurrentHealth, healingHealth: healingHealth, currentHalfSegments: currentHalfSegments, effectiveHalfSegments: effectiveHalfSegments, hasIncomingHeal: hasIncomingHeal };
        }

        function readChargeForeground(slot, nowMs) {
            if (P.hasClassToken(slot.fg, "charge_fg") && slot.fg.GetParent() === slot.charge) return slot.fg;
            if (nowMs < slot.nextSearchMs) return null;
            slot.fg = P.findChildByClass(slot.charge, "charge_fg");
            slot.nextSearchMs = slot.fg ? 0 : nowMs + 400;
            return slot.fg;
        }

        function McParseChargesForHunger(hud, nowMs) {
            const c = chargeResolver.resolve(hud);
            const dash = c?.GetParent();
            if (!P.hasClassToken(dash, "ability_element_charges") || dash.paneltype !== "Citadel_AbilityHUDElement_Dash") {
                dashCache = null;
                return null;
            }
            if (dashCache?.container !== c) dashCache = { container: c, count: -1, checkAt: 0, slots: [] };
            const count = c.GetChildCount();
            if (count !== dashCache.count || nowMs >= dashCache.checkAt || dashCache.slots.some(({ charge }) =>
                !P.hasClassToken(charge, "charge") || charge.GetParent() !== c)) {
                dashCache.slots = [];
                for (let i = 0; i < count; i++) {
                    const charge = c.GetChild(i);
                    if (P.hasClassToken(charge, "charge")) {
                        dashCache.slots.push({ charge, fg: null, nextSearchMs: 0 });
                    }
                }
                dashCache.count = count;
                dashCache.checkAt = nowMs + 5000;
            }
            let maxCharges = 0;
            const active = [];
            for (let i = 0; i < dashCache.slots.length; i++) {
                const s = dashCache.slots[i];
                if (s.charge.BHasClass("has_charge")) { active.push(s); maxCharges++; }
            }
            if (!maxCharges) return null;
            const maxAngle = MC_CHARGE_MAX_ANGLES[maxCharges] || 26;
            let totalChargeValue = 0;
            for (let i = 0; i < active.length; i++) {
                const foreground = readChargeForeground(active[i], nowMs);
                if (!foreground) continue;
                if (foreground.BHasClass("finished")) { totalChargeValue += 1; continue; }
                const clip = String(foreground.style.clip || "");
                const match = clip.match(/radial\([^,]+,[^,]+,\s*(-?[\d.]+)deg\s*\)/);
                if (match) totalChargeValue += Math.min(Math.abs(parseFloat(match[1]) || 0) / maxAngle, 1);
            }
            return { percent: Math.round(totalChargeValue / maxCharges * 100), chargesFilled: totalChargeValue, maxCharges };
        }

        function releaseFood() {
            for (const panel of foodOwners) {
                if (P.isAlive(panel)) panel.SetImage("s2r://panorama/images/minecraft/food_8x_png.vtex");
                imageSignatures.delete(panel);
            }
            foodOwners.clear();
            foodCache = null;
            lastFoodPercent = null;
        }

        function McUpdateFood(percent) {
            const food = sources && sources.food;
            if (!P.isAlive(food)) return;
            const count = food.GetChildCount();
            let cacheRebuilt = false;
            if (!foodCache || foodCache.food !== food || foodCache.count !== count) {
                cacheRebuilt = true;
                const icons = [];
                for (let i = 0; i < count; i++) {
                    const ch = food.GetChild(i);
                    if (P.isAlive(ch) && ch.BHasClass("FoodIcon")) icons.push(ch);
                }
                foodCache = { food, count, icons };
                for (const previous of Array.from(foodOwners)) {
                    if (icons.includes(previous)) continue;
                    if (P.isAlive(previous)) previous.SetImage("s2r://panorama/images/minecraft/food_8x_png.vtex");
                    foodOwners.delete(previous); imageSignatures.delete(previous);
                }
            }
            if (!cacheRebuilt && lastFoodPercent === percent) return;
            lastFoodPercent = percent;
            const icons = foodCache.icons;
            const half = Math.round(Math.max(0, Math.min(100, percent)) / MC_FOOD_PERCENT_PER_HALF);
            const full = Math.floor(half / 2), hasHalf = half % 2 === 1;
            for (let index = 0; index < icons.length; index++) {
                const reverse = icons.length - 1 - index;
                const asset = reverse < full ? "food_8x_png" : reverse === full && hasHalf ? "food_half_8x_png" : "food_empty_8x_png";
                setImage(icons[index], "s2r://panorama/images/minecraft/" + asset + ".vtex");
                foodOwners.add(icons[index]);
            }
        }

        function readExperience(core, nowMs) {
            const stats = sourceChild(core, "StatsAndModsContainer", nowMs);
            const lower = sourceChild(stats, "LowerLeft", nowMs);
            const gold = sourceChild(lower, "gold_and_ap_container", nowMs);
            const container = sourceChild(gold, "PlayerLevelContainer", nowMs);
            const player = sourceChild(container, "PlayerLevel", nowMs);
            const group = sourceChild(player, "PlayerLevelContainer", nowMs, P.findChildByClass);
            const souls = sourceChild(group, "Souls", nowMs);
            const fill = sourceChild(souls, "SoulsFill", nowMs);
            const label = sourceChild(group, "PlayerLevelNumber", nowMs);
            // An unclipped bar appears full. Clear only the missing part of the sample.
            let percent = 0, level = "";
            if (P.isAlive(fill)) {
                const value = Number(fill.actuallayoutheight), scale = Number(fill.actualuiscale_y);
                const height = value > 0 && scale > 0 ? value / scale : parseFloat(fill.style.height) || 0;
                percent = Math.max(0, Math.min(100, Math.round(height / MC_SOULS_BAR_MAX_HEIGHT_PX * 100)));
            }
            if (P.isAlive(label)) level = String(parseInt(String(label.text || "").replace(/[^0-9]/g, ""), 10) || 0);
            return { clip: "rect( 0px, " + percent + "%, 100%, 0px )", level, nextMs: nowMs + 250 };
        }

        function McUpdateAnimationState(currentHalfSegments, effectiveHalfSegments, hasIncomingHeal) {
            if (state.mcLastBlinkHalfSegments !== null && effectiveHalfSegments !== state.mcLastBlinkHalfSegments) McStartHeartsBlink();
            state.mcLastBlinkHalfSegments = effectiveHalfSegments;
            let isLowHealth = currentHalfSegments <= MC_LOW_HEALTH_HALF_SEGMENTS;
            McSetLowHealthJiggleEnabled(isLowHealth);
            McSetHealingWaveEnabled(!isLowHealth && hasIncomingHeal);
        }

        function renderTotem(hasRejuvenator) {
            ownStyle(sources && sources.totem, "visibility", hasRejuvenator ? "visible" : "collapse");
        }

        const noBarrier = { hasBarrier: false, current: 0, maximum: 0 };

        function sourceChild(owner, name, nowMs, find = P.findChild) {
            if (!owner) return null;
            const bindings = find === P.findChild ? idBindings : classBindings;
            const cached = bindings.get(name);
            if (cached && cached.owner === owner && nowMs < cached.checkAt) {
                const panel = cached.panel;
                if (!panel) return null;
                if (P.isAlive(panel) && panel.GetParent() === owner &&
                    (find === P.findChild ? panel.id === name : panel.BHasClass(name))) return panel;
            }
            const panel = find(owner, name);
            bindings.set(name, { owner, panel, checkAt: nowMs + (panel ? 5000 : 400) });
            return panel;
        }

        function readBarrier(nowMs) {
            const content = sourceChild(sources.canvas, "HealthBarContent", nowMs);
            const shields = sourceChild(content, "HudShieldsContainer", nowMs);
            if (!P.hasClassToken(shields, "HasBulletShield")) return noBarrier;

            const group = sourceChild(sources.nativeNumbers, "shieldNumbersContainer", nowMs, P.findChildByClass);
            const numbers = sourceChild(group, "BulletShieldNumbers", nowMs);
            const current = sourceChild(numbers, "progress_bar_current", nowMs, P.findChildByClass);
            const maximum = sourceChild(numbers, "progress_bar_max", nowMs, P.findChildByClass);
            if (current?.paneltype !== "Label" || maximum?.paneltype !== "Label") return noBarrier;
            // The native {i:...} bindings are whole integers; only the max label has a slash.
            const curText = current.text, maxText = maximum.text;
            if (curText === lastBarrierCurRaw && maxText === lastBarrierMaxRaw && lastBarrierResult !== null) {
                return lastBarrierResult;
            }
            lastBarrierCurRaw = curText;
            lastBarrierMaxRaw = maxText;
            const value = Number(/^\s*(\d+)\s*$/.exec(curText)?.[1]);
            const total = Number(/^\s*\/\s*(\d+)\s*$/.exec(maxText)?.[1]);
            if (!Number.isFinite(value) || !Number.isFinite(total) ||
                total <= 0 || total > MC_MAX_BARRIER_HP || value > total) {
                lastBarrierResult = noBarrier;
                return noBarrier;
            }
            lastBarrierResult = { hasBarrier: true, current: value, maximum: total };
            return lastBarrierResult;
        }

        function readModel(hud, hudRoot, nowMs, preview) {
            const health = McReadHealthValues() || (preview ? { currentHealth: 750, totalHealth: 1000 } : null);
            if (!health) return null;
            const hp = McComputeHealthState(health.currentHealth, health.totalHealth, hudRoot, nowMs);
            const xpDue = !xpSample || nowMs >= xpSample.nextMs;
            const modifiersDue = nowMs >= state.mcCheckModifierNextMs;
            if (xpDue || modifiersDue) {
                const core = sourceChild(hud, "HudCore", nowMs, P.findChildByClass);
                if (xpDue) xpSample = readExperience(core, nowMs);
                if (modifiersDue) {
                    refreshModifierSources(core);
                    state.mcLastModifierResult = McCheckModifierActive("AFFLICTED");
                    state.mcCheckModifierNextMs = nowMs + MC_MODIFIER_THROTTLE_MS;
                }
            }
            const bars = sources && sources.bars;
            return { ...health, ...hp, afflicted: state.mcLastModifierResult,
                armor: P.isAlive(bars) && bars.BHasClass("ratKingArmorActive") ? readPendingFraction(hudRoot, "ratking_armor_bar", nowMs) * health.totalHealth : 0,
                barrier: readBarrier(nowMs), experience: xpSample,
                hunger: McParseChargesForHunger(hud, nowMs),
                hasRejuvenator: P.isAlive(bars) && bars.BHasClass("HasRejuvenator") };
        }

        function render(model) {
            // currentHealthOverHearts / totalHealthOverHearts retain their native
            // dialog-variable bindings; only the derived percentage is our text.
            const percent = sources && sources.percent;
            ownText(percent, "  [" + Math.floor(model.currentHealth / model.totalHealth * 100) + "%]");
            McUpdateHearts(model.trueCurrentHealth, model.totalHealth, model.afflicted);
            McUpdateHealingHearts(model.currentHealth, model.healingHealth, model.totalHealth);
            McUpdateDeferredHearts(model.trueCurrentHealth, model.deferredDamage, model.totalHealth);
            McUpdateBarrierHearts(model.barrier.current, model.barrier.maximum, model.barrier.hasBarrier);
            renderArmor(model.armor);
            renderTotem(model.hasRejuvenator);
            ownStyle(sources && sources.xpFill, "clip", model.experience.clip);
            ownText(sources && sources.xpLevel, model.experience.level);
            if (model.hunger) McUpdateFood(model.hunger.percent);
            else if (!dashCache && foodOwners.size) releaseFood();
            McUpdateAnimationState(model.currentHalfSegments, model.effectiveHalfSegments, model.hasIncomingHeal);
        }

        function invalidateSignatures() {
            for (const key of Object.keys(state)) {
                if (key.startsWith("mcLast") && key !== "mcLastModifierResult" && key !== "mcLastVisibleHeartsCount") state[key] = null;
            }
            imageSignatures.clear();
            fillStates.clear();
            lastFoodPercent = null;
            lastBarrierCurRaw = lastBarrierMaxRaw = undefined;
            lastBarrierResult = null;
        }

        function UpdateMinecraftHealthbar(root, cfg, nowMs, enabled) {
            const hud = P.findHud(root);
            const preview = QOL.presentation.preview.selected(hud, "healthbar");
            if (!enabled || !P.isAlive(root) || (QOL.core.hud.isInHideout(root) && !QOL.core.hud.isGameplayHudShown(root) && !preview)) { McResetRuntime(); return; }
            if (runtimeRoot && contextRoot !== root) McResetRuntime();
            const now = Number(nowMs) || 0;
            if (now < state.mcNextUpdateMs) return;
            const hudRoot = McResolveHudRoot(hud);
            if (!P.isAlive(hudRoot)) { state.mcNextUpdateMs = now + 400; return; }
            runtimeRoot = hudRoot;
            contextRoot = root;
            const model = readModel(hud, hudRoot, now, preview);
            if (!model) {
                // Missing bindings are unavailable data, never the previous HP.
                // Release derived content/animations and keep a bounded retry.
                McResetRuntime(sources?.heartsRoot || null);
                state.mcNextUpdateMs = now + 200;
                return;
            }
            try {
                render(model);
                state.mcWasEnabled = true;
                state.mcNextUpdateMs = now + MC_TICK_INTERVAL_MS;
            } catch (error) {
                invalidateSignatures();
                throw error;
            }
        }


        return { update: UpdateMinecraftHealthbar, release: () => McResetRuntime(),
            isActive: () => state.mcWasEnabled || runtimeRoot !== null,
            inspect: () => ({ active: state.mcWasEnabled, source: runtimeRoot,
                hearts: state.mcHeartSlots.filter(P.isAlive).length,
                blinking: state.mcHeartsBlinking, lowHealth: state.mcLowHealthJiggleActive,
                healing: state.mcHealingWaveActive,
                pendingAnimations: [state.mcHeartsBlinkTimer, state.mcLowHealthJiggleTimer, state.mcHealingWaveTimer]
                    .filter(timer => timer !== null).length }) };
    });
})();
