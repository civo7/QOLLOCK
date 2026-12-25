const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { Sandbox } = require("../scripts/simulator");
const source = file => path.resolve(__dirname, "../panorama/scripts", file);
const rankUrl = account => "https://api.deadlock-api.com/v1/players/" + account + "/rank/image?format=webp";

// The card has its own clock, so every pending callback on it belongs to the card.
function fixture() {
    const sandbox = new Sandbox({ name: "profile" });
    const { $ } = sandbox.global, clock = sandbox.clock, root = sandbox.doc.absRoot;
    const add = (parent, id, classes = [], type = "Panel") => {
        const panel = $.CreatePanel(type, parent, id);
        for (const name of classes) panel.AddClass(name);
        if (type === "Image") { panel.images = []; panel.SetImage = value => { panel.images.push(value); panel.currentImage = value; }; }
        return panel;
    };
    const text = (parent, id, value, classes = []) => { const panel = add(parent, id, classes, "Label"); panel.text = value; return panel; };
    const publish = (account, value) => root.SetAttributeString("qol_sr_game_rank_" + account, value);
    return { sandbox, $, clock, root, add, text, publish };
}
function isolate(env, context) {
    env.$.GetContextPanel = () => context;
    env.sandbox.load(source("ql_utils.js"));
    env.sandbox.load(source("ql_profile_card_statlocker.js"));
    env.sandbox.load(source("features/ql_feat_showrank_card.js"));
    assert.deepEqual(env.sandbox.loadErrors, []);
}
function card(env, account) {
    const panel = env.add(env.root, "", [], "CitadelProfileCard");
    const mini = env.add(panel, "MiniProfileContainer");
    const foreground = env.add(env.add(mini, "ContentsMain"), "ContentsMainForeground");
    const owner = env.add(foreground, "AccountID");
    const binding = env.text(owner, "QOLProfileCardAccountID", account, ["HiddenAccountID"]);
    const link = env.add(owner, "QOLStatlockerProfileCardLink", [], "Button");
    env.text(link, "QOLStatlockerProfileCardLabel", "Friend ID:", ["AccountID"]);
    const image = env.add(owner, "QOLProfileCardRank", [], "Image");
    image.visible = false;
    const box = env.add(owner, "QOLProfileCardRankGame");
    const badge = env.add(box, "", ["QOLGameRankBadge"], "CitadelRankedBadgeMini");
    isolate(env, panel);
    const show = next => { binding.text = next; env.$.ShowRankCardLoaded(); };
    return { panel, owner, binding, link, image, box, badge, show };
}
const boxShown = current => current.box.BHasClass("ShowRankVisible");
function assertSettled(env) {
    env.clock.advance(15000);
    assert.equal(env.clock.pendingCount(), 0, "no timer keeps running");
    assert.deepEqual(env.clock.errors, []);
    assert.deepEqual(env.sandbox.messages, []);
}

test("a published rank shows the game badge and requests no image", () => {
    const env = fixture();
    env.publish("123", "7.3");
    const current = card(env, "123");
    assert.equal(boxShown(current), true);
    assert.deepEqual([current.badge.rank, current.badge.subRank], [7, 3]);
    assertSettled(env);
    assert.deepEqual(current.image.images, []);
    assert.equal(current.image.visible, false);
});

test("hovering players with published ranks never requests a remote image", () => {
    const env = fixture(), ranks = { 111: "1.1", 222: "11.6", 333: "10.2" };
    for (const [account, value] of Object.entries(ranks)) env.publish(account, value);
    const current = card(env, "111");
    for (const account of ["222", "333", "111", "333"]) {
        env.clock.advance(1000);
        current.show(account); env.$.ShowRankCardHovered();
        assert.equal(boxShown(current), true);
        assert.equal(current.badge.rank + "." + current.badge.subRank, ranks[account]);
    }
    assertSettled(env);
    assert.deepEqual(current.image.images, []);
});

test("an unknown rank requests one image after 300 ms, not restarted by repeated refreshes", () => {
    const env = fixture(), current = card(env, "123");
    env.clock.advance(100); current.show("123");
    env.clock.advance(100); env.$.ShowRankCardHovered(); current.link._fire("onmouseover");
    env.clock.advance(99);
    assert.deepEqual(current.image.images, []);
    assert.equal(current.image.visible, false);
    env.clock.advance(1);
    assert.deepEqual(current.image.images, [rankUrl("123")]);
    assert.equal(current.image.visible, true);
    current.show("123"); env.$.ShowRankCardHovered();
    assertSettled(env);
    assert.deepEqual(current.image.images, [rankUrl("123")]);
    assert.equal(boxShown(current), false);
});

