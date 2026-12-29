"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

function mountTopBar($, root, playerCount = 6) {
    const core = $.CreatePanel("Panel", root, "");
    core.AddClass("HudCore");
    const topBar = $.CreatePanel("CitadelHudTopBar", core, "TopBar");
    const averages = $.CreatePanel("Panel", topBar, "QOLRankTeamAverages");
    $.CreatePanel("Image", averages, "QOLRankAverageTeamFriendly");
    $.CreatePanel("Image", averages, "QOLRankAverageTeamEnemy");
    const avgFriendlyGame = $.CreatePanel("Panel", averages, "QOLRankAverageTeamFriendlyGame");
    const avgFriendlyMini = $.CreatePanel("CitadelRankedBadgeMini", avgFriendlyGame, "");
    $.CreatePanel("Label", avgFriendlyMini, "").AddClass("Subrank");
    const avgEnemyGame = $.CreatePanel("Panel", averages, "QOLRankAverageTeamEnemyGame");
    const avgEnemyMini = $.CreatePanel("CitadelRankedBadgeMini", avgEnemyGame, "");
    $.CreatePanel("Label", avgEnemyMini, "").AddClass("Subrank");

    const teamsCtn = $.CreatePanel("Panel", topBar, "TeamsContainer");
    const createdPlayers = [];
    for (const [teamIdx, teamId] of ["TeamFriendly", "TeamEnemy"].entries()) {
        const team = $.CreatePanel("Panel", teamsCtn, teamId);
        const contents = $.CreatePanel("Panel", team, "PlayerContents");
        const container = $.CreatePanel("Panel", contents, "PlayersContainer");
        for (let i = 0; i < playerCount; i++) {
            const seatNum = teamIdx * 6 + i + 1;
            const slot = $.CreatePanel("CitadelHudTopBarPlayer", container, "");
            const details = $.CreatePanel("Panel", slot, "PlayerDetailsContainer");
            const hero = $.CreatePanel("Panel", details, "HeroContents");
            const inner = $.CreatePanel("Panel", hero, "");
            inner.AddClass("HeroInnerContent");
            const nw = $.CreatePanel("Panel", slot, "PlayerNameNWContainer");
            const info = $.CreatePanel("Panel", nw, "");
            info.AddClass("PlayerInfoContainer");
            const nameLbl = $.CreatePanel("Label", info, "");
            nameLbl.AddClass("PlayerName");
            nameLbl.text = `Player${seatNum}`;
            createdPlayers.push({ slot, inner, seatNum, name: `Player${seatNum}`, account: String(100000 + seatNum) });
        }
    }
    return { topBar, averages, avgFriendlyGame, avgEnemyGame, createdPlayers };
}

function populateSummary($, summary, players) {
    const t1 = $.CreatePanel("Panel", summary, "Team1Players");
    const t2 = $.CreatePanel("Panel", summary, "Team2Players");
    for (const p of players) {
        const host = p.seatNum <= 6 ? t1 : t2;
        const entry = $.CreatePanel("Panel", host, "");
        const user = $.CreatePanel("Panel", entry, "UserName");
        user.accountid = p.account;
        const lbl = $.CreatePanel("Label", user, "");
        lbl.text = p.name;
        const badge = $.CreatePanel("Panel", entry, "RankedBadge");
        badge.rank = p.seatNum <= 6 ? 8 : 10;
        badge.subRank = 3;
    }
}

test("showrank dynamically creates native CitadelRankedBadgeMini on TopBar, paints averages, and avoids redundant doc writes", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { topBar, avgFriendlyGame, avgEnemyGame, createdPlayers } = mountTopBar($, root, 6);

    const origCreate = $.CreatePanel;
    $.CreatePanel = (type, parent, id, props) => {
        const panel = origCreate(type, parent, id, props);
        if (type === "CitadelRankedBadgeMini" && panel) {
            const sub = origCreate("Label", panel, "");
            sub.AddClass("Subrank");
        }
        if (type === "CitadelHudRankedPlayerSummary" && panel) {
            origCreate("Panel", panel, "HeroScenePanelBacker");
            populateSummary($, panel, createdPlayers);
        }
        return panel;
    };

    QOL.core.ConfigStore.loadFromFlat({ SHOW_RANK: 1, SHOW_RANK_TOPBAR: 1, SHOW_RANK_TEAM_AVERAGE: 1 });
    QOL.core.FeatureRegistry.enable("ql_showrank");

    // First look after FIRST_WAIT_MS populates native ranks; next pass sees all 12 resolved and drops summary.
    clock.advance(600);
    const firstGameBox = createdPlayers[0].inner.FindChild("RankPredictionBadgeTopBarGame");
    assert.ok(firstGameBox, "native game rank box should be created dynamically on native TopBar");
    assert.equal(firstGameBox.BHasClass("ShowRankVisible"), true);
    const mini = firstGameBox.GetChild(0);
    assert.equal(mini.paneltype, "CitadelRankedBadgeMini");
    assert.equal(mini.rank, 8);
    assert.equal(mini.subRank, 3);
    assert.equal(avgFriendlyGame.BHasClass("ShowRankVisible"), true);
    assert.equal(avgEnemyGame.BHasClass("ShowRankVisible"), true);
    assert.equal(avgFriendlyGame.GetChild(0).rank, 8);
    assert.equal(avgEnemyGame.GetChild(0).rank, 10);
    clock.advance(1200);
    assert.equal(Boolean(topBar.FindChild("QOLShowRankMatchSummary")), false, "summary should be dropped once all players resolve");

    // Subsequent ticks must not rewrite qol_sr_game_rank_* document attributes when unchanged.
    const doc = QOL.core.panel.findRoot(root);
    let docWrites = 0;
    const origSetAttr = doc.SetAttributeString.bind(doc);
    doc.SetAttributeString = (k, v) => {
        if (k.startsWith("qol_sr_game_rank")) docWrites++;
        return origSetAttr(k, v);
    };
    clock.advance(5000);
    assert.equal(docWrites, 0);

    QOL.core.FeatureRegistry.disable("ql_showrank");
    assert.deepEqual(clock.errors, []);
});

test("match_ranks caps CitadelHudRankedPlayerSummary rebuilds on permanent placeholder names", () => {
    const { sandbox, root, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    let summaryCreates = 0;
    const origCreate = $.CreatePanel;
    $.CreatePanel = (type, parent, id, props) => {
        const panel = origCreate(type, parent, id, props);
        if (type === "CitadelHudRankedPlayerSummary" && panel) {
            summaryCreates++;
            const t1 = origCreate("Panel", panel, "Team1Players");
            const entry = origCreate("Panel", t1, "");
            const user = origCreate("Panel", entry, "UserName");
            user.accountid = "123456";
            const lbl = origCreate("Label", user, "");
            lbl.text = "...";
        }
        return panel;
    };

    const matcher = QOL.features.showRank.createMatchRanks();
    for (let i = 0; i < 40; i++) {
        matcher.refresh(root, ["BotHero"]);
        clock.advance(5000);
    }
    assert.ok(summaryCreates <= 7, `expected capped rebuilds (got ${summaryCreates})`);
    assert.equal(matcher.settled(), true);
    matcher.reset();
});
