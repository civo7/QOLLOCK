"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { hudCore } = require("./native_hud_fixture");
const path = require("node:path");
const { createHud, Sandbox } = require("../scripts/simulator");
const source = file => path.resolve(__dirname, "../panorama/scripts", file);
const rankUrl = account => "https://api.deadlock-api.com/v1/players/" + account + "/rank/image?format=webp";

function fixture() {
    const hud = createHud({ inHideout: false });
    hud.assertLoaded(); hud.sandbox.eval("Math.random = () => 0;");
    const { $, QOL: Q } = hud.sandbox.global;
    const add = (parent, id, classes = [], type = "Panel") => {
        const panel = $.CreatePanel(type, parent, id);
        for (const name of classes) panel.AddClass(name);
        if (type === "Image") { panel.images = []; panel.SetImage = value => { panel.images.push(value); panel.currentImage = value; }; }
        return panel;
    };
    const text = (parent, id, value, classes = []) => { const panel = add(parent, id, classes, "Label"); panel.text = value; return panel; };
    const retired = add(hud.doc.absRoot, "RetiredTestGeneration");
    const config = patch => Q.core.ConfigAdapter.loadFromFlat(patch);
    const urls = []; hud.sandbox.onEvent("ExternalBrowserGoToURL", url => urls.push(url));
    return { hud, Q, $, add, text, retired, config, urls };
}
function isolate(env, context, files) {
    const sandbox = new Sandbox({ clock: env.hud.clock, doc: env.hud.doc, name: "profile" });
    sandbox.global.$.GetContextPanel = () => context;
    sandbox.load(source("ql_utils.js"));
    for (const file of files) sandbox.load(source(file));
    assert.deepEqual(sandbox.loadErrors, []);
    sandbox.onEvent("ExternalBrowserGoToURL", url => env.urls.push(url));
    return sandbox;
}
function topBar(env) {
    return env.hud.root.FindChildTraverse("TopBar") || env.add(hudCore(env.$, env.hud.root), "TopBar");
}
function topPlayer(env, name, hero = "", teamId = "TeamFriendly") {
    const top = topBar(env);
    const teams = top.FindChild("TeamsContainer") || env.add(top, "TeamsContainer");
    const team = teams.FindChild(teamId) || env.add(teams, teamId);
    const contents = team.FindChild("PlayerContents") || env.add(team, "PlayerContents");
    const container = contents.FindChild("PlayersContainer") || env.add(contents, "PlayersContainer");
    const player = env.add(container, "Player");
    const main = env.add(player, "PlayerNameNWContainer");
    const info = env.add(main, "", ["PlayerInfoContainer"]);
    const nameLabel = env.text(info, "", name, ["PlayerName"]);
    const heroLabel = env.text(player, "", hero, ["HeroNameHidden"]);
    const account = env.text(main, "", "", ["PlayerAccountHiddenTopBar"]);
    const details = env.add(player, "PlayerDetailsContainer");
    const inner = env.add(env.add(details, "HeroContents"), "", ["HeroInnerContent"]);
    const base = env.add(inner, "RankPredictionBadgeTopBar", [], "Image");
    const overlay = env.add(inner, "RankPredictionBadgeTopBarOverlay", [], "Image");
    return { top, player, inner, nameLabel, heroLabel, account, base, overlay };
}
function row(env, name, hero = "") {
    // A live HUD always has a TopBar; the match summary that gates probes lives under it.
    topBar(env);
    let escape = env.hud.root.FindChildTraverse("EscapeMenu");
    if (!escape) escape = env.add(env.hud.root, "EscapeMenu");
    const right = escape.FindChild("RightSide") || env.add(escape, "RightSide");
    const contentsOwner = right.Children().find(panel => panel.BHasClass("FriendsOrPlayersContents")) || env.add(right, "", ["FriendsOrPlayersContents"]);
    const tab = contentsOwner.FindChild("PlayersTabContents") || env.add(contentsOwner, "PlayersTabContents");
    const list = tab.FindChild("PlayersList") || env.add(tab, "PlayersList");
    const entry = env.add(list, "", [], "CitadelPlayersListEntry");
    const contents = env.add(entry, "MainContents");
    const details = env.add(contents, "", ["Details"]);
    const nameLabel = env.text(details, "", name, ["PlayerName"]);
    const heroLabel = env.text(details, "", hero, ["PlayerHeroHidden"]);
    const account = env.text(details, "", "", ["PlayerAccountHidden"]);
    const base = env.add(contents, "RankPredictionBadge", [], "Image");
    const overlay = env.add(contents, "RankPredictionBadgeOverlay", [], "Image");
    return { entry, contents, nameLabel, heroLabel, account, base, overlay };
}
function card(env, account, companions = false, heroName = "", parent = env.hud.doc.absRoot) {
    const panel = env.add(parent, "", [], "CitadelProfileCard");
    const mini = env.add(panel, "MiniProfileContainer");
    const foreground = env.add(env.add(mini, "ContentsMain"), "ContentsMainForeground");
    const owner = env.add(foreground, "AccountID");
    const hero = env.text(env.add(foreground, "HeroInfo"), "", heroName, ["HeroName"]);
    const binding = env.text(owner, "QOLProfileCardAccountID", account, ["HiddenAccountID"]);
    const link = env.add(owner, "QOLStatlockerProfileCardLink", [], "Button");
    const display = env.text(link, "QOLStatlockerProfileCardLabel", "Friend ID:", ["AccountID"]);
    const badge = env.add(owner, "QOLProfileCardRank", [], "Image");
    badge.visible = false;
    const sandbox = isolate(env, panel, companions ? ["ql_profile_card_statlocker.js", "features/ql_feat_showrank_card.js"] : ["features/ql_feat_showrank_card.js"]);
    return { panel, owner, binding, hero, link, display, badge, sandbox };
}
function openRanks(env, accounts) {
    const cards = [];
    env.hud.sandbox.onEvent("Activated", target => {
        const current = card(env, accounts.get(target) || ""); cards.push(current);
        current.sandbox.global.$.ShowRankCardLoaded();
    });
    env.hud.root.AddClass("ShowEscapeMenu");
    env.config({ SHOW_RANK: 1, SHOW_RANK_TOPBAR: 1 });
    return cards;
}

