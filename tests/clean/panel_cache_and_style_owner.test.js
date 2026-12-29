"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { gameClock, hudCore } = require("../native_hud_fixture.js");

test("createIdResolver caches live handles (0 extra lookups) and backs off on misses", () => {
    const hud = bootHud();
    const { QOL } = hud.sandbox.global;
    const core = hud.doc.create("Panel", { classes: ["HudCore"] });
    const target = hud.doc.create("Panel", { id: "TestTarget" });
    hud.root.addChild(core);
    core.addChild(target);

    let findCalls = 0;
    const origFindChild = core.FindChild.bind(core);
    core.FindChild = (id) => { findCalls++; return origFindChild(id); };

    const resolver = QOL.panelCache.createIdResolver("TestTarget", {
        ownerPath: [{ className: "HudCore" }],
        retryMs: 500
    });

    assert.equal(resolver.resolve(hud.root), target);
    assert.equal(findCalls, 1);

    // Repeated resolves while target is alive must perform ZERO DOM lookups
    let parentReads = 0;
    target.GetParent = () => { parentReads++; return core; };
    core.GetParent = () => { parentReads++; return hud.root; };
    for (let i = 0; i < 20; i++) {
        assert.equal(resolver.resolve(hud.root), target);
    }
    assert.equal(parentReads, 0, "Default cache hits must not validate the path");
    assert.equal(findCalls, 1, "Cached live handle must not re-walk ownerPath");

    // Missing panel backs off until retryMs expires
    const missing = QOL.panelCache.createIdResolver("DoesNotExist", {
        ownerPath: [{ className: "HudCore" }],
        retryMs: 500
    });
    const beforeMiss = findCalls;
    assert.equal(missing.resolve(hud.root), null);
    assert.equal(missing.resolve(hud.root), null);
    assert.equal(missing.resolve(hud.root), null);
    assert.equal(findCalls - beforeMiss, 1, "Missing panel must back off for retryMs");
});

test("createNativeStyleOwner performs zero style/class readbacks on settled ticks and clears cleanly", () => {
    const hud = bootHud();
    const P = hud.sandbox.global.QOL.core.panel;
    const panel = hud.doc.create("Panel", { id: "StyleTarget" });
    hud.root.addChild(panel);

    const owner = P.createNativeStyleOwner();
    owner.apply(panel, { x: "10px", opacity: "0.8" }, { active_flag: true });
    assert.equal(panel.style.x, "10px");
    assert.equal(panel.BHasClass("active_flag"), true);

    // Wrap BHasClass to prove settled apply does not touch C++
    let classReads = 0;
    const origHas = panel.BHasClass.bind(panel);
    panel.BHasClass = (cls) => { classReads++; return origHas(cls); };

    for (let i = 0; i < 20; i++) {
        owner.apply(panel, { x: "10px", opacity: "0.8" }, { active_flag: true });
    }
    assert.equal(classReads, 0, "Settled apply() must perform zero BHasClass readbacks");

    // Clean release
    owner.clear();
    assert.equal(origHas("active_flag"), false);
    assert.equal(owner.isReleased(), true);
});

test("an explicit cache refresh rebinds a moved live panel without losing miss backoff", () => {
    const { sandbox, root, doc, clock } = bootHud();
    const resolver = sandbox.global.QOL.panelCache.createIdResolver("Target", {
        ownerPath: [], refreshMs: 2000, retryMs: 500
    });
    const old = root.addChild(doc.create("Panel", { id: "Target" }));
    const retired = root.addChild(doc.create("Panel"));
    assert.equal(resolver.resolve(root), old);
    old.SetParent(retired);
    const replacement = root.addChild(doc.create("Panel", { id: "Target" }));
    clock.advance(2000);
    assert.ok(old.IsValid());
    assert.ok(resolver.resolve(root) === replacement, "must rediscover the current owner");

    replacement.SetParent(retired);
    assert.equal(resolver.resolve(root, true), null);
    const late = root.addChild(doc.create("Panel", { id: "Target" }));
    assert.equal(resolver.resolve(root), null);
    clock.advance(500);
    assert.equal(resolver.resolve(root), late);
});

