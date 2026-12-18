"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate: flush } = require("node:timers/promises");
const { createHud } = require("../scripts/simulator");
const { hudCore } = require("./native_hud_fixture");

const FEATURE_ID = "ql_active_item_slots";
const STORAGE_KEY = "qollock_active_item_slots";
const DISPEL = "s2r://panorama/images/items/vitality/debuff_remover_psd.vtex";
const KNOCKDOWN = "s2r://panorama/images/items/spirit/knockdown_psd.vtex";
const WARP = "s2r://panorama/images/items/spirit/warp_stone_psd.vtex";

// Fake bridge: one disk Map shared across simulated matches.
function fakeStorage(disk, { ready = true, failLoad = false } = {}) {
    const storage = {
        ready, saves: 0,
        isReady: () => storage.ready,
        load: async key => {
            if (failLoad) throw new Error("load failed");
            return disk.has(key) ? disk.get(key) : null;
        },
        save: async (key, value) => { storage.saves++; disk.set(key, value); }
    };
    return storage;
}

function setup({ disk = new Map(), storageOptions } = {}) {
    const env = createHud({ inHideout: false });
    env.assertLoaded();
    const { QOL: Q, $ } = env.sandbox.global;
    Q.core.App.shutdown();
    const defaults = env.sandbox.evalJson("QOL.buildDefaultConfig()");
    Q.core.ConfigAdapter.loadFromFlat({ ...defaults, ENABLE_REMEMBER_ACTIVE_ITEM_SLOTS: 1 });
    const storage = fakeStorage(disk, storageOptions);
    Q.core.storage = storage;
    const bar = activeBar(env, $);
    const commands = [];
    // The native swap: exchange the two slots' contents, as a slot drag does.
    const dispatch = $.DispatchEvent;
    $.DispatchEvent = (name, ...args) => {
        if (name !== "CitadelConCommand") return dispatch(name, ...args);
        commands.push(args[0]);
        const [command, from, to] = String(args[0]).split(" ");
        if (command === "swapactiveability") bar.swap(Number(from) - 4, Number(to) - 4);
        return true;
    };
    const feature = Q.core.FeatureRegistry.getManifest(FEATURE_ID).create({ events: Q.core.EventBus,
        id: FEATURE_ID, config: { view: () => Q.core.ConfigStore.view(FEATURE_ID) }
    });
    return { ...env, Q, $, feature, bar, commands, storage, disk };
}

// October 3 capture shape for the four active item buttons.
function activeBar(env, $) {
    const abilities = $.CreatePanel("Panel", hudCore($, env.root), "AbilitiesContainer");
    const menu = $.CreatePanel("ActiveAbilitiesMenu", abilities, "ActiveAbilitiesMenu");
    const container = $.CreatePanel("Panel", menu, "abilitiesContainer");
    const images = [], buttons = [];
    for (let slot = 0; slot < 4; slot++) {
        const button = $.CreatePanel("DraggableAbilityIcon", container, `abilityButton${slot}`);
        button.AddClass("NoAbility");
        const frame = $.CreatePanel("Panel", $.CreatePanel("Panel", button, "button_container"), "");
        frame.AddClass("image_container");
        const icons = $.CreatePanel("Panel", frame, "");
        icons.AddClass("iconContainer");
        const image = $.CreatePanel("Image", icons, "ability_image");
        image.SetAttributeString("src", "none");
        buttons.push(button);
        images.push(image);
    }
    const set = (slot, src) => {
        images[slot].SetAttributeString("src", src || "none");
        buttons[slot].SetHasClass("NoAbility", !src);
    };
    const get = slot => (buttons[slot].BHasClass("NoAbility") ? "" : images[slot].GetAttributeString("src", ""));
    return {
        set, get,
        // A fresh purchase lands in the first empty slot.
        buy(src) { for (let slot = 0; slot < 4; slot++) if (!get(slot)) return set(slot, src); },
        swap(a, b) { const first = get(a); set(a, get(b)); set(b, first); },
        sell(src) { for (let slot = 0; slot < 4; slot++) if (get(slot) === src) set(slot, ""); },
        contents: () => [0, 1, 2, 3].map(get),
        // Mid-assignment state: the slot is no longer empty but has no icon yet.
        startPurchase(slot) { buttons[slot].RemoveClass("NoAbility"); images[slot].SetAttributeString("src", "none"); }
    };
}

async function start(env) {
    env.feature.onEnable();
    await flush();
    env.clock.advance(300);
}

async function tick(env, ms = 300) {
    env.clock.advance(ms);
    await flush();
}

const stored = env => JSON.parse(env.disk.get(STORAGE_KEY)).slots;

test("a dragged item is remembered and the next purchase goes straight to its slot", async () => {
    const first = setup();
    await start(first);
    first.bar.buy(DISPEL);
    await tick(first);
    assert.deepEqual(first.commands, [], "an item without a remembered slot stays where the game put it");
    first.bar.swap(0, 2);
    await tick(first);
    assert.deepEqual(stored(first), { "images/items/vitality/debuff_remover": 2 });
    first.feature.onDisable();

    const next = setup({ disk: first.disk });
    await start(next);
    next.bar.buy(DISPEL);
    await tick(next);
    assert.deepEqual(next.commands, ["swapactiveability 4 6"]);
    assert.deepEqual(next.bar.contents(), ["", "", DISPEL, ""]);
    await tick(next);
    assert.equal(next.storage.saves, 0, "our own move is not mistaken for a drag");
    next.feature.onDisable();
    assert.deepEqual(next.clock.errors, []);
});

