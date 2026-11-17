"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");
const loadSettingsEnvironment = require("./load_settings_environment");

test("Esc publication reaches the HUD on the next tick without idle config or request reads", () => {
    const { hud, global: settings } = loadSettingsEnvironment();
    const app = hud.sandbox.global.QOL.core;
    const raw = settings.WrapConfigForStorage({ ...settings.MOD_CONFIG, HEALTHBAR_TYPE: 5 });
    const publication = settings.QOL.core.persistence.writeStorageConfigRawToUi(hud.doc.absRoot, raw);
    assert.ok(publication.acceptedCount);
    hud.clock.advance(1);
    assert.equal(app.ConfigAdapter.exportToFlat().HEALTHBAR_TYPE, 5);

    const read = hud.root.GetAttributeString.bind(hud.root);
    const reads = [];
    hud.root.GetAttributeString = (key, fallback) => {
        if (key === "Deadlock_Mod_Settings_v1" || key === "QOL_DiagRequest") reads.push(key);
        return read(key, fallback);
    };
    settings.$.DispatchEvent("ClientUI_FireOutput", '{"umm":1,"t":"hello"}');
    hud.clock.advance(2000);
    assert.deepEqual(reads, []);
});

function publish(env, panel, patch, revision, notify = true) {
    const Q = env.sandbox.global.QOL;
    const config = { ...Q.core.ConfigAdapter.exportToFlat(), ...patch };
    const raw = env.sandbox.global.WrapConfigForStorage(config);
    panel.SetAttributeString("Deadlock_Mod_Settings_v1", raw);
    panel.SetAttributeString("QOL_USER_EDIT_REV", String(revision));
    if (notify) Q.bridge.notifyHud("config");
    return raw;
}

test("App follows new configuration ancestors of a still-live HUD", () => {
    const env = createHud({ inHideout: false }); env.assertLoaded();
    const { QOL: Q, $ } = env.sandbox.global;
    env.clock.advance(300);
    const outer = $.CreatePanel("Panel", null, "NewWindowRoot");
    env.root.SetParent(outer);
    publish(env, outer, { HEALTHBAR_TYPE: 5 }, 99);
    env.clock.advance(300);
    assert.equal(Q.core.ConfigAdapter.exportToFlat().HEALTHBAR_TYPE, 5);
    assert.deepEqual(env.clock.errors, []);
});

test("App publishes requested diagnostics without serializing periodic idle snapshots", () => {
    const env = createHud({ inHideout: false }); env.assertLoaded();
    const set = env.root.SetAttributeString.bind(env.root);
    let snapshots = 0;
    env.root.SetAttributeString = (key, value) => {
        if (key === "QOL_Diag") snapshots++;
        return set(key, value);
    };
    env.clock.advance(11000);
    assert.equal(snapshots, 0);
    env.sandbox.global.QOL.bridge.requestDiagnostic(env.root, "review_snapshot");
    env.clock.advance(300);
    assert.equal(snapshots, 1);
    env.clock.advance(6000);
    assert.equal(snapshots, 1);
    assert.deepEqual(env.clock.errors, []);
});

test("App teardown cannot overwrite the replacement HUD's newer configuration", () => {
    const env = createHud({ inHideout: false }); env.assertLoaded();
    const { QOL: Q, $ } = env.sandbox.global;
    const next = env.doc.create("CitadelHud", { id: "Hud" });
    const freshType = Q.core.ConfigAdapter.exportToFlat().HEALTHBAR_TYPE === 5 ? 1 : 5;
    const fresh = publish(env, next, { HEALTHBAR_TYPE: freshType }, 99);
    $.GetContextPanel = () => next;
    env.root.DeleteAsync(0); env.clock.advance(0);
    Q.core.App.boot();
    assert.equal(next.GetAttributeString("Deadlock_Mod_Settings_v1", ""), fresh);
    assert.equal(next.GetAttributeString("QOL_USER_EDIT_REV", ""), "99");
    assert.equal(Q.core.ConfigAdapter.exportToFlat().HEALTHBAR_TYPE, freshType);
    assert.equal(Q.core.App.getHud(), next);
    assert.deepEqual(env.clock.errors, []);
});

