"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { Sandbox } = require("../../scripts/simulator/sandbox.js");
const { Clock } = require("../../scripts/simulator/clock.js");
const { parseLayoutScripts } = require("../../scripts/simulator/layout.js");
const { counters } = require("../../scripts/simulator/perf/instrument.js");
const { quickbuyEnvironment } = require("../../scripts/audit_runtime_lifecycle.js");
const { hudCore, lowerLeft } = require("../native_hud_fixture.js");

function quickbuy(t, options = {}) {
    const sandbox = new Sandbox({ name: "quickbuy", clock: new Clock(options.startMs), clientCadence: options.clientCadence });
    const { clock, doc } = sandbox;
    const { $ } = sandbox.global;
    const add = (parent, id, type = "Panel") => $.CreatePanel(type, parent, id);
    const group = (parent, name) => $.CreatePanel("Panel", parent, "", { classes: [name] });
    const label = (parent, id, text = "0") => {
        const panel = add(parent, id, "Label");
        panel.text = text;
        return panel;
    };
    const iconParts = (icon, src) => {
        const container = add(icon, "modIconContainer");
        const image = add(add(container, "mod_icon_background"), "ModIconImage", "Image");
        image.SetAttributeString("src", src);
        image.SetImage = value => { image.rendered = value; };
        const tier = add(add(container, "TierContainer"), "mod_tier_label");
        return { container, image, tier };
    };
    const item = (parent, price, name) => {
        const panel = group(parent, "QuickbuyItem");
        const content = add(panel, "ItemContentPanel");
        const icon = add(content, "ModIcon");
        const names = group(content, "NamePanel");
        label(names, "ModName", name);
        const costs = group(names, "CostPanel");
        const cost = label(costs, "ModCost", price);
        const remaining = options.native ? null : label(costs, "QueueRemainingSoulsLabel");
        if (options.native) label(costs, "ExceedItemSlotLabel");
        const controls = add(panel, "ControlIcons");
        const notify = options.native ? null : add(controls, "NotifyButton");
        const reorder = add(controls, "ReorderButton");
        if (options.native) add(controls, "DeleteButton");
        return { panel, costs, cost, remaining, controls, notify, reorder, icon, ...iconParts(icon, name) };
    };

    const core = hudCore($, doc.root);
    label(add(core, "Shop"), "hudCurGoldLabel", "9999");
    const lower = options.wrappedLow
        ? add(add(add(core, "QOLRateSrc_low"), "StatsAndModsContainer"), "LowerLeft")
        : lowerLeft($, doc.root);
    const wallet = add(add(lower, "gold_and_ap_container"), "hudGoldContainer");
    const gold = label(add(wallet, "CurrentGoldAmount"), "hudCurGoldLabel", "100");
    const host = add(lower, "CitadelHudQuickbuy", "CitadelHudQuickbuy");
    $.GetContextPanel = () => host;
    host.AddClass("enhanced_quickbuy_active");
    host.AddClass("shop_click_to_notify_active");
    const retired = add(doc.root, "Retired");
    const summary = add(group(host, "QuickbuyShopSummaryContainer"), "QuickbuyShopTotalSummary");
    const total = label(group(group(summary, "Labels"), "QuickbuyShopTotalCostRow"), "QuickbuyShopTotalCostLabel");
    const next = label(add(host, "QuickbuyNextSoulsNeeded"), "QuickbuyNextSoulsNeededLabel");
    const outer = group(add(host, "QuickBuyQueueContainer"), "QuickbuyQueueOuter");
    const sales = add(outer, "QuickbuySellQueue");
    const queue = add(outer, "QuickbuyQueue");
    const first = item(queue, "500", "First");
    const second = item(add(queue, ""), "300", "Second");
    const preview = add(add(host, "QuickbuyUpcomingPreviewContainer"), "QuickbuyUpcomingPreview2");
    const entry = add(group(preview, "QuickbuyUpcomingMini"), "QuickbuyPreview2Entry");
    const target = add(add(entry, "ItemContentPanel"), "ModIcon");
    const previewIcon = iconParts(target, "");
    const refresh = () => sandbox.dispatch("CitadelQuickbuyItemsChanged");
    const layout = parseLayoutScripts(path.resolve(__dirname, "../../panorama/layout/hud_quickbuy.xml"));
    assert.deepEqual(layout.missing, []);
    for (const script of layout.scripts) sandbox.load(script.absPath);
    assert.deepEqual(sandbox.loadErrors, []);
    t.after(() => {
        assert.deepEqual(clock.errors, []);
        assert.deepEqual(doc.eventErrors, []);
        if (!options.allowMessages) assert.deepEqual(sandbox.messages, []);
    });
    clock.advance(0);
    assert.equal(total.text, "800");
    assert.equal(next.text, "400");
    return { $, clock, add, label, core, gold, host, retired, total, next, outer, queue, sales, item,
        first, second, target, previewIcon, iconParts, refresh };
}

