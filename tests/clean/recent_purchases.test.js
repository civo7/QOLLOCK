"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { rosterPlayer } = require("../native_hud_fixture.js");

function fixture() {
    const { root, doc, clock, sandbox } = bootHud();
    const { ConfigStore, FeatureRegistry } = sandbox.global.QOL.core;
    const add = (parent, id, classes = [], type = "Panel") => parent.addChild(doc.create(type, { id, classes }));
    const core = add(root, "", ["HudCore"]);
    const retired = add(root, "Retired");
    const feature = "ql_recent_purchases";
    const shop = (heroShop) => {
        const panel = add(add(add(heroShop, "Shop"), "NavPanel"), "RecentPurchasesPanel");
        return { panel, container: add(panel, "RecentPurchasesContainer") };
    };
    const row = (container) => add(container, "", ["recentPurchase"]);
    const label = (purchase, name) => {
        const p = add(purchase, "", ["recentModPurchaseName"], "Label");
        p.text = name;
        return p;
    };
    const icon = (parent) => add(parent, "", ["mod_icon"]);
    const start = (notifications = 0, { popups = 0, shopEnabled = 1 } = {}) => {
        ConfigStore.set(feature, "ENABLE_SHOP_ITEM_NOTIFICATIONS", notifications);
        ConfigStore.set(feature, "ENABLE_HERO_PURCHASE_POPUPS", popups);
        ConfigStore.set(feature, "ENABLE_SHOP_RECENT_PURCHASES", shopEnabled);
        FeatureRegistry.enable(feature);
    };
    const tick = (ms = 250) => {
        clock.advance(ms);
        assert.equal(clock.errors.length, 0);
        assert.deepEqual(Object.keys(FeatureRegistry.getErrorTotals()), []);
    };
    const stop = () => FeatureRegistry.disable(feature);
    const set = (key, value) => ConfigStore.set(feature, key, value);
    return { $: sandbox.global.$, EventBus: sandbox.global.QOL.core.EventBus, core, retired, add, shop, row, label, icon, start, stop, set, tick };
}

test("recent purchase rows discard moved live parts and retry a late nested icon without row count changes", () => {
    const { core, retired, add, shop, row, label, icon, start, tick } = fixture();
    const p = row(shop(add(core, "CitadelHudHeroShop")).container);
    const oldName = label(p, "Active Reload");
    const oldIcon = icon(p);
    const wrapper = add(p, "PartContainer");
    start(); tick();
    assert.equal(oldIcon.BHasClass("iconSet"), true);

    oldIcon.SetParent(retired);
    oldName.SetParent(retired);
    label(p, "Mystic Burst");
    const currentIcon = icon(p);
    tick();
    assert.equal(oldIcon.BHasClass("iconSet"), false);
    assert.equal(currentIcon.style.backgroundImage.includes("mystic_burst"), true);
    assert.equal(currentIcon.BHasClass("iconSet"), true);

    currentIcon.SetParent(retired);
    add(p, "Placeholder");
    tick();
    const lateIcon = icon(wrapper);
    tick();
    assert.equal(currentIcon.BHasClass("iconSet"), false);
    assert.equal(lateIcon.BHasClass("iconSet"), true);
});

test("recent purchases retire a still-live shop on game-state change and seed the new native owner", () => {
    const { EventBus, core, retired, add, shop, row, label, icon, start, tick } = fixture();
    const oldRoot = add(core, "CitadelHudHeroShop");
    const oldShop = shop(oldRoot);
    const p = row(oldShop.container);
    label(p, "Active Reload");
    const oldIcon = icon(p);
    start(); tick();
    assert.equal(oldIcon.BHasClass("iconSet"), true);

    oldRoot.SetParent(retired);
    const newShop = shop(add(core, "CitadelHudHeroShop"));
    const next = row(newShop.container);
    label(next, "Mystic Burst");
    const newIcon = icon(next);
    EventBus.emit("engine:game_state_changed");
    tick(250);
    assert.equal(oldIcon.BHasClass("iconSet"), false);
    assert.equal(Boolean(oldShop.panel.FindChild("PurchaseFiltersContainer")), false);
    assert.equal(newIcon.BHasClass("iconSet"), true);
});