test("App shutdown preserves an unconsumed settings publication on the current HUD", () => {
    const env = createHud({ inHideout: false }); env.assertLoaded();
    const Q = env.sandbox.global.QOL;
    const fresh = publish(env, env.root, { HEALTHBAR_TYPE: 5 }, 99);
    Q.core.App.shutdown();
    assert.equal(env.root.GetAttributeString("Deadlock_Mod_Settings_v1", ""), fresh);
    Q.core.App.boot();
    assert.equal(Q.core.ConfigAdapter.exportToFlat().HEALTHBAR_TYPE, 5);
    assert.deepEqual(env.clock.errors, []);
});

for (const reason of ["errors", "explicit", "failed-enable"]) {
    test(`App config reconciliation preserves runtime retirement after ${reason}`, () => {
        const env = createHud({ inHideout: false }); env.assertLoaded();
        const Q = env.sandbox.global.QOL, registry = Q.core.FeatureRegistry;
        if (reason === "errors") {
            for (let i = 0; i < 10; i++) Q.core.EventBus.emit("scheduler:error", { featureId: "ql_healthbar", message: "modeled error" });
        } else {
            registry.disable("ql_healthbar");
            if (reason === "failed-enable") {
                const manifest = registry.getManifest("ql_healthbar"), create = manifest.create;
                manifest.create = () => ({ onEnable() { throw Error("modeled setup failure"); }, onDisable() {} });
                registry.enable("ql_healthbar"); manifest.create = create;
            }
        }
        assert.equal(registry.isEnabled("ql_healthbar"), false);
        const stored = Q.core.ConfigAdapter.exportToFlat();
        const accent = (stored.PLAYER_HEALTHBAR_ACCENT_COLOR + 1) % 30;
        publish(env, env.root, { ENABLE_COMPASS: stored.ENABLE_COMPASS ? 0 : 1, PLAYER_HEALTHBAR_ACCENT_COLOR: accent }, 99);
        env.clock.advance(300);
        assert.equal(registry.isEnabled("ql_healthbar"), false, "unrelated and same-owner appearance edits cannot restart a retired feature");
        assert.equal(Q.core.ConfigAdapter.exportToFlat().PLAYER_HEALTHBAR_ACCENT_COLOR, accent);
        registry.enable("ql_healthbar");
        assert.equal(registry.isEnabled("ql_healthbar"), true, "explicit retry restores the owner");
        assert.deepEqual(env.clock.errors, []);
    });
}

test("a deliberate off/on setting transition and a new App session can retry an auto-disabled owner", () => {
    const env = createHud({ inHideout: false }); env.assertLoaded();
    const Q = env.sandbox.global.QOL, registry = Q.core.FeatureRegistry;
    publish(env, env.root, { ENABLE_COMPASS: 1 }, 98); env.clock.advance(300);
    for (let i = 0; i < 10; i++) Q.core.EventBus.emit("scheduler:error", { featureId: "ql_compass", message: "modeled error" });
    assert.equal(registry.isEnabled("ql_compass"), false);
    publish(env, env.root, { ENABLE_COMPASS: 0 }, 99); env.clock.advance(300);
    publish(env, env.root, { ENABLE_COMPASS: 1 }, 100); env.clock.advance(300);
    assert.equal(registry.isEnabled("ql_compass"), true);
    registry.disable("ql_compass"); Q.core.App.shutdown(); Q.core.App.boot();
    assert.equal(registry.isEnabled("ql_compass"), true, "runtime retirement ends with its session");
    assert.deepEqual(env.clock.errors, []);
});

for (const rejectCancellation of [false, true]) {
    test(`App reboot owns one presentation refresh with a zero native handle and cancellation rejected=${rejectCancellation}`, () => {
        const env = createHud({ inHideout: false, boot: false }), g = env.sandbox.global;
        const appScript = env.scripts.scripts.find(script => script.absPath.endsWith("ql_app.js"));
        for (const script of env.scripts.scripts) if (script !== appScript) env.sandbox.load(script.absPath);
        const schedule = g.$.Schedule, cancel = g.$.CancelScheduled;
        let zeroHandle, refreshCalls = 0, zeroCancels = 0;
        g.$.Schedule = (delay, callback) => {
            const isPresentationRefresh = callback.name === "refresh";
            const handle = schedule(delay, () => { if (isPresentationRefresh) refreshCalls++; callback(); });
            if (isPresentationRefresh && zeroHandle === undefined) { zeroHandle = handle; return 0; }
            return handle;
        };
        g.$.CancelScheduled = handle => {
            if (handle === 0) {
                zeroCancels++;
                if (rejectCancellation) throw Error("modeled cancellation failure");
                return cancel(zeroHandle);
            }
            return cancel(handle);
        };
        env.sandbox.load(appScript.absPath); env.assertLoaded();
        g.QOL.core.App.shutdown(); g.QOL.core.App.boot();
        env.clock.advance(1000);
        assert.equal(refreshCalls, rejectCancellation ? 2 : 1, "a retired callback may be delivered once but cannot reschedule itself");
        const before = refreshCalls;
        env.clock.advance(1000);
        assert.equal(refreshCalls - before, 1, "only one ongoing presentation refresh remains");
        assert.ok(zeroCancels > 0);
        assert.deepEqual(env.clock.errors, []);
    });
}