test("a queue event and its settling pass rebind live cost, control and summary leaves", t => {
    const { first, retired, add, label, next, total, refresh, clock } = quickbuy(t);
    first.cost.SetParent(add(first.panel, "RetiredChild"));
    const price = label(first.costs, "ModCost", "700");
    first.notify.SetParent(retired);
    const notify = add(first.controls, "NotifyButton");
    refresh();
    assert.equal(total.text, "1000");
    assert.equal(first.cost.style.color, undefined);
    assert.equal(price.style.color, "#d64259");
    assert.equal(first.notify.BHasClass("CanClickToNotify"), false);
    assert.equal(notify.BHasClass("CanClickToNotify"), true);
    const current = label(next.GetParent(), next.id);
    next.SetParent(retired);
    price.text = "900";
    clock.advance(50);
    assert.equal(next.text, "0");
    assert.equal(current.text, "800");
    assert.equal(total.text, "1200");
    assert.equal(clock.pendingCount(), 1);
});

test("a replacement queue branch wins over a living copy inside the same context", t => {
    const { add, host, item, first, outer, total, gold, refresh, clock } = quickbuy(t);
    const container = outer.GetParent();
    outer.SetParent(add(host, "Foreign"));
    const replacement = add(container, "");
    replacement.AddClass("QuickbuyQueueOuter");
    const row = item(add(replacement, "QuickbuyQueue"), "1200", "Other");
    refresh();
    assert.equal(total.text, "1200");
    assert.equal(first.remaining.text, "0");
    gold.text = "200";
    clock.advance(250);
    assert.equal(row.remaining.text, "1000");
    assert.equal(first.remaining.text, "0");
});

test("a missing queue ignores retired descendants and recovers silently from its own outer panel", t => {
    const { clock, queue, host, first, outer, item, add, gold, total, refresh } = quickbuy(t);
    queue.SetParent(add(host, "Retired"));
    refresh();
    assert.equal(total.text, "0");
    assert.equal(first.remaining.text, "0");
    assert.equal(first.cost.style.color, undefined);
    clock.advance(50);
    const current = item(add(outer, "QuickbuyQueue"), "1200", "Other");
    clock.advance(2100);
    assert.equal(total.text, "1200");
    gold.text = "300";
    clock.advance(250);
    assert.equal(current.remaining.text, "900");
    assert.equal(first.remaining.text, "0");
});

test("partial native rows and a missing wallet do not fall back to another branch", t => {
    const { first, gold, retired, add, label, total, next, refresh, clock } = quickbuy(t);
    const wallet = gold.GetParent();
    gold.SetParent(retired);
    first.cost.SetParent(add(first.panel, "Foreign"));
    label(first.panel, "ModCost", "999");
    refresh();
    assert.equal(total.text, "300");
    assert.equal(first.cost.style.color, undefined);
    label(first.costs, "ModCost", "600");
    clock.advance(50);
    assert.equal(total.text, "900");
    assert.equal(next.text, "600", "neither the shop nor retired gold is the live wallet");
    label(wallet, gold.id, "250");
    clock.advance(1250);
    assert.equal(next.text, "350");
});

test("destroyed price labels rebind on the next active poll without a transient free item", t => {
    const { first, label, total, next, clock } = quickbuy(t);
    first.cost.DeleteAsync(0);
    label(first.costs, "ModCost", "750");
    clock.advance(250);
    assert.equal(total.text, "1050");
    assert.equal(next.text, "650");
});

