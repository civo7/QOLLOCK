"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

function mountSlots($, root) {
    const core = $.CreatePanel("Panel", root, "");
    core.AddClass("HudCore");
    const abilities = $.CreatePanel("Panel", core, "AbilitiesContainer");
    const menu = $.CreatePanel("Panel", abilities, "ActiveAbilitiesMenu");
    const container = $.CreatePanel("Panel", menu, "abilitiesContainer");
    const slots = [];
    for (let i = 0; i < 4; i++) {
        const button = $.CreatePanel("Panel", container, `abilityButton${i}`);
        button.AddClass("NoAbility");
        const btnCtn = $.CreatePanel("Panel", button, "button_container");
        const frame = $.CreatePanel("Panel", btnCtn, "");
        frame.AddClass("image_container");
        const iconCtn = $.CreatePanel("Panel", frame, "");
        iconCtn.AddClass("iconContainer");
        const image = $.CreatePanel("Image", iconCtn, "ability_image");
        const label = $.CreatePanel("Label", frame, "");
        label.AddClass("ability_name");
        label.text = "";
        slots.push({ button, image, label });
    }
    return { container, slots };
}

function setSlot(slot, { empty = false, src = "", name = "" } = {}) {
    slot.button.SetHasClass("NoAbility", empty);
    slot.image.SetAttributeString("src", empty ? "" : src);
    slot.label.text = empty ? "" : name;
}

test("active item slots caches slot refs, skips empty attr reads, and avoids transient unreadable sales", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { container, slots } = mountSlots($, root);
    const commands = [];
    const origDispatch = $.DispatchEvent;
    $.DispatchEvent = (ev, arg) => {
        if (ev === "CitadelConCommand") commands.push(arg);
        return origDispatch(ev, arg);
    };

    QOL.core.ConfigStore.loadFromFlat({
        ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS: 1,
        ACTIVE_ITEM_SLOTS: "upgrade_target_stun:3",
        ACTIVE_ITEM_SLOTS_REPLACE: 0
    });
    QOL.core.FeatureRegistry.enable("ql_active_item_slots");

    // Once cached, steady ticks perform zero FindChild lookups and zero attr reads on empty slots.
    let containerLookups = 0;
    const origFind = container.FindChild.bind(container);
    container.FindChild = id => { containerLookups++; return origFind(id); };
    let attrReads = 0;
    for (const s of slots) {
        const origAttr = s.image.GetAttributeString.bind(s.image);
        s.image.GetAttributeString = (k, d) => { attrReads++; return origAttr(k, d); };
    }
    clock.advance(1500);
    assert.equal(containerLookups, 0);
    assert.equal(attrReads, 0);

    // Purchase Knockdown in slot 0 while dead: waits instead of burning attempts.
    root.AddClass("dead");
    setSlot(slots[0], { src: "s2r://panorama/images/items/spirit/knockdown_psd.vtex", name: "Knockdown" });
    clock.advance(500);
    assert.deepEqual(commands, []);

    // Respawn: now dispatches swapactiveability 4 6.
    root.RemoveClass("dead");
    clock.advance(300);
    assert.deepEqual(commands, ["swapactiveability 4 6"]);

    // Simulate server applying swap to slot 2.
    setSlot(slots[0], { empty: true });
    setSlot(slots[2], { src: "s2r://panorama/images/items/spirit/knockdown_psd.vtex", name: "Knockdown" });
    clock.advance(300);

    // Transient unreadable slot (icon/name momentarily blank without NoAbility) does not trigger a fake swap.
    setSlot(slots[2], { src: "", name: "" });
    clock.advance(300);
    setSlot(slots[2], { src: "s2r://panorama/images/items/spirit/knockdown_psd.vtex", name: "Knockdown" });
    clock.advance(300);
    assert.deepEqual(commands, ["swapactiveability 4 6"]);

    QOL.core.FeatureRegistry.disable("ql_active_item_slots");
    assert.deepEqual(clock.errors, []);
});
