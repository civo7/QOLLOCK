"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { hudCore } = require("./native_hud_fixture");
const { createHud, Sandbox } = require("../scripts/simulator");

const source = file => path.resolve(__dirname, "../panorama/scripts", file);
const API_HOST = "api.deadlock-api.com";
const rankUrl = account => "https://api.deadlock-api.com/v1/players/" + account + "/rank/image?format=webp";
const averageUrl = accounts => "https://api.deadlock-api.com/v1/players/rank/image?account_ids=" + accounts.join(",") + "&format=webp";
const SUMMARY = "CitadelHudRankedPlayerSummary";

// Seats 0-5 are TeamFriendly (team 1), seats 6-11 TeamEnemy (team 2). Averages are
// the rounded mean of rank * 6 + subRank - 1: team 1 is 142 / 6 -> 24, team 2 is 349 / 6 -> 58.
const FRIENDLY_AVERAGE = [4, 1], ENEMY_AVERAGE = [9, 5];
function roster() {
    const ranks = [[1, 1], [2, 3], [3, 5], [4, 2], [5, 6], [6, 5], [7, 1], [8, 2], [9, 3], [10, 4], [11, 5], [11, 4]];
    return ranks.map((rank, i) => ({ account: String(i < 6 ? 101 + i : 195 + i), name: "Player" + i, hero: "Hero" + i, rank, loaded: true }));
}

const shown = panel => panel.BHasClass("ShowRankVisible");

function fixture() {
    const hud = createHud({ inHideout: false });
    hud.assertLoaded(); hud.sandbox.eval("Math.random = () => 0;");
    const { $, QOL: Q } = hud.sandbox.global;
    const env = { hud, $, Q, people: roster(), requests: [], activated: [], summaries: [], fills: [], afterFill: null };
    const createPanel = $.CreatePanel;
    $.CreatePanel = (type, parent, id, props) => {
        const panel = createPanel(type, parent, id, props);
        if (type === "Image") panel.SetImage = url => {
            panel.currentImage = url;
            if (String(url).includes(API_HOST)) env.requests.push({ panel, url });
        };
        if (type === SUMMARY) fillSummary(env, panel);
        return panel;
    };
    env.add = (parent, id, classes = [], type = "Panel") => {
        const panel = $.CreatePanel(type, parent, id);
        for (const name of classes) panel.AddClass(name);
        return panel;
    };
    env.text = (parent, id, value, classes = []) => {
        const panel = env.add(parent, id, classes, "Label");
        panel.text = value;
        return panel;
    };
    env.config = patch => Q.core.ConfigAdapter.loadFromFlat(patch);
    buildScreen(env);
    hud.sandbox.onEvent("Activated", target => {
        env.activated.push(target);
        const seat = env.rows.findIndex(row => row.contents === target);
        if (seat >= 0) openCard(env, env.people[seat].account);
    });
    return env;
}

function rankBadge(env, parent, id, classes = []) {
    const badge = env.add(parent, id, classes, "CitadelRankedBadgeMini");
    env.add(badge, "", ["Subrank"], "Label");
    return badge;
}
function gameBox(env, parent, id) {
    const box = env.add(parent, id);
    return { box, badge: rankBadge(env, box, "", ["QOLGameRankBadge"]) };
}

// Native tree as captured: the layout exists at once, the players arrive 0.1 s later.
function fillSummary(env, panel) {
    env.summaries.push(panel);
    env.add(panel, "HeroScenePanelBacker", [], "CitadelScenePanel");
    const main = env.add(panel, "", ["MainContents"]);
    const lists = [1, 2].map(team => env.add(env.add(main, "", ["Team" + team, "Team"]), "Team" + team + "Players", ["TeamPlayers"]));
    env.hud.clock.schedule(0.1, () => {
        if (!panel.IsValid()) return;
        const names = [];
        lists.forEach((list, team) => {
            // Reversed against the seats on screen: nothing may be matched by order.
            for (const person of env.people.slice(team * 6, team * 6 + 6).reverse()) {
                const entry = env.add(list, "", ["Player"]);
                const user = env.add(entry, "UserName", [], "CitadelUserName");
                user.accountid = Number(person.account);
                names.push(env.text(user, "", person.loaded ? person.name : "...").text);
                const badge = rankBadge(env, entry, "RankedBadge");
                badge.rank = person.rank?.[0] ?? 0;
                badge.subRank = person.rank?.[1] ?? 0;
            }
        });
        env.fills.push(names);
        env.afterFill?.();
    });
}