test("players passed over within 300 ms are never requested", () => {
    const env = fixture(), current = card(env, "111");
    env.clock.advance(200); current.show("222");
    env.clock.advance(200); current.show("333");
    env.clock.advance(299);
    assert.deepEqual(current.image.images, []);
    env.clock.advance(1);
    assert.deepEqual(current.image.images, [rankUrl("333")]);
    assertSettled(env);
});

test("a binding that changed without a refresh is read again when the wait ends", () => {
    const env = fixture(), current = card(env, "111");
    env.clock.advance(200); current.binding.text = "222";
    env.clock.advance(100);
    assert.deepEqual(current.image.images, [], "the stale account is not requested and the new one starts its own wait");
    env.clock.advance(300);
    assert.deepEqual(current.image.images, [rankUrl("222")]);
    assertSettled(env);
});

test("a reused card drops the previous player's badge at once", () => {
    const env = fixture();
    env.publish("123", "7.3");
    const current = card(env, "123");
    current.show("456");
    assert.equal(boxShown(current), false);
    env.clock.advance(300);
    assert.deepEqual(current.image.images, [rankUrl("456")]);
    current.show("789");
    assert.equal(current.image.visible, false);
    assert.equal(current.image.currentImage, "");
    env.clock.advance(300);
    current.show("123");
    assert.equal(boxShown(current), true);
    assert.equal(current.image.visible, false);
    assert.equal(current.image.currentImage, "");
    assertSettled(env);
    assert.deepEqual(current.image.images, [rankUrl("456"), "", rankUrl("789"), ""]);
});

test("losing the account cancels the wait", () => {
    const env = fixture(), current = card(env, "123");
    env.clock.advance(100); current.show("");
    assertSettled(env);
    assert.deepEqual(current.image.images, []);
});

test("a rank published during the wait replaces the image request", () => {
    const env = fixture(), current = card(env, "123");
    env.clock.advance(100); env.publish("123", "4.5");
    env.clock.advance(200);
    assert.equal(boxShown(current), true);
    assertSettled(env);
    assert.deepEqual(current.image.images, []);
});

test("an active probe token requests nothing", () => {
    const env = fixture();
    env.root.SetAttributeString("qol_sr_probe_token", "probe");
    env.publish("123", "7.3");
    const current = card(env, "123");
    env.$.ShowRankCardHovered(); current.show("456");
    assertSettled(env);
    assert.deepEqual(current.image.images, []);
    assert.equal(current.image.visible, false);
    assert.equal(boxShown(current), false);
});

test("a probe that starts during the wait stops the request", () => {
    const env = fixture(), current = card(env, "123");
    env.clock.advance(100); env.root.SetAttributeString("qol_sr_probe_token", "probe");
    assertSettled(env);
    assert.deepEqual(current.image.images, []);
});

test("a malformed rank attribute falls back to the image", () => {
    for (const value of ["", "7", "0.3", "12.1", "7.0", "7.7", "07.3", "7.3.1", "7,3", " 7.3", "-1.2", "a.b"]) {
        const env = fixture();
        env.publish("123", value);
        const current = card(env, "123");
        assertSettled(env);
        assert.equal(boxShown(current), false, JSON.stringify(value));
        assert.deepEqual(current.image.images, [rankUrl("123")], JSON.stringify(value));
    }
});

test("a missing or replaced game box falls back to the delayed image", () => {
    const env = fixture();
    env.publish("123", "7.3");
    const current = card(env, "123");
    current.box.SetParent(env.add(env.root, "Retired"));
    env.$.ShowRankCardLoaded();
    assert.equal(boxShown(current), false, "the detached box is hidden");
    assert.deepEqual(current.image.images, []);
    env.clock.advance(300);
    assert.deepEqual(current.image.images, [rankUrl("123")]);
    assertSettled(env);
});

test("a destroyed card requests nothing when the wait ends", () => {
    const env = fixture(), current = card(env, "123");
    env.clock.advance(100); current.panel.DeleteAsync(0);
    assertSettled(env);
    assert.deepEqual(current.image.images, []);
});
