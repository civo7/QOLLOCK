"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");

function addPlayerRow($, playersList, name, hero) {
    const entry = $.CreatePanel("CitadelPlayersListEntry", playersList, "");
    const main = $.CreatePanel("Panel", entry, "MainContents");
    const details = $.CreatePanel("Panel", main, "");
    details.AddClass("Details");
    const nameLabel = $.CreatePanel("Label", details, "");
    nameLabel.AddClass("PlayerName");
    nameLabel.text = name;
    const heroLabel = $.CreatePanel("Label", details, "");
    heroLabel.AddClass("PlayerHeroHidden");
    heroLabel.text = hero;
    const accountLabel = $.CreatePanel("Label", details, "");
    accountLabel.AddClass("PlayerAccountHidden");
    $.CreatePanel("Image", main, "RankPredictionBadge");
    $.CreatePanel("Image", main, "RankPredictionBadgeOverlay");
    return { entry, nameLabel, heroLabel, accountLabel };
}

function createShowRankHarness(rows) {
    const hud = createHud({ inHideout: false });
    hud.assertLoaded();
    const Q = hud.sandbox.global.QOL;
    const $ = hud.sandbox.global.$;
    const escapeMenu = $.CreatePanel("CitadelHudEscapeMenu", hud.root, "EscapeMenu");
    const settings = $.CreatePanel("Panel", escapeMenu, "SettingsWindow");
    // A live HUD always has a TopBar; the match summary that gates probes lives under it.
    const core = $.CreatePanel("Panel", hud.root, ""); core.AddClass("HudCore");
    $.CreatePanel("CitadelHudTopBar", core, "TopBar");
    const right = $.CreatePanel("Panel", escapeMenu, "RightSide");
    const contents = $.CreatePanel("Panel", right, ""); contents.AddClass("FriendsOrPlayersContents");
    const tab = $.CreatePanel("TabContents", contents, "PlayersTabContents");
    const playersList = $.CreatePanel("CitadelPlayersList", tab, "PlayersList");
    const playerRows = rows.map((row) => addPlayerRow($, playersList, row.name, row.hero));
    const accountIds = Object.fromEntries(rows.map((row) => [row.name, row.accountId]));

    hud.root.AddClass("ShowEscapeMenu");
    hud.sandbox.onEvent("Activated", () => {
        const docRoot = hud.doc.absRoot;
        const name = docRoot.GetAttributeString("qol_sr_probe_name", "");
        const token = docRoot.GetAttributeString("qol_sr_probe_token", "");
        $.Schedule(0.02, () => {
            const accountId = accountIds[name] || "";
            docRoot.SetAttributeString("qol_sr_probe_account", accountId);
            docRoot.SetAttributeString("qol_sr_probe_result_token", token);
        });
    });

    const feature = Q.core.FeatureRegistry.getManifest("ql_showrank").create({ events: Q.core.EventBus,
        config: { view: () => ({ SHOW_RANK: 1, SHOW_RANK_TOPBAR: 0 }) }
    });
    feature.onEnable();

    return { hud, playerRows, feature, settings };
}

test("show rank pauses new probes and leaves input focus alone while settings are visible", () => {
    const env = createShowRankHarness([
        { name: "Alice", hero: "Haze", accountId: "101" },
        { name: "Bob", hero: "Ivy", accountId: "202" }
    ]);
    let focusDrops = 0;
    env.hud.sandbox.onEvent("DropInputFocus", () => focusDrops++);
    env.hud.clock.advance(2000);
    assert.equal(focusDrops, 0, "no probe before the empty match summary settles");
    // Stop right after the probe starts, before its result arrives and dismisses again.
    for (let i = 0; i < 50; i++) {
        env.hud.clock.advance(10);
        if (focusDrops) break;
    }
    assert.equal(focusDrops, 1, "first probe has started");
    env.settings.AddClass("Visible");
    env.hud.clock.advance(1000);
    assert.equal(focusDrops, 1);
    env.settings.RemoveClass("Visible");
    env.hud.clock.advance(1500);
    assert.deepEqual(env.playerRows.map(row => row.accountLabel.text), ["101", "202"]);
    env.feature.onDisable();
});

test("show rank re-resolves rows after the escape-menu roster is reordered", () => {
    const env = createShowRankHarness([
        { name: "Alice", hero: "Haze", accountId: "101" },
        { name: "Bob", hero: "Ivy", accountId: "202" }
    ]);

    env.hud.clock.advance(3000);
    assert.deepEqual(env.playerRows.map((row) => row.accountLabel.text), ["101", "202"]);

    env.playerRows[0].nameLabel.text = "Bob";
    env.playerRows[0].heroLabel.text = "Ivy";
    env.playerRows[1].nameLabel.text = "Alice";
    env.playerRows[1].heroLabel.text = "Haze";
    env.hud.clock.advance(2000); // the cleared names restart the match search
    env.hud.clock.advance(3000);

    assert.deepEqual(env.playerRows.map((row) => row.accountLabel.text), ["202", "101"]);
    assert.deepEqual(env.hud.clock.errors, []);
    env.feature.onDisable();
});
