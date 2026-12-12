"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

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
    for (let i = 0; i < 20; i++) {
        assert.equal(resolver.resolve(hud.root), target);
    }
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