function buildScreen(env) {
    const topBar = env.add(hudCore(env.$, env.hud.root), "TopBar");
    const teamsContainer = env.add(topBar, "TeamsContainer");
    env.teams = ["TeamFriendly", "TeamEnemy"].map(id => env.add(teamsContainer, id));
    const containers = env.teams.map(team => env.add(env.add(team, "PlayerContents"), "PlayersContainer"));
    const escape = env.add(env.hud.root, "EscapeMenu");
    const contentsOwner = env.add(env.add(escape, "RightSide"), "", ["FriendsOrPlayersContents"]);
    const list = env.add(env.add(contentsOwner, "PlayersTabContents"), "PlayersList");

    env.tops = env.people.map((person, i) => {
        const player = env.add(containers[i < 6 ? 0 : 1], "Player");
        const main = env.add(player, "PlayerNameNWContainer");
        const info = env.add(main, "", ["PlayerInfoContainer"]);
        const nameLabel = env.text(info, "", person.name, ["PlayerName"]);
        const heroLabel = env.text(player, "", person.hero, ["HeroNameHidden"]);
        const account = env.text(main, "", "", ["PlayerAccountHiddenTopBar"]);
        const details = env.add(player, "PlayerDetailsContainer");
        const inner = env.add(env.add(details, "HeroContents"), "", ["HeroInnerContent"]);
        const base = env.add(inner, "RankPredictionBadgeTopBar", [], "Image");
        const overlay = env.add(inner, "RankPredictionBadgeTopBarOverlay", [], "Image");
        const game = gameBox(env, inner, "RankPredictionBadgeTopBarGame");
        return { nameLabel, heroLabel, account, base, overlay, game };
    });
    env.rows = env.people.map(person => {
        const entry = env.add(list, "", [], "CitadelPlayersListEntry");
        const contents = env.add(entry, "MainContents");
        const details = env.add(contents, "", ["Details"]);
        const nameLabel = env.text(details, "", person.name, ["PlayerName"]);
        const heroLabel = env.text(details, "", person.hero, ["PlayerHeroHidden"]);
        const account = env.text(details, "", "", ["PlayerAccountHidden"]);
        const base = env.add(contents, "RankPredictionBadge", [], "Image");
        const overlay = env.add(contents, "RankPredictionBadgeOverlay", [], "Image");
        const game = gameBox(env, contents, "RankPredictionBadgeGame");
        return { contents, nameLabel, heroLabel, account, base, overlay, game };
    });

    const layer = env.add(topBar, "QOLRankTeamAverages");
    const sides = ["TeamFriendly", "TeamEnemy"].map(side => ({ image: env.add(layer, "QOLRankAverage" + side, [], "Image") }));
    ["TeamFriendly", "TeamEnemy"].forEach((side, i) => { sides[i].game = gameBox(env, layer, "QOLRankAverage" + side + "Game"); });
    [env.leftAverage, env.rightAverage] = sides;
}

function openCard(env, account) {
    const panel = env.add(env.hud.doc.absRoot, "", [], "CitadelProfileCard");
    const mini = env.add(panel, "MiniProfileContainer");
    const foreground = env.add(env.add(mini, "ContentsMain"), "ContentsMainForeground");
    const owner = env.add(foreground, "AccountID");
    env.text(env.add(foreground, "HeroInfo"), "", "", ["HeroName"]);
    env.text(owner, "QOLProfileCardAccountID", account, ["HiddenAccountID"]);
    const sandbox = new Sandbox({ clock: env.hud.clock, doc: env.hud.doc, name: "profile" });
    sandbox.global.$.GetContextPanel = () => panel;
    sandbox.load(source("ql_utils.js"));
    sandbox.load(source("features/ql_feat_showrank_card.js"));
    assert.deepEqual(sandbox.loadErrors, []);
    sandbox.global.$.ShowRankCardLoaded();
}

const enable = env => env.config({ SHOW_RANK: 1, SHOW_RANK_TOPBAR: 1, SHOW_RANK_TEAM_AVERAGE: 1 });
const advance = (env, ms) => env.hud.clock.advance(ms);
const openScoreboard = env => env.hud.root.AddClass("ShowEscapeMenu");
const published = (env, key) => env.hud.doc.absRoot.GetAttributeString(key, "");
const publishedAccounts = env => published(env, "qol_sr_game_ranks").split("|").filter(Boolean).sort();
const liveSummaries = env => env.summaries.filter(panel => panel.IsValid()).length;

