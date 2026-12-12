"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootSettings } = require("./_harness.js");

function openDev(delay = 0) {
    const { sandbox, escapeMenu, clock, doc } = bootSettings();
    const { $, QOL } = sandbox.global;
    const find = id => escapeMenu.FindChildTraverse(id);
    clock.advance(delay);
    $.BuildUI();
    $.ToggleSettingsWindow();
    clock.advance(500);
    find("FooterVersionLabel").activate();
    clock.advance(500);

    const checkDev = () => {
        assert.deepEqual(doc.eventErrors, []);
        assert.deepEqual(clock.errors, []);
        assert.equal(QOL.ui.window.getActiveTab(), "Dev");
        assert.ok(find("SettingsWindow").BHasClass("SettingsTabActive_Dev"));
        assert.ok(find("FooterVersionLabel").BHasClass("Active"));
    };
    checkDev();
    return { $, QOL, clock, doc, escapeMenu, find, checkDev };
}

test("rebuilding the settings window keeps the visible Dev button selected", () => {
    const { $, clock, checkDev } = openDev();
    $.BuildUI();
    clock.advance(100);
    checkDev();
});

test("rebuilding just the footer preserves Dev and an in-flight save without reloading config", () => {
    const { QOL, clock, find, checkDev } = openDev();
    const config = QOL.getSettingsConfig();
    let complete;
    QOL.core.storageBridge.saveSettings = (_, callback) => { complete = callback; };
    const save = find("FooterSaveBuildButton");
    save.activate();
    assert.equal(save.FindChild("TabLabel").text, "SAVING");

    QOL.ui.window.rebuildFooter();
    clock.advance(100);
    checkDev();
    assert.ok(QOL.getSettingsConfig() === config);
    assert.ok(find("FooterSaveBuildButton") === save);
    assert.equal(save.FindChild("TabLabel").text, "SAVING");
    complete();
    assert.equal(save.FindChild("TabLabel").text, "SAVED");
});

for (const delay of [0, 300]) {
    test(`rebuilding the current rail restores navigation and Save (BuildUI after ${delay} ms)`, () => {
        const { QOL, clock, find, checkDev } = openDev(delay);
        const config = QOL.getSettingsConfig();
        find("SettingsTabRailTabs").RemoveAndDeleteChildren();
        find("SettingsTabRailFooter").RemoveAndDeleteChildren();
        QOL.ui.window.rebuildTabs();
        clock.advance(100);

        const hud = find("TabButton_HUD");
        assert.ok(hud);
        assert.ok(find("FooterSaveBuildButton"));
        assert.ok(QOL.getSettingsConfig() === config);
        checkDev();
        hud.activate();
        clock.advance(500);
        assert.equal(QOL.ui.window.getActiveTab(), "HUD");
        assert.ok(hud.BHasClass("Active"));
        assert.ok(!find("FooterVersionLabel").BHasClass("Active"));
    });
}

test("two rebuilds replace a legacy version label with one working Dev button", () => {
    const { $, QOL, clock, find, checkDev } = openDev();
    const footer = find("SettingsTabRailFooter");
    footer.RemoveAndDeleteChildren();
    $.CreatePanel("Label", footer, "FooterVersionLabel");
    QOL.ui.window.rebuildTabs();
    QOL.ui.window.rebuildFooter();
    clock.advance(100);

    const versions = footer.Children().filter(panel => panel.id === "FooterVersionLabel");
    assert.equal(versions.length, 1);
    checkDev();
    QOL.ui.window.setActiveTab("HUD");
    assert.ok(!versions[0].BHasClass("Active"));
    versions[0].activate();
    clock.advance(500);
    checkDev();
});

test("replacing a rail during a tab fade leaves the current settings visible", () => {
    const { QOL, clock, find, checkDev } = openDev();
    const list = find("SettingsList");
    find("TabButton_HUD").activate();
    clock.advance(50);
    assert.ok(list.BHasClass("TabFading"));

    const bar = find("SettingsTabBar");
    bar.SetParent(find("SettingsWindow").GetParent().GetParent());
    QOL.ui.window.rebuildTabs();
    clock.advance(500);
    assert.ok(!list.BHasClass("TabFading"));
    checkDev();
});

test("living controls from a retired shell cannot navigate, save or open Discord", () => {
    const { $, QOL, clock, doc, escapeMenu, find, checkDev } = openDev();
    const [hud, save, discord, version] = ["TabButton_HUD", "FooterSaveBuildButton",
        "FooterDiscordRailButton", "FooterVersionLabel"].map(find);
    find("SettingsWindow").SetParent(doc.create("Panel"));
    const win = $.CreatePanel("Panel", escapeMenu, "SettingsWindow");
    $.CreatePanel("Panel", win, "SettingsHeader");
    const body = $.CreatePanel("Panel", win, "SettingsBody");
    $.CreatePanel("Panel", body, "SettingsList");
    $.BuildUI();
    clock.advance(100);

    let saves = 0, links = 0;
    QOL.core.storageBridge.saveSettings = (_, callback) => { saves++; callback(); };
    $.RegisterForUnhandledEvent("ExternalBrowserGoToURL", () => { links++; });
    hud.activate();
    save.activate();
    discord.activate();
    clock.advance(500);
    assert.deepEqual([QOL.ui.window.getActiveTab(), saves, links], ["Dev", 0, 0]);

    find("TabButton_HUD").activate();
    clock.advance(500);
    version.activate();
    clock.advance(500);
    assert.equal(QOL.ui.window.getActiveTab(), "HUD");
    find("FooterSaveBuildButton").activate();
    find("FooterDiscordRailButton").activate();
    find("FooterVersionLabel").activate();
    clock.advance(500);
    assert.deepEqual([saves, links], [1, 1]);
    checkDev();
});

for (const replacement of ["missing", "same ID", "reparented"]) {
    test(`rebuilding Save drops feedback for a retired label (${replacement})`, () => {
        const { $, QOL, clock, doc, find, checkDev } = openDev();
        let complete;
        QOL.core.storageBridge.saveSettings = (_, callback) => { complete = callback; };
        const save = find("FooterSaveBuildButton");
        save.activate();
        const retired = save.FindChild("TabLabel");
        if (replacement === "reparented") {
            retired.SetParent(doc.create("Panel"));
        } else {
            retired.DeleteAsync(0);
            clock.advance(100);
        }
        if (replacement === "same ID") $.CreatePanel("Label", save, "TabLabel");

        QOL.ui.window.rebuildFooter();
        const label = save.FindChild("TabLabel");
        assert.ok(label !== retired);
        assert.equal(label.text, "SAVE");
        assert.ok(!save.BHasClass("SuccessState"));
        complete();
        assert.ok(!save.BHasClass("SuccessState"), "the old acknowledgment must not update the new control");
        clock.advance(1500);
        assert.equal(label.text, "SAVE");
        checkDev();
    });
}

test("setActiveTab supersedes a pending transition even when cancellation is unavailable", () => {
    const { $, QOL, clock, find } = openDev();
    $.CancelScheduled = () => {};
    find("TabButton_HUD").activate();
    clock.advance(50);
    const list = find("SettingsList");
    assert.ok(list.BHasClass("TabFading"));

    QOL.ui.window.setActiveTab("Support");
    clock.advance(500);
    assert.equal(QOL.ui.window.getActiveTab(), "Support");
    assert.ok(find("TabButton_Support").BHasClass("Active"));
    assert.ok(!list.BHasClass("TabFading"));
});