test("promoted siblings take over sale credits, wallet and queue on Quickbuy refresh", t => {
    const { sales, item, refresh, total, gold, label, first, add, outer, queue, clock } = quickbuy(t);
    const sale = item(sales, "300", "Sold");
    refresh();
    clock.advance(50);
    assert.equal(total.text, "650");
    sale.costs.MoveChildBefore(label(sale.costs, "ModCost", "600"), sale.cost);
    const amount = gold.GetParent();
    amount.MoveChildBefore(label(amount, gold.id, "50"), gold);
    refresh();
    clock.advance(50);
    assert.equal(total.text, "500");
    assert.equal(first.remaining.text, "150");
    const replacement = add(outer, "QuickbuyQueue");
    outer.MoveChildBefore(replacement, queue);
    const row = item(replacement, "1200", "Other");
    refresh();
    clock.advance(50);
    assert.equal(total.text, "900");
    assert.equal(row.remaining.text, "850");
    assert.equal(first.remaining.text, "0");
});

test("previews follow source and destination icon containers and retire replaced images and tiers", t => {
    const { second, previewIcon, target, iconParts, retired, refresh, clock } = quickbuy(t);
    assert.equal(previewIcon.image.rendered, "Second");
    second.container.SetParent(retired);
    const source = iconParts(second.icon, "new");
    source.tier.AddClass("ModTierLevel4");
    refresh();
    assert.equal(previewIcon.image.rendered, "new");
    assert.equal(previewIcon.tier.BHasClass("ModTierLevel4"), true);
    clock.advance(50);
    previewIcon.container.SetParent(retired);
    const current = iconParts(target, "");
    refresh();
    clock.advance(50);
    assert.equal(current.image.rendered, "new");
    assert.equal(current.tier.BHasClass("ModTierLevel4"), true);
    assert.equal(previewIcon.image.rendered, "");
    assert.equal(previewIcon.tier.BHasClass("ModTierLevel4"), false);
    assert.equal(previewIcon.image.style.visibility, undefined);
});

test("live gold, prices and icons update between discovery passes without repeating panel searches", t => {
    const { clock, gold, first, second, total, next, previewIcon } = quickbuy(t);
    gold.text = "250";
    first.cost.text = "600";
    second.image.SetAttributeString("src", "updated");
    counters.reset();
    counters.enabled = true;
    try { clock.advance(750); } finally { counters.enabled = false; }
    assert.equal(total.text, "900");
    assert.equal(next.text, "350");
    assert.equal(previewIcon.image.rendered, "updated");
    const ops = counters.snapshot(0.75).total;
    assert.deepEqual([ops.traverseCalls, ops.classTraverseCalls, ops.getChildRequests, ops.childrenRequests], [0, 0, 0, 0]);
});

test("closed combat Quickbuy skips stable rendering and uses its one poll to detect the shop", t => {
    const { clock, host, first, next } = quickbuy(t, { clientCadence: true });
    const checkedClassesAt = [];
    const hasClass = first.panel.BHasClass.bind(first.panel);
    first.panel.BHasClass = name => {
        if (name === "HasRemainingSoulsNeeded") checkedClassesAt.push(clock.now());
        return hasClass(name);
    };
    clock.advance(500);
    assert.deepEqual(checkedClassesAt, [], "unchanged inputs do not revisit the row renderer");
    assert.equal(next.text, "400");
    assert.equal(clock.pendingCount(), 1);

    host.AddClass("gShopOpen");
    clock.advance(499);
    assert.deepEqual(checkedClassesAt, [], "shop state is read by the already scheduled poll");
    clock.advance(1);
    clock.advance(250);
    assert.deepEqual(checkedClassesAt, [1000, 1250], "the open shop resumes the 250 ms cadence");

    host.RemoveClass("gShopOpen");
    clock.advance(250);
    assert.deepEqual(checkedClassesAt, [1000, 1250, 1500], "closing runs a full update");
    clock.advance(499);
    assert.deepEqual(checkedClassesAt, [1000, 1250, 1500], "the closed shop goes back to 500 ms");
    assert.equal(clock.pendingCount(), 1);
});

