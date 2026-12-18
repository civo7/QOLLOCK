// OWNS: Remembered active-item slots: the item -> slot map under its own CEF storage
//       key, and the swap commands that move a newly bought item onto its slot.
// DOES NOT OWN: Native active item bar layout, styling, key binds or the settings envelope.
// Native path (October 3 hero-testing capture): hud.xml .HudCore > #AbilitiesContainer >
// #ActiveAbilitiesMenu > #abilitiesContainer > #abilityButton0-3 (DraggableAbilityIcon,
// class NoAbility when empty) > #button_container > .image_container > .iconContainer >
// #ability_image. Deadlock 6913 client.dll formats "swapactiveability %i %i" beside the
// hud_ability_icon_active layout path (byte 47109280) for slot drags, and server.dll
// registers the command; active items are ability slots 4-7.
(() => {
    "use strict";
    const Q = QOL, P = Q.core.panel, U = Q.utils;
    const FEATURE_ID = "ql_active_item_slots";
    const STORAGE_KEY = "qollock_active_item_slots";
    const STORAGE_VERSION = 1;
    const SLOT_COUNT = 4;
    const FIRST_ITEM_ABILITY_SLOT = 4;
    const POLL_SEC = 0.25;
    // Without a ready bridge by then, slots are remembered for this session only.
    const STORAGE_WAIT_MS = 30000;
    const MOVE_TIMEOUT_MS = 2000;
    const MAX_MOVE_ATTEMPTS = 2;
    const MAX_REMEMBERED = 200;
    const MAX_KEY_LENGTH = 200;

    const log = message => $.Msg(`[QOLLock][active-slots] ${message}`);

    // An item is identified by its icon path tail, e.g. "images/items/vitality/debuff_remover".
    function itemKey(src) {
        let path = String(src || "").trim().toLowerCase().replace(/\\/g, "/").replace("{images}/", "images/");
        if (!path || path === "none") return "";
        const at = path.indexOf("images/");
        if (at >= 0) path = path.slice(at);
        return path.replace(/\.(vtex_c|vtex|psd|png|svg)$/, "").replace(/_(psd|png|svg)$/, "");
    }

    function resolveSlotContainer() {
        const core = P.findChildByClass(P.findHud($.GetContextPanel()), "HudCore");
        const menu = P.findChild(P.findChild(core, "AbilitiesContainer"), "ActiveAbilitiesMenu");
        return P.findChild(menu, "abilitiesContainer");
    }

    // "" is an empty slot; null means the slot cannot be read this tick, for example
    // while a newly bought item's icon is still being assigned.
    function readSlotItem(button) {
        if (!P.isAlive(button)) return null;
        if (button.BHasClass("NoAbility")) return "";
        const frame = P.findChildByClass(P.findChild(button, "button_container"), "image_container");
        const image = P.findChild(P.findChildByClass(frame, "iconContainer"), "ability_image");
        if (!P.isAlive(image)) return null;
        return itemKey(image.GetAttributeString("src", "")) || null;
    }

    function readSlots(container) {
        const slots = [];
        for (let slot = 0; slot < SLOT_COUNT; slot++) {
            const item = readSlotItem(P.findChild(container, `abilityButton${slot}`));
            if (item === null) return null;
            slots.push(item);
        }
        return slots;
    }

    // Unknown versions and malformed entries are ignored; corrupt JSON throws.
    function parseRemembered(raw) {
        const remembered = new Map();
        if (typeof raw !== "string" || !raw) return remembered;
        const data = JSON.parse(raw);
        if (!data || data.v !== STORAGE_VERSION || !data.slots || typeof data.slots !== "object") return remembered;
        for (const [item, slot] of Object.entries(data.slots)) {
            if (remembered.size >= MAX_REMEMBERED) break;
            if (item && item.length <= MAX_KEY_LENGTH && Number.isInteger(slot) && slot >= 0 && slot < SLOT_COUNT) {
                remembered.set(item, slot);
            }
        }
        return remembered;
    }

    const serializeRemembered = remembered =>
        JSON.stringify({ v: STORAGE_VERSION, slots: Object.fromEntries(remembered) });

    Q.core.FeatureRegistry.register({
        id: FEATURE_ID,
        enableKey: "ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS",
        enabledByDefault: false,
        settings: [{ key: "ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS", type: "toggle" }],
        create(ctx) {
            let loop = null;
            // Advances on every enable and disable so late storage replies are dropped.
            let generation = 0;
            // waiting -> loading -> ready, or session when durable storage is unavailable.
            let storeState = "waiting";
            let storeWaitStartMs = 0;
            let remembered = new Map();
            let container = null;
            let previous = null;
            let pending = null;
            let queue = [];
            const attempts = new Map();

            function resetTracking() {
                previous = null;
                pending = null;
                queue = [];
                attempts.clear();
            }

            function useSessionOnly(reason) {
                storeState = "session";
                log(`saved slots unavailable (${reason}); remembering slots for this session only`);
            }

            function startLoad() {
                const storage = Q.core.storage;
                if (!storage?.load || !storage.isReady) { useSessionOnly("no storage bridge"); return; }
                if (!storage.isReady()) {
                    if (U.PerfNowMs() - storeWaitStartMs > STORAGE_WAIT_MS) useSessionOnly("bridge not ready");
                    return;
                }
                storeState = "loading";
                const token = generation;
                storage.load(STORAGE_KEY).then(raw => {
                    if (token !== generation) return;
                    try {
                        remembered = parseRemembered(raw);
                    } catch (error) {
                        log(`ignoring unreadable saved slots: ${error?.message || error}`);
                        remembered = new Map();
                    }
                    storeState = "ready";
                    log(`loaded ${remembered.size} remembered slot(s)`);
                }, error => {
                    if (token === generation) useSessionOnly(error?.message || String(error));
                });
            }

            // Saving is skipped in session mode so a failed load never overwrites the stored map.
            function persist() {
                if (storeState !== "ready") return;
                const token = generation;
                Q.core.storage.save(STORAGE_KEY, serializeRemembered(remembered)).catch(error => {
                    if (token === generation) log(`saving slots failed: ${error?.message || error}`);
                });
            }

            // Map order doubles as recency, so the least recently placed item is dropped first.
            function remember(item, slot) {
                remembered.delete(item);
                remembered.set(item, slot);
                if (remembered.size > MAX_REMEMBERED) remembered.delete(remembered.keys().next().value);
            }

            // Returns the items our last swap moved, once the bar shows it finished. A swap
            // that times out is queued again; placeNext caps the attempts.
            function settlePendingMove(slots) {
                const moved = new Set();
                if (!pending) return moved;
                if (slots[pending.to] === pending.item) {
                    moved.add(pending.item);
                    if (pending.displaced) moved.add(pending.displaced);
                    pending = null;
                } else if (!slots.includes(pending.item)) {
                    pending = null;
                } else if (U.PerfNowMs() - pending.startMs > MOVE_TIMEOUT_MS) {
                    queue.push(pending.item);
                    pending = null;
                }
                return moved;
            }

            // New items wait in the queue for placement; items the player dragged are remembered.
            function observeChanges(before, slots) {
                const dragged = [];
                slots.forEach((item, slot) => {
                    if (!item) return;
                    const was = before.indexOf(item);
                    if (was < 0) queue.push(item);
                    else if (was !== slot) dragged.push(item);
                });
                before.forEach((item, slot) => {
                    if (!item || slots.includes(item)) return;
                    // A sold item frees its slot for an item remembered there.
                    attempts.delete(item);
                    slots.forEach((other, at) => {
                        if (other && at !== slot && remembered.get(other) === slot) queue.push(other);
                    });
                });
                const ours = settlePendingMove(slots);
                let changed = false;
                for (const item of dragged) {
                    if (ours.has(item)) continue;
                    remember(item, slots.indexOf(item));
                    attempts.delete(item);
                    changed = true;
                }
                if (changed) persist();
            }

            // One swap at a time, each checked against the bar as it is now. An item already
            // on its own remembered slot keeps it.
            function placeNext(slots) {
                while (!pending && queue.length) {
                    const item = queue.shift();
                    const from = slots.indexOf(item);
                    const to = remembered.get(item);
                    if (from < 0 || to === undefined || to === from) continue;
                    const holder = slots[to];
                    if (holder && remembered.get(holder) === to) continue;
                    const tries = attempts.get(item) || 0;
                    if (tries >= MAX_MOVE_ATTEMPTS) continue;
                    attempts.set(item, tries + 1);
                    pending = { item, to, displaced: holder, startMs: U.PerfNowMs() };
                    $.DispatchEvent("CitadelConCommand",
                        `swapactiveability ${from + FIRST_ITEM_ABILITY_SLOT} ${to + FIRST_ITEM_ABILITY_SLOT}`);
                }
            }

            function update() {
                if (storeState === "waiting") startLoad();
                const current = resolveSlotContainer();
                if (current !== container) {
                    container = current;
                    resetTracking();
                }
                if (!P.isAlive(container)) return;
                // An unreadable tick keeps the last snapshot so a purchase is still seen next tick.
                const slots = readSlots(container);
                if (!slots) return;
                const before = previous;
                previous = slots;
                if (!before || storeState === "waiting" || storeState === "loading") return;
                observeChanges(before, slots);
                placeNext(slots);
            }

            return {
                onEnable() {
                    generation++;
                    storeState = "waiting";
                    storeWaitStartMs = U.PerfNowMs();
                    container = null;
                    resetTracking();
                    update();
                    loop = Q.core.Scheduler.createPollLoop(update, POLL_SEC, ctx.id);
                },
                onDisable() {
                    generation++;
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
            const slots = P.isAlive(container) ? readSlots(container) : null;
            return {
                passed: P.isAlive(container),
                name: "Active item slots found",
                message: P.isAlive(container) ? "" : "ActiveAbilitiesMenu > abilitiesContainer not found in HUD tree",
                assertions: [
                    { passed: null, name: "Slots", message: slots ? slots.map(item => item || "-").join(" | ") : "unreadable" }
                ]
            };
        }
    });
})();
