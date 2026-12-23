"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");

const SUMMARY_TYPE = "CitadelHudRankedPlayerSummary";
const SUMMARY_ID = "QOLShowRankMatchSummary";
const player = (name, account, rank = 0, subRank = 0) => ({ name, account, rank, subRank });
// Ranks come from the sandbox realm, so strict deep equality needs a host copy.
const plain = value => value && { ...value };

// `teams(n)` is the [team 1, team 2] roster Deadlock puts in the n-th summary; null leaves it empty.
function fixture(teams = () => null) {
    const hud = createHud({ inHideout: false });
    hud.assertLoaded();
    const { $, QOL: Q, QOL_UTILS: U } = hud.sandbox.global;
    const create = $.CreatePanel;
    const add = (parent, id, type = "Panel") => create(type, parent, id);
    const topBar = add(hud.root, "TopBar");
    const summaries = [], looks = [];
    const fill = (summary, roster) => {
        if (!summary.IsValid() || !roster) return;
        roster.forEach((team, index) => {
            const list = add(summary, `Team${index + 1}Players`);
            for (const entry of team) {
                const row = add(list, "");
                const user = add(row, "UserName", "CitadelUserName");
                user.accountid = entry.account;
                add(user, "", "Label").text = entry.name;
                const badge = add(row, "RankedBadge", "CitadelRankedBadgeMini");
                badge.rank = entry.rank;
                badge.subRank = entry.subRank;
            }
        });
    };
    $.CreatePanel = (type, parent, id, properties) => {
        const panel = create(type, parent, id, properties);
        if (type !== SUMMARY_TYPE) return panel;
        const generation = summaries.push(panel) - 1;
        add(panel, "HeroScenePanelBacker");
        const find = panel.FindChildTraverse;
        panel.FindChildTraverse = childId => {
            if (childId === "Team1Players") looks.push(hud.clock.now());
            return find.call(panel, childId);
        };
        $.Schedule(0.1, () => fill(panel, teams(generation)));
        return panel;
    };
    const match = Q.features.showRank.createMatchRanks();
    const live = () => topBar.Children().filter(panel => panel.id === SUMMARY_ID);
    const advance = ms => hud.clock.advance(ms);
    // The consumer's poll: refresh, then let `step` ms pass.
    const poll = (names, ms, step = 500) => {
        for (let elapsed = 0; elapsed < ms; elapsed += step) {
            match.refresh(topBar, names);
            advance(step);
        }
    };
    // Create the summary, let Deadlock fill it, then take the first look.
    const look = names => { poll(names, 500); match.refresh(topBar, names); };
    return { hud, $, U, add, topBar, match, summaries, looks, live, advance, poll, look };
}

test("a look reads accounts and ranks from the hidden summary only", () => {
    const env = fixture(() => [[player(" Alice ", 111, 3, 2)], [player("Bob", "[U:1:222]", 11, 6), player("Cara", 333)]]);
    const { match, topBar, add } = env;
    const decoy = add(add(add(topBar, "Team1Players"), ""), "UserName", "CitadelUserName");
    decoy.accountid = 999;
    add(decoy, "", "Label").text = "Alice";
    const names = ["Alice", "Bob", "Cara"];

    match.refresh(topBar, names);
    const [summary] = env.live();
    assert.equal(summary.type, SUMMARY_TYPE);
    assert.equal(summary.visible, false);
    assert.equal(summary.hittest, false);
    assert.equal(match.accountFor("Alice", names), "");
    env.advance(1);
    assert.equal(summary.FindChild("HeroScenePanelBacker"), null);

    env.advance(499);
    match.refresh(topBar, names);
    assert.equal(match.accountFor("Alice", names), "111");
    assert.equal(match.accountFor(" Bob ", names), "222");
    assert.equal(match.accountFor("Cara", names), "333");
    assert.equal(match.accountFor("alice", ["alice"]), "", "comparison is exact");
    assert.deepEqual(plain(match.rankOf("111")), { rank: 3, subRank: 2 });
    assert.deepEqual(plain(match.rankOf("222")), { rank: 11, subRank: 6 });
    assert.equal(match.rankOf("333"), null, "unranked");
    assert.equal(match.rankOf("999"), null);
    assert.equal(match.settled(), true);
});

test("duplicate names in the match or on screen identify nobody", () => {
    const env = fixture(() => [[player("Twin", 111), player("Alice", 333)], [player("Twin", 222), player("", 444)]]);
    env.look(["Twin", "Alice"]);
    assert.equal(env.match.accountFor("Twin", ["Twin", "Alice"]), "");
    assert.equal(env.match.accountFor("Alice", ["Alice", "Twin", "Alice"]), "");
    assert.equal(env.match.accountFor("Alice", ["Twin"]), "", "name absent from the surface");
    assert.equal(env.match.accountFor("Alice", ["Twin", "Alice"]), "333");
    assert.equal(env.match.accountFor("", [""]), "");
});