test("shared account parser preserves verified Steam IDs and ordinary punctuation", () => {
    const env = fixture(), parse = env.Q.utils.ParseAccountId;
    assert.equal(parse("[U:1:345]"), "345");
    assert.equal(parse("Steam ID: [u:1:1234567890]"), "1234567890");
    assert.equal(parse("[U:1:12345678901]"), "");
    assert.equal(parse("[U:2:345]"), "");
    assert.equal(parse("[X:1:345]"), "");
    assert.equal(parse("[U:1:bad]"), "");
    assert.equal(parse(12345), "12345");
    assert.equal(parse("Friend ID: 123,456"), "123456");
    assert.equal(parse("[123]"), "123");
    assert.equal(parse("12345678901"), "");
    assert.equal(parse(null), "");
});

test("rank owners preserve player-name fallback, escape names and reactive topbar gating", () => {
    const env = fixture(), list = row(env, "a|b%"), top = topPlayer(env, "a|b%");
    openRanks(env, new Map([[list.contents, "12345"]]));
    env.hud.clock.advance(4000);
    assert.equal(list.account.text, "12345");
    assert.equal(list.overlay.currentImage, rankUrl("12345"));
    assert.equal(top.account.text, "12345");
    assert.equal(top.overlay.currentImage, rankUrl("12345"));
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_ranked_names", ""), "a%7Cb%25");
    env.config({ SHOW_RANK_TOPBAR: 0 });
    assert.equal(top.base.BHasClass("ShowRankVisible"), false);
    assert.equal(list.base.BHasClass("ShowRankVisible"), true);
    env.config({ SHOW_RANK_TOPBAR: 1 });
    assert.equal(top.overlay.BHasClass("ShowRankVisible"), true);
    env.config({ SHOW_RANK: 0 });
    assert.equal(list.account.text, ""); assert.equal(top.account.text, "");
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_rankp_a%7Cb%25", ""), "");
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_probe_token", ""), "");
    assert.equal(env.Q.core.Scheduler.getWorkSnapshot().some(owner => owner.id === "ql_showrank"), false);
    assert.deepEqual(env.hud.clock.errors, []);
});

