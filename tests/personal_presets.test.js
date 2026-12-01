"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { setImmediate: flush } = require("node:timers/promises");
const loadSettings = require("./load_settings_environment");

function setup(disk = new Map()) {
    const e = loadSettings(), g = e.global, Q = g.QOL;
    e.hud.sandbox.global.QOL.core.App.shutdown();
    Q.core.storageBridge = {
        load: async key => disk.get(key) ?? null,
        save: async (key, value) => { disk.set(key, value); },
        remove: async key => { disk.delete(key); },
        saveSettings: async (raw, cb) => {
            try {
                const payload = typeof raw === "string" ? raw : g.WrapConfigForStorage(raw);
                disk.set("qollock_settings", payload);
                if (typeof cb === "function") cb(null, { ok: true });
                return { ok: true };
            } catch (err) {
                if (typeof cb === "function") cb(err);
                throw err;
            }
        },
        clearSettings: async () => { disk.delete("qollock_settings"); }
    };
    return Object.assign(e, { Q, p: Q.ui.presets, disk });
}

function connectSavePage(e, disk, failKey = "") {
    const bridge = e.global.QOL.core.storageBridge;
    bridge.enableAutoload(false);
    const panel = bridge.getPanel();
    const page = {
        atob: value => Buffer.from(value, "base64").toString("binary"),
        navigator: {}, crypto: require("node:crypto").webcrypto, location: { hash: "" }, document: {},
        localStorage: {
            getItem: key => disk.get(key) ?? null,
            setItem: (key, value) => { if (key === failKey) throw Error("quota"); disk.set(key, String(value)); },
            removeItem: key => disk.delete(key)
        },
        setTimeout: (callback, ms) => e.clock.schedule(ms / 1000, callback),
        addEventListener: (_name, callback) => { page.hashchange = callback; }
    };
    page.window = page.self = page.top = page;
    Object.defineProperty(page.document, "title", {
        set: title => { e.clock.schedule(0, () => bridge._onHtmlTitle(panel, title)); }
    });
    panel.SetURL = url => {
        const hash = url.indexOf("#");
        if (hash < 0) return;
        page.location.hash = url.slice(hash);
        e.clock.schedule(0, () => page.hashchange());
    };
    const script = fs.readFileSync(path.join(__dirname, "fixtures/qollock_bridge.html"), "utf8").match(/<script>([\s\S]*?)<\/script>/)[1];
    vm.runInNewContext(script, page);
    return async () => { for (let i = 0; i < 35; i++) { e.clock.advance(0); await flush(); } };
}

test("applying a preset captures Previous settings backup, persists across restart, and restores via Diff modal", async () => {
    const e = setup(), g = e.global;
    e.p.renderPresetsTab(e.list);
    await flush();
    const section = e.list.FindChildTraverse("PreviousPresetSection");
    assert.equal(section.BHasClass("Visible"), false, "no backup exists before any preset is applied");

    g.MOD_CONFIG.SOULS_X_OFFSET = 142;
    g.MOD_CONFIG.HEALTHBAR_TYPE = 2;
    assert.equal(e.p.applyPresetByName("Default"), true);
    await flush();

    assert.equal(g.MOD_CONFIG.SOULS_X_OFFSET, g.DEFAULT_CONFIG.SOULS_X_OFFSET);
    assert.equal(section.BHasClass("Visible"), true);
    assert.ok(e.disk.has("qollock_previous_settings"), "backup must persist to CEF storage");

    const restarted = setup(e.disk);
    let modalOpts;
    restarted.global.OpenConfigDiffPreviewModal = options => { modalOpts = options; };
    restarted.p.renderPresetsTab(restarted.list);
    await flush();
    const restartedSection = restarted.list.FindChildTraverse("PreviousPresetSection");
    assert.equal(restartedSection.BHasClass("Visible"), true);

    restarted.list.FindChildTraverse("PreviousPresetRestoreBtn").activate();
    assert.ok(modalOpts.rows.some(row => row.key === "SOULS_X_OFFSET"));
    assert.equal(restarted.global.MOD_CONFIG.SOULS_X_OFFSET, g.DEFAULT_CONFIG.SOULS_X_OFFSET);
    assert.equal(modalOpts.onApply(), true);
    assert.equal(restarted.global.MOD_CONFIG.SOULS_X_OFFSET, 142);
    assert.equal(restarted.global.MOD_CONFIG.HEALTHBAR_TYPE, 2);
});

test("applying an unchanged preset does not overwrite an existing Previous settings backup", async () => {
    const e = setup(), g = e.global;
    g.MOD_CONFIG.SOULS_X_OFFSET = 175;
    e.p.applyPresetByName("Default");
    await flush();
    const firstBackup = e.disk.get("qollock_previous_settings");
    assert.equal(e.Q.parseStoredConfig(firstBackup).SOULS_X_OFFSET, 175);

    e.p.applyPresetByName("Default");
    await flush();
    assert.equal(e.disk.get("qollock_previous_settings"), firstBackup);
});

test("footer Save writes directly to qollock_settings without creating personal presets", async () => {
    const e = loadSettings(), g = e.global, disk = new Map();
    e.hud.sandbox.global.QOL.core.App.shutdown();
    const drain = connectSavePage(e, disk);
    g.currentTab = "HUD";
    g.QOL.ui.window.buildUI();
    g.QOL.ui.window.setOpen(true); e.clock.advance(500);
    g.MOD_CONFIG.HEALTHBAR_TYPE = 1;

    const footer = e.em.FindChildTraverse("FooterSaveBuildButton");
    assert.ok(footer);
    footer.activate();
    await drain();
    assert.equal(footer.FindChildTraverse("TabLabel").text, "SAVED");
    assert.equal(g.QOL.parseStoredConfig(disk.get("qollock_settings")).HEALTHBAR_TYPE, 1);
    assert.equal(disk.has("qollock_personal_presets"), false);
    assert.equal(disk.has("qollock_personal_presets_state"), false);
    assert.deepEqual(e.clock.errors, []);
});