for (const placeholder of ["...", "#"]) {
    test(`a "${placeholder}" name is read again from a new summary`, () => {
        const env = fixture(generation => [[player("Alice", 111)], [player(generation ? "Bob" : placeholder, 222, 2, 3)]]);
        const names = ["Alice", "Bob"];
        env.look(names);
        assert.equal(env.summaries.length, 2, "replaced at the look that read the placeholder");
        assert.notEqual(env.summaries[0], env.summaries[1]);
        assert.equal(env.match.accountFor("Bob", names), "");
        assert.equal(env.match.accountFor(placeholder, [placeholder]), "");
        assert.equal(env.match.settled(), false);
        assert.deepEqual(plain(env.match.rankOf("222")), { rank: 2, subRank: 3 });
        env.advance(1);
        assert.equal(env.summaries[0].IsValid(), false);
        assert.deepEqual(env.live(), [env.summaries[1]]);

        env.poll(names, 1500);
        assert.equal(env.match.accountFor("Bob", names), "222");
        assert.equal(env.match.settled(), true);
        assert.equal(env.summaries.length, 2);
    });
}

test("the summary is deleted when no name is left and on reset", () => {
    const env = fixture(() => [[player("Alice", 111, 4, 4)], []]);
    env.look(["Alice"]);
    assert.equal(env.live().length, 1);
    env.match.refresh(env.topBar, ["", "  "]);
    env.advance(1);
    assert.equal(env.live().length, 0);
    assert.equal(env.match.accountFor("Alice", ["Alice"]), "111", "read players outlive the summary");

    env.match.refresh(env.topBar, ["Alice"]);
    assert.equal(env.live().length, 1, "the forgotten request starts a new search");
    env.match.reset();
    env.advance(1);
    assert.equal(env.live().length, 0);
    assert.equal(env.match.accountFor("Alice", ["Alice"]), "");
    assert.equal(env.match.rankOf("111"), null);
    assert.equal(env.match.settled(), false);
});

test("the search and its summary end after 600 s", () => {
    const env = fixture(() => [[player("Alice", 111)], []]);
    env.match.refresh(env.topBar, ["Ghost"]);
    env.advance(600000);
    env.match.refresh(env.topBar, ["Ghost"]);
    assert.equal(env.live().length, 1);
    env.advance(1);
    env.match.refresh(env.topBar, ["Ghost"]);
    env.advance(1);
    assert.equal(env.live().length, 0);
    env.poll(["Ghost"], 20000);
    assert.equal(env.summaries.length, 1);
    env.match.refresh(env.topBar, ["Ghost", "Late"]);
    assert.equal(env.live().length, 1);
});

test("looks wait 400 ms, then double up to 3 s and after 120 s up to 16 s", () => {
    const env = fixture();
    const started = env.hud.clock.now();
    env.poll(["Ghost"], 175000, 100);
    const times = env.looks.map(time => time - started);
    const waits = times.map((time, index) => time - (times[index - 1] || 0));
    assert.deepEqual(waits.slice(0, 4), [400, 800, 1600, 3000]);
    const late = times.findIndex(time => time >= 120000);
    assert.ok(waits.slice(3, late + 1).every(wait => wait === 3000), String(waits));
    assert.deepEqual(waits.slice(late + 1, late + 5), [6000, 12000, 16000, 16000]);
    assert.equal(env.summaries.length, 1, "an empty summary is kept");
});

test("a failing CreatePanel settles without retrying until the search restarts", () => {
    const env = fixture();
    let attempts = 0;
    const create = env.$.CreatePanel;
    env.$.CreatePanel = (type, ...rest) => {
        if (type !== SUMMARY_TYPE) return create(type, ...rest);
        attempts++;
        throw new Error("unknown panel type");
    };
    assert.doesNotThrow(() => env.match.refresh(env.topBar, ["Ghost"]));
    assert.equal(env.match.settled(), true);
    assert.doesNotThrow(() => env.poll(["Ghost"], 10000));
    assert.equal(attempts, 1);
    env.match.refresh(env.topBar, ["Ghost", "Late"]);
    assert.equal(attempts, 2);
});

test("an empty summary settles after 2 s", () => {
    const env = fixture();
    assert.equal(env.match.settled(), false, "no search yet");
    env.match.refresh(env.topBar, ["Ghost"]);
    env.advance(500);
    env.match.refresh(env.topBar, ["Ghost"]);
    env.advance(1499);
    assert.equal(env.match.settled(), false);
    env.advance(1);
    assert.equal(env.match.settled(), true);
});