test("rank publication keeps three duplicate player names ambiguous", () => {
    const env = fixture(), rows = [row(env, "duplicate", "hero1"), row(env, "duplicate", "hero2"), row(env, "duplicate", "hero3")];
    const top = topPlayer(env, "duplicate");
    openRanks(env, new Map(rows.map((entry, index) => [entry.contents, String(100 + index)])));
    env.hud.clock.advance(5000);
    assert.deepEqual(rows.map(entry => entry.account.text), ["100", "101", "102"]);
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_rankp_duplicate", ""), "");
    assert.equal(top.account.text, "");
});

test("team average rank requires two complete, distinct and current native rosters", () => {
    const env = fixture(), accounts = new Map(), roster = [];
    for (let i = 0; i < 12; i++) {
        const name = "Player" + i, hero = "Hero" + i;
        const top = topPlayer(env, name, hero, i < 6 ? "TeamFriendly" : "TeamEnemy");
        const list = row(env, name, hero);
        accounts.set(list.contents, String(100 + i));
        roster.push({ top, list });
    }
    const layer = env.add(roster[0].top.top, "QOLRankTeamAverages");
    const friendly = env.add(layer, "QOLRankAverageTeamFriendly", [], "Image");
    const enemy = env.add(layer, "QOLRankAverageTeamEnemy", [], "Image");
    const average = range => "https://api.deadlock-api.com/v1/players/rank/image?account_ids=" + range + "&format=webp";
    const first = average("100,101,102,103,104,105"), second = average("106,107,108,109,110,111");
    openRanks(env, accounts);
    env.hud.clock.advance(4500);
    assert.deepEqual(friendly.images, [], "the old Top Bar preference does not enable averages");
    assert.deepEqual(enemy.images, []);
    assert.equal(roster[0].top.overlay.currentImage, rankUrl("100"));
    env.config({ SHOW_RANK_TEAM_AVERAGE: 1, SHOW_RANK_TOPBAR: 0 });
    env.hud.clock.advance(1000);
    assert.deepEqual(friendly.images, [first]);
    assert.deepEqual(enemy.images, [second]);
    assert.equal(roster[0].top.overlay.currentImage, "", "team averages can display without individual badges");
    env.hud.root.RemoveClass("ShowEscapeMenu");
    env.hud.clock.advance(3000);
    assert.deepEqual(friendly.images, [first], "a stable roster does not reload its image");
    // A recycled hero slot must not pick up the preceding player's account.
    roster[0].top.nameLabel.text = "New player";
    env.hud.clock.advance(500);
    assert.equal(roster[0].top.account.text, "");
    assert.deepEqual(friendly.images, [first, ""]);
    assert.deepEqual(enemy.images, [second, ""]);
    roster[0].top.nameLabel.text = "Player0";
    env.hud.clock.advance(500);
    assert.equal(friendly.currentImage, first);
    env.config({ SHOW_RANK_TEAM_AVERAGE: 0, SHOW_RANK_TOPBAR: 1 });
    assert.equal(friendly.currentImage, "");
    assert.equal(enemy.currentImage, "");
    assert.equal(roster[0].top.overlay.currentImage, rankUrl("100"));
});

test("team average Customize renders local badges with the master off and releases its draft", () => {
    const env = fixture(), top = topPlayer(env, "Alice").top;
    row(env, "Alice");
    const layer = env.add(top, "QOLRankTeamAverages");
    const friendly = env.add(layer, "QOLRankAverageTeamFriendly", [], "Image");
    const enemy = env.add(layer, "QOLRankAverageTeamEnemy", [], "Image");
    env.hud.clock.advance(1000);
    assert.equal(env.Q.core.FeatureRegistry.isEnabled("ql_showrank"), false);
    let activations = 0;
    env.hud.sandbox.onEvent("Activated", () => activations++);
    env.hud.root.AddClass("ShowEscapeMenu");
    env.hud.root.AddClass("QOLCustomizeActive");
    const preview = env.Q.presentation.preview;
    const stamp = env.Q.core.persistence.getConfigChangeStamp(env.Q.getUIRoot());
    preview.write(env.hud.root, { SHOW_RANK_TEAM_AVERAGE: 1, TEAM_AVERAGE_RANK_X_OFFSET: 62,
        TEAM_AVERAGE_RANK_Y_OFFSET: 18, TEAM_AVERAGE_RANK_SCALE: 125 }, "team-test", stamp, "teamAverageRank");
    env.hud.clock.advance(500);
    assert.equal(preview.ack(env.hud.root), "team-test");
    assert.equal(layer.BHasClass("QOLRankAveragePreview"), true);
    assert.deepEqual(friendly.images, ["s2r://panorama/images/ranked/badges/rank0/badge_sm_psd.vtex"]);
    assert.deepEqual(enemy.images, friendly.images);
    assert.equal(layer.style.x, "62px"); assert.equal(layer.style.y, "-18px");
    assert.equal(layer.style.uiScale, "125%");
    assert.equal(activations, 0, "a local preview does not start account probes");
    assert.equal(env.hud.sandbox.global.State.lastConfig.SHOW_RANK_TEAM_AVERAGE, 0);
    preview.clear(env.hud.root, "team-test");
    env.hud.clock.advance(500);
    assert.equal(env.Q.core.FeatureRegistry.isEnabled("ql_showrank"), false);
    assert.equal(layer.BHasClass("QOLRankAveragePreview"), false);
    assert.equal(friendly.currentImage, ""); assert.equal(enemy.currentImage, "");
    assert.equal(layer.style.x, undefined); assert.equal(layer.style.y, undefined);
    assert.equal(layer.style.uiScale, undefined);
    assert.deepEqual(env.hud.clock.errors, []);
});