test("recent purchase notifications move to the replacement top bar on game-state change without replaying prior rows", () => {
    const { EventBus, core, retired, add, shop, row, label, icon, start, tick } = fixture();
    const topBar = add(core, "TopBar");
    const { container } = shop(add(core, "CitadelHudHeroShop"));
    start(1); tick();

    const purchase = row(container);
    label(purchase, "Active Reload");
    icon(purchase);
    add(purchase, "", ["recentTimePurchased"], "Label").text = "01:40";
    add(purchase, "", ["recentModPurchaserHero"], "Label").text = "Bebop";
    tick();
    const labels = topBar.FindChild("QuickPurchasesPanel").FindChildrenWithClassTraverse("quickPurchaseName");
    assert.deepEqual(labels.map(p => p.text), ["Active Reload"]);

    topBar.SetParent(retired);
    const nextTopBar = add(core, "TopBar");
    EventBus.emit("engine:game_state_changed");
    tick(250);
    assert.equal(Boolean(topBar.FindChild("QuickPurchasesPanel")), false);
    assert.equal(nextTopBar.FindChild("QuickPurchasesPanel")
        .FindChildrenWithClassTraverse("quickPurchaseName").length, 0);
});

function notificationScene() {
    const { $, core, retired, add, shop, row, label, start, stop, set, tick } = fixture();
    const topBar = add(core, "TopBar");
    const { container } = shop(add(core, "CitadelHudHeroShop"));
    const purchase = (name, time, hero = "") => {
        const panel = row(container);
        const item = label(panel, name);
        const stamp = add(panel, "", ["recentTimePurchased"], "Label");
        const buyer = add(panel, "", ["recentModPurchaserHero"], "Label");
        stamp.text = time;
        buyer.text = hero;
        return { panel, item, stamp, buyer };
    };
    const names = owner => owner.FindChildrenWithClassTraverse("quickPurchaseName").map(p => p.text);
    const portraits = () => topBar.FindChildrenWithClassTraverse("quickHeroIcon").map(p => p.style.backgroundImage || "");
    const player = (name, id) => rosterPlayer($, topBar, name, id);
    const enable = (popups = 1) => {
        start(1, { popups, shopEnabled: 0 });
        tick(1000);
    };
    return { topBar, player, retired, container, add, purchase, names, portraits, enable, stop, set, tick };
}

function notifications(popups = 0) {
    const scene = notificationScene();
    const bebop = popups && scene.player("Bebop", 2);
    const abrams = popups && scene.player("Abrams", 3);
    scene.enable(popups);
    return { ...scene, bebop, abrams };
}

test("central portraits follow the purchase, not the live row recycled before a late hero", () => {
    const { topBar, purchase, names, portraits, tick } = notifications();
    const { item, stamp, buyer } = purchase("Active Reload", "01:40");
    tick(225);
    item.text = "Mystic Burst";
    stamp.text = "01:41";
    buyer.text = "Abrams";
    tick(240);
    const [old, current] = portraits();
    assert.match(current, /bull_sm/);

    item.text = "Headhunter";
    stamp.text = "01:42";
    buyer.text = "";
    tick(245);
    buyer.text = "Bebop";
    tick(250);
    assert.deepEqual(names(topBar), ["Active Reload", "Mystic Burst", "Headhunter"]);
    assert.equal(old, "");
    assert.match(portraits()[2], /bebop_sm/);
});