test("closed combat Quickbuy aligns the existing poll to the HUD grid outside the HUD context", t => {
    const { clock, gold, next, refresh } = quickbuy(t, { clientCadence: true, startMs: 23 });
    gold.text = "250";
    clock.advance(476);
    assert.equal(next.text, "400");
    clock.advance(1);
    assert.equal(next.text, "250");
    gold.text = "350";
    clock.advance(499);
    assert.equal(next.text, "250");
    clock.advance(1);
    assert.equal(next.text, "150");

    gold.text = "375";
    refresh();
    assert.equal(next.text, "125");
    gold.text = "390";
    clock.advance(50);
    assert.equal(next.text, "110", "the native event's settling poll keeps its original delay");
    assert.equal(clock.pendingCount(), 1);
});

for (const input of ["wallet", "price", "preview image"]) {
    test("closed combat Quickbuy follows a silent change to " + input + " on the existing poll", t => {
        const { clock, gold, first, second, next, previewIcon } = quickbuy(t, { clientCadence: true });
        if (input === "wallet") gold.text = "250";
        if (input === "price") first.cost.text = "650";
        if (input === "preview image") second.image.SetAttributeString("src", "updated");
        clock.advance(499);
        assert.equal(next.text, "400");
        assert.equal(previewIcon.image.rendered, "Second");
        clock.advance(1);
        assert.equal(next.text, { wallet: "250", price: "550", "preview image": "400" }[input]);
        assert.equal(previewIcon.image.rendered, input === "preview image" ? "updated" : "Second");
        assert.equal(clock.pendingCount(), 1);
    });
}

test("a partially applied closed-shop update retries before periodic discovery", t => {
    const { clock, first, next } = quickbuy(t, { allowMessages: true });
    const hasClass = first.panel.BHasClass.bind(first.panel);
    let fail = true;
    first.panel.BHasClass = name => {
        if (fail && name === "HasRemainingSoulsNeeded") {
            fail = false;
            throw new Error("Rejected row update");
        }
        return hasClass(name);
    };
    first.cost.text = "650";
    clock.advance(250);
    assert.equal(next.text, "550");
    assert.equal(first.remaining.text, "400");
    clock.advance(250);
    assert.equal(first.remaining.text, "550");
    assert.equal(clock.pendingCount(), 1);
});

test("retired controls cannot submit pending team chat and an orphaned host stops polling", t => {
    const { $, core, add, label, first, host, retired, clock, refresh } = quickbuy(t);
    const controls = add(add(core, "Chat"), "ChatControls");
    add(controls, "ChatInput", "TextEntry");
    label(controls, "ChatTargetLabel", "#citadel_chat_placeholder_team");
    const sent = [];
    $.RegisterForUnhandledEvent("CitadelChatInputSubmitted", input => sent.push(input.text));
    clock.advance(1200);
    first.notify.activate();
    clock.advance(20);
    assert.deepEqual(sent, ["Need 400 more for First"]);
    clock.advance(1100);
    first.notify.activate();
    first.notify.SetParent(retired);
    refresh();
    clock.advance(20);
    assert.equal(sent.length, 1);
    first.notify.SetParent(first.controls);
    refresh();
    clock.advance(1100);
    first.notify.activate();
    first.panel.RemoveClass("QuickbuyItem");
    refresh();
    clock.advance(20);
    assert.equal(sent.length, 1, "the same button is no longer a queue notification source");
    first.panel.AddClass("QuickbuyItem");
    refresh();
    assert.equal(first.remaining.text, "400");
    host.SetParent(retired);
    refresh();
    assert.equal(first.remaining.text, "0");
    clock.advance(0); // Flush DeleteAsync(0) for the controls owned by this row.
    assert.equal(clock.pendingCount(), 0);
});

test("old drag work stays cancelled when a row is immediately re-enabled", t => {
    const { first, host, clock, refresh } = quickbuy(t);
    first.reorder._fire("onmouseup");
    host.RemoveClass("enhanced_quickbuy_active");
    host.RemoveClass("shop_click_to_notify_active");
    refresh();
    assert.equal(first.remaining.text, "0");
    host.AddClass("enhanced_quickbuy_active");
    refresh();
    host.AddClass("Dragging");
    clock.advance(60);
    assert.equal(host.BHasClass("Dragging"), true);
    assert.equal(first.remaining.text, "400");
    first.reorder._fire("onmouseup");
    clock.advance(40);
    assert.equal(host.BHasClass("Dragging"), false);
});