function assertGame(game, rank, message) {
    assert.equal(shown(game.box), true, message + ": Game box shown");
    assert.deepEqual([game.badge.rank, game.badge.subRank], rank, message + ": rank");
}
function assertSeat(seat, person, message) {
    assertGame(seat.game, person.rank, message);
    assert.equal(shown(seat.base), false, message + ": base image hidden");
    assert.equal(shown(seat.overlay), false, message + ": overlay image hidden");
}
// Returns how many seats were checked so that no caller can pass on an empty fixture.
function assertSeats(env, seats, skip = []) {
    let checked = 0;
    seats.forEach((seat, i) => {
        if (skip.includes(i)) return;
        assertSeat(seat, env.people[i], "seat " + i);
        assert.equal(seat.account.text, env.people[i].account, "seat " + i + ": account label");
        checked++;
    });
    return checked;
}
function assertAverages(env, left, right) {
    for (const [side, rank, label] of [[env.leftAverage, left, "left average"], [env.rightAverage, right, "right average"]]) {
        assertGame(side.game, rank, label);
        assert.equal(shown(side.image), false, label + ": remote image hidden");
    }
}
const gameBoxes = env => [...env.tops, ...env.rows, env.leftAverage, env.rightAverage].map(owner => owner.game.box);
function assertPublished(env, people) {
    assert.deepEqual(publishedAccounts(env), people.map(person => person.account).sort());
    let checked = 0;
    for (const person of people) {
        assert.equal(published(env, "qol_sr_game_rank_" + person.account), person.rank.join("."), "published " + person.account);
        checked++;
    }
    assert.equal(checked, 12);
}
function assertHealthy(env) {
    assert.deepEqual(env.hud.clock.errors, []);
    assert.deepEqual(env.hud.doc.eventErrors, []);
}
function reseat(env, i, person) {
    env.people[i] = person;
    for (const seat of [env.tops[i], env.rows[i]]) {
        seat.nameLabel.text = person.name;
        seat.heroLabel.text = person.hero;
    }
}

test("a full ranked match shows native ranks and averages without the scoreboard or remote images", () => {
    const env = fixture();
    enable(env);
    advance(env, 1500);
    assert.equal(assertSeats(env, env.tops), 12);
    assertAverages(env, FRIENDLY_AVERAGE, ENEMY_AVERAGE);
    assert.equal(env.activated.length, 0);
    advance(env, 60000);
    assert.equal(assertSeats(env, env.tops), 12);
    assertAverages(env, FRIENDLY_AVERAGE, ENEMY_AVERAGE);
    assert.equal(env.activated.length, 0);
    assert.deepEqual(env.requests.map(request => request.url), []);
    assert.ok(env.summaries.length >= 1, "the ranks came from a native summary");
    assert.equal(liveSummaries(env), 0);
    assertHealthy(env);
});

test("the scoreboard shows every known rank without opening a profile card", () => {
    const env = fixture();
    enable(env);
    advance(env, 1500);
    openScoreboard(env);
    advance(env, 1000);
    assert.equal(assertSeats(env, env.rows), 12);
    advance(env, 10000);
    assert.equal(assertSeats(env, env.rows), 12);
    assert.equal(env.activated.length, 0);
    assert.deepEqual(env.requests.map(request => request.url), []);
    assertHealthy(env);
});

test("team averages follow the side each team is drawn on", () => {
    const env = fixture();
    enable(env);
    advance(env, 1500);
    assertAverages(env, FRIENDLY_AVERAGE, ENEMY_AVERAGE);
    const [friendly, enemy] = env.teams;
    friendly.AddClass("enemy"); enemy.AddClass("friend");
    advance(env, 1000);
    assertAverages(env, ENEMY_AVERAGE, FRIENDLY_AVERAGE);
    assert.equal(assertSeats(env, env.tops), 12, "players keep their own ranks");
    friendly.RemoveClass("enemy"); enemy.RemoveClass("friend");
    advance(env, 1000);
    assertAverages(env, FRIENDLY_AVERAGE, ENEMY_AVERAGE);
    assert.deepEqual(env.requests.map(request => request.url), []);
    assertHealthy(env);
});

