// Shared by the HUD feature ql_active_item_slots and its settings list: active item
// lookups and the ACTIVE_ITEM_SLOTS text format. Loads after ql_active_items_data.js.
// Format: comma-separated "item_id:slot" pairs with slots 1-4, e.g. "upgrade_knockdown:2".
(() => {
    "use strict";
    const Q = QOL;
    const SLOT_COUNT = 4;
    const ID_PATTERN = /^[a-z0-9_]{1,80}$/;
    const items = Q.activeItemsData || [];
    const byId = new Map(items.map(item => [item.id, item]));

    // Shop and ability icons both identify an item; an icon shared by two items
    // (for example an old ability image) identifies neither.
    const byIcon = new Map();
    for (const item of items) {
        for (const icon of item.icons) byIcon.set(icon, byIcon.has(icon) && byIcon.get(icon) !== item ? null : item);
    }

    // "s2r://panorama/images/items/spirit/knockdown_psd.vtex" -> "items/spirit/knockdown"
    function iconTail(src) {
        let path = String(src || "").trim().toLowerCase().replace(/\\/g, "/").replace("{images}/", "images/");
        const at = path.indexOf("images/");
        if (at >= 0) path = path.slice(at + "images/".length);
        return path.replace(/\.(vtex_c|vtex|psd|png|svg)$/, "").replace(/_(psd|png|svg)$/, "");
    }

    const itemForIcon = src => byIcon.get(iconTail(src)) || null;

    // Item id -> slot 0-3. Unknown ids are kept so a game update that renames an
    // item does not erase the entry before the data file catches up.
    function parse(text) {
        const slots = new Map();
        for (const pair of String(text || "").split(",")) {
            const [id, slot] = pair.trim().split(":");
            const index = Number(slot) - 1;
            if (ID_PATTERN.test(id || "") && Number.isInteger(index) && index >= 0 && index < SLOT_COUNT) slots.set(id, index);
        }
        return slots;
    }

    // Plain comparison: String.prototype.localeCompare throws in Deadlock's Panorama, which
    // dropped every choice after the first.
    const format = slots => [...slots].filter(([id]) => ID_PATTERN.test(id))
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([id, slot]) => `${id}:${slot + 1}`).join(",");

    Q.activeItemSlots = Object.freeze({ SLOT_COUNT, items, byId, iconTail, itemForIcon, parse, format });
})();