test("validated direct owners keep attached siblings cached and recover after a scoped miss", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const core = hudCore($, root);
    const create = id => $.CreatePanel("Panel", core, id);
    const makeResolver = id => QOL.panelCache.createIdResolver(id, {
        ownerPath: [{ id: "Hud", optional: true }, { className: "HudCore" }],
        validateOwnerPath: true, retryMs: 500
    });
    const first = create("First"), sibling = create("Sibling");
    const firstResolver = makeResolver("First"), siblingResolver = makeResolver("Sibling");
    assert.equal(firstResolver.resolve(root), first);
    assert.equal(siblingResolver.resolve(root), sibling);
    first.SetParent($.CreatePanel("Panel", core, "Retired"));
    assert.equal(firstResolver.resolve(root), null, "must not search under Retired");
    const late = create("First");
    let lookups = 0;
    const find = core.FindChild.bind(core);
    const count = root.GetChildCount.bind(root);
    core.FindChild = id => { lookups++; return find(id); };
    root.GetChildCount = () => { lookups++; return count(); };
    assert.equal(firstResolver.resolve(root), null);
    assert.equal(siblingResolver.resolve(root), sibling);
    assert.equal(lookups, 0, "backoff and intact bindings do not repeat discovery");
    clock.advance(500);
    assert.equal(firstResolver.resolve(root), late);
});

test("validated paths distinguish an optional wrapper, a direct root and a scoped descendant", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const make = (parent, id) => $.CreatePanel("Panel", parent, id);
    const scope = make(root, "Scope");
    const direct = make(scope, "Target");
    const resolver = QOL.panelCache.createIdResolver("Target", {
        ownerPath: [{ id: "Wrapper", optional: true }], validateOwnerPath: true
    });
    assert.equal(resolver.resolve(scope), direct);
    const wrapper = make(scope, "Wrapper");
    const nested = make(wrapper, "Target");
    assert.ok(resolver.resolve(scope) === nested, "a late optional wrapper takes priority");
    wrapper.id = "Retired";
    assert.ok(resolver.resolve(scope) === direct);
    direct.id = "Old";
    assert.equal(resolver.resolve(scope), null);
    const fresh = make(scope, "Target");
    resolver.reset();
    assert.equal(resolver.resolve(scope), fresh);
    assert.equal(resolver.resolve(wrapper), nested);

    const local = QOL.panelCache.createIdResolver("Target", { ownerPath: [], validateOwnerPath: true, retryMs: 0 });
    assert.equal(local.resolve(scope), fresh);
    fresh.SetParent(wrapper);
    assert.equal(local.resolve(scope), null);
    assert.equal(QOL.panelCache.createIdResolver("Target").resolve(scope), nested);
    const replacement = make(scope, "Target");
    assert.equal(local.resolve(scope), replacement);
    const alwaysRefresh = QOL.panelCache.createIdResolver("Target", { ownerPath: [], validateOwnerPath: true, refreshMs: 0 });
    assert.equal(alwaysRefresh.resolve(scope), replacement);
    const earlier = make(scope, "Target");
    scope.MoveChildBefore(earlier, replacement);
    assert.ok(alwaysRefresh.resolve(scope) === earlier);
    assert.ok(local.resolve(scope, true) === earlier);
});

test("a failed native optional-step lookup cannot bind a direct decoy", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const scope = $.CreatePanel("Panel", root, "Scope");
    const direct = $.CreatePanel("Panel", scope, "Target");
    const makeResolver = validateOwnerPath => QOL.panelCache.createIdResolver("Target", {
        ownerPath: [{ id: "Wrapper", optional: true }], validateOwnerPath, retryMs: 500
    });
    const cached = makeResolver(true);
    assert.equal(cached.resolve(scope), direct);
    const wrapper = $.CreatePanel("Panel", scope, "Wrapper");
    const nested = $.CreatePanel("Panel", wrapper, "Target");
    const find = scope.FindChild.bind(scope);
    let failures = 3;
    scope.FindChild = id => {
        if (id === "Wrapper" && failures > 0) {
            failures--;
            throw new Error("native lookup failed");
        }
        return find(id);
    };
    const resolvers = [makeResolver(false), makeResolver(true), cached];
    for (const resolver of resolvers) assert.ok(resolver.resolve(scope) === null);
    for (const resolver of resolvers) assert.equal(resolver.resolve(scope), null);
    clock.advance(500);
    for (const resolver of resolvers) assert.equal(resolver.resolve(scope), nested);
});

