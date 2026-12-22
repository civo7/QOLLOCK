// OWNS: Moving each owned active item onto the slot chosen for it in ACTIVE_ITEM_SLOTS,
//       with ACTIVE_ITEM_SLOTS_REPLACE deciding who keeps a slot two items want.
// DOES NOT OWN: Native active item bar layout, styling or key binds; the slot list UI
//       (ui/gameplay_tabs.js) or the item data and text format (ql_active_item_slots_shared.js).
// Native path (October 3 hero-testing capture): hud.xml .HudCore > #AbilitiesContainer >
// #ActiveAbilitiesMenu > #abilitiesContainer > #abilityButton0-3 (DraggableAbilityIcon,
// class NoAbility when empty) > #button_container > .image_container > .iconContainer >
// #ability_image, beside the .ability_name Label holding the localized item name
// (GameTracking hud_ability_icon_active.xml). Deadlock 6913 client.dll formats "swapactiveability %i %i" beside the
// hud_ability_icon_active layout path (byte 47109280) for slot drags, and server.dll
// registers the command; active items are ability slots 4-7.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel, U = Q.utils, A = Q.activeItemSlots;
    const FEATURE_ID = "ql_active_item_slots";
    const FIRST_ITEM_ABILITY_SLOT = 4;
    const POLL_SEC = 0.25;
    const MOVE_TIMEOUT_MS = 2000;
    const MAX_MOVE_ATTEMPTS = 2;

    // Localized and English item names -> item, built on first use so $.Localize runs after load.
    let byName = null;
    const normalizeName = text => String(text || "").trim().toLowerCase().replace(/\s+/g, " ");
    function itemForName(text) {
        if (!byName) {
            byName = new Map();
            const add = (name, item) => {
                const key = normalizeName(name);
                if (key && !key.startsWith("#")) byName.set(key, byName.has(key) && byName.get(key) !== item ? null : item);
            };
            for (const item of A.items) {
                add(item.name, item);
                try { const local = $.Localize(`#${item.id}`); if (local !== item.id) add(local, item); } catch {}
            }
        }
        return byName.get(normalizeName(text)) || null;
    }

    function resolveSlotContainer() {
        const core = P.findChildByClass(P.findHud($.GetContextPanel()), "HudCore");
        const menu = P.findChild(P.findChild(core, "AbilitiesContainer"), "ActiveAbilitiesMenu");
        return P.findChild(menu, "abilitiesContainer");
    }

    // What the native slot shows: its icon source and item name label.
    function readSlotRaw(button) {
        if (!P.isAlive(button)) return null;
        const frame = P.findChildByClass(P.findChild(button, "button_container"), "image_container");
        const image = P.findChild(P.findChildByClass(frame, "iconContainer"), "ability_image");
        const label = P.findChildByClass(frame, "ability_name");
        const attr = name => (P.isAlive(image) ? image.GetAttributeString(name, "") : "");
        return {
            empty: button.BHasClass("NoAbility"),
            src: attr("src"),
            defaultSrc: attr("defaultsrc"),
            name: P.isAlive(label) ? String(label.text || "") : ""
        };
    }

    // An item id; "icon:<path>" or "name:<text>" for an item the data does not know; "" for
    // an empty slot; null while nothing identifies it, for example before a new item's icon is set.
    function identify(raw) {
        if (!raw) return null;
        if (raw.empty) return "";
        const src = raw.src && raw.src !== "none" ? raw.src : "";
        const item = (src && A.itemForIcon(src)) || itemForName(raw.name);
        if (item) return item.id;
        if (src) return `icon:${A.iconTail(src)}`;
        return raw.name.trim() ? `name:${normalizeName(raw.name)}` : null;
    }

    const readRaw = container => Array.from({ length: A.SLOT_COUNT },
        (_, slot) => readSlotRaw(P.findChild(container, `abilityButton${slot}`)));

    // One unreadable slot no longer hides the others: it reads as a marker no setting
    // matches, and becomes a new purchase once it can be identified.
    const readSlots = container => readRaw(container).map((raw, slot) => identify(raw) ?? `?${slot}`);

    const describe = raws => raws.map((raw, slot) => (raw
        ? `${slot + 1}:${raw.empty ? "empty" : `name="${raw.name}" src="${raw.src}" default="${raw.defaultSrc}"`}`
        : `${slot + 1}:missing`)).join(" ");

    Q.core.FeatureRegistry.register({
        id: FEATURE_ID,
        enableKey: "ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS",
        enabledByDefault: false,
        settings: [
            { key: "ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS", type: "toggle" },
            { key: "ACTIVE_ITEM_SLOTS", type: "text" },
            { key: "ACTIVE_ITEM_SLOTS_REPLACE", type: "toggle" }
        ],
        create(ctx) {
            let loop = null;
            let wanted = new Map();
            let replace = false;
            let container = null;
            let previous = null;
            let pending = null;
            let queue = [];
            const attempts = new Map();

            function readSettings() {
                const cfg = ctx.config.view();
                wanted = A.parse(cfg.ACTIVE_ITEM_SLOTS);
                replace = cfg.ACTIVE_ITEM_SLOTS_REPLACE === true || cfg.ACTIVE_ITEM_SLOTS_REPLACE === 1;
            }

            function resetTracking() {
                previous = null;
                pending = null;
                queue = [];
                attempts.clear();
            }

            const queueOwned = slots => { for (const item of slots) if (item) queue.push(item); };

            // A swap that does not show up in time is queued again; placeNext caps the attempts.
            function settlePendingMove(slots) {
                if (!pending) return;
                if (slots[pending.to] === pending.item || !slots.includes(pending.item)) {
                    pending = null;
                } else if (U.PerfNowMs() - pending.startMs > MOVE_TIMEOUT_MS) {
                    queue.push(pending.item);
                    pending = null;
                }
            }

            // New purchases are queued for placement; a sold item frees its slot for an
            // owned item that wants it. Moves the player makes are left alone.
            function observeChanges(before, slots) {
                for (const item of slots) if (item && !before.includes(item)) queue.push(item);
                before.forEach((item, slot) => {
                    if (!item || slots.includes(item)) return;
                    attempts.delete(item);
                    slots.forEach((other, at) => { if (other && at !== slot && wanted.get(other) === slot) queue.push(other); });
                });
                settlePendingMove(slots);
            }

            // Keep first: an item already on its own chosen slot keeps it. Replace: the item
            // placed last takes the slot and the holder goes where the newcomer was.
            function placeNext(slots) {
                while (!pending && queue.length) {
                    const item = queue.shift();
                    const from = slots.indexOf(item);
                    const to = wanted.get(item);
                    if (from < 0 || to === undefined || to === from) continue;
                    const holder = slots[to];
                    if (holder && wanted.get(holder) === to && !replace) continue;
                    const tries = attempts.get(item) || 0;
                    if (tries >= MAX_MOVE_ATTEMPTS) continue;
                    attempts.set(item, tries + 1);
                    pending = { item, to, startMs: U.PerfNowMs() };
                    const command = `swapactiveability ${from + FIRST_ITEM_ABILITY_SLOT} ${to + FIRST_ITEM_ABILITY_SLOT}`;
                    Q.core.Logger?.logInfo(FEATURE_ID, `${item} wants slot ${to + 1}: ${command}`);
                    $.DispatchEvent("CitadelConCommand", command);
                }
            }

            function update() {
                const current = resolveSlotContainer();
                if (current !== container) {
                    container = current;
                    resetTracking();
                }
                if (!P.isAlive(container)) return;
                // An unreadable tick keeps the last snapshot so a purchase is still seen next tick.
                const slots = readSlots(container);
                const before = previous;
                // Purchases and sales are rare, so each change is logged for Copy Logs.
                if (!before || slots.join() !== before.join()) {
                    Q.core.Logger?.logInfo(FEATURE_ID, `slots ${slots.join(" | ")} -- ${describe(readRaw(container))}`);
                }
                previous = slots;
                // First read after enable or a HUD rebuild: arrange what is already owned.
                if (before) observeChanges(before, slots);
                else queueOwned(slots);
                placeNext(slots);
            }

            return {
                onEnable() {
                    readSettings();
                    container = null;
                    resetTracking();
                    update();
                    loop = Q.core.Scheduler.createPollLoop(update, POLL_SEC, ctx.id);
                },
                // A changed slot choice applies to items already owned, on the next tick.
                onSettingsChanged() {
                    if (!loop) return;
                    readSettings();
                    attempts.clear();
                    if (previous) queueOwned(previous);
                },
                onDisable() {
                    if (loop) loop.stop();
                    loop = null;
                    container = null;
                    resetTracking();
                }
            };
        },
        // Reports what the feature reads so an in-game Copy Logs shows why nothing moves.
        test() {
            const container = resolveSlotContainer();
            const alive = P.isAlive(container);
            const slots = alive ? readSlots(container) : null;
            return {
                passed: P.isAlive(container),
                name: "Active item slots found",
                message: P.isAlive(container) ? "" : "ActiveAbilitiesMenu > abilitiesContainer not found in HUD tree",
                assertions: [
                    { passed: null, name: "Slots", message: slots ? slots.map(item => item || "-").join(" | ") : "unreadable" },
                    { passed: null, name: "Raw", message: alive ? describe(readRaw(container)) : "" },
                    { passed: null, name: "Known items", message: String(A.items.length) }
                ]
            };
        }
    });
})();
