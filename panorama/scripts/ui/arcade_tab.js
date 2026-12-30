(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL)
        ? globalThis.QOL
        : (typeof QOL !== "undefined" ? QOL : (globalThis.QOL = {}));
    Q.ui = Q.ui || {};

    // Arcade Configuration & Game Definitions

    const ARCADE_DEFAULT_DIFFICULTY_OPTIONS = [
        { label: "Easy", id: "EASY", value: "EASY" },
        { label: "Medium", id: "MEDIUM", value: "MEDIUM" },
        { label: "Hard", id: "HARD", value: "HARD" }
    ];

    const ARCADE_GAMES = [
        {
            name: "Bebop Sweeper",
            actionKey: "OPEN_MINESWEEPER",
            onDeathKey: "ON_DEATH_GAME_MINESWEEPER",
            launch: () => {
                if (Q.arcade?.openMinesweeper) Q.arcade.openMinesweeper();
            }
        },
        {
            name: "Wraithjack",
            actionKey: "OPEN_BLACKJACK",
            onDeathKey: "ON_DEATH_GAME_BLACKJACK",
            launch: () => {
                if (Q.arcade?.openBlackjack) Q.arcade.openBlackjack();
            }
        },
        {
            name: "Flappy Bat",
            actionKey: "OPEN_FLAPPY_BIRD",
            onDeathKey: "ON_DEATH_GAME_FLAPPY_BAT",
            launch: () => {
                if (Q.arcade?.openFlappy) Q.arcade.openFlappy();
            }
        },
        {
            name: "Graves Trainer",
            actionKey: "OPEN_AIM_TRAINER",
            onDeathKey: "ON_DEATH_GAME_GRAVES_TRAINER",
            launch: () => {
                if (Q.arcade?.openAimTrainer) Q.arcade.openAimTrainer();
            }
        },
        {
            name: "Zerggy Mania",
            actionKey: "OPEN_TRAIN_TRACKING",
            onDeathKey: "ON_DEATH_GAME_ZERGGY_MANIA",
            launch: () => {
                if (Q.arcade?.openTrainTracking) Q.arcade.openTrainTracking();
            }
        },
        {
            name: "Whack a Rem",
            actionKey: "OPEN_WHACK_A_REM",
            onDeathKey: "ON_DEATH_GAME_WHACK_A_REM",
            launch: () => {
                if (Q.arcade?.openWhackRem) Q.arcade.openWhackRem();
            }
        }
    ];

    // Game Row Builder

    function createArcadeGameRow(parent, game) {
        if (game && globalThis.gSearchCollectMode && globalThis.gSearchCollectState) {
            return globalThis.CreateRow(parent, game.name, game.actionKey, "actionbutton", null, null, null, [{ label: "Play" }]);
        }
        if (!parent || !game) return null;

        const row = $.CreatePanel("Panel", parent, `ArcadeGameRow_${game.actionKey}`);
        row.AddClass("SettingRow");
        row.AddClass("RowTypeAction");
        row.AddClass("ArcadeGameRow");
        if (game.actionKey) {
            row.AddClass(`SettingRow_${game.actionKey}`);
        }

        const labelContainer = $.CreatePanel("Panel", row, "");
        labelContainer.AddClass("LabelContainer");

        const titleLabel = $.CreatePanel("Label", labelContainer, "");
        titleLabel.AddClass("SettingLabel");
        titleLabel.text = (typeof LocalizeSettingsText === "function")
            ? LocalizeSettingsText(game.name, true)
            : game.name;

        const actionGroup = $.CreatePanel("Panel", row, "");
        actionGroup.AddClass("SettingActionGroup");
        actionGroup.AddClass("SettingControlRoot");
        actionGroup.AddClass("ArcadePlayActionGroup");

        // 1. Play Button
        const playBtn = $.CreatePanel("Button", actionGroup, `PlayBtn_${game.actionKey}`);
        playBtn.AddClass("SettingActionBtn");
        playBtn.AddClass("ArcadePlayActionBtn");

        const btnInner = $.CreatePanel("Panel", playBtn, "");
        btnInner.AddClass("SettingActionBtnInner");

        const btnLabel = $.CreatePanel("Label", btnInner, "");
        btnLabel.AddClass("SettingActionBtnLabel");
        btnLabel.text = (typeof LocalizeSettingsText === "function")
            ? LocalizeSettingsText("Play", true)
            : "Play";

        playBtn.SetPanelEvent("onactivate", () => {
            if (typeof game.launch === "function") {
                game.launch();
            }
        });

        // 2. On Death Checkbox (automatically syncs ENABLE_ON_DEATH_GAMES)
        if (game.onDeathKey) {
            const onDeathKey = game.onDeathKey;
            const onDeathBtn = $.CreatePanel("ToggleButton", actionGroup, `OnDeath_${onDeathKey}`);
            onDeathBtn.AddClass("CitadelSettingsCheckbox");
            onDeathBtn.AddClass("MultiCheckboxBtn");
            onDeathBtn.AddClass("ArcadeOnDeathCheckBtn");

            const onDeathLbl = $.CreatePanel("Label", onDeathBtn, "");
            onDeathLbl.AddClass("MultiCheckboxLabel");
            onDeathLbl.AddClass("ArcadeOnDeathCheckLabel");
            onDeathLbl.text = (typeof LocalizeSettingsText === "function")
                ? LocalizeSettingsText("On Death", true)
                : "On Death";

            const syncVisual = () => {
                if (!onDeathBtn || !onDeathBtn.IsValid || !onDeathBtn.IsValid()) return false;
                const val = (typeof globalThis.MOD_CONFIG === "object" && globalThis.MOD_CONFIG)
                    ? (Number(globalThis.MOD_CONFIG[onDeathKey]) === 1 && Number(globalThis.MOD_CONFIG.ENABLE_ON_DEATH_GAMES) === 1)
                    : false;
                try { onDeathBtn.SetSelected(val); } catch (_) {}
                onDeathBtn.SetHasClass("selected", val);
                onDeathBtn.SetHasClass("IsSelected", val);
                onDeathBtn.SetHasClass("Active", val);
                return true;
            };
            syncVisual();

            if (typeof globalThis.gArcadeOnDeathSyncFns !== "undefined" && Array.isArray(globalThis.gArcadeOnDeathSyncFns)) {
                globalThis.gArcadeOnDeathSyncFns.push(syncVisual);
            }

            onDeathBtn.SetPanelEvent("onactivate", () => {
                if (typeof globalThis.MOD_CONFIG === "object" && globalThis.MOD_CONFIG) {
                    const wasEnabled = Number(globalThis.MOD_CONFIG[onDeathKey]) === 1 &&
                        Number(globalThis.MOD_CONFIG.ENABLE_ON_DEATH_GAMES) === 1;
                    const nextVal = wasEnabled ? 0 : 1;
                    if (nextVal === 1 && Number(globalThis.MOD_CONFIG.ENABLE_ON_DEATH_GAMES) !== 1) {
                        for (let g = 0; g < ARCADE_GAMES.length; g++) {
                            if (ARCADE_GAMES[g].onDeathKey) globalThis.MOD_CONFIG[ARCADE_GAMES[g].onDeathKey] = 0;
                        }
                    }
                    globalThis.MOD_CONFIG[onDeathKey] = nextVal;
                    const anyOnDeath = ARCADE_GAMES.some(g => g.onDeathKey && Number(globalThis.MOD_CONFIG[g.onDeathKey]) === 1);
                    globalThis.MOD_CONFIG.ENABLE_ON_DEATH_GAMES = anyOnDeath ? 1 : 0;
                    if (typeof globalThis.SaveAndSync === "function") globalThis.SaveAndSync();
                }
                syncVisual();
                if (typeof globalThis.gArcadeOnDeathSyncFns !== "undefined" && Array.isArray(globalThis.gArcadeOnDeathSyncFns)) {
                    for (let i = globalThis.gArcadeOnDeathSyncFns.length - 1; i >= 0; i--) {
                        const fn = globalThis.gArcadeOnDeathSyncFns[i];
                        let keep = true;
                        if (typeof fn !== "function") {
                            keep = false;
                        } else {
                            try { keep = (fn() !== false); } catch (_) { keep = false; }
                        }
                        if (!keep) globalThis.gArcadeOnDeathSyncFns.splice(i, 1);
                    }
                }
            });
        }

        return row;
    }

    // Arcade Section Descriptor & Renderer (mounted under Overlay -> Games)

    const ARCADE_RESET_KEYS = [
        "ENABLE_ON_DEATH_GAMES",
        "ENABLE_GAME_AUDIO",
        "GAME_DEFAULT_DIFFICULTY",
        ...ARCADE_GAMES.map(g => g.onDeathKey).filter(Boolean)
    ];

    function getArcadeSection() {
        return {
            title: "Games",
            resetKeys: ARCADE_RESET_KEYS,
            items: [
                {
                    type: "custom",
                    render: (parent) => {
                        for (let i = 0; i < ARCADE_GAMES.length; i++) {
                            createArcadeGameRow(parent, ARCADE_GAMES[i]);
                        }
                    }
                },
                { type: "toggle", label: "Game Audio", key: "ENABLE_GAME_AUDIO", description: "Enable sounds in arcade games." },
                {
                    type: "buttongroup",
                    label: "Difficulty",
                    key: "GAME_DEFAULT_DIFFICULTY",
                    options: ARCADE_DEFAULT_DIFFICULTY_OPTIONS,
                    description: "Default difficulty when opening games."
                }
            ]
        };
    }

    function renderArcadeSection(list) {
        if (!list && !globalThis.gSearchCollectMode) return;
        Q.ui.controls.renderSections(list, [getArcadeSection()]);
    }

    const arcadeTabApi = {
        render: renderArcadeSection,
        renderArcadeTab: renderArcadeSection,
        renderArcadeSection,
        getArcadeSection,
        createArcadeGameRow,
        ARCADE_DEFAULT_DIFFICULTY_OPTIONS,
        ARCADE_GAMES,
    };

    Q.ui.arcadeTab = arcadeTabApi;

    if (typeof globalThis === "object" && globalThis) {
        globalThis.ARCADE_DEFAULT_DIFFICULTY_OPTIONS = ARCADE_DEFAULT_DIFFICULTY_OPTIONS;
        globalThis.RenderArcadeTabContent = renderArcadeSection;
    }
})();