test("central feed accepts late buyers only for their own active row, including equal purchases", () => {
    const { topBar, retired, purchase, names, portraits, stop, tick } = notifications();
    const first = purchase("Mystic Burst", "01:40");
    const second = purchase("Mystic Burst", "01:40");
    tick(240);
    first.panel.SetParent(retired);
    first.buyer.text = "Abrams";
    tick(610);
    second.buyer.text = "Bebop";
    tick();
    assert.deepEqual(names(topBar), ["Mystic Burst", "Mystic Burst"]);
    const [detached, current] = portraits();
    assert.match(current, /bebop_sm/);
    assert.equal(detached, "");
    stop(); tick();
    assert.deepEqual(names(topBar), []);
});

test("hero popups retire a moved live player without replaying purchases on the replacement", () => {
    const { player, enable, retired, purchase, names, tick } = notificationScene();
    const first = player("Bebop", 10);
    enable();
    purchase("Active Reload", "01:40", "Bebop");
    tick();
    assert.deepEqual(names(first.panel), ["Active Reload"]);

    first.panel.SetParent(retired);
    const next = player("Bebop", 10);
    tick(800);
    assert.deepEqual(names(first.panel), []);
    purchase("Mystic Burst", "01:42", "Bebop");
    tick();
    assert.deepEqual(names(first.panel), []);
    assert.deepEqual(names(next.panel), ["Mystic Burst"]);
});

test("a reused hero card loses its previous entries and receives only the new hero's purchases", () => {
    const { player, enable, purchase, names, tick } = notificationScene();
    const { panel, badge, label } = player("Bebop", 10);
    enable();
    purchase("Headhunter", "01:40", "Bebop");
    tick();
    assert.deepEqual(names(panel), ["Headhunter"]);
    badge.heroid = 11;
    label.text = "Abrams";
    tick(1000);
    purchase("Active Reload", "01:41", "Bebop");
    purchase("Mystic Burst", "01:42", "Abrams");
    tick();
    assert.deepEqual(names(panel), ["Mystic Burst"]);
});

test("a late player collects pending and new purchases without resetting a ready teammate", () => {
    const { player, enable, purchase, names, tick } = notificationScene();
    const ready = player("Bebop", 10);
    enable();
    purchase("Active Reload", "01:40", "Abrams");
    purchase("Mystic Burst", "01:41", "Bebop");
    tick();
    assert.deepEqual(names(ready.panel), ["Mystic Burst"]);
    const late = player("Abrams", 11);
    tick(1400);
    purchase("Headhunter", "01:43", "Abrams");
    tick();
    assert.deepEqual(names(late.panel), ["Active Reload", "Headhunter"]);
    assert.deepEqual(names(ready.panel), ["Mystic Burst"]);
});

test("hero history seeds on enable, not on the first available player", () => {
    const { player, enable, purchase, names, tick } = notificationScene();
    purchase("Active Reload", "01:40", "Bebop");
    enable();
    purchase("Mystic Burst", "01:41", "Bebop");
    tick();
    const late = player("Bebop", 10);
    tick(1600);
    assert.deepEqual(names(late.panel), ["Mystic Burst"]);
});

test("a changed hero ID rejects the previous name until the new label arrives", () => {
    const { player, enable, purchase, names, tick } = notificationScene();
    const { panel, badge, label } = player("Bebop", 10);
    enable();
    assert.equal(panel.GetDialogVariable("hero_id"), "10");
    badge.heroid = 11;
    purchase("Active Reload", "01:40", "Bebop");
    purchase("Mystic Burst", "01:41", "Abrams");
    tick(1200);
    assert.equal(panel.GetDialogVariable("hero_id"), "11");
    assert.deepEqual(names(panel), []);
    label.text = "Abrams";
    tick();
    assert.deepEqual(names(panel), ["Mystic Burst"]);
});

test("a known name arriving well before its new badge ID stays eligible for purchases", () => {
    const { player, enable, purchase, names, tick } = notificationScene();
    const { panel, badge, label } = player("Bebop", 10);
    enable();
    label.text = "Abrams";
    purchase("Active Reload", "01:40", "Bebop");
    tick(1200);
    assert.deepEqual(names(panel), []);
    badge.heroid = 11;
    tick(1000);
    purchase("Mystic Burst", "01:41", "Abrams");
    tick();
    assert.deepEqual(names(panel), ["Mystic Burst"]);
});

