"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { sim } = require("./_harness.js");
const { checkStyleWrappers } = require("../../tools/panorama/style_wrappers.cjs");

const REPO = path.resolve(__dirname, "..", "..");

function bootFriendsHarness({ withFriendsList = true, showEscapeMenu = true } = {}) {
    const clock = new sim.Clock(1000);
    const doc = new sim.Document(clock);
    const root = doc.root;
    const escapeMenu = doc.create("CitadelHudEscapeMenu", {
        id: "EscapeMenu",
        classes: showEscapeMenu ? ["ShowEscapeMenu"] : []
    });
    root.addChild(escapeMenu);

    let input = null, clearBtn = null, clearHost = null, categories = null, entries = null;
    if (withFriendsList) {
        const friendsList = doc.create("CitadelFriendsList", { id: "FriendsList" });
        const side = escapeMenu.addChild(doc.create("Panel", { id: "RightSide" }));
        const tabs = side.addChild(doc.create("Panel", { classes: ["FriendsOrPlayersContents"] }));
        const tab = tabs.addChild(doc.create("TabContents", { id: "FriendsTabContents" }));
        tab.addChild(friendsList);
        clearHost = doc.create("Panel", { classes: ["friendSearchContainer"] });
        input = doc.create("TextEntry", { id: "FriendSearchInput", text: "" });
        clearBtn = doc.create("Button", { id: "FriendSearchClear" });
        clearHost.addChild(input);
        clearHost.addChild(clearBtn);
        categories = doc.create("Panel", { id: "FriendsCategories" });
        friendsList.addChild(categories);
        friendsList.addChild(clearHost);
        const category = doc.create("Panel", { classes: ["FriendsCategory"] });
        categories.addChild(category);
        entries = doc.create("Panel", { id: "FriendEntries" });
        category.addChild(entries);
    }

    const addFriend = (name) => {
        const entry = doc.create("Panel", { classes: ["FriendEntry"] });
        const label = doc.create("Label", { id: "UserName", text: name });
        entry.addChild(label);
        entries.addChild(entry);
        return entry;
    };

    const sandbox = new sim.Sandbox({ clock, doc, name: "friends-test" });
    sandbox.global.$.GetContextPanel = () => escapeMenu;
    sandbox.load(path.join(REPO, "panorama/scripts/core/ql_namespace.js"));
    sandbox.load(path.join(REPO, "panorama/scripts/ql_utils.js"));
    sandbox.load(path.join(REPO, "panorama/scripts/core/ql_panel_helpers.js"));
    sandbox.load(path.join(REPO, "panorama/scripts/ui/friends.js"));
    assert.deepEqual(sandbox.loadErrors, []);

    return { sandbox, doc, clock, root, escapeMenu, input, clearBtn, clearHost, categories, entries, addFriend };
}

test("friends search filters entries, clears cleanly, and stops polling when idle", () => {
    const h = bootFriendsHarness({ withFriendsList: true, showEscapeMenu: true });
    const alice = h.addFriend("Alice");
    const bob = h.addFriend("Bob");
    const { QOL } = h.sandbox.global;

    let traverseCalls = 0;
    const origTraverse = h.root.FindChildTraverse.bind(h.root);
    h.root.FindChildTraverse = (id) => { traverseCalls++; return origTraverse(id); };

    assert.equal(QOL.ui.friends.ensureFriendsSearchHandlers(), true);
    assert.equal(h.clock.pendingCount(), 0, "idle bound friends search must leave 0 active timers");

    assert.equal(h.clearHost.GetParent().GetChild(0), h.clearHost);
    const callsAfterBind = traverseCalls;
    h.clock.advance(5000);
    assert.equal(traverseCalls, callsAfterBind);

    h.input.text = "ali";
    h.input._fire("ontextentrychange");
    assert.equal(alice.BHasClass("QOLFriendSearchHidden"), false);
    assert.equal(bob.BHasClass("QOLFriendSearchHidden"), true);
    assert.equal(h.clearHost.BHasClass("showSearchClearButton"), true);
    assert.equal(h.clock.pendingCount(), 1, "active non-empty query schedules live friend-list refresh");

    const charlie = h.addFriend("Charlie");
    h.clock.advance(500);
    assert.equal(charlie.BHasClass("QOLFriendSearchHidden"), true);
    assert.equal(traverseCalls, callsAfterBind, "bound refresh must not walk document root");

    h.clearBtn._fire("onactivate");
    assert.equal(h.input.text, "");
    assert.equal(bob.BHasClass("QOLFriendSearchHidden"), false);
    assert.equal(charlie.BHasClass("QOLFriendSearchHidden"), false);
    assert.equal(h.clearHost.BHasClass("showSearchClearButton"), false);
    assert.equal(h.clock.pendingCount(), 0, "cleared query must stop polling");

    QOL.ui.friends.dispose();
});