test("rank badges follow alive roster replacement and reused player identity", () => {
    const env = fixture(), list = row(env, "Alice", "Infernus"), top = topPlayer(env, "Alice", "Infernus");
    openRanks(env, new Map([[list.contents, "321"]])); env.hud.clock.advance(4000);
    top.player.SetParent(env.retired);
    const replacement = topPlayer(env, "Alice", "Infernus");
    env.hud.clock.advance(1000);
    assert.equal(top.overlay.currentImage, ""); assert.equal(top.account.text, "");
    assert.equal(replacement.overlay.currentImage, rankUrl("321"));
    replacement.nameLabel.text = "Bob"; replacement.heroLabel.text = "Haze";
    env.hud.clock.advance(500);
    assert.equal(replacement.account.text, ""); assert.equal(replacement.overlay.currentImage, "");
    replacement.overlay.SetParent(env.retired);
    const overlay = env.add(replacement.inner, "RankPredictionBadgeTopBarOverlay", [], "Image");
    replacement.nameLabel.text = "Alice"; replacement.heroLabel.text = "Infernus";
    env.hud.clock.advance(500);
    assert.equal(overlay.currentImage, rankUrl("321"));
});

test("rank reads owned topbar labels and badge slots without full player-subtree discovery", () => {
    const env = fixture(), list = row(env, "Alice", "Infernus"), top = topPlayer(env, "Alice", "Infernus");
    let broad = 0;
    const find = top.player.FindChildTraverse.bind(top.player), classes = top.player.FindChildrenWithClassTraverse.bind(top.player);
    top.player.FindChildTraverse = id => { if (id.startsWith("RankPredictionBadge")) broad++; return find(id); };
    top.player.FindChildrenWithClassTraverse = name => {
        if (["HeroNameHidden", "PlayerAccountHiddenTopBar", "AlwaysPlayerName"].includes(name)) broad++;
        return classes(name);
    };
    openRanks(env, new Map([[list.contents, "321"]])); env.hud.clock.advance(5000);
    assert.equal(top.overlay.currentImage, rankUrl("321"));
    assert.equal(broad, 0, "owned XML locations exclude native inventory and glyph descendants");
    top.heroLabel.SetParent(env.retired);
    const late = env.text(top.player, "", "Infernus", ["HeroNameHidden"]);
    env.hud.clock.advance(500);
    assert.equal(top.overlay.currentImage, rankUrl("321"));
    assert.equal(late.IsValid(), true); assert.equal(broad, 0);
    top.inner.SetParent(env.retired);
    const decoy = env.add(top.player, "RankPredictionBadgeTopBarOverlay", [], "Image");
    env.hud.clock.advance(500);
    assert.deepEqual(decoy.images, []);
    assert.equal(top.overlay.currentImage, "");
    assert.equal(broad, 0, "a missing owner must not widen badge discovery");
});

