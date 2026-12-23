"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud, sim } = require("./_harness.js");

function openDev() {
    const { sandbox, root, clock, doc, scripts, assertLoaded } = bootHud({ boot: false });
    root.id = "CitadelHudRoot";
    root.paneltype = "Panel";
    const $ = sandbox.global.$;
    const hud = $.CreatePanel("Panel", root, "Hud");
    for (const script of scripts.scripts) sandbox.load(script.absPath);
    assertLoaded();

    const menu = $.CreatePanel("CitadelHudEscapeMenu", hud, "EscapeMenu");
    const win = $.CreatePanel("Panel", menu, "SettingsWindow");
    win.AddClass("Visible");
    const list = $.CreatePanel("Panel", win, "SettingsList");
    const button = $.CreatePanel("Button", list, "DiagCopyLogsBtn");
    const settings = new sim.Sandbox({ clock, doc, name: "settings" });
    settings.global.$.GetContextPanel = () => menu;
    for (const script of sim.layout.settingsScripts().scripts) settings.load(script.absPath);
    assert.deepEqual(settings.loadErrors, []);
    const { QOL } = settings.global;
    const copies = [], feedback = [];
    QOL.ui.configTab.tryCopyTextToClipboard = text => !!copies.push(text);
    QOL.ui.configTab.setLocalizedConfigFeedbackMessage = (text, tone) => feedback.push(tone);
    const copy = () => QOL.ui.devTab.copyDiagnosticsToClipboard(list, button);
    return { copy, copies, clock, doc, $, hud, win, feedback, settings };
}

test("Copy Logs waits for the current HUD and copies a rapid repeat only once", () => {
    const { copy, copies, clock, doc, $, feedback } = openDev();
    $.Msg("[QOLLock] after boot");
    copy();
    copy();
    assert.equal(copies.length, 0);
    clock.advance(250);
    assert.deepEqual(clock.errors, []);
    assert.deepEqual(doc.eventErrors, []);
    assert.equal(copies.length, 1);
    assert.match(copies[0], /after boot/);
    assert.deepEqual(feedback, ["success"]);
});

test("Copy Logs leaves the clipboard intact when the HUD cannot reply", () => {
    const { copy, copies, clock, hud, feedback } = openDev();
    const write = hud.SetAttributeString.bind(hud);
    hud.SetAttributeString = (key, value) => key === "QOL_Diag" ? false : write(key, value);
    copy();
    clock.advance(6500);
    assert.deepEqual(clock.errors, []);
    assert.equal(copies.length, 0);
    assert.deepEqual(feedback, ["error"]);
});

test("closing settings before delivery cancels the clipboard write", () => {
    const { copy, copies, clock, win, settings } = openDev();
    copy();
    settings.global.$.ForceCloseModSettings(true);
    win.AddClass("Visible");
    clock.advance(250);
    assert.deepEqual(clock.errors, []);
    assert.equal(copies.length, 0);
});