test("a player without a game rank is the only remote image, and only his team uses the remote average", () => {
    const env = fixture(), unranked = 8;
    env.people[unranked].rank = null;
    enable(env);
    advance(env, 1500);
    advance(env, 60000);
    const top = env.tops[unranked];
    const enemyAccounts = env.people.slice(6).map(person => person.account);
    assert.equal(enemyAccounts.length, 6);
    assert.equal(env.requests.length, 2, env.requests.map(request => request.url).join("\n"));
    const [own, average] = [top.overlay, env.rightAverage.image].map(panel => env.requests.filter(request => request.panel === panel));
    assert.deepEqual(own.map(request => request.url), [rankUrl(env.people[unranked].account)]);
    assert.deepEqual(average.map(request => request.url), [averageUrl(enemyAccounts)]);
    assert.equal(shown(top.overlay), true);
    assert.equal(shown(top.game.box), false);
    assert.equal(assertSeats(env, env.tops, [unranked]), 11);
    assertGame(env.leftAverage.game, FRIENDLY_AVERAGE, "left average");
    assert.equal(shown(env.leftAverage.image), false);
    assert.equal(shown(env.rightAverage.image), true);
    assert.equal(shown(env.rightAverage.game.box), false);
    assert.equal(env.activated.length, 0);
    assertHealthy(env);
});

test("players sharing a name are identified only by their own profile cards", () => {
    const env = fixture(), twins = [2, 9];
    for (const i of twins) reseat(env, i, { ...env.people[i], name: "Twin" });
    enable(env);
    advance(env, 5000);
    assert.equal(assertSeats(env, env.tops, twins), 10);
    let unknown = 0;
    for (const i of twins) {
        assert.equal(shown(env.tops[i].game.box), false, "seat " + i + " has no rank from a shared name");
        assert.equal(env.tops[i].account.text, "");
        unknown++;
    }
    assert.equal(unknown, 2);
    assert.equal(env.activated.length, 0);
    openScoreboard(env);
    advance(env, 10000);
    assert.equal(env.activated.length, 2);
    assert.deepEqual(env.activated.map(target => env.rows.findIndex(row => row.contents === target)).sort((a, b) => a - b), twins);
    assert.equal(assertSeats(env, env.rows), 12);
    assert.equal(assertSeats(env, env.tops), 12);
    assert.deepEqual(env.requests.map(request => request.url), []);
    assertHealthy(env);
});

test("a name Steam loads late is picked up by a new summary, not by a profile card", () => {
    const env = fixture(), late = env.people[4];
    late.loaded = false;
    env.afterFill = () => { late.loaded = true; };
    openScoreboard(env);
    enable(env);
    advance(env, 10000);
    assert.ok(env.fills.length >= 2, "a later summary was read");
    assert.equal(env.fills[0].length, 12);
    assert.equal(env.fills[0].filter(name => name === "...").length, 1);
    assert.equal(env.fills[0].includes(late.name), false);
    assert.equal(assertSeats(env, env.tops), 12);
    assert.equal(assertSeats(env, env.rows), 12);
    assert.equal(env.activated.length, 0);
    assert.deepEqual(env.requests.map(request => request.url), []);
    assert.equal(liveSummaries(env), 0);
    assertHealthy(env);
});

test("a reused seat never shows the previous player's rank", () => {
    const env = fixture(), seat = 1;
    openScoreboard(env);
    enable(env);
    advance(env, 3000);
    assert.equal(assertSeats(env, env.tops), 12);
    assert.equal(assertSeats(env, env.rows), 12);
    const previous = env.people[seat];
    const newcomer = { account: "301", name: "Newcomer", hero: "NewHero", rank: [8, 6], loaded: true };
    // Team 1 with the newcomer: 181 / 6 -> 30.
    const newAverage = [5, 1];
    reseat(env, seat, newcomer);
    advance(env, 500);
    let samples = 0;
    for (; samples < 40; samples++) {
        for (const view of [env.tops[seat], env.rows[seat]]) {
            if (shown(view.game.box)) assertGame(view.game, newcomer.rank, "sample " + samples);
            assert.notEqual(view.account.text, previous.account, "sample " + samples);
            assert.equal(shown(view.overlay) && view.overlay.currentImage === rankUrl(previous.account), false);
        }
        const average = env.leftAverage.game;
        if (shown(average.box)) assert.deepEqual([average.badge.rank, average.badge.subRank], newAverage, "sample " + samples);
        advance(env, 100);
    }
    assert.equal(samples, 40);
    assert.equal(assertSeats(env, env.tops), 12);
    assert.equal(assertSeats(env, env.rows), 12);
    assertAverages(env, newAverage, ENEMY_AVERAGE);
    assert.equal(env.activated.length, 0);
    assertHealthy(env);
});