test("friends search stays 0Hz when Escape Menu is closed and wakes on CitadelToggleEscapeMenu", () => {
    const h = bootFriendsHarness({ withFriendsList: true, showEscapeMenu: false });
    const alice = h.addFriend("Alice");
    const bob = h.addFriend("Bob");
    const { QOL } = h.sandbox.global;

    QOL.ui.friends.ensureFriendsSearchHandlers();
    assert.equal(h.clock.pendingCount(), 0);

    h.input.text = "ali";
    h.input._fire("ontextentrychange");
    assert.equal(bob.BHasClass("QOLFriendSearchHidden"), true);

    h.input.text = "";
    h.input._fire("ontextentrychange");
    assert.equal(alice.BHasClass("QOLFriendSearchHidden"), false);
    assert.equal(bob.BHasClass("QOLFriendSearchHidden"), false);
    assert.equal(h.clock.pendingCount(), 0);

    h.escapeMenu.AddClass("ShowEscapeMenu");
    h.sandbox.dispatch("CitadelToggleEscapeMenu");
    assert.equal(h.clock.pendingCount(), 0);

    QOL.ui.friends.dispose();
});

test("friends search ignores a retired tab even when its old input is still alive", () => {
    const h = bootFriendsHarness();
    const tools = h.sandbox.global.QOL.ui.friends;
    const bob = h.addFriend("Bob");
    tools.ensureFriendsSearchHandlers();
    h.input.text = "alice";
    h.input._fire("ontextentrychange");
    assert.equal(bob.BHasClass("QOLFriendSearchHidden"), true);
    h.clearHost.GetParent().SetParent(h.root);
    h.sandbox.dispatch("CitadelToggleEscapeMenu");
    assert.equal(bob.BHasClass("QOLFriendSearchHidden"), false);
    h.input._fire("ontextentrychange");
    assert.equal(bob.BHasClass("QOLFriendSearchHidden"), false);
    tools.dispose();
    assert.equal(h.clock.pendingCount(), 0);
});

test("friends_list.css wraps the native baseline with friends_list_search inside FriendsList scope", () => {
    const stylesDir = path.join(REPO, "panorama", "styles");
    const wrapperFiles = [
        path.join(stylesDir, "friends_list.css"),
        path.join(stylesDir, "base", "friends_list.css"),
        path.join(stylesDir, "friends_list_search.css")
    ];
    assert.deepEqual(checkStyleWrappers(stylesDir, wrapperFiles, { expectedWrappers: ["friends_list.css"] }), []);

    const wrapperCss = fs.readFileSync(path.join(stylesDir, "friends_list.css"), "utf8");
    assert.match(wrapperCss, /@import\s+url\("s2r:\/\/panorama\/styles\/base\/friends_list\.vcss_c"\);/);
    assert.match(wrapperCss, /@import\s+url\("s2r:\/\/panorama\/styles\/friends_list_search\.vcss_c"\);/);

    const searchCss = fs.readFileSync(path.join(stylesDir, "friends_list_search.css"), "utf8");
    assert.match(searchCss, /\.friendSearchContainer\s*\{[^}]*horizontal-align:\s*right;/s);
    assert.match(searchCss, /\.QOLFriendSearchHidden\s*\{[^}]*visibility:\s*collapse;/s);
    assert.match(searchCss, /\.specials_active\s+\.friendSearchContainer\b[^}]*visibility:\s*collapse;/s);

    const escapeXml = fs.readFileSync(path.join(REPO, "panorama", "layout", "hud_escape_menu.xml"), "utf8");
    assert.doesNotMatch(escapeXml, /friends_list_search\.vcss/);
    assert.equal(fs.existsSync(path.join(REPO, "panorama", "layout", "friends_list.xml")), false);

    const manifest = JSON.parse(fs.readFileSync(path.join(REPO, "upstream.json"), "utf8"));
    const entry = manifest.files["styles/friends_list.css"];
    assert.ok(entry, "upstream.json must track styles/friends_list.css");
    assert.equal(entry.destination, "panorama/styles/base/friends_list.css");
    assert.equal(entry.auto_sync, true);
    const actualSha = crypto.createHash("sha256")
        .update(fs.readFileSync(path.join(REPO, entry.destination)).toString("utf8").replace(/\r\n/g, "\n"), "utf8")
        .digest("hex");
    assert.equal(entry.local_sha256, actualSha);
});