for (const emit of [true, false]) {
    test("a recycled row cannot submit a previous item's notification " + (emit ? "after an event" : "between polls"), t => {
        const { $, core, add, label, first, clock, refresh } = quickbuy(t);
        const controls = add(add(core, "Chat"), "ChatControls");
        add(controls, "ChatInput", "TextEntry");
        label(controls, "ChatTargetLabel", "#citadel_chat_placeholder_team");
        const sent = [];
        $.RegisterForUnhandledEvent("CitadelChatInputSubmitted", input => sent.push(input.text));
        clock.advance(1200);
        first.notify.activate();
        clock.advance(1);
        first.costs.GetParent().FindChild("ModName").text = "Replacement";
        first.cost.text = "950";
        if (emit) refresh();
        clock.advance(20);
        assert.deepEqual(sent, []);
        if (!emit) refresh();
        assert.equal(first.remaining.text, "850");
        clock.advance(1100);
        first.notify.activate();
        clock.advance(20);
        assert.deepEqual(sent, ["Need 850 more for Replacement"]);
    });
}

for (const transition of ["before a poll", "after rebind", "after moving to sell and back"]) {
    test("a retired row cannot clear a fresh drag " + transition, t => {
        const { first, host, clock, refresh, queue, sales } = quickbuy(t);
        first.reorder._fire("onmouseup");
        clock.advance(1);
        if (transition === "after moving to sell and back") {
            first.panel.SetParent(sales);
            refresh();
            first.panel.SetParent(queue);
            refresh();
        } else {
            first.panel.RemoveClass("QuickbuyItem");
            if (transition === "after rebind") {
                refresh();
                first.panel.AddClass("QuickbuyItem");
                refresh();
            }
        }
        host.AddClass("Dragging");
        clock.advance(30);
        assert.equal(host.BHasClass("Dragging"), true);
    });
}

test("a detached LowerLeft stops its Quickbuy companion", t => {
    const { $, host, add, first, clock, refresh } = quickbuy(t);
    const context = add(host, "NativeContext");
    for (const child of host.Children()) {
        if (child !== context) child.SetParent(context);
    }
    $.GetContextPanel = () => context;
    refresh();
    assert.equal(first.remaining.text, "400");
    const lower = host.GetParent();
    // SetParent only accepts a panel, so model detachment via the simulator tree.
    lower.GetParent()._children.splice(lower.GetParent()._children.indexOf(lower), 1);
    lower._parent = null;
    refresh();
    assert.equal(first.remaining.text, "0");
    clock.advance(0); // Flush DeleteAsync(0) for the controls owned by this row.
    assert.equal(clock.pendingCount(), 0);
});


test("the lifecycle audit uses the native queue, summary and preview paths", () => {
    const { total, next, readImages } = quickbuyEnvironment(true);
    assert.equal(total.text, "1000");
    assert.equal(next.text, "500");
    assert.equal(readImages().changed, 1);
});

for (const rejectFocus of [false, true]) {
    test("Quickbuy close settles drag state and price with native dispatch constraints: " + rejectFocus, t => {
        const { $, host, first, total, refresh, clock } = quickbuy(t, { allowMessages: rejectFocus });
        const scope = host.GetParent().GetParent();
        host.AddClass("gShopOpen");
        scope.AddClass("gShopOpen");
        refresh();
        clock.advance(50);
        const calls = [];
        const dispatch = $.DispatchEvent;
        $.DispatchEvent = (name, ...args) => {
            if (name === "DropInputFocus") {
                calls.push(["focus", args.length]);
                assert.equal(args[0] === host, true);
                if (rejectFocus) throw new Error("Retired input target");
            }
            if (name === "CitadelUIHideTextTooltip") {
                calls.push(["hide", ...args]);
                if (args.length !== 1 || typeof args[0] !== "string") throw new Error("Source2 payload contract");
            }
            return dispatch(name, ...args);
        };
        host.RemoveClass("gShopOpen");
        scope.RemoveClass("gShopOpen");
        first.panel.AddClass("Dragging");
        first.cost.text = "900";
        refresh();
        assert.equal(first.panel.BHasClass("Dragging"), false);
        assert.equal(total.text, "1200");
        clock.advance(5000);
        assert.deepEqual(calls, [["focus", 1], ["hide", ""]]);
        assert.equal(clock.pendingCount(), 1);
    });
}