test("the hideout and a new match keep no rank, account or publication of the old one", () => {
    const env = fixture();
    openScoreboard(env);
    enable(env);
    advance(env, 3000);
    const old = [...env.people];
    assert.equal(assertSeats(env, env.tops), 12);
    assert.equal(assertSeats(env, env.rows), 12);
    assertAverages(env, FRIENDLY_AVERAGE, ENEMY_AVERAGE);
    assertPublished(env, old);

    const oldAccounts = old.map(person => person.account);
    const assertNoOldPublication = () => {
        let checked = 0;
        for (const account of oldAccounts) {
            assert.equal(published(env, "qol_sr_game_rank_" + account), "", "stale publication " + account);
            assert.equal(publishedAccounts(env).includes(account), false, "stale list entry " + account);
            checked++;
        }
        assert.equal(checked, 12);
    };
    env.hud.root.RemoveClass("ShowEscapeMenu");
    env.hud.root.AddClass("connectedToHideout");
    advance(env, 1000);
    assertNoOldPublication();
    assert.deepEqual(publishedAccounts(env), []);
    const labels = [...env.tops, ...env.rows].map(seat => seat.account.text);
    assert.equal(labels.length, 24);
    assert.deepEqual(labels.filter(Boolean), []);
    assert.equal(gameBoxes(env).length, 26);
    assert.equal(gameBoxes(env).filter(shown).length, 0);

    const ranks = [[8, 4], [9, 1], [10, 2], [11, 3], [1, 5], [2, 6], [3, 2], [4, 4], [5, 1], [6, 6], [7, 3], [1, 2]];
    ranks.forEach((rank, i) => reseat(env, i, { account: String(401 + i), name: "Rival" + i, hero: "RivalHero" + i, rank, loaded: true }));
    // Same name as an old player, other account: a remembered summary would answer with the old one.
    reseat(env, 0, { ...env.people[0], name: old[0].name });
    env.hud.root.RemoveClass("connectedToHideout");
    let samples = 0;
    for (; samples < 30; samples++) {
        advance(env, 100);
        env.tops.forEach((seat, i) => {
            if (seat.account.text) assert.equal(seat.account.text, env.people[i].account, "sample " + samples);
            if (shown(seat.game.box)) assertGame(seat.game, env.people[i].rank, "sample " + samples + " seat " + i);
        });
        assertNoOldPublication();
    }
    assert.equal(samples, 30);
    assert.equal(assertSeats(env, env.tops), 12);
    openScoreboard(env);
    advance(env, 3000);
    assert.equal(assertSeats(env, env.rows), 12);
    assertPublished(env, env.people);
    assertNoOldPublication();
    assert.equal(env.activated.length, 0);
    assertHealthy(env);
});

test("turning ShowRank off removes the Game boxes, publications and summary", () => {
    const env = fixture();
    openScoreboard(env);
    enable(env);
    advance(env, 3000);
    const people = [...env.people, { account: "301" }];
    const assertOff = () => {
        assert.equal(liveSummaries(env), 0);
        assert.equal(gameBoxes(env).length, 26);
        assert.equal(gameBoxes(env).filter(shown).length, 0);
        assert.equal(published(env, "qol_sr_game_ranks"), "");
        let checked = 0;
        for (const person of people) {
            assert.equal(published(env, "qol_sr_game_rank_" + person.account), "", "publication " + person.account);
            checked++;
        }
        assert.equal(checked, 13);
    };
    // Off while every box, both averages included, is on screen.
    assertPublished(env, env.people);
    assert.equal(gameBoxes(env).filter(shown).length, 26);
    env.config({ SHOW_RANK: 0 });
    advance(env, 1000);
    assertOff();

    // Off while a summary is alive: a name Steam never loads keeps the search going.
    reseat(env, 1, { account: "301", name: "Newcomer", hero: "NewHero", rank: [8, 6], loaded: false });
    env.config({ SHOW_RANK: 1 });
    advance(env, 1500);
    assert.equal(publishedAccounts(env).length, 11);
    assert.equal(liveSummaries(env), 1);
    env.config({ SHOW_RANK: 0 });
    advance(env, 1000);
    const created = env.summaries.length;
    assertOff();
    advance(env, 60000);
    assertOff();
    assert.equal(env.summaries.length, created, "no summary is created while off");
    assertHealthy(env);
});
