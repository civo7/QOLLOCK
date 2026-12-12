"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootSettings } = require("./_harness.js");

function editFontSize(delayMs) {
    const { sandbox, escapeMenu, clock, doc, root } = bootSettings();
    const { $, QOL } = sandbox.global;
    $.BuildUI();
    $.ToggleSettingsWindow();
    escapeMenu.FindChildTraverse("TabButton_Crosshair").activate();
    clock.advance(delayMs);

    const list = escapeMenu.FindChildTraverse("SettingsList");
    const fontSize = () => list.FindChildrenWithClassTraverse("ValueInput").find(input =>
        input.GetParent().GetParent().FindChildrenWithClassTraverse("SettingLabel")[0]?.text === "Font Size");
    const input = fontSize();
    input.text = "27";
    input._fire("oninputsubmit");
    assert.equal(QOL.getSettingsConfig().HUD_INDICATOR_SIZE, 27);
    return { $, QOL, escapeMenu, clock, doc, root, fontSize };
}

for (const [action, close] of [
    ["Close", $ => $.ForceCloseModSettings()],
    ["Toggle", $ => $.ToggleSettingsWindow()],
    ["Resume", ($, menu) => $.DispatchEvent("CitadelResumePlaying", menu)],
]) {
    test(`${action} keeps the submitted font size across a quick settings reopen`, () => {
        const { $, QOL, escapeMenu, clock, doc, root, fontSize } = editFontSize(600);
        close($, escapeMenu);
        assert.equal($.IsModSettingsOpen(), false);
        const revision = root.GetAttributeString("QOL_USER_EDIT_REV", "");

        clock.advance(240); // Past toggle debounce, before the queued 300 ms save.
        $.ToggleSettingsWindow();
        clock.advance(500);
        assert.equal($.IsModSettingsOpen(), true);
        assert.equal(QOL.getSettingsConfig().HUD_INDICATOR_SIZE, 27);
        assert.equal(fontSize().text, "27");
        const raw = root.GetAttributeString("Deadlock_Mod_Settings_v1", "");
        assert.equal(QOL.parseStoredConfig(raw).HUD_INDICATOR_SIZE, 27);
        assert.equal(root.GetAttributeString("QOL_USER_EDIT_REV", ""), revision);
        assert.deepEqual(doc.eventErrors, []);
        assert.deepEqual(clock.errors, []);
    });
}

test("the open guard blocks Close and Resume but not an explicit toggle", () => {
    const { $, escapeMenu, root, doc } = editFontSize(245);
    const revision = () => root.GetAttributeString("QOL_USER_EDIT_REV", "");
    const before = revision();
    $.ForceCloseModSettings();
    $.DispatchEvent("CitadelResumePlaying", escapeMenu);
    assert.equal($.IsModSettingsOpen(), true);
    assert.equal(revision(), before);

    $.ToggleSettingsWindow();
    assert.equal($.IsModSettingsOpen(), false);
    assert.notEqual(revision(), before);
    assert.deepEqual(doc.eventErrors, []);
});