test("a failed class read cannot silently skip an earlier owner", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const scope = $.CreatePanel("Panel", root, "Scope");
    const first = hudCore($, scope);
    const target = $.CreatePanel("Panel", first, "Target");
    const later = $.CreatePanel("Panel", scope, "Later");
    later.AddClass("HudCore");
    $.CreatePanel("Panel", later, "Target");

    const hasClass = first.BHasClass.bind(first);
    let shouldThrow = true;
    first.BHasClass = cls => {
        if (shouldThrow) throw new Error("native class read failed");
        return hasClass(cls);
    };
    const resolver = QOL.panelCache.createIdResolver("Target", {
        ownerPath: [{ className: "HudCore" }], validateOwnerPath: true, retryMs: 500
    });
    assert.ok(resolver.resolve(scope) === null);
    shouldThrow = false;
    clock.advance(500);
    assert.equal(resolver.resolve(scope), target);
});

for (const change of ["move targets", "move owner", "remove owner class"]) {
    test("damage offsets follow live replacements on HUD events: " + change, () => {
        const { sandbox, root, clock } = bootHud();
        const { $, QOL } = sandbox.global;
        const { ConfigStore, FeatureRegistry, EventBus } = QOL.core;
        const features = ["ql_damage_impact", "ql_damage_report"];
        const mount = () => ["damage_impact", "CitadelHudDamageReport"].map(id =>
            $.CreatePanel("Panel", hudCore($, root), id));
        const offsets = panels => panels.map(panel => panel.style.x);
        const old = mount();
        ConfigStore.loadFromFlat({ ENABLE_DAMAGE_IMPACT: 1, DAMAGE_IMPACT_X_OFFSET: 17, DAMAGE_REPORT_X_OFFSET: 23 });
        for (const id of features) FeatureRegistry.enable(id);
        assert.deepEqual(offsets(old), ["17px", "23px"]);

        const retired = $.CreatePanel("Panel", root, "Retired");
        if (change === "move targets") {
            for (const panel of old) panel.SetParent(retired);
        } else if (change === "move owner") {
            hudCore($, root).SetParent(retired);
        } else {
            hudCore($, root).RemoveClass("HudCore");
        }
        const next = mount();
        EventBus.emit("engine:game_state_changed");
        assert.ok(old.every(panel => panel.IsValid()));
        assert.deepEqual(offsets(next), ["17px", "23px"]);
        assert.deepEqual(offsets(old), [undefined, undefined]);

        ConfigStore.set("ql_damage_impact", "DAMAGE_IMPACT_X_OFFSET", 24);
        ConfigStore.set("ql_damage_report", "DAMAGE_REPORT_X_OFFSET", 31);
        assert.deepEqual(offsets(next), ["24px", "31px"]);
        assert.deepEqual(offsets(old), [undefined, undefined]);
        for (const id of features) FeatureRegistry.disable(id);
        assert.deepEqual(offsets(next), [undefined, undefined]);
        for (const id of features) FeatureRegistry.enable(id);
        assert.deepEqual(offsets(next), ["24px", "31px"]);
        assert.equal(clock.errors.length, 0);
    });
}

test("compound properties clear once, rebuild surviving members and leave independent fields alone", () => {
    const { sandbox, root, doc } = bootHud();
    const P = sandbox.global.QOL.core.panel;
    const owner = P.createNativeStyleOwner();
    const panel = root.addChild(doc.create("Panel"));
    const clear = panel.ClearPropertyFromCode.bind(panel);
    const calls = [];
    panel.ClearPropertyFromCode = name => { calls.push(name); return clear(name); };
    for (const [family, first, second] of [
        ["position", "x", "y"], ["margin", "marginLeft", "marginTop"], ["padding", "paddingRight", "paddingBottom"],
        ["align", "horizontalAlign", "verticalAlign"], ["ui-scale", "uiScaleX", "uiScaleY"],
        ["font", "fontSize", "fontWeight"], ["border", "borderColor", "borderRightStyle"],
        ["border-radius", "borderTopLeftRadius", "borderBottomLeftRadius"],
        ["border-image", "borderImageWidth", "borderImageRepeat"],
        ["background-image", "backgroundPosition", "backgroundRepeat"],
        ["background-color", "backgroundColorOpacity", "backgroundColor"],
        ["opacity-mask", "opacityMaskPosition", "opacityMaskThreshold"],
        ["animation", "animationDuration", "animationDirection"],
        ["transition", "transitionDelay", "transitionDuration"]
    ]) {
        calls.length = 0;
        owner.apply(panel, { [first]: "first", [second]: "second", opacity: "0.5" });
        owner.apply(panel, { [second]: "second", opacity: "0.5" });
        owner.apply(panel, { [second]: "second", opacity: "0.5" });
        assert.deepEqual(calls, [family]);
        assert.equal(panel.style[first], undefined, first);
        assert.equal(panel.style[second], "second", second);
        assert.equal(panel.style.opacity, "0.5");
        owner.clear();
        assert.equal(panel.style[second], undefined);
    }
});

