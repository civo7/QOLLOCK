// OWNS: Moving each owned active item onto the slot chosen for it in ACTIVE_ITEM_SLOTS,
//       with ACTIVE_ITEM_SLOTS_REPLACE deciding who keeps a slot two items want.
// DOES NOT OWN: Native active item bar layout, styling or key binds; the slot list UI
//       (ui/active_item_slots.js) or the item data and text format (ql_active_item_slots_shared.js).
// Native path: hud.xml .HudCore > #AbilitiesContainer > #ActiveAbilitiesMenu >
// #abilitiesContainer > #abilityButton0-3 > #button_container > .image_container >
// .iconContainer > #ability_image, beside .ability_name Label.
// Active items are ability slots 4-7 ("swapactiveability %i %i").
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel, U = Q.utils, A = Q.activeItemSlots;
    const FEATURE_ID = "ql_active_item_slots";
    const FIRST_ITEM_ABILITY_SLOT = 4;
    const POLL_SEC = 0.25;
    const MISS_BACKOFF_MS = 1000;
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

    function resolveSlotContainer(hud) {
        const core = P.findChildByClass(hud, "HudCore");
        const menu = P.findChild(P.findChild(core, "AbilitiesContainer"), "ActiveAbilitiesMenu");
        return P.findChild(menu, "abilitiesContainer");
    }

    function resolveSlotRefs(container, slot) {
        const button = P.findChild(container, `abilityButton${slot}`);
        if (!P.isAlive(button)) return null;
        const frame = P.findChildByClass(P.findChild(button, "button_container"), "image_container");
        const image = P.findChild(P.findChildByClass(frame, "iconContainer"), "ability_image");
        const label = P.findChildByClass(frame, "ability_name");
        return { button, image, label };
    }

    // What the native slot shows: skips attribute/text readback completely while empty.
    function readSlotRaw(ref) {
        if (!ref || !P.isAlive(ref.button)) return null;
        if (ref.button.BHasClass("NoAbility")) return { empty: true, src: "", defaultSrc: "", name: "" };
        const attr = name => (P.isAlive(ref.image) ? ref.image.GetAttributeString(name, "") : "");
        return {
            empty: false,
            src: attr("src"),
            defaultSrc: attr("defaultsrc"),
            name: P.isAlive(ref.label) ? String(ref.label.text || "") : ""
        };
    }

    // An item id; "icon:<path>" or "name:<text>" for an item the data does not know; "" for
    // an empty slot; null while nothing identifies it yet (e.g. before a new item's icon loads).
    function identify(raw) {
        if (!raw) return null;
        if (raw.empty) return "";
        const src = raw.src && raw.src !== "none" ? raw.src : "";
        const item = (src && A.itemForIcon(src)) || itemForName(raw.name);
        if (item) return item.id;
        if (src) return `icon:${A.iconTail(src)}`;
        return raw.name.trim() ? `name:${normalizeName(raw.name)}` : null;
    }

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
            let hud = null;
            let container = null;
            let slotRefs = new Array(A.SLOT_COUNT).fill(null);
            let nextResolveMs = 0;
            let previous = null;
            let pending = null;
            let queue = [];
            const attempts = new Map();

            function readSettings() {
                const cfg = ctx.config.view();
                wanted = A.parse(cfg.ACTIVE_ITEM_SLOTS);
                replace = cfg.ACTIVE_ITEM_SLOTS_REPLACE === true || cfg.ACTIVE_ITEM_SLOTS_REPLACE === 1;
            }

            function clearSlotCache() {
                hud = null;
                container = null;
                slotRefs.fill(null);
                nextResolveMs = 0;
            }

            function resetTracking() {
                previous = null;
                pending = null;
                queue = [];
                attempts.clear();
            }

            function ensureRefs(force) {
                const now = U.PerfNowMs();
                const currentHud = P.findHud($.GetContextPanel());
                if (currentHud !== hud) {
                    clearSlotCache();
                    resetTracking();
                    hud = currentHud;
                }
                if (!P.isAlive(hud)) return false;

                if (!force && P.isAlive(container)) {
                    let allAlive = true;
                    for (let i = 0; i < A.SLOT_COUNT; i++) {
                        const ref = slotRefs[i];
                        if (!ref || !P.isAlive(ref.button) || (ref.image && !P.isAlive(ref.image)) || (ref.label && !P.isAlive(ref.label))) {
                            allAlive = false;
                            break;
                        }
                    }
                    if (allAlive) return true;
                }

                if (!force && !P.isAlive(container) && now < nextResolveMs) return false;
                const current = P.isAlive(container) && !force ? container : resolveSlotContainer(hud);
                if (current !== container) {
                    container = current;
                    slotRefs.fill(null);
                    resetTracking();
                }
                if (!P.isAlive(container)) {
                    nextResolveMs = now + MISS_BACKOFF_MS;
                    return false;
                }
                for (let i = 0; i < A.SLOT_COUNT; i++) {
                    const ref = slotRefs[i];
                    if (force || !ref || !P.isAlive(ref.button) || (ref.image && !P.isAlive(ref.image)) || (ref.label && !P.isAlive(ref.label))) {
                        slotRefs[i] = resolveSlotRefs(container, i);
                    }
                }
                return true;
            }

            const queueOwned = slots => {
                for (const item of slots) if (item) queue.push(item);
            };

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
            // owned item that wants it. Unreadable (null) slots are ignored until resolved.
            function observeChanges(before, slots) {
                for (const item of slots) {
                    if (item && !before.includes(item)) queue.push(item);
                }
                before.forEach((item, slot) => {
                    if (!item || slots.includes(item)) return;
                    attempts.delete(item);
                    slots.forEach((other, at) => {
                        if (other && at !== slot && wanted.get(other) === slot) queue.push(other);
                    });
                });
                settlePendingMove(slots);
            }

            function canDispatchSwap() {
                if (!P.isAlive(hud)) return false;
                return !hud.BHasClass("dead") && !hud.BHasClass("ShowEscapeMenu");
            }

            function placeNext(slots) {
                if (!canDispatchSwap()) return;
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

            function update(force = false) {
                if (!ensureRefs(force)) return;
                const raws = new Array(A.SLOT_COUNT);
                const slots = new Array(A.SLOT_COUNT);
                for (let i = 0; i < A.SLOT_COUNT; i++) {
                    raws[i] = readSlotRaw(slotRefs[i]);
                    slots[i] = identify(raws[i]);
                }
                const before = previous;
                const changed = !before || slots.some((val, i) => val !== before[i]);
                if (changed) {
                    const summary = slots.map((val, i) => val ?? `?${i}`).join(" | ");
                    Q.core.Logger?.logInfo(FEATURE_ID, `slots ${summary} -- ${describe(raws)}`);
                }
                // Preserve prior known slot id across a transient unreadable tick so it
                // never looks like a fake sale + repurchase.
                const resolved = slots.map((val, i) => (val === null ? (before ? before[i] : "") : val));
                previous = resolved;
                if (before) observeChanges(before, resolved);
                else queueOwned(resolved);
                placeNext(resolved);
            }

            function onGameStateChanged() {
                if (!loop) return;
                clearSlotCache();
                attempts.clear();
                pending = null;
                update(true);
            }

            return {
                onEnable() {
                    readSettings();
                    clearSlotCache();
                    resetTracking();
                    ctx.events.on("engine:game_state_changed", onGameStateChanged);
                    update(true);
                    loop = Q.core.Scheduler.createPollLoop(() => update(false), POLL_SEC, ctx.id);
                },
                onSettingsChanged() {
                    if (!loop) return;
                    readSettings();
                    attempts.clear();
                    if (previous) queueOwned(previous);
                },
                onDisable() {
                    ctx.events.off("engine:game_state_changed", onGameStateChanged);
                    if (loop) loop.stop();
                    loop = null;
                    clearSlotCache();
                    resetTracking();
                }
            };
        },
        test() {
            const hud = P.findHud($.GetContextPanel());
            const container = P.isAlive(hud) ? resolveSlotContainer(hud) : null;
            const alive = P.isAlive(container);
            const raws = alive ? Array.from({ length: A.SLOT_COUNT }, (_, slot) => readSlotRaw(resolveSlotRefs(container, slot))) : null;
            const slots = raws ? raws.map((raw, slot) => identify(raw) ?? `?${slot}`) : null;
            return {
                passed: alive,
                name: "Active item slots found",
                message: alive ? "" : "ActiveAbilitiesMenu > abilitiesContainer not found in HUD tree",
                assertions: [
                    { passed: null, name: "Slots", message: slots ? slots.map(item => item || "-").join(" | ") : "unreadable" },
                    { passed: null, name: "Raw", message: raws ? describe(raws) : "" },
                    { passed: null, name: "Known items", message: String(A.items.length) }
                ]
            };
        }
    });
})();