test("only a new unresolved name restarts the search", () => {
    const env = fixture(() => [[player("Alice", 111)], []]);
    env.poll(["Ghost", "Alice"], 10000);
    assert.equal(env.match.settled(), true);
    env.match.refresh(env.topBar, ["Ghost"]);
    assert.equal(env.summaries.length, 1);
    assert.equal(env.match.settled(), true);

    env.match.refresh(env.topBar, ["Ghost", "Newcomer"]);
    assert.equal(env.summaries.length, 2);
    assert.equal(env.match.settled(), false);
    env.advance(1);
    assert.deepEqual(env.live(), [env.summaries[1]]);
    env.advance(399);
    const looked = env.looks.length;
    env.match.refresh(env.topBar, ["Ghost", "Newcomer"]);
    assert.equal(env.looks.length, looked + 1, "the wait is 400 ms again");
});

test("averageOf rounds the mean step and needs every rank", () => {
    const env = fixture(() => [
        [player("low", 1, 1, 1), player("high", 2, 11, 6), player("a", 3, 3, 2), player("b", 4, 3, 5)],
        [player("c", 5, 3, 2), player("d", 6, 3, 3), player("none", 7)]
    ]);
    env.look(["Ghost"]);
    const average = (...accounts) => plain(env.match.averageOf(accounts));
    assert.deepEqual(average("1"), { rank: 1, subRank: 1 });
    assert.deepEqual(average("2", "2"), { rank: 11, subRank: 6 });
    assert.deepEqual(average("3", "4"), { rank: 3, subRank: 4 }, "half a step rounds up");
    assert.deepEqual(average("3", "5", "6"), { rank: 3, subRank: 2 }, "a third rounds down");
    assert.equal(average(), null);
    assert.equal(average("3", "7"), null);
    assert.equal(average("3", ""), null);
});

test("a 500 ms consumer gets every unique account within 1 s and leaves no summary", () => {
    const teams = [0, 1].map(side => Array.from({ length: 6 }, (_, seat) =>
        player(`player ${side}-${seat}`, 100 + side * 6 + seat, 5, 1)));
    const env = fixture(() => teams);
    const screen = teams.flat().map(entry => entry.name);
    const accounts = new Map();
    const tick = () => {
        env.match.refresh(env.topBar, screen.filter(name => !accounts.has(name)));
        for (const name of screen) {
            const account = env.match.accountFor(name, screen);
            if (account) accounts.set(name, account);
        }
    };
    for (let elapsed = 0; elapsed <= 1000; elapsed += 500) {
        tick();
        env.advance(500);
    }
    assert.deepEqual([...accounts], teams.flat().map(entry => [entry.name, String(entry.account)]));
    env.match.refresh(env.topBar, []);
    env.advance(1);
    assert.equal(env.live().length, 0);
});

test("PaintRankBadge places the numeral and writes only on a change", () => {
    const env = fixture();
    const { U, add, hud } = env;
    const paint = U.PaintRankBadge;
    const badge = add(hud.root, "Badge", "CitadelRankedBadgeMini");
    const outside = add(hud.root, "", "Label");
    outside.AddClass("Subrank");
    const writes = [];
    const watch = (target, key) => {
        let value;
        Object.defineProperty(target, key, { get: () => value, set: next => { value = next; writes.push(key); } });
    };
    watch(badge, "rank");
    watch(badge, "subRank");

    assert.equal(paint(badge, { rank: 9, subRank: 2 }), true, "no numeral label yet");
    const label = add(add(badge, ""), "", "Label");
    label.AddClass("Subrank");
    watch(label.style, "margin");
    assert.equal(paint(badge, { rank: 9, subRank: 2 }), true);
    assert.equal(label.style.margin, "46px 0px 0px 5px");
    writes.length = 0;
    assert.equal(paint(badge, { rank: 9, subRank: 2 }), true);
    assert.deepEqual(writes, []);

    const margins = { 1: [68, -2], 2: [62, -2], 3: [68, -2], 7: [42, -2], 9: [46, 5], 10: [35, 6], 11: [16, -6] };
    for (const [rank, [top, left]] of Object.entries(margins)) {
        writes.length = 0;
        paint(badge, { rank: Number(rank), subRank: 4 });
        assert.deepEqual(writes, ["rank", "subRank", "margin"]);
        assert.equal(badge.rank, Number(rank));
        assert.equal(badge.subRank, 4);
        assert.equal(label.style.margin, `${top}px 0px 0px ${left}px`);
    }
    assert.equal(outside.style.margin, undefined);

    writes.length = 0;
    assert.equal(paint(badge, null), false);
    assert.equal(paint(null, { rank: 1, subRank: 1 }), false);
    badge.DeleteAsync(0);
    env.advance(1);
    assert.equal(paint(badge, { rank: 1, subRank: 1 }), false);
    assert.deepEqual(writes, []);
});