test("shared offsets restore parseable baselines and yield to newer engine writes", () => {
    const { sandbox, root, doc } = bootHud();
    const P = sandbox.global.QOL.core.panel;
    const x = P.createNativeStyleOwner(), y = P.createNativeStyleOwner();
    const panel = root.addChild(doc.create("Panel"));
    panel.style.margin = "5px none unset none";
    x.apply(panel, { marginLeft: "10px" });
    y.apply(panel, { marginTop: "20px" });
    x.clear();
    assert.equal(panel.style.marginLeft, undefined);
    assert.equal(panel.style.marginTop, "20px");
    y.clear();
    assert.equal(panel.style.marginTop, "5px");
    x.apply(panel, { marginLeft: "10px" });
    panel.style.margin = "1px 2px 3px 4px";
    x.clear();
    assert.equal(panel.style.margin, "1px 2px 3px 4px");
    panel.style.font = "opaque native font";
    y.apply(panel, { fontSize: "16px" });
    y.clear();
    assert.equal(panel.style.font, "opaque native font");
    assert.equal(panel.style.fontSize, undefined);
});

test("a failed compound write can be retried or released immediately", () => {
    const { sandbox, root, doc } = bootHud();
    const P = sandbox.global.QOL.core.panel;
    const owner = P.createNativeStyleOwner();
    const panel = root.addChild(doc.create("Panel"));
    const patch = { marginLeft: "12px", marginTop: "7px" };
    let fail = true;
    const style = panel.style;
    const proxy = new Proxy(style, {
        set(target, key, value) {
            if (fail && key === "marginTop") throw new Error("temporary failure");
            target[key] = value;
            return true;
        }
    });
    Object.defineProperty(panel, "style", { value: proxy });
    assert.equal(owner.apply(panel, patch), false);
    owner.clear();
    assert.equal(style.marginLeft, undefined);
    assert.equal(owner.apply(panel, patch), false);
    fail = false;
    assert.equal(owner.apply(panel, patch), true);
    assert.equal(style.marginTop, "7px");
});

test("a named lookup follows its parent and requested ID even when the previous match is still alive", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const add = (parent, id) => $.CreatePanel("Panel", parent, id);
    const first = add(root, "First"), second = add(root, "Second");
    const a = add(first, "Item"), b = add(second, "Item"), other = add(second, "Other");
    const lookup = (parent, id) => QOL.panelCache.resolve(parent, "listEntry", id);
    assert.ok(lookup(first, "Item") === a);
    assert.ok(lookup(second, "Item") === b);
    assert.ok(lookup(second, "Other") === other);
    other.SetParent(first);
    assert.ok(lookup(second, "Other") === null);
    assert.equal(QOL.getCachedPanel("listEntry"), null);
    QOL.setCachedPanel("listEntry", a);
    assert.ok(QOL.getCachedPanel("listEntry") === a);
    assert.ok(lookup(second, "Item") === b);
});

test("clearing the HUD cache retires both positive and negative named results", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const core = hudCore($, root);
    const lookup = () => QOL.core.hud.resolveCachedPanel(root, "gameplayHud", "gameplay_hud");
    const old = $.CreatePanel("Panel", core, "gameplay_hud");
    assert.ok(lookup() === old);
    assert.ok(QOL.getCachedPanel("gameplayHud") === old);
    const current = $.CreatePanel("Panel", core, "gameplay_hud");
    core.MoveChildBefore(current, old);
    QOL.panelCache.clear();
    assert.ok(lookup() === current);
    old.DeleteAsync(0);
    current.DeleteAsync(0);
    clock.advance(1);
    assert.ok(lookup() === null);
    const late = $.CreatePanel("Panel", core, "gameplay_hud");
    assert.ok(lookup() === null);
    QOL.clearPanelCache();
    assert.ok(lookup() === late);
});