test("a known new hero's purchase waits for its badge ID instead of going to the previous hero", () => {
    const { player, enable, purchase, names, tick } = notificationScene();
    const { panel, badge, label } = player("Bebop", 10);
    enable();
    label.text = "Abrams";
    purchase("Mystic Burst", "01:40", "Abrams");
    tick(1200);
    assert.deepEqual(names(panel), []);
    badge.heroid = 11;
    tick();
    assert.deepEqual(names(panel), ["Mystic Burst"]);
});

test("a known localized alias still names the same hero, including after the badge changes", () => {
    const { player, enable, purchase, names, tick } = notificationScene();
    const { panel, badge, label } = player("Bebop", 10);
    enable();
    label.text = "Ottone";
    purchase("Headhunter", "01:40", "Ottone");
    tick();
    assert.deepEqual(names(panel), ["Headhunter"]);
    tick(650);
    badge.heroid = 11;
    label.text = "Bebop";
    purchase("Active Reload", "01:41", "Bebop");
    tick();
    assert.deepEqual(names(panel), []);
});

test("a refreshed local name is the old hero's name on the next badge change", () => {
    const { player, enable, purchase, names, tick } = notificationScene();
    const { panel, badge, label } = player("Bebop", 10);
    enable();
    label.text = "Bebop Localized";
    tick(1400);
    purchase("Headhunter", "01:40", "Bebop Localized");
    tick();
    assert.deepEqual(names(panel), ["Headhunter"]);
    badge.heroid = 11;
    purchase("Active Reload", "01:41", "Bebop Localized");
    tick(700);
    assert.deepEqual(names(panel), []);
});

test("a fast hero swap back cannot claim the intervening hero's purchase on an idle feed", () => {
    const { player, enable, purchase, names, tick } = notificationScene();
    const { panel, badge, label } = player("Bebop", 10);
    enable();
    badge.heroid = 11;
    tick();
    label.text = "Abrams";
    tick();
    badge.heroid = 10;
    purchase("Mystic Burst", "01:40", "Abrams");
    tick(800);
    assert.deepEqual(names(panel), []);
    assert.equal(panel.GetDialogVariable("hero_id"), "10");
    label.text = "Bebop";
    purchase("Active Reload", "01:41", "Bebop");
    tick();
    assert.deepEqual(names(panel), ["Active Reload"]);
});

test("empty slots and moved live bindings cannot claim purchases, including after disable", () => {
    const { player, enable, purchase, names, retired, stop, tick } = notificationScene();
    const { panel, badge, label } = player("Bebop", 10);
    panel.AddClass("Empty");
    enable();
    purchase("Active Reload", "01:40", "Bebop");
    tick();
    assert.deepEqual(names(panel), []);
    panel.RemoveClass("Empty");
    badge.heroid = 0;
    tick();
    assert.deepEqual(names(panel), []);
    badge.heroid = 10;
    tick(1200);
    assert.deepEqual(names(panel), ["Active Reload"]);

    label.SetParent(retired);
    purchase("Mystic Burst", "01:42", "Bebop");
    tick(1200);
    assert.deepEqual(names(panel), []);
    const replacement = panel.FindChildrenWithClassTraverse("HeroNameHidden")[0];
    assert.ok(replacement && replacement !== label);
    replacement.text = "Bebop";
    tick(1200);
    assert.deepEqual(names(panel), ["Mystic Burst"]);
    const icon = badge.GetParent();
    badge.SetParent(retired);
    purchase("Headhunter", "01:45", "Bebop");
    tick();
    assert.ok(!names(panel).includes("Headhunter"));
    tick(1000);
    assert.deepEqual(names(panel), []);
    badge.SetParent(icon);
    replacement.text = "";
    tick(1200);
    stop();
    tick(1600);
    assert.ok(!replacement.IsValid());
    assert.deepEqual(names(panel), []);
});