test("rank probe rejects late cards and aborts immediately when scoreboard identity changes", () => {
    const env = fixture(), list = row(env, "Alice", "Infernus");
    const cards = [];
    env.hud.sandbox.onEvent("Activated", () => cards.push(card(env, "")));
    env.hud.root.AddClass("ShowEscapeMenu"); env.config({ SHOW_RANK: 1 });
    env.hud.clock.advance(2000); // the empty match summary settles before the first probe
    env.hud.clock.advance(250); assert.equal(cards.length, 1);
    const old = cards[0];
    list.nameLabel.text = "Bob"; list.heroLabel.text = "Haze";
    env.hud.clock.advance(500);
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_probe_token", ""), "", "the stale probe is gone before the new name settles");
    env.hud.clock.advance(2000); assert.equal(cards.length, 2);
    old.binding.text = "111"; old.sandbox.global.$.ShowRankCardLoaded();
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_probe_account", ""), "");
    cards[1].binding.text = "222"; cards[1].sandbox.global.$.ShowRankCardLoaded();
    env.hud.clock.advance(250);
    assert.equal(list.account.text, "222");
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_rankp_alice", ""), "");
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_rankp_bob", ""), "222");
    env.hud.root.AddClass("InHideout"); env.hud.clock.advance(500);
    assert.equal(list.account.text, "");
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_rankp_bob", ""), "");
});

test("rank card bridge tolerates late canonical binding and fails closed while blank", () => {
    const env = fixture(), list = row(env, "Alice");
    let current;
    env.hud.sandbox.onEvent("Activated", () => {
        current = card(env, ""); current.display.text = "Friend ID: 999";
        current.sandbox.global.$.ShowRankCardLoaded();
    });
    env.hud.root.AddClass("ShowEscapeMenu"); env.config({ SHOW_RANK: 1 });
    env.hud.clock.advance(2000); env.hud.clock.advance(600);
    assert.equal(list.account.text, "");
    current.binding.text = "[U:1:345]"; env.hud.clock.advance(200);
    assert.equal(list.account.text, "345");
    assert.deepEqual(env.hud.clock.errors, []);
});

test("rank card publishes without onload or a document scan and native image failures retry", () => {
    const env = fixture(), list = row(env, "Alice"), top = topPlayer(env, "Alice");
    let fail = true;
    top.overlay.SetImage = value => { if (value && fail) { fail = false; throw Error("temporary asset failure"); } top.overlay.currentImage = value; };
    let activeCard, scans = 0;
    const doc = env.hud.doc.absRoot, search = doc.FindChildrenWithClassTraverse;
    doc.FindChildrenWithClassTraverse = function (cls) {
        if (cls === "HiddenAccountID") scans++;
        return search.call(this, cls);
    };
    env.hud.sandbox.onEvent("Activated", () => { activeCard = card(env, "", true, "Haze"); });
    list.heroLabel.text = "Infernus";
    env.hud.root.AddClass("ShowEscapeMenu"); env.config({ SHOW_RANK: 1, SHOW_RANK_TOPBAR: 1 });
    env.hud.clock.advance(2000); env.hud.clock.advance(450);
    activeCard.binding.text = "456"; env.hud.clock.advance(700);
    assert.equal(list.account.text, "", "a mismatched visible hero cannot publish under the active token");
    activeCard.hero.text = "Infernus"; env.hud.clock.advance(2000);
    assert.equal(list.account.text, "456"); assert.equal(top.overlay.currentImage, rankUrl("456"));
    assert.deepEqual(activeCard.badge.images, [], "automatically probed cards do not request rank images");
    assert.equal(scans, 0);
    env.config({ SHOW_RANK: 0 }); env.hud.clock.advance(50);
    env.config({ SHOW_RANK: 1 }); env.hud.clock.advance(2000); env.hud.clock.advance(4000);
    assert.equal(list.account.text, "-", "timed-out cards retain the existing failed-row sentinel");
});

function menuCard(env, manager, hero, shownName) {
    const menu = env.add(manager, "", [], "CitadelContextMenuPlayer");
    const current = card(env, "", false, hero, menu);
    const area = env.add(env.add(current.owner.GetParent(), "CardHeader"), "AccountArea");
    env.text(area, "UserName", shownName);
    return { menu, ...current };
}

