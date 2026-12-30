// Settings list for Remember Active Item Slots: one row per active item with a button per
// slot, labeled with the player's own key for it. Clicking a slot chooses it; clicking the chosen slot again clears it.
(() => {
    "use strict";
    const Q = QOL;
    const A = Q.activeItemSlots;
    const KEY = "ACTIVE_ITEM_SLOTS";
    const CATEGORIES = ["Weapon", "Vitality", "Spirit"];

    const SLOT_ACTION = slot => `Item${slot + 1}`;
    const currentSlots = () => A.parse(Q.getSettingsConfig()[KEY]);
    const iconSrc = item => `s2r://panorama/images/${item.icons[0]}_psd.vtex`;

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
        return slots;
    }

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
                const slots = chooseSlot(item, slot);
                refreshers.forEach(refresh => refresh(slots));
            });
            buttons.push(button);
        }
        refreshers.push(slots => {
            const chosen = slots.get(item.id);
            buttons.forEach((button, slot) => button.SetHasClass("Active", chosen === slot));
        });
    }

    function renderList(parent, createTitle) {
        if (globalThis.gSearchCollectMode) return;
        const refreshers = [];
        const titleBuilder = createTitle || Q.ui.controls?.createSubGroupHeader;
        for (const category of CATEGORIES) {
            const items = A.items.filter(item => item.category === category);
            if (!items.length) continue;
            if (titleBuilder) titleBuilder(parent, category);
            for (const item of items) createItemRow(parent, item, refreshers);
        }
        const initial = currentSlots();
        refreshers.forEach(refresh => refresh(initial));
        Q.ui.window?.registerSettingsListRowSync?.(() => {
            if (!parent || (parent.IsValid && !parent.IsValid())) return false;
            const current = currentSlots();
            refreshers.forEach(refresh => refresh(current));
            return true;
        });
    }

    Q.ui.activeItemSlots = Object.freeze({ renderList });
})();