test("hero popups do not revive earlier pending events when the same item and time return", () => {
    const { topBar, bebop, container, add, purchase, names, tick } = notifications(1);
    const { item, stamp, buyer } = purchase("Active Reload", "01:40");
    const nested = purchase("Headhunter", "01:41");
    tick();
    item.text = "Mystic Burst";
    stamp.text = "01:41";
    nested.panel.SetParent(add(container, "RetiredRows"));
    nested.buyer.text = "Abrams";
    tick(240);
    item.text = "Active Reload";
    stamp.text = "01:40";
    buyer.text = "Bebop";
    tick(240);
    assert.deepEqual(names(topBar), ["Active Reload"]);
    assert.deepEqual(names(bebop.panel), ["Active Reload"]);
});

test("hero popups deliver one late event per row and retain the original buyer through blank labels", () => {
    const { bebop, abrams, purchase, names, tick } = notifications(1);
    const first = purchase("Mystic Burst", "01:40", "Abrams");
    tick();
    first.item.text = "Headhunter";
    first.buyer.text = "";
    const other = purchase("Headhunter", "01:40", "Bebop");
    purchase("Active Reload", "01:42", "Bebop").panel.AddClass("filterHidden");
    tick();
    assert.deepEqual(names(bebop.panel), ["Headhunter"]);
    first.buyer.text = "Bebop";
    other.buyer.text = "";
    tick();
    other.buyer.text = "Abrams";
    tick();
    assert.deepEqual(names(bebop.panel), ["Headhunter", "Headhunter"]);
    assert.deepEqual(names(abrams.panel), ["Mystic Burst", "Headhunter"]);
});

test("hero popups do not deliver a buyer first observed after the event deadline", () => {
    const { topBar, bebop, purchase, names, set, tick } = notifications(1);
    set("RECENT_PURCHASES_QUICK_DISPLAY_SEC", 3);
    tick(100);
    const { buyer } = purchase("Active Reload", "01:40");
    purchase("Mystic Burst", "01:41", "Bebop");
    // Observe both events between polls so the buyer can arrive after the deadline
    // but before the next poll checks it.
    set("RECENT_PURCHASES_QUICK_X_OFFSET", 11);
    assert.deepEqual(names(bebop.panel), ["Mystic Burst"]);
    tick(3050);
    buyer.text = "Bebop";
    tick(250);
    assert.equal(names(topBar).includes("Active Reload"), false);
});

test("shop-only rows skip settled styling and repaint a reused row for its new item", () => {
    const { core, add, shop, row, label, icon, start, tick } = fixture();
    const purchase = row(shop(add(core, "CitadelHudHeroShop")).container);
    const name = label(purchase, "Mystic Burst");
    const image = icon(purchase);
    start();
    tick(200);
    let validChecks = 0;
    const valid = purchase.IsValid.bind(purchase);
    purchase.IsValid = () => { validChecks++; return valid(); };
    tick(200);
    const settledChecks = validChecks;
    assert.match(image.style.backgroundImage, /mystic_burst/);

    validChecks = 0;
    name.text = "Active Reload";
    tick(200);
    assert.ok(validChecks > settledChecks);
    assert.match(image.style.backgroundImage, /active_reload/);
});

test("a popup watches its own buyer and rechecks the full roster on the next delivery", () => {
    const { bebop, abrams, purchase, names, tick } = notifications(1);
    purchase("Active Reload", "01:40", "Bebop");
    tick();
    assert.deepEqual(names(bebop.panel), ["Active Reload"]);
    let reads = 0;
    Object.defineProperty(abrams.badge, "heroid", { get() { reads++; return 3; } });
    bebop.panel.AddClass("Empty");
    tick();
    assert.deepEqual(names(bebop.panel), []);
    assert.equal(reads, 0);
    purchase("Mystic Burst", "01:41", "Abrams");
    tick();
    assert.ok(reads > 0);
    assert.deepEqual(names(abrams.panel), ["Mystic Burst"]);
});