test("probe cards hide their own menu and delete it after the result without dismissing", () => {
    const env = fixture(), list = row(env, "Alice", "Infernus");
    const manager = env.add(env.hud.root, "ContextMenuManager");
    const menus = [];
    let dismissals = 0;
    env.hud.sandbox.onEvent("DismissAllContextMenus", () => dismissals++);
    env.hud.sandbox.onEvent("Activated", () => menus.push(menuCard(env, manager, "Infernus", "Alice")));
    env.hud.root.AddClass("ShowEscapeMenu"); env.config({ SHOW_RANK: 1 });
    env.hud.clock.advance(2000); env.hud.clock.advance(250);
    assert.equal(menus.length, 1);
    const probe = menus[0];
    assert.equal(probe.menu.style.opacity, "0");
    assert.equal(probe.menu.hittest, false); assert.equal(probe.menu.hittestchildren, false);
    const before = dismissals;
    probe.binding.text = "321"; probe.sandbox.global.$.ShowRankCardLoaded();
    env.hud.clock.advance(500);
    assert.equal(list.account.text, "321");
    assert.equal(probe.menu.IsValid(), false, "the hidden probe menu deletes itself");
    assert.equal(dismissals, before, "a self-hidden probe card does not dismiss the user's menus");
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_probe_hidden", ""), "");
    assert.deepEqual(env.hud.clock.errors, []);
});

test("a card showing another player is shown again, except for bot rows", () => {
    const env = fixture(), user = row(env, "Alice", "Infernus");
    const manager = env.add(env.hud.root, "ContextMenuManager");
    const menus = [];
    env.hud.sandbox.onEvent("Activated", () => menus.push(menuCard(env, manager, "Haze", "Bob")));
    env.hud.root.AddClass("ShowEscapeMenu"); env.config({ SHOW_RANK: 1 });
    env.hud.clock.advance(2000); env.hud.clock.advance(450);
    assert.equal(menus[0].menu.style.opacity, "1", "the user's own card is not kept hidden");
    assert.equal(menus[0].menu.hittest, true);
    env.hud.clock.advance(4000);
    assert.equal(user.account.text, "-");
    assert.equal(menus[0].menu.IsValid(), true, "the user's menu is not deleted");

    const bot = row(env, "Vindicta", "Vindicta");
    env.hud.clock.advance(2000); // a new name restarts the match search
    env.hud.clock.advance(800);
    const botMenu = menus.at(-1);
    assert.notEqual(botMenu, menus[0]);
    assert.equal(botMenu.menu.style.opacity, "0", "a bot row's card stays hidden");
    env.hud.clock.advance(4000);
    assert.equal(bot.account.text, "-");
    assert.equal(botMenu.menu.IsValid(), false);
    assert.deepEqual(env.hud.clock.errors, []);
});

test("rank shutdown invalidates an in-flight probe and supports late scoreboard rows", () => {
    const env = fixture(); topPlayer(env, "Late");
    const cards = [];
    env.hud.sandbox.onEvent("Activated", () => cards.push(card(env, "")));
    env.hud.root.AddClass("ShowEscapeMenu"); env.config({ SHOW_RANK: 1, SHOW_RANK_TOPBAR: 1 });
    env.hud.clock.advance(600); assert.equal(cards.length, 0);
    const list = row(env, "Late"); env.hud.clock.advance(2000); env.hud.clock.advance(600); assert.equal(cards.length, 1);
    cards[0].sandbox.global.$.ShowRankCardLoaded();
    env.config({ SHOW_RANK: 0 }); cards[0].binding.text = "888";
    cards[0].sandbox.global.$.ShowRankCardLoaded(); env.hud.clock.advance(2200);
    assert.equal(list.account.text, "");
    assert.equal(env.hud.doc.absRoot.GetAttributeString("qol_sr_probe_account", ""), "");
    assert.equal(env.Q.core.Scheduler.getWorkSnapshot().some(owner => owner.id === "ql_showrank"), false);
    env.config({ SHOW_RANK: 1 }); env.hud.clock.advance(2000); env.hud.clock.advance(250);
    cards[0].sandbox.global.$.ShowRankCardLoaded(); assert.equal(list.account.text, "");
    cards.at(-1).binding.text = "777"; cards.at(-1).sandbox.global.$.ShowRankCardLoaded();
    env.hud.clock.advance(200); assert.equal(list.account.text, "777");
});

function profile(env, account, active = true) {
    const panel = env.add(env.hud.doc.absRoot, "", active ? ["DashboardPage", "active"] : ["DashboardPage"], "CitadelProfilePage");
    const binding = env.text(panel, "QOLProfileAccountID", account, ["HiddenAccountID"]);
    const tools = env.add(panel, "QOLFriendProfileTools");
    const image = env.add(tools, "QOLFriendRankImage", [], "Image");
    const button = env.add(tools, "QOLProfileStatlockerButton", [], "Button");
    return { panel, binding, tools, image, button };
}
function heroRow(env, owner) {
    const row = env.add(owner, "", ["heroRow"]); env.add(row, "HeroRowBackground");
    const core = env.add(row, "", ["coreRating"]);
    return { row, core };
}