test("game-state invalidation replaces the shared TopBar and expires the old roster before the next second", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const { hud, time, EventBus } = QOL.core;
    const core = hudCore($, root);
    const old = $.CreatePanel("Panel", core, "TopBar");
    const find = core.FindChild.bind(core);
    let lookups = 0;
    core.FindChild = id => { if (id === "TopBar") lookups++; return find(id); };
    assert.ok(hud.getTopBarRosters(root, true).topBar === old);
    assert.ok(hud.getTopBar(root) === old);
    assert.equal(lookups, 1);

    const promoted = $.CreatePanel("Panel", core, "TopBar");
    core.MoveChildBefore(promoted, old);
    gameClock($, promoted).text = "0:34";
    EventBus.emit("engine:game_state_changed");
    assert.equal(time.readGameTime(root), 34);
    assert.ok(hud.getTopBarRosters(root).topBar === promoted);
    assert.ok(hud.getTopBar(root) === promoted);
    assert.equal(lookups, 2);
    assert.ok(old.IsValid());
});

test("HUD wallet and build reads share the lower branch only for the current dispatch", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const { panel, hud } = QOL.core;
    const core = hudCore($, root);
    const stats = $.CreatePanel("Panel", core, "StatsAndModsContainer");
    const lower = $.CreatePanel("Panel", stats, "LowerLeft");
    const gold = $.CreatePanel("Panel", lower, "gold_and_ap_container");
    let reads = 0;
    for (const owner of [stats, lower]) {
        const find = owner.FindChild.bind(owner);
        owner.FindChild = id => { reads++; return find(id); };
    }
    panel.withHudReads(root, () => {
        const current = panel.findChildByClass(root, "HudCore");
        assert.ok(hud.findGold(current) === gold);
        assert.ok(hud.findLowerLeft(current) === lower);
        assert.ok(hud.findGold(current) === gold);
        assert.equal(reads, 2);
    });
    const next = $.CreatePanel("Panel", stats, "LowerLeft");
    stats.MoveChildBefore(next, lower);
    assert.ok(hud.findLowerLeft(core) === next);
    assert.equal(hud.findGold(core), null);
});

test("Street Brawl reselects the round counter after the mode check expires", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const top = $.CreatePanel("Panel", hudCore($, root), "TopBar");
    const previous = $.CreatePanel("Panel", top, "StretBrawlContainer");
    assert.equal(QOL.isStreetBrawlModeActive(root), false);
    const current = $.CreatePanel("Panel", top, "StretBrawlContainer");
    current.AddClass("visible");
    top.MoveChildBefore(current, previous);
    clock.advance(5000);
    assert.equal(QOL.isStreetBrawlModeActive(root), true);
});

test("one HUD dispatch shares native branches across direct and resolver reads, never slots or later work", () => {
    const { sandbox, root } = bootHud();
    const { $, QOL } = sandbox.global;
    const P = QOL.core.panel;
    const core = hudCore($, root);
    const top = $.CreatePanel("Panel", core, "TopBar");
    const lookup = QOL.panelCache.createIdResolver("TopBar", { ownerPath: [{ className: "HudCore" }] });
    const direct = () => P.findChild(P.findChildByClass(root, "HudCore"), "TopBar");
    let cores = 0, tops = 0;
    const count = root.GetChildCount.bind(root), find = core.FindChild.bind(core);
    root.GetChildCount = () => { cores++; return count(); };
    core.FindChild = id => { if (id === "TopBar") tops++; return find(id); };
    assert.throws(() => P.withHudReads(root, () => {
        assert.ok(lookup.resolve(root) === top);
        P.withHudReads(root, () => assert.ok(direct() === top));
        assert.deepEqual([cores, tops], [1, 1]);
        assert.equal(P.findChild(top, "Row"), null);
        const row = $.CreatePanel("Panel", top, "Row");
        assert.ok(P.findChild(top, "Row") === row);
        throw new Error("end dispatch");
    }), /end dispatch/);
    const replacement = $.CreatePanel("Panel", core, "TopBar");
    core.MoveChildBefore(replacement, top);
    assert.ok(direct() === replacement);
    assert.deepEqual([cores, tops], [2, 2]);
});
