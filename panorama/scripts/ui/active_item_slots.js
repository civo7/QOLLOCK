// Settings list for Remember Active Item Slots: one row per active item with a button per
// slot, labeled with the player's own key for it. Clicking a slot chooses it; clicking the chosen slot again clears it. Rows
// write ACTIVE_ITEM_SLOTS through the live settings config and MarkConfigDirty, so the
// HUD feature ql_active_item_slots receives it like any other setting.
(() => {
    "use strict";
    const Q = QOL;
    const A = Q.activeItemSlots;
    const KEY = "ACTIVE_ITEM_SLOTS";
    const CATEGORIES = ["Weapon", "Vitality", "Spirit"];

    // Native input actions for the four item slots; Deadlock's client.dll lists Item1-Item4
    // right after Ability1-Ability4, the actions the game's own binding text uses.
    const SLOT_ACTION = slot => `Item${slot + 1}`;
    const currentSlots = () => A.parse(Q.getSettingsConfig()[KEY]);
    const iconSrc = item => `s2r://panorama/images/${item.icons[0]}_psd.vtex`;

    // The game's own localized item name when the client provides it, else English.
    function itemName(item) {
        const token = `#${item.id}`;
        const localized = $.Localize(token);
        return localized && localized !== token ? localized : item.name;
    }

    function chooseSlot(item, slot) {
        const slots = currentSlots();
        if (slots.get(item.id) === slot) slots.delete(item.id);
        else slots.set(item.id, slot);
        Q.getSettingsConfig()[KEY] = A.format(slots);
        MarkConfigDirty();
    }

    // The native binding panel draws whatever key the player bound to the slot (Z X C V by
    // default); the slot number is the fallback if the panel cannot be made.
    function addSlotKey(button, slot) {
        let key = null;
        try {
            key = $.CreatePanel("CitadelBinding", button, "", { action: SLOT_ACTION(slot), show_single_bind: "true", compact: "true" });
        } catch { key = null; }
        if (key) key.AddClass("ActiveItemSlotKey");
        else $.CreatePanel("Label", button, "").text = String(slot + 1);
    }

    function createItemRow(parent, item, refreshers) {
        const row = $.CreatePanel("Panel", parent, "");
        row.AddClass("SettingRow");
        row.AddClass("RowTypeButtonGroup");
        row.AddClass("ActiveItemSlotRow");
        const labels = $.CreatePanel("Panel", row, "");
        labels.AddClass("LabelContainer");
        const icon = $.CreatePanel("Image", labels, "", { src: iconSrc(item), scaling: "stretch-to-fit-preserve-aspect" });
        icon.AddClass("ActiveItemSlotIcon");
        const name = $.CreatePanel("Label", labels, "");
        name.AddClass("SettingLabel");
        name.text = itemName(item);
        const group = $.CreatePanel("Panel", row, "");
        group.AddClass("SettingButtonGroup");
        group.AddClass("SettingControlRoot");
        group.AddClass("CompactSegmentGroup");
        const buttons = [];
        for (let slot = 0; slot < A.SLOT_COUNT; slot++) {
            const button = $.CreatePanel("Button", group, "");
            button.AddClass("SegmentBtn");
            addSlotKey(button, slot);
            button.SetPanelEvent("onactivate", () => {
                chooseSlot(item, slot);
                refreshers.forEach(refresh => refresh());
            });
            buttons.push(button);
        }
        refreshers.push(() => {
            const chosen = currentSlots().get(item.id);
            buttons.forEach((button, slot) => button.SetHasClass("Active", chosen === slot));
        });
    }

    // Builds the list under the feature's section. Search indexing skips it: item rows
    // are not individual settings.
    function renderList(parent, createTitle) {
        if (globalThis.gSearchCollectMode) return;
        const refreshers = [];
        for (const category of CATEGORIES) {
            const items = A.items.filter(item => item.category === category);
            if (!items.length) continue;
            if (createTitle) createTitle(parent, category);
            for (const item of items) createItemRow(parent, item, refreshers);
        }
        refreshers.forEach(refresh => refresh());
    }

    Q.ui.activeItemSlots = Object.freeze({ renderList });
})();