test("Profile Statlocker follows native rows and resolves canonical account at click time", () => {
    const env = fixture(), page = profile(env, "100"), first = heroRow(env, page.panel);
    const decoy = heroRow(env, env.hud.root);
    env.config({ ENABLE_STATLOCKER: 1 });
    isolate(env, page.panel, ["ql_profile_statlocker.js"]);
    assert.equal(decoy.core.GetChildCount(), 0);
    let button = first.core.FindChildrenWithClassTraverse("QOLStatlockerButton")[0];
    button._fire("onactivate"); assert.equal(env.urls.at(-1), "https://statlocker.gg/profile/100");
    page.binding.text = ""; env.text(page.panel, "", "999", ["AccountID"]);
    button._fire("onactivate"); assert.equal(env.urls.length, 1);
    page.binding.text = "200"; button._fire("onactivate"); assert.equal(env.urls.at(-1), "https://statlocker.gg/profile/200");
    first.core.SetParent(env.retired);
    const second = heroRow(env, page.panel); env.hud.clock.advance(1300);
    assert.equal(button.IsValid(), false);
    button = second.core.FindChildrenWithClassTraverse("QOLStatlockerButton")[0]; assert.ok(button);
    const handler = button._events.get("onactivate");
    env.config({ ENABLE_STATLOCKER: 0 }); handler(); assert.equal(env.urls.length, 2);
    env.hud.clock.advance(500); assert.equal(button.IsValid(), false);
    assert.deepEqual(env.hud.clock.errors, []);
});

test("Profile Statlocker retries partial label creation with CSS-owned geometry", () => {
    const env = fixture(), page = profile(env, "123"), row = heroRow(env, page.panel);
    const sandbox = isolate(env, page.panel, ["ql_profile_statlocker.js"]);
    const $ = sandbox.global.$, create = $.CreatePanel;
    let failLabel = true;
    $.CreatePanel = (type, parent, id, props) => {
        if (type === "Label" && parent.BHasClass("QOLStatlockerButton") && failLabel) { failLabel = false; throw Error("temporary label failure"); }
        const panel = create(type, parent, id, props);
        if (type === "Button" && parent === row.core) panel.style = new Proxy(panel.style, { set(target, key, value) {
            if (key === "height") throw Error("button geometry belongs to CSS");
            target[key] = value; return true;
        } });
        return panel;
    };
    env.config({ ENABLE_STATLOCKER: 1 }); env.hud.clock.advance(2500);
    const button = row.core.FindChildrenWithClassTraverse("QOLStatlockerButton")[0];
    assert.equal(button.style.height, undefined);
    assert.equal(button.FindChildrenWithClassTraverse("QOLStatlockerLabel")[0].text, "STAT");
    button._fire("onactivate"); assert.equal(env.urls.at(-1), "https://statlocker.gg/profile/123");
});

test("profile page remains independent of HUD toggles and rejects stale account bindings", () => {
    const env = fixture(), page = profile(env, "123");
    const sandbox = isolate(env, page.panel, ["ql_profile_statlocker.js"]);
    assert.equal(sandbox.global.QOL, undefined);
    assert.equal(page.image.currentImage, rankUrl("123"));
    page.binding.text = "456"; page.button._fire("onactivate");
    assert.equal(env.urls.at(-1), "https://statlocker.gg/profile/456");
    page.binding.text = ""; env.text(page.panel, "", "999", ["HiddenAccountID"]);
    page.button._fire("onactivate"); assert.equal(env.urls.length, 1);
    env.hud.clock.advance(400); assert.equal(page.tools.BHasClass("QOLProfileToolsVisible"), false);
    assert.equal(page.image.currentImage, "");
    page.binding.SetParent(env.retired);
    const binding = env.text(page.panel, "QOLProfileAccountID", "789", ["HiddenAccountID"]);
    env.hud.clock.advance(500); assert.equal(page.image.currentImage, rankUrl("789"));
    page.tools.SetParent(env.retired);
    const tools = env.add(page.panel, "QOLFriendProfileTools"), image = env.add(tools, "QOLFriendRankImage", [], "Image");
    const button = env.add(tools, "QOLProfileStatlockerButton", [], "Button");
    env.hud.clock.advance(700);
    assert.equal(page.tools.BHasClass("QOLProfileToolsVisible"), false);
    assert.equal(image.currentImage, rankUrl(binding.text));
    page.button._fire("onactivate"); assert.equal(env.urls.length, 1);
    button._fire("onactivate"); assert.equal(env.urls.at(-1), "https://statlocker.gg/profile/789");
});

