"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { atob } = require("node:buffer");
const { webcrypto: crypto } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { setImmediate: settle } = require("node:timers/promises");
const { runInNewContext } = require("node:vm");
const { bootSettings } = require("./_harness.js");

const bridgePage = readFileSync(join(__dirname, "../fixtures/qollock_bridge.html"), "utf8")
    .match(/<script>([\s\S]*?)<\/script>/)[1];

function attachBridgePage($, bridge, escapeMenu, clock, writeSettings) {
    const panel = bridge.init(escapeMenu, { autoload: false });
    const location = {};
    const storage = new Map();
    let onHashChange;
    const window = { addEventListener: (_, listener) => { onHashChange = listener; } };
    window.top = window.self = window;
    panel.SetURL = async url => {
        // CEF delivers hash changes after the Panorama call returns.
        await Promise.resolve();
        location.hash = url.slice(url.indexOf("#"));
        onHashChange();
    };
    runInNewContext(bridgePage, {
        window, location, navigator: {}, crypto, atob,
        setTimeout: (callback, ms) => clock.schedule(ms / 1000, callback),
        document: { set title(title) { $.DispatchEvent("HTMLTitle", panel, title); } },
        localStorage: {
            getItem: key => storage.get(key) ?? null,
            setItem(key, value) {
                if (key === "qollock_settings") writeSettings(value);
                storage.set(key, value);
            },
            removeItem: key => storage.delete(key),
        },
    });
    assert.equal(bridge.isReady(), true);
}

async function openCrosshair(autoSave = true, shouldFail = () => false) {
    const { sandbox, escapeMenu, clock, doc } = bootSettings();
    const { $, QOL } = sandbox.global;
    const find = id => escapeMenu.FindChildTraverse(id);
    const first = (panel, className) => panel.FindChildrenWithClassTraverse(className)[0];
    const writes = [];
    attachBridgePage($, QOL.core.storageBridge, escapeMenu, clock, raw => {
        writes.push(QOL.parseStoredConfig(raw));
        if (shouldFail()) throw new Error("storage unavailable");
    });

    $.BuildUI();
    $.ToggleSettingsWindow();
    if (autoSave) {
        find("TabButton_Config").activate();
        clock.advance(600);
        const row = first(find("SettingsList"), "SettingRow_AUTO_SAVE_CHANGES");
        first(row, "SwitchButton").activate();
        clock.advance(1300);
        await settle();
        assert.deepEqual(writes.splice(0).map(config => config.AUTO_SAVE_CHANGES), [1]);
    }

    find("TabButton_Crosshair").activate();
    clock.advance(600);
    const input = first(first(find("SettingsList"), "SettingRow_HUD_INDICATOR_SIZE"), "ValueInput");
    const submit = value => {
        input.text = String(value);
        input._fire("oninputsubmit");
    };
    const save = find("FooterSaveBuildButton");
    const fontSizes = () => writes.map(config => config.HUD_INDICATOR_SIZE);
    const publishedFontSize = () => {
        const raw = escapeMenu.GetAttributeString("Deadlock_Mod_Settings_v1", "");
        return raw ? QOL.parseStoredConfig(raw).HUD_INDICATOR_SIZE : undefined;
    };
    const checkErrors = () => {
        assert.deepEqual(doc.eventErrors, []);
        assert.deepEqual(clock.errors, []);
    };
    return { clock, submit, save, fontSizes, publishedFontSize, checkErrors };
}

for (const [phase, delay, autoSave] of [
    ["before publication", 100, true],
    ["after publication", 350, true],
    ["with Auto-Save off", 100, false],
]) {
    test(`footer Save persists the edit only once ${phase}`, async () => {
        const { clock, submit, save, fontSizes, publishedFontSize, checkErrors } = await openCrosshair(autoSave);
        const label = save.FindChild("TabLabel");
        submit(27);
        clock.advance(delay);
        assert.deepEqual(fontSizes(), []);
        save.activate();
        const publishedOnClick = publishedFontSize();
        assert.equal(label.text, "SAVING");
        await settle();
        assert.equal(label.text, "SAVED");
        assert.deepEqual(fontSizes(), [27]);

        clock.advance(1200);
        await settle();
        assert.equal(label.text, "SAVE");
        assert.deepEqual(fontSizes(), [27]);
        if (autoSave) {
            assert.equal(publishedOnClick, 27);
        } else {
            submit(28);
            clock.advance(1200);
            await settle();
            assert.equal(publishedFontSize(), 28);
            assert.deepEqual(fontSizes(), [27]);
        }
        checkErrors();
    });
}

test("a failed footer Save does not retry the same edit or block Auto-Save of a newer edit", async () => {
    let fail = false;
    const { clock, submit, save, fontSizes, checkErrors } = await openCrosshair(true, () => fail);
    submit(27);
    clock.advance(100);
    fail = true;
    save.activate();
    await settle();
    assert.equal(save.FindChild("TabLabel").text, "FAILED");
    fail = false;
    clock.advance(1200);
    await settle();
    assert.deepEqual(fontSizes(), [27]);

    submit(28);
    clock.advance(1200);
    await settle();
    assert.deepEqual(fontSizes(), [27, 28]);
    checkErrors();
});
