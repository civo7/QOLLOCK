"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { hudCore, topbarHealthSlot } = require("../native_hud_fixture.js");

const feature = "ql_showrank";

function fixture(native = false) {
    const { sandbox, root, doc, clock } = bootHud();
    const { $, QOL } = sandbox.global;
    const { ConfigStore, FeatureRegistry } = QOL.core;
    const retired = $.CreatePanel("Panel", root, "Retired");
    const activations = [];
    sandbox.onEvent("Activated", main => activations.push(main));
    const read = key => doc.absRoot.GetAttributeString("qol_sr_" + key, "");
    function reply(token, account) {
        doc.absRoot.SetAttributeString("qol_sr_probe_result_token", token);
        doc.absRoot.SetAttributeString("qol_sr_probe_account", account);
        clock.advance(110);
    }
    function badge(owner, suffix = "") {
        const id = "RankPredictionBadge" + suffix;
        const base = $.CreatePanel("Image", owner, id);
        const overlay = $.CreatePanel("Image", owner, id + "Overlay");
        let image = "";
        overlay.SetImage = url => { image = url; };
        return account => {
            assert.equal(base.BHasClass("ShowRankVisible"), !!account);
            assert.equal(overlay.BHasClass("ShowRankVisible"), !!account);
            if (account) assert.ok(image.includes("/" + account + "/"));
            else assert.equal(image, "");
        };
    }
    function mountRow(name, hero, menu = $.CreatePanel("CitadelHudEscapeMenu", root, "EscapeMenu")) {
        const right = $.CreatePanel("Panel", menu, "RightSide");
        const contents = $.CreatePanel("Panel", right, "", { classes: ["FriendsOrPlayersContents"] });
        const tab = $.CreatePanel("TabContents", contents, "PlayersTabContents");
        const list = $.CreatePanel("CitadelPlayersList", tab, "PlayersList");
        const row = $.CreatePanel("CitadelPlayersListEntry", list, "");
        const main = $.CreatePanel("Panel", row, "MainContents");
        const details = $.CreatePanel("Panel", main, "", { classes: ["Details"] });
        $.CreatePanel("Label", details, "", { classes: ["PlayerName"], text: name });
        $.CreatePanel("Label", details, "", { classes: ["PlayerHeroHidden"], text: hero });
        const label = $.CreatePanel("Label", details, "", { classes: ["PlayerAccountHidden"] });
        return { menu, right, main, label, checkBadge: badge(main) };
    }
    function mountTop() {
        const top = $.CreatePanel("CitadelHudTopBar", hudCore($, root), "TopBar");
        const { slot, owner } = topbarHealthSlot($, top, "friendly", "none");
        $.CreatePanel("Label", slot, "", { classes: ["AlwaysPlayerName"], text: "Alice" });
        $.CreatePanel("Label", slot, "", { classes: ["HeroNameHidden"], text: "Ivy" });
        $.CreatePanel("Panel", slot, "PlayerNameNWContainer");
        if (native) return { top, owner: owner.GetParent() };
        return { top, checkBadge: badge(owner.GetParent(), "TopBar") };
    }
    const row = mountRow("Alice", "Ivy");
    const bar = mountTop();
    root.AddClass("ShowEscapeMenu");
    ConfigStore.set(feature, "SHOW_RANK", 1);
    ConfigStore.set(feature, "SHOW_RANK_TOPBAR", 1);
    FeatureRegistry.enable(feature);
    clock.advance(2250);
    const token = read("probe_token");
    assert.ok(token && activations[0] === row.main);
    function disable() {
        FeatureRegistry.disable(feature);
        assert.equal(clock.errors.length, 0);
        assert.equal(doc.eventErrors.length, 0);
        assert.equal(FeatureRegistry.getErrorTotals()[feature] || 0, 0);
    }
    return { clock, retired, activations, read, reply, mountRow, mountTop, row, bar, token, disable, EventBus: QOL.core.EventBus };
}

for (const branch of ["RightSide", "EscapeMenu"]) {
    test("ShowRank rejects an outstanding card after " + branch + " replacement on game-state change", () => {
        const { clock, retired, activations, read, reply, mountRow, row, token, disable, EventBus } = fixture();
        const keepMenu = branch === "RightSide";
        (keepMenu ? row.right : row.menu).SetParent(retired);
        const next = mountRow("Bob", "Haze", keepMenu ? row.menu : undefined);
        EventBus.emit("engine:game_state_changed");
        reply(token, "12345");
        assert.ok(row.main.IsValid());
        assert.equal(read("rankp_alice"), "");
        assert.equal(read("rank_ivy"), "");
        assert.equal(row.label.text, "");

        clock.advance(2500);
        row.checkBadge("");
        const current = read("probe_token");
        assert.ok(current && current !== token && activations[1] === next.main);
        reply(current, "67890");
        assert.equal(read("rankp_bob"), "67890");
        assert.equal(read("rank_haze"), "67890");
        next.checkBadge("67890");
        disable();
        next.checkBadge("");
        assert.equal(read("rankp_bob"), "");
    });
}

test("ShowRank keeps a resolved account on a stable roster and moves its badge to the new TopBar on game-state change", () => {
    const { clock, retired, activations, reply, mountTop, row, bar, token, disable, EventBus } = fixture();
    reply(token, "12345");
    clock.advance(1600);
    row.checkBadge("12345");
    bar.checkBadge("12345");
    bar.top.SetParent(retired);
    const next = mountTop();
    EventBus.emit("engine:game_state_changed");
    clock.advance(500);
    assert.ok(bar.top.IsValid());
    bar.checkBadge("");
    next.checkBadge("12345");
    assert.equal(activations.length, 1);
    disable();
    next.checkBadge("");
    row.checkBadge("");
});

test("ShowRank mounts only one badge pair on a native player and retires it on disable", () => {
    const { clock, reply, bar, token, disable } = fixture(true);
    reply(token, "12345");
    clock.advance(1800);
    const id = "RankPredictionBadgeTopBar";
    const base = bar.owner.FindChild(id);
    const overlay = bar.owner.FindChild(id + "Overlay");
    const game = bar.owner.FindChild(id + "Game");
    assert.ok(base.BHasClass("ShowRankVisible") && overlay.BHasClass("ShowRankVisible") && game);
    clock.advance(3500);
    assert.equal(bar.owner.FindChild(id), base);
    assert.equal(bar.owner.FindChild(id + "Overlay"), overlay);
    assert.equal(bar.owner.FindChild(id + "Game"), game);
    assert.equal(bar.owner.Children().filter(p => p.id.startsWith(id)).length, 3);
    disable();
    clock.advance(1);
    assert.ok(!base.IsValid() && !overlay.IsValid() && !game.IsValid());
});