test("profile page retries image failures and releases tools when inactive or destroyed", () => {
    const env = fixture(), page = profile(env, "123");
    let fail = true;
    page.image.SetImage = value => { if (value && fail) { fail = false; throw Error("temporary image failure"); } page.image.currentImage = value; };
    const sandbox = isolate(env, page.panel, ["ql_profile_statlocker.js"]);
    env.hud.clock.advance(1100); assert.equal(page.image.currentImage, rankUrl("123"));
    page.panel.RemoveClass("active"); env.hud.clock.advance(400);
    assert.equal(page.tools.BHasClass("QOLProfileToolsVisible"), false);
    page.button._fire("onactivate"); assert.equal(env.urls.length, 0);
    page.panel.DeleteAsync(0); env.hud.clock.advance(1200);
    assert.ok(sandbox.messages.some(message => message.includes("temporary image failure")));
    assert.deepEqual(env.hud.clock.errors, []);
});

test("known profile bindings fail closed when temporarily missing instead of taking another account", () => {
    const env = fixture(), page = profile(env, "123"), row = heroRow(env, page.panel);
    isolate(env, page.panel, ["ql_profile_statlocker.js"]);
    env.config({ ENABLE_STATLOCKER: 1 });
    env.hud.clock.advance(400);
    const button = row.core.FindChildrenWithClassTraverse("QOLStatlockerButton")[0];
    page.binding.SetParent(env.retired);
    env.text(page.panel, "", "999", ["AccountID", "HiddenAccountID"]);
    page.button._fire("onactivate"); button._fire("onactivate");
    assert.equal(env.urls.length, 0);
    env.hud.clock.advance(400); assert.equal(page.tools.BHasClass("QOLProfileToolsVisible"), false);
    assert.equal(page.image.currentImage, "");
});

test("profile card reuses current account, replaces alive bindings and has bounded idle work", () => {
    const env = fixture(), current = card(env, "123", true);
    assert.equal(current.display.text, "Friend ID: 123");
    env.hud.clock.advance(300); // the card asks for a remote image only for an account it has kept this long
    current.binding.text = "456"; current.link._fire("onactivate");
    assert.equal(env.urls.at(-1), "https://statlocker.gg/profile/456");
    env.hud.clock.advance(300);
    current.binding.text = ""; current.link._fire("onactivate"); assert.equal(env.urls.length, 1);
    assert.equal(current.display.text, "Friend ID:");
    current.link.SetParent(env.retired); current.binding.SetParent(env.retired);
    env.text(current.owner, "QOLProfileCardAccountID", "789", ["HiddenAccountID"]);
    const link = env.add(current.owner, "QOLStatlockerProfileCardLink", [], "Button");
    const display = env.text(link, "QOLStatlockerProfileCardLabel", "Friend ID:", ["AccountID"]);
    current.sandbox.global.$.ShowRankCardLoaded();
    assert.equal(display.text, "Friend ID: 789");
    env.hud.clock.advance(300);
    assert.deepEqual(current.badge.images, [rankUrl("123"), "", rankUrl("456"), "", rankUrl("789")]);
    current.link._fire("onactivate"); assert.equal(env.urls.length, 1);
    link._fire("onactivate"); assert.equal(env.urls.at(-1), "https://statlocker.gg/profile/789");
    const empty = card(env, "", true), dollar = empty.sandbox.global.$;
    let scheduled = 0;
    const schedule = dollar.Schedule; dollar.Schedule = (seconds, callback) => { scheduled++; return schedule(seconds, callback); };
    env.hud.clock.advance(12000); const settledCount = scheduled;
    env.hud.clock.advance(12000); assert.equal(scheduled, settledCount);
    empty.binding.text = "555"; empty.link._fire("onmouseover"); assert.equal(empty.display.text, "Friend ID: 555");
});
