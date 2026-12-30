(() => {
    "use strict";

    const Q = (typeof globalThis !== "undefined" && globalThis.QOL)
        ? globalThis.QOL
        : (typeof QOL !== "undefined" ? QOL : (globalThis.QOL = {}));
    Q.ui = Q.ui || {};

    // Announcer Pack & Slot Metadata Resolution

    function getAnnouncerVoiceToken(rawVoiceType) {
        const utils = (typeof GetSharedSchemaUtils === "function") ? GetSharedSchemaUtils() : null;
        if (utils && typeof utils.GetAnnouncerVoiceToken === "function") {
            return utils.GetAnnouncerVoiceToken(rawVoiceType);
        }
        const normalize = (typeof NormalizeVoiceTypeValue === "function")
            ? NormalizeVoiceTypeValue
            : (Q.normalizeVoiceTypeValue || ((v) => Math.round(Number(v) || 0)));
        const normalized = normalize(rawVoiceType);
        switch (normalized) {
            case 4: return "Beep";
            case 5: return "Custom_Slot2";
            case 6: return "Custom_Slot3";
            case 7: return "Custom_Slot4";
            case 8: return "Custom_Slot5";
            case 0:
            default:
                break;
        }
        return "Custom_Slot1";
    }

    function resolveCustomAnnouncerMetaField(source, keys) {
        if (!source || typeof source !== "object") return "";
        for (let k = 0; k < keys.length; k++) {
            const val = source[keys[k]];
            if (val && typeof val === "string" && val.trim().length > 0) return val.trim();
        }
        return "";
    }

    function resolveCustomAnnouncerSlotScriptMetadata(slotIndex) {
        const safeIndex = Math.max(1, Math.min(5, Math.round(Number(slotIndex) || 1)));
        let source = null;
        const globalKey = `QOL_CUSTOM_ANNOUNCER_SLOT${safeIndex}_META`;
        const registryKey = String(safeIndex);
        try {
            if (typeof globalThis === "object" && globalThis) {
                const registry = globalThis.QOL_CUSTOM_ANNOUNCER_PACK_SLOTS;
                if (registry && typeof registry === "object") {
                    if (Object.prototype.hasOwnProperty.call(registry, registryKey)) {
                        source = registry[registryKey];
                    } else if (Object.prototype.hasOwnProperty.call(registry, safeIndex)) {
                        source = registry[safeIndex];
                    }
                }
                if (!source) source = globalThis[globalKey];
            }
        } catch (_) { source = null; }
        return {
            name: resolveCustomAnnouncerMetaField(source, ["name", "Name", "NAME"]),
            author: resolveCustomAnnouncerMetaField(source, ["author", "Author", "AUTHOR"]),
            voiceActor: resolveCustomAnnouncerMetaField(source, [
                "voiceActor", "voice_actor", "VoiceActor", "Voice_Actor", "voice actor", "Voice Actor", "VOICE_ACTOR"
            ])
        };
    }

    function resolveCustomAnnouncerSlotLabel(slotIndex, fallbackLabel) {
        const safeIndex = Math.max(1, Math.min(5, Math.round(Number(slotIndex) || 1)));
        const scriptMeta = resolveCustomAnnouncerSlotScriptMetadata(safeIndex);
        if (scriptMeta && scriptMeta.name) return scriptMeta.name;
        return String(fallbackLabel || `Custom Slot ${safeIndex}`);
    }

    function resolveCustomAnnouncerSlotMetadata(slotIndex) {
        const safeIndex = Math.max(1, Math.min(5, Math.round(Number(slotIndex) || 1)));
        const scriptMeta = resolveCustomAnnouncerSlotScriptMetadata(safeIndex);
        return {
            name: String(scriptMeta?.name || ""),
            author: String(scriptMeta?.author || ""),
            voiceActor: String(scriptMeta?.voiceActor || "")
        };
    }

    function getCustomAnnouncerSlotIndexFromVoiceType(rawVoiceType) {
        const normalize = (typeof NormalizeVoiceTypeValue === "function")
            ? NormalizeVoiceTypeValue
            : (Q.normalizeVoiceTypeValue || ((v) => Math.round(Number(v) || 0)));
        const voiceType = normalize(rawVoiceType);
        if (voiceType === 0) return 1;
        if (voiceType === 5) return 2;
        if (voiceType === 6) return 3;
        if (voiceType === 7) return 4;
        if (voiceType === 8) return 5;
        return 0;
    }

    function getCustomAnnouncerSlotIndexFromOptionValue(optionValue) {
        const asInt = Math.round(Number(optionValue));
        if (!Number.isFinite(asInt)) return 0;
        if (asInt === 0) return 1;
        if (asInt === 5) return 2;
        if (asInt === 6) return 3;
        if (asInt === 7) return 4;
        if (asInt === 8) return 5;
        return 0;
    }

    function buildCustomAnnouncerSlotMetadataTooltipText(slotIndex) {
        const safeIndex = Math.max(1, Math.min(5, Math.round(Number(slotIndex) || 1)));
        const slotMeta = resolveCustomAnnouncerSlotMetadata(safeIndex);
        const authorText = String(slotMeta?.author || "").trim();
        const voiceActorText = String(slotMeta?.voiceActor || "").trim();
        const lines = [];
        if (authorText.length > 0) lines.push(`Author: ${authorText}`);
        if (voiceActorText.length > 0) lines.push(`Voice Actor: ${voiceActorText}`);
        return lines.join("\n");
    }

    function buildCustomAnnouncerSlotMetadataHoverInfo(slotIndex) {
        const safeIndex = Math.max(1, Math.min(5, Math.round(Number(slotIndex) || 1)));
        const slotMeta = resolveCustomAnnouncerSlotMetadata(safeIndex);
        return {
            author: String(slotMeta?.author || "").trim(),
            voiceActor: String(slotMeta?.voiceActor || "").trim()
        };
    }

    function buildCustomAnnouncerVoiceDescription(baseDescription, rawVoiceType) {
        const base = String(baseDescription || "");
        const slotIndex = getCustomAnnouncerSlotIndexFromVoiceType(rawVoiceType);
        if (slotIndex <= 0) return base;

        const lines = [];
        if (base) lines.push(base);
        const slotMetaText = buildCustomAnnouncerSlotMetadataTooltipText(slotIndex);
        if (slotMetaText) lines.push(slotMetaText);
        return lines.join("\n");
    }

    function buildVoiceDropdownOptions() {
        return [
            { label: "Beep", value: 4 },
            { label: resolveCustomAnnouncerSlotLabel(1, "Custom Slot 1"), value: 0 },
            { label: resolveCustomAnnouncerSlotLabel(2, "Custom Slot 2"), value: 5 },
            { label: resolveCustomAnnouncerSlotLabel(3, "Custom Slot 3"), value: 6 },
            { label: resolveCustomAnnouncerSlotLabel(4, "Custom Slot 4"), value: 7 },
            { label: resolveCustomAnnouncerSlotLabel(5, "Custom Slot 5"), value: 8 }
        ];
    }

    // Sound Preview Events & Playback

    function buildAnnouncerPreviewEventName() {
        const voiceType = (typeof globalThis.MOD_CONFIG === "object" && globalThis.MOD_CONFIG) ? globalThis.MOD_CONFIG.VOICE_TYPE : 0;
        const voiceToken = getAnnouncerVoiceToken(voiceType);
        if (voiceToken === "Beep") return "BuffReminder.Beep";
        return `BuffReminder.Bridge1_${voiceToken}`;
    }

    function buildAnnouncerBridgeVariantPreviewEventName(variantIndex) {
        const voiceType = (typeof globalThis.MOD_CONFIG === "object" && globalThis.MOD_CONFIG) ? globalThis.MOD_CONFIG.VOICE_TYPE : 0;
        const voiceToken = getAnnouncerVoiceToken(voiceType);
        let variant = Math.round(Number(variantIndex) || 1);
        if (!Number.isFinite(variant) || variant < 1 || variant > 3) variant = 1;
        if (voiceToken === "Beep") return "BuffReminder.Beep";
        return `BuffReminder.Bridge${variant}_${voiceToken}`;
    }

    function resolveAnnouncerEventForVolume(baseEventName) {
        const baseName = String(baseEventName || "");
        if (!baseName) return "";
        const normalize = (typeof NormalizeVoiceVolumeValue === "function")
            ? NormalizeVoiceVolumeValue
            : (Q.normalizeVoiceVolumeValue || ((v) => Math.round(Number(v) || 50)));
        const volume = (typeof globalThis.MOD_CONFIG === "object" && globalThis.MOD_CONFIG) ? globalThis.MOD_CONFIG.VOICE_VOLUME : 50;
        const voiceVolume = normalize(volume);
        return `${baseName}_V${voiceVolume}`;
    }

    function playAnnouncerPreviewSound() {
        const eventName = resolveAnnouncerEventForVolume(buildAnnouncerPreviewEventName());
        if (eventName && typeof $.DispatchEvent === "function") {
            $.DispatchEvent("PlaySoundEffect", eventName);
        }
    }

    function playAnnouncerBridgeVariantPreviewSound(variantIndex) {
        const eventName = resolveAnnouncerEventForVolume(buildAnnouncerBridgeVariantPreviewEventName(variantIndex));
        if (eventName && typeof $.DispatchEvent === "function") {
            $.DispatchEvent("PlaySoundEffect", eventName);
        }
    }

    function resolveDl4dReminderEventForVolume(eventBase) {
        const baseName = String(eventBase || "");
        if (!baseName) return "";
        const normalize = (typeof NormalizeVoiceVolumeValue === "function")
            ? NormalizeVoiceVolumeValue
            : (Q.normalizeVoiceVolumeValue || ((v) => Math.round(Number(v) || 50)));
        const volume = (typeof globalThis.MOD_CONFIG === "object" && globalThis.MOD_CONFIG) ? globalThis.MOD_CONFIG.DL4D_VOLUME : 50;
        return `${baseName}_V${normalize(volume)}`;
    }

    function playDl4dReminderPreviewSound(eventBase, muteKey) {
        const cfg = Q.getSettingsConfig();
        if (muteKey && cfg && Number(cfg[muteKey]) === 1) return;
        const eventName = resolveDl4dReminderEventForVolume(eventBase);
        if (!eventName) return;
        if (typeof $.DispatchEvent === "function") {
            $.DispatchEvent("PlaySoundEffect", eventName);
        }
    }

    // Announcer & Reminder Filter Options

    const NEUTRAL_CAMP_TIER_OPTIONS = [
        { label: "Tier 1", key: "ENABLE_ONE_TIME_TIER1" },
        { label: "Tier 2", key: "ENABLE_ONE_TIME_TIER2" },
        { label: "Tier 3", key: "ENABLE_ONE_TIME_TIER3" },
        { label: "Buff", key: "ENABLE_INTERVAL" }
    ];

    const NEUTRAL_CAMP_ONLY_OPTIONS = [
        { label: "Tier 1", key: "ENABLE_ONE_TIME_TIER1" },
        { label: "Tier 2", key: "ENABLE_ONE_TIME_TIER2" },
        { label: "Tier 3", key: "ENABLE_ONE_TIME_TIER3" }
    ];

    const ANNOUNCER_EVENT_KEYS = [
        "ENABLE_ONE_TIME_TIER1",
        "ENABLE_ONE_TIME_TIER2",
        "ENABLE_ONE_TIME_TIER3",
        "ENABLE_INTERVAL"
    ];

    const ANNOUNCER_RESET_KEYS = [
        "ENABLE_ONE_TIME",
        ...ANNOUNCER_EVENT_KEYS,
        "VOICE_TYPE",
        "VOICE_VOLUME",
        "ENABLE_BUFF_SOUND_1",
        "ENABLE_BUFF_SOUND_2",
        "ENABLE_BUFF_SOUND_3",
        "BRIDGE_BUFF_START"
    ];

    let announcerRememberedEvents = null;

    function isAnnouncerEnabled(cfg) {
        if (!cfg) return false;
        return ANNOUNCER_EVENT_KEYS.some(key => Number(cfg[key]) === 1);
    }

    function toggleAnnouncerEnabled(nextEnabled, cfg) {
        if (!cfg) return;
        if (!nextEnabled) {
            if (isAnnouncerEnabled(cfg)) {
                announcerRememberedEvents = Object.fromEntries(
                    ANNOUNCER_EVENT_KEYS.map(key => [key, Number(cfg[key]) === 1 ? 1 : 0])
                );
            }
            for (const key of ANNOUNCER_EVENT_KEYS) cfg[key] = 0;
            cfg.ENABLE_ONE_TIME = 0;
            return;
        }
        const restored = announcerRememberedEvents &&
            ANNOUNCER_EVENT_KEYS.some(key => announcerRememberedEvents[key] === 1);
        if (restored) {
            for (const key of ANNOUNCER_EVENT_KEYS) cfg[key] = announcerRememberedEvents[key];
        } else {
            for (const key of ANNOUNCER_EVENT_KEYS) cfg[key] = 1;
        }
        cfg.ENABLE_ONE_TIME = (cfg.ENABLE_ONE_TIME_TIER1 === 1 || cfg.ENABLE_ONE_TIME_TIER2 === 1 || cfg.ENABLE_ONE_TIME_TIER3 === 1) ? 1 : 0;
    }

    const BRIDGE_BUFF_FILTER_OPTIONS = [
        { label: "1st", key: "ENABLE_BUFF_SOUND_1" },
        { label: "2nd", key: "ENABLE_BUFF_SOUND_2" },
        { label: "3rd", key: "ENABLE_BUFF_SOUND_3" }
    ];

    const DL4D_REMINDER_OPTIONS = [
        { label: "Small Camps + Boxes", key: "ENABLE_DL4D_SMALL_CAMPS_BOXES", muteKey: "MUTE_DL4D_SMALL_CAMPS_BOXES", eventBase: "QOL.DL4D.SmallCampsBoxes" },
        { label: "Rune + Melee Troopers", key: "ENABLE_DL4D_RUNE_MELEE_TROOPERS", muteKey: "MUTE_DL4D_RUNE_MELEE_TROOPERS", eventBase: "QOL.DL4D.RuneMeleeTroopers" },
        { label: "Medium Camps", key: "ENABLE_DL4D_MEDIUM_CAMPS", muteKey: "MUTE_DL4D_MEDIUM_CAMPS", eventBase: "QOL.DL4D.MediumCamps" },
        { label: "Big Camps + Sinners", key: "ENABLE_DL4D_BIG_CAMPS_SINNERS", muteKey: "MUTE_DL4D_BIG_CAMPS_SINNERS", eventBase: "QOL.DL4D.BigCampsSinners" },
        { label: "Urn + Gold Rune", key: "ENABLE_DL4D_MIDBOSS_URN_GOLD_RUNE", muteKey: "MUTE_DL4D_MIDBOSS_URN_GOLD_RUNE", eventBase: "QOL.DL4D.MidbossUrnGoldRune" },
        { label: "Lane Guardian Weak", key: "ENABLE_DL4D_LANE_GUARDIAN_WEAK", muteKey: "MUTE_DL4D_LANE_GUARDIAN_WEAK", eventBase: "QOL.DL4D.LaneGuardianWeak" },
        { label: "Rune", key: "ENABLE_DL4D_RUNE", muteKey: "MUTE_DL4D_RUNE", eventBase: "QOL.DL4D.Rune" },
        { label: "Walker Weak", key: "ENABLE_DL4D_WALKER_WEAK", muteKey: "MUTE_DL4D_WALKER_WEAK", eventBase: "QOL.DL4D.WalkerWeak" },
        { label: "Rune + Fast Troopers", key: "ENABLE_DL4D_RUNE_FAST_TROOPERS", muteKey: "MUTE_DL4D_RUNE_FAST_TROOPERS", eventBase: "QOL.DL4D.RuneFastTroopers" },
        { label: "Rune + Gold Buffs", key: "ENABLE_DL4D_RUNE_GOLD_BUFFS", muteKey: "MUTE_DL4D_RUNE_GOLD_BUFFS", eventBase: "QOL.DL4D.RuneGoldBuffs" },
        { label: "Rune + Troopers 20s HP", key: "ENABLE_DL4D_RUNE_TROOPERS20_HP", muteKey: "MUTE_DL4D_RUNE_TROOPERS20_HP", eventBase: "QOL.DL4D.RuneTroopers20Hp" }
    ];

    function attachSoundTestButton(row, label, playSound, extraClass) {
        const testBtn = $.CreatePanel("Button", row, "");
        testBtn.AddClass("SectionTitleActionBtn");
        testBtn.AddClass("DL4DReminderTestBtn");
        if (extraClass) testBtn.AddClass(extraClass);
        const testIcon = $.CreatePanel("Image", testBtn, "", {
            src: "s2r://panorama/images/icons/icon_sound_on.vsvg",
            defaultsrc: "",
            scaling: "contain"
        });
        testIcon.AddClass("SectionTitleActionIcon");
        testIcon.AddClass("DL4DReminderTestIcon");

        testBtn.SetPanelEvent("onmouseover", () => {
            if (Q.tooltip) {
                try {
                    Q.tooltip.hideTextTooltip();
                    const playText = (typeof LocalizeSettingsText === "function")
                        ? `${LocalizeSettingsText("Play Sound", true)} ${LocalizeSettingsText(label || "", true)}`
                        : `Play Sound ${label || ""}`;
                    Q.tooltip.showRowTooltip(testBtn, "", playText, "none", "");
                } catch (_) {}
            }
        });
        testBtn.SetPanelEvent("onmouseout", () => {
            if (Q.tooltip) {
                try { Q.tooltip.hideTooltipDeferred(testBtn); } catch (_) {}
            }
        });
        testBtn.SetPanelEvent("onactivate", () => {
            playSound();
            testBtn.AddClass("SuccessState");
            $.Schedule(0.28, () => {
                if (testBtn && typeof testBtn.IsValid === "function" && testBtn.IsValid()) {
                    testBtn.RemoveClass("SuccessState");
                }
            });
        });
        return testBtn;
    }

    function createDl4dReminderRow(parent, reminder) {
        if (!reminder || !reminder.key) return null;
        const row = Q.ui.controls.createRow(parent, reminder.label, reminder.key, "toggle");
        if (!row || (row.IsValid && !row.IsValid())) return row;
        row.AddClass("DL4DReminderRow");

        const createMuteToggle = Q.ui.controls?.createSectionTitleCheckboxToggle || globalThis.CreateSectionTitleCheckboxToggle;
        if (reminder.muteKey && typeof createMuteToggle === "function") {
            createMuteToggle(row, "Mute", reminder.muteKey, {
                description: "Mute the sound for this reminder. Its caption still shows."
            });
        }
        attachSoundTestButton(row, reminder.label, () => playDl4dReminderPreviewSound(reminder.eventBase, reminder.muteKey));
        return row;
    }

    function soundEventSlug(label) {
        return String(label).replace(/[^A-Za-z0-9]/g, "");
    }

    function resolveCustomSoundInfo(kind) {
        const all = (typeof globalThis === "object" && globalThis) ? globalThis.QOL_HIT_KILL_SOUND_CUSTOM : null;
        const info = (all && typeof all === "object") ? all[kind] : null;
        const text = (value) => (typeof value === "string" ? value.trim() : "");
        return { name: text(info && info.name), description: text(info && info.description), credit: text(info && info.credit) };
    }

    function buildSoundTypeOptions(typeKey, kind, title) {
        const custom = resolveCustomSoundInfo(kind);
        return Q.settings.get(typeKey).options.map(([value, label]) => {
            if (label !== "Custom") return { value, label };
            return {
                value,
                label: custom.name || label,
                description: custom.description || `Make your own ${title} with the QOL Lock Audio Pack Builder (up to 100 clips)`,
                createdBy: custom.credit
            };
        });
    }

    function resolveHitKillPreviewEvent(prefix, typeKey, volumeKey) {
        const cfg = Q.getSettingsConfig();
        const options = Q.settings.get(typeKey)?.options || [];
        const type = Q.settings.readNumber(typeKey, cfg[typeKey]);
        const picked = options.find(([value]) => value === type);
        if (!picked) return "";
        const volume = Q.settings.readNumber(volumeKey, cfg[volumeKey]);
        return `${prefix}.${soundEventSlug(picked[1])}_V${volume}`;
    }

    // Audio Tab Content Renderer

    function renderAudioTab(list) {
        if (!list && !globalThis.gSearchCollectMode) return;

        const { renderSections } = Q.ui.controls;

        const hitKillSections = [
            ["Hitsound", "ENABLE_HITSOUND", "HITSOUND_TYPE", "HITSOUND_VOLUME", "QOL.Hitsound", "Play a sound each time you land a hit.", "hit"],
            ["Killsound", "ENABLE_KILLSOUND", "KILLSOUND_TYPE", "KILLSOUND_VOLUME", "QOL.Killsound", "Play a sound when you kill an enemy hero.", "kill"]
        ].map(([title, enableKey, typeKey, volumeKey, prefix, description, kind]) => ({
            title,
            enableKey,
            description,
            items: [
                {
                    type: "dropdown",
                    label: "Sound",
                    key: typeKey,
                    options: () => buildSoundTypeOptions(typeKey, kind, title),
                    onMount: (soundRow) => {
                        attachSoundTestButton(soundRow, title, () => {
                            const eventName = resolveHitKillPreviewEvent(prefix, typeKey, volumeKey);
                            if (eventName && typeof $.DispatchEvent === "function") $.DispatchEvent("PlaySoundEffect", eventName);
                        }, "SoundPreviewBtn");
                    }
                },
                { type: "slider", label: "Volume", key: volumeKey, shape: "volume_0_100" }
            ]
        }));

        renderSections(list, [
            {
                title: "Announcer",
                description: "You can download custom announcer packs, just download the correct one for the slot you want to replace.",
                isEnabledFn: isAnnouncerEnabled,
                onToggleFn: toggleAnnouncerEnabled,
                keepExpandedWhenEmpty: true,
                resetKeys: ANNOUNCER_RESET_KEYS,
                items: [
                    { type: "dropdown", label: "Voice", key: "VOICE_TYPE", options: buildVoiceDropdownOptions },
                    { type: "slider", label: "Volume", key: "VOICE_VOLUME", shape: "volume_0_100" },
                    {
                        type: "multitoggle",
                        label: "Neutral Camps",
                        options: NEUTRAL_CAMP_ONLY_OPTIONS,
                        searchAliases: ["Type"],
                        description: "One-time announcements when Tier 1 (2m), Tier 2 (5m) and Tier 3 (8m) neutral camps spawn.",
                        onMount: (row) => row.AddClass("AnnouncerTypeFilterRow")
                    },
                    {
                        type: "toggle",
                        label: "Bridge Buffs",
                        key: "ENABLE_INTERVAL",
                        searchAliases: ["Buff", "Type"],
                        description: "Play a recurring announcement before Bridge Buffs spawn every 5 minutes.",
                        children: [
                            {
                                type: "multitoggle",
                                label: "Voice Lines",
                                options: BRIDGE_BUFF_FILTER_OPTIONS,
                                searchAliases: ["Buff Filter"],
                                description: "Choose which bridge buff sound variants can play.",
                                when: (cfg) => getAnnouncerVoiceToken(cfg.VOICE_TYPE) !== "Beep",
                                onMount: (row) => row.AddClass("AnnouncerTypeFilterRow")
                            },
                            {
                                type: "slider",
                                label: "Warn Before",
                                key: "BRIDGE_BUFF_START",
                                shape: "sec_0_60",
                                searchAliases: ["Buff Delay"],
                                description: "Time before the announcement happens in seconds."
                            }
                        ]
                    }
                ]
            },
            {
                title: "Minimap Reminder",
                enableKey: "ENABLE_MINIMAP_REMINDER",
                description: "Ding to Check Minimap",
                items: [
                    {
                        type: "slider",
                        label: "Interval",
                        key: "MINIMAP_REMINDER_INTERVAL",
                        shape: "sec_5_60",
                        searchAliases: ["Timer"],
                        description: "The interval in which the sound plays in seconds."
                    }
                ]
            },
            {
                title: "Deadlock For Dummies",
                enableKey: "ENABLE_DL4D_REMINDERS",
                description: "Timed audio reminders from Deadlock For Dummies.",
                resetKeys: [
                    "DL4D_VOLUME", "MUTE_DL4D", "ENABLE_DL4D_CAPTIONS",
                    ...DL4D_REMINDER_OPTIONS.flatMap(r => [r.key, r.muteKey])
                ],
                items: [
                    { type: "slider", label: "Volume", key: "DL4D_VOLUME", shape: "volume_0_100" },
                    {
                        type: "toggle",
                        label: "Mute All Sounds",
                        key: "MUTE_DL4D",
                        searchAliases: ["Mute"],
                        description: "Mute every Deadlock For Dummies reminder sound. Turn off Mute on a reminder to hear just that one.",
                        onAfterChange: (muted, config) => {
                            for (const reminder of DL4D_REMINDER_OPTIONS) config[reminder.muteKey] = muted ? 1 : 0;
                        }
                    },
                    { type: "toggle", label: "Captions", key: "ENABLE_DL4D_CAPTIONS" },
                    {
                        type: "subgroup",
                        title: "Reminders",
                        collapsible: true,
                        items: [
                            {
                                type: "custom",
                                render: (subParent) => {
                                    for (let dl4dIndex = 0; dl4dIndex < DL4D_REMINDER_OPTIONS.length; dl4dIndex++) {
                                        createDl4dReminderRow(subParent, DL4D_REMINDER_OPTIONS[dl4dIndex]);
                                    }
                                }
                            }
                        ]
                    }
                ]
            },
            ...hitKillSections
        ]);
    }

    if (Q.ui?.window?.registerTabRenderer) {
        Q.ui.window.registerTabRenderer("Audio", renderAudioTab);
    }

    const audioApi = {
        getAnnouncerVoiceToken,
        resolveCustomAnnouncerMetaField,
        resolveCustomAnnouncerSlotScriptMetadata,
        resolveCustomAnnouncerSlotLabel,
        resolveCustomAnnouncerSlotMetadata,
        getCustomAnnouncerSlotIndexFromVoiceType,
        getCustomAnnouncerSlotIndexFromOptionValue,
        buildCustomAnnouncerSlotMetadataTooltipText,
        buildCustomAnnouncerSlotMetadataHoverInfo,
        buildCustomAnnouncerVoiceDescription,
        buildVoiceDropdownOptions,
        buildAnnouncerPreviewEventName,
        buildAnnouncerBridgeVariantPreviewEventName,
        resolveAnnouncerEventForVolume,
        playAnnouncerPreviewSound,
        playAnnouncerBridgeVariantPreviewSound,
        resolveDl4dReminderEventForVolume,
        playDl4dReminderPreviewSound,
        createDl4dReminderRow,
        render: renderAudioTab,
        DL4D_REMINDER_OPTIONS,
        NEUTRAL_CAMP_TIER_OPTIONS,
        BRIDGE_BUFF_FILTER_OPTIONS,
    };

    Q.ui.audio = audioApi;

    if (typeof globalThis === "object" && globalThis) {
        globalThis.GetAnnouncerVoiceToken = getAnnouncerVoiceToken;
        globalThis.ResolveCustomAnnouncerMetaField = resolveCustomAnnouncerMetaField;
        globalThis.ResolveCustomAnnouncerSlotScriptMetadata = resolveCustomAnnouncerSlotScriptMetadata;
        globalThis.ResolveCustomAnnouncerSlotLabel = resolveCustomAnnouncerSlotLabel;
        globalThis.ResolveCustomAnnouncerSlotMetadata = resolveCustomAnnouncerSlotMetadata;
        globalThis.GetCustomAnnouncerSlotIndexFromVoiceType = getCustomAnnouncerSlotIndexFromVoiceType;
        globalThis.GetCustomAnnouncerSlotIndexFromOptionValue = getCustomAnnouncerSlotIndexFromOptionValue;
        globalThis.BuildCustomAnnouncerSlotMetadataTooltipText = buildCustomAnnouncerSlotMetadataTooltipText;
        globalThis.BuildCustomAnnouncerSlotMetadataHoverInfo = buildCustomAnnouncerSlotMetadataHoverInfo;
        globalThis.BuildCustomAnnouncerVoiceDescription = buildCustomAnnouncerVoiceDescription;
        globalThis.BuildVoiceDropdownOptions = buildVoiceDropdownOptions;
        globalThis.BuildAnnouncerPreviewEventName = buildAnnouncerPreviewEventName;
        globalThis.BuildAnnouncerBridgeVariantPreviewEventName = buildAnnouncerBridgeVariantPreviewEventName;
        globalThis.ResolveAnnouncerEventForVolume = resolveAnnouncerEventForVolume;
        globalThis.PlayAnnouncerPreviewSound = playAnnouncerPreviewSound;
        globalThis.PlayAnnouncerBridgeVariantPreviewSound = playAnnouncerBridgeVariantPreviewSound;
        globalThis.ResolveDl4dReminderEventForVolume = resolveDl4dReminderEventForVolume;
        globalThis.PlayDl4dReminderPreviewSound = playDl4dReminderPreviewSound;
        globalThis.CreateDl4dReminderRow = createDl4dReminderRow;
        globalThis.DL4D_REMINDER_OPTIONS = DL4D_REMINDER_OPTIONS;
        if (!globalThis.NEUTRAL_CAMP_TIER_OPTIONS) globalThis.NEUTRAL_CAMP_TIER_OPTIONS = NEUTRAL_CAMP_TIER_OPTIONS;
        if (!globalThis.BRIDGE_BUFF_FILTER_OPTIONS) globalThis.BRIDGE_BUFF_FILTER_OPTIONS = BRIDGE_BUFF_FILTER_OPTIONS;
    }
})();