test("App engine event lifecycle: boot registers 7 events, shutdown unregisters all 7", () => {
    const env = createHud({ inHideout: false, boot: false });
    const g = env.sandbox.global;
    const registered = [];
    const unregistered = [];
    let nextHandle = 100;

    g.$.RegisterForUnhandledEvent = (name, handler) => {
        const handle = ++nextHandle;
        registered.push({ name, handle, handler });
        return handle;
    };
    // Native binding arity is not the API contract: always pass name and handle.
    g.$.UnregisterForUnhandledEvent = (name, ...args) => {
        unregistered.push({ name, handle: args[0] });
    };

    for (const script of env.scripts.scripts) {
        env.sandbox.load(script.absPath);
    }
    env.assertLoaded();

    const expectedEvents = [
        "ClientUI_FireOutput",
        "CitadelGameStateChanged",
        "CitadelUserMsg_ForceShopClosed",
        "CitadelOpenUpgradeShop",
        "CitadelExitUpgradeShop",
        "CitadelScoreboardToggle",
        "CitadelToggleEscapeMenu",
    ];

    assert.equal(registered.length, 7, "boot registers exactly 7 engine events");
    assert.deepEqual(registered.map(r => r.name), expectedEvents);
    assert.equal(unregistered.length, 0, "no events unregistered while booted");

    g.QOL.core.App.shutdown();

    assert.equal(unregistered.length, 7, "shutdown unregisters all 7 engine events");
    assert.deepEqual(unregistered, registered.map(({ name, handle }) => ({ name, handle })),
        "shutdown passes each event name with its registered handle regardless of function.length");
    assert.deepEqual(env.clock.errors, []);
});

test("App engine event lifecycle: boot -> shutdown -> boot cycle cleanly re-registers fresh handles", () => {
    const env = createHud({ inHideout: false, boot: false });
    const g = env.sandbox.global;
    const registered = [];
    const unregistered = [];
    let nextHandle = 200;

    g.$.RegisterForUnhandledEvent = (name, handler) => {
        const handle = ++nextHandle;
        registered.push({ name, handle, handler });
        return handle;
    };
    g.$.UnregisterForUnhandledEvent = (nameOrHandle, maybeHandle) => {
        unregistered.push({ nameOrHandle, maybeHandle });
    };

    for (const script of env.scripts.scripts) {
        env.sandbox.load(script.absPath);
    }
    env.assertLoaded();

    assert.equal(registered.length, 7);
    assert.equal(unregistered.length, 0);

    g.QOL.core.App.shutdown();
    assert.equal(unregistered.length, 7);

    // Second boot
    const booted = g.QOL.core.App.boot();
    assert.equal(booted, true);
    assert.equal(registered.length, 14, "second boot registered fresh listeners");
    assert.equal(unregistered.length, 7, "no additional unregistrations during second boot");

    // Second shutdown
    g.QOL.core.App.shutdown();
    assert.equal(unregistered.length, 14, "second shutdown unregisters all listeners");
    assert.deepEqual(env.clock.errors, []);
});