test("a purchase whose icon arrives a tick late is still placed", async () => {
    const disk = new Map([[STORAGE_KEY, JSON.stringify({ v: 1, slots: { "images/items/spirit/knockdown": 3 } })]]);
    const env = setup({ disk });
    await start(env);
    env.bar.startPurchase(0);
    await tick(env);
    env.bar.set(0, KNOCKDOWN);
    await tick(env);
    assert.deepEqual(env.bar.contents(), ["", "", "", KNOCKDOWN]);
    env.feature.onDisable();
});

test("a key already held by its own remembered item is kept, and freed when that item is sold", async () => {
    const disk = new Map([[STORAGE_KEY, JSON.stringify({ v: 1, slots: {
        "images/items/spirit/knockdown": 0, "images/items/spirit/warp_stone": 0 } })]]);
    const env = setup({ disk });
    await start(env);
    env.bar.buy(KNOCKDOWN);
    await tick(env);
    env.bar.buy(WARP);
    await tick(env);
    assert.deepEqual(env.bar.contents(), [KNOCKDOWN, WARP, "", ""], "Keep first: the newer item waits");
    assert.deepEqual(env.commands, []);
    env.bar.sell(KNOCKDOWN);
    await tick(env);
    assert.deepEqual(env.commands, ["swapactiveability 5 4"]);
    assert.deepEqual(env.bar.contents(), [WARP, "", "", ""]);
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("a swap that never happens is retried once, then left alone until the item is bought again", async () => {
    const disk = new Map([[STORAGE_KEY, JSON.stringify({ v: 1, slots: { "images/items/spirit/knockdown": 2 } })]]);
    const env = setup({ disk });
    env.bar.swap = () => {};
    await start(env);
    env.bar.buy(KNOCKDOWN);
    await tick(env);
    assert.equal(env.commands.length, 1);
    await tick(env, 2500);
    assert.equal(env.commands.length, 2, "one retry after the timeout");
    await tick(env, 2500);
    await tick(env, 2500);
    assert.equal(env.commands.length, 2, "no third attempt");
    env.bar.sell(KNOCKDOWN);
    await tick(env);
    env.bar.buy(KNOCKDOWN);
    await tick(env);
    assert.deepEqual(env.commands, Array(3).fill("swapactiveability 4 6"));
    env.feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});

test("without a loaded store, slots are remembered for the session and never saved", async () => {
    const disk = new Map([[STORAGE_KEY, JSON.stringify({ v: 1, slots: { kept: 1 } })]]);
    const env = setup({ disk, storageOptions: { failLoad: true } });
    await start(env);
    env.bar.buy(DISPEL);
    await tick(env);
    env.bar.swap(0, 3);
    await tick(env);
    env.bar.sell(DISPEL);
    await tick(env);
    env.bar.buy(DISPEL);
    await tick(env);
    assert.deepEqual(env.bar.contents(), ["", "", "", DISPEL], "session memory still places the item");
    assert.equal(env.storage.saves, 0);
    assert.deepEqual(stored(env), { kept: 1 }, "the stored map is untouched");
    env.feature.onDisable();
});

test("storage that never becomes ready falls back to the session after the wait", async () => {
    const env = setup({ storageOptions: { ready: false } });
    await start(env);
    env.bar.buy(DISPEL);
    await tick(env);
    env.bar.swap(0, 1);
    await tick(env);
    await tick(env, 31000);
    env.bar.swap(1, 2);
    await tick(env);
    env.bar.sell(DISPEL);
    await tick(env);
    env.bar.buy(DISPEL);
    await tick(env);
    assert.deepEqual(env.bar.contents(), ["", "", DISPEL, ""]);
    assert.equal(env.storage.saves, 0);
    env.feature.onDisable();
});

test("malformed saved data is ignored and a late load after disable is dropped", async () => {
    const env = setup({ disk: new Map([[STORAGE_KEY, "{not json"]]) });
    await start(env);
    env.bar.buy(DISPEL);
    await tick(env);
    env.bar.swap(0, 1);
    await tick(env);
    assert.deepEqual(stored(env), { "images/items/vitality/debuff_remover": 1 });
    env.feature.onDisable();

    let resolveLoad;
    env.storage.load = () => new Promise(resolve => { resolveLoad = resolve; });
    env.feature.onEnable();
    env.feature.onDisable();
    resolveLoad(JSON.stringify({ v: 1, slots: { "images/items/vitality/debuff_remover": 3 } }));
    await flush();
    env.bar.swap(1, 0);
    await tick(env, 1000);
    assert.deepEqual(env.commands, []);
    assert.deepEqual(stored(env), { "images/items/vitality/debuff_remover": 1 }, "disabled feature neither reacts nor saves");
    assert.deepEqual(env.clock.errors, []);
});

test("the manifest test reports the slots it reads", async () => {
    const env = setup();
    env.bar.set(1, WARP);
    const report = env.Q.core.FeatureRegistry.getManifest(FEATURE_ID).test();
    assert.equal(report.passed, true);
    assert.equal(report.assertions[0].message, "- | images/items/spirit/warp_stone | - | -");
});