test("the native StatsAndModsContainer shop listener is sufficient to detect a close", t => {
    const { host, first, refresh, clock } = quickbuy(t);
    const stats = host.GetParent().GetParent();
    stats.AddClass("gShopOpen");
    refresh();
    clock.advance(50);
    first.reorder.AddClass("Dragging");
    stats.RemoveClass("gShopOpen");
    refresh();
    assert.equal(first.reorder.BHasClass("Dragging"), false);
});

test("the QOL Hud shop listener alone detects a close without a host marker", t => {
    const { core, first, refresh, clock } = quickbuy(t);
    const hud = core.GetParent();
    hud.AddClass("gShopOpen");
    refresh();
    clock.advance(50);
    first.reorder.AddClass("Dragging");
    hud.RemoveClass("gShopOpen");
    refresh();
    assert.equal(first.reorder.BHasClass("Dragging"), false);
});

test("queue discovery stops at each item while preserving wrapped sibling order", t => {
    const { item, first, refresh, total, next, clock } = quickbuy(t);
    item(first.icon, "999", "Decorative");
    refresh();
    clock.advance(450);
    assert.equal(total.text, "800");
    assert.equal(next.text, "400");
});

test("native purchase rows own just one set of controls across events, disable and re-enable", t => {
    const { host, first, item, sales, clock, refresh } = quickbuy(t, { native: true });
    const { costs, controls } = first;
    const sale = item(sales, "300", "Sold");
    const notify = controls.FindChild("NotifyButton");
    const remaining = costs.FindChild("QueueRemainingSoulsLabel");
    assert.equal(remaining.text, "400");
    assert.equal(remaining.hittest, false);
    assert.equal(notify.BHasClass("CanClickToNotify"), true);
    for (let i = 0; i < 5; i++) refresh();
    assert.equal(controls.FindChild("NotifyButton"), notify);
    assert.equal(sale.controls.FindChild("NotifyButton"), null);
    assert.equal(sale.costs.FindChild("QueueRemainingSoulsLabel"), null);
    assert.deepEqual(costs.Children().map(c => c.id), [
        "ModCost", "QueueRemainingSoulsDivider", "QueueRemainingSoulsLabel", "ExceedItemSlotLabel"
    ]);
    assert.deepEqual(controls.Children().map(c => c.id), ["ReorderButton", "NotifyButton", "DeleteButton"]);
    host.RemoveClass("shop_click_to_notify_active");
    refresh();
    clock.advance(0);
    assert.equal(notify.IsValid(), false);
    assert.equal(remaining.IsValid(), true);
    host.RemoveClass("enhanced_quickbuy_active");
    refresh();
    host.AddClass("enhanced_quickbuy_active");
    refresh();
    clock.advance(0);
    assert.equal(remaining.IsValid(), false);
    assert.equal(costs.FindChild("QueueRemainingSoulsLabel").text, "250");
    assert.equal(controls.FindChild("NotifyButton"), null);
    assert.equal(costs.GetChildCount(), 4);
    host.AddClass("shop_click_to_notify_active");
    refresh();
    assert.equal(controls.FindChild("NotifyButton").BHasClass("CanClickToNotify"), true);
});

test("quickbuy companion resolves StatsAndModsContainer inside QOLRateSrc_low wrapper and reads root count attribute", t => {
    const env = quickbuy(t, { wrappedLow: true });
    assert.equal(env.total.text, "800");
    assert.equal(env.next.text, "400");
    env.host.GetParent().GetParent().GetParent().GetParent().GetParent().SetAttributeInt("qol_enhanced_quickbuy_count", 4);
    env.refresh();
    assert.equal(env.total.text, "800");
});