test("App engine event lifecycle: failed boot (HUD not found) leaves zero registered listeners", () => {
    const env = createHud({ inHideout: false, boot: false });
    const g = env.sandbox.global;
    const appScript = env.scripts.scripts.find(s => s.absPath.endsWith("ql_app.js"));
    for (const script of env.scripts.scripts) {
        if (script !== appScript) env.sandbox.load(script.absPath);
    }

    const registered = [];
    const unregistered = [];
    g.$.RegisterForUnhandledEvent = (name, handler) => {
        const handle = registered.length + 1;
        registered.push({ name, handle, handler });
        return handle;
    };
    g.$.UnregisterForUnhandledEvent = (nameOrHandle, maybeHandle) => {
        unregistered.push({ nameOrHandle, maybeHandle });
    };

    g.$.GetContextPanel = () => null;
    if (g.QOL.ui?.PanelHelpers) g.QOL.ui.PanelHelpers.findHud = () => null;
    if (g.QOL.core?.panel) g.QOL.core.panel.findHud = () => null;

    env.sandbox.load(appScript.absPath);
    assert.equal(g.QOL.core.App.isBooted(), false);
    const activeCount = registered.length - unregistered.length;
    assert.equal(activeCount, 0, "failed boot must leave zero active engine event listeners");

    g.QOL.core.App.shutdown();
    const postShutdownActive = registered.length - unregistered.length;
    assert.equal(postShutdownActive, 0);
    assert.deepEqual(env.clock.errors, []);
});

test("App engine event lifecycle: idempotent re-boot without shutdown does not double-register", () => {
    const env = createHud({ inHideout: false, boot: false });
    const g = env.sandbox.global;
    const registered = [];
    const unregistered = [];
    g.$.RegisterForUnhandledEvent = (name, handler) => {
        const handle = registered.length + 1;
        registered.push({ name, handle, handler });
        return handle;
    };
    g.$.UnregisterForUnhandledEvent = (nameOrHandle, maybeHandle) => {
        unregistered.push({ nameOrHandle, maybeHandle });
    };

    for (const script of env.scripts.scripts) {
        env.sandbox.load(script.absPath);
    }
    env.assertLoaded();
    assert.equal(registered.length, 7);

    const secondBoot = g.QOL.core.App.boot();
    assert.equal(secondBoot, true);
    assert.equal(registered.length, 7, "re-boot without shutdown must not double-register");
    assert.equal(unregistered.length, 0);
    assert.deepEqual(env.clock.errors, []);
});

test("App engine event lifecycle: retired session callbacks no-op after shutdown or failed unregister", () => {
    const env = createHud({ inHideout: false, boot: false });
    const g = env.sandbox.global;
    const capturedHandlers = new Map();
    let unregisterThrows = false;

    g.$.RegisterForUnhandledEvent = (name, handler) => {
        capturedHandlers.set(name, handler);
        return capturedHandlers.size;
    };
    g.$.UnregisterForUnhandledEvent = (name) => {
        if (unregisterThrows) {
            throw new Error("Simulated unregister failure in engine");
        }
    };

    for (const script of env.scripts.scripts) {
        env.sandbox.load(script.absPath);
    }
    env.assertLoaded();

    const emittedEvents = [];
    g.QOL.core.EventBus.on("engine:shop_opened", () => emittedEvents.push("shop_opened"));
    g.QOL.core.EventBus.on("engine:scoreboard_toggle", () => emittedEvents.push("scoreboard_toggle"));

    const shopHandler = capturedHandlers.get("CitadelOpenUpgradeShop");
    assert.ok(shopHandler, "handler registered for CitadelOpenUpgradeShop");
    shopHandler();
    assert.deepEqual(emittedEvents, ["shop_opened"], "event fired while booted");

    unregisterThrows = true;
    assert.doesNotThrow(() => g.QOL.core.App.shutdown());
    assert.equal(g.QOL.core.App.isBooted(), false);

    shopHandler();
    assert.deepEqual(emittedEvents, ["shop_opened"], "stale handler from retired session must no-op");

    const scoreboardHandler = capturedHandlers.get("CitadelScoreboardToggle");
    assert.ok(scoreboardHandler);
    scoreboardHandler();
    assert.deepEqual(emittedEvents, ["shop_opened"], "stale scoreboard handler must no-op");

    unregisterThrows = false;
    g.QOL.core.App.boot();
    assert.equal(g.QOL.core.App.isBooted(), true);

    shopHandler();
    assert.deepEqual(emittedEvents, ["shop_opened"], "stale session 1 handler still no-ops in session 2");

    const newShopHandler = capturedHandlers.get("CitadelOpenUpgradeShop");
    newShopHandler();
    assert.deepEqual(emittedEvents, ["shop_opened", "shop_opened"], "active session 2 handler executes");

    assert.deepEqual(env.clock.errors, []);
});

