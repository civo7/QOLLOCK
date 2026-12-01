"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHud } = require("../scripts/simulator");
function fixture(config = {}) {
    const e = createHud({ inHideout: false }); e.assertLoaded();
    const { $, QOL: Q } = e.sandbox.global;
    Q.core.App.shutdown(); e.sandbox.eval("Math.random = () => 0;");
    Q.core.ConfigAdapter.loadFromFlat({ ...e.sandbox.evalJson("QOL.buildDefaultConfig()"), ENABLE_IMAGES_IN_CHAT: 1,
        ENABLE_CHAT: 1, CHAT_X_OFFSET: 30, CHAT_Y_OFFSET: 20, CHAT_SCALE: 120, ...config });
    const requests = [], createdImages = [], create = $.CreatePanel;
    $.CreatePanel = (type, parent, id, ...args) => {
        const panel = create(type, parent, id, ...args);
        if (type === "Image" && id.startsWith("InjectedChatImage_")) {
            createdImages.push(panel); panel.SetImage = url => { requests.push({ panel, url }); panel.requestedUrl = url; };
        }
        return panel;
    };
    const add = (parent, id = "", classes = [], type = "Panel") => {
        const panel = $.CreatePanel(type, parent, id);
        for (const cls of classes) panel.AddClass(cls);
        return panel;
    };
    function layout(hud) {
        const core = add(hud, "", ["HudCore"]), top = add(core, "TopBar"), chats = add(top, "", ["ChatContainer"]);
        const team1 = add(chats, "Team1Chat"), team2 = add(chats, "Team2Chat");
        const messages = [add(team1, "Messages"), add(team2, "Messages")];
        const chat = add(core, "Chat", [], "CitadelChat"), lines = add(chat, "ChatLinesArea");
        const wrapper = add(lines, "", ["ChatLinesWrapper"]), bottom = add(wrapper, "ChatMessages");
        const input = add(chat, "ChatInput", [], "TextEntry"); input.text = "draft";
        return { core, top, team1, team2, messages, chat, wrapper, bottom, input };
    }
    const native = layout(e.root), retired = add(null, "RetiredChatGeneration");
    const factory = id => Q.core.FeatureRegistry.getManifest(id).create(Q.core.FeatureRegistry.createContext(id));
    const geometry = factory("ql_chat_geometry"), images = factory("ql_chat_images");
    function message(container, text, bottom = false, direct = false) {
        const panel = add(container, "", ["ChatMessage"]), contents = add(panel, "MessageContents");
        const host = bottom ? (direct ? contents : add(contents, "", ["Text"])) : add(contents, "", ["MessageWrapper"]);
        const label = add(host, bottom ? "" : "MessageText", [], "Label"); label.text = text;
        return { panel, contents, host, label };
    }
    function set(id, patch) {
        Q.core.ConfigStore.load({ [id]: patch });
        (id === "ql_chat_images" ? images : geometry).onSettingsChanged(); e.clock.advance(0);
    }
    const start = () => { geometry.onEnable(); images.onEnable(); e.clock.advance(0); };
    const stop = () => { images.onDisable(); geometry.onDisable(); e.clock.advance(0); };
    const imageFor = row => createdImages.findLast(image => image.IsValid() && image.GetParent() === row.host);
    return { ...e, $, Q, add, native, retired, layout, images, geometry, message, requests, createdImages, set, start, stop, imageFor };
}

test("image embedding replaces the URL visually in both top teams and native .Text/direct-label layouts", () => {
    const e = fixture();
    const rows = [e.message(e.native.messages[0], "https://i.postimg.cc/fWfmvvBN/predi.png"),
        e.message(e.native.messages[1], "https://i.postimg.cc/Ab0cDef1/clip-01.GIF"),
        e.message(e.native.bottom, "https://i.postimg.cc/Ab0cDef1/a%20b.webp", true),
        e.message(e.native.bottom, "https://i.postimg.cc/Ab0cDef1/photo_2.jpeg", true, true)];
    e.start(); assert.equal(e.requests.length, 4);
    for (const row of rows) {
        const image = e.imageFor(row); assert.ok(image);
        assert.equal(image.style.maxWidth, "150px"); assert.equal(image.style.maxHeight, "150px");
        assert.equal(image.visible, true);
        assert.equal(image.requestedUrl, row.label.text);
        assert.equal(row.label.style.visibility, "collapse");
        assert.equal(row.host.style.flowChildren, undefined);
    }
    assert.equal(e.native.input.text, "draft");
    assert.equal(e.Q.findChatMessageLabel, undefined); assert.equal(e.Q.state.imagesInChatTopMessageCache, undefined);
    e.clock.advance(5000); assert.equal(e.requests.length, 4, "unchanged messages do not request duplicate images");
    e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("image matching retains whole-message URL rules and retries a late native text binding", () => {
    const e = fixture();
    const rejected = [
        "look https://i.postimg.cc/fWfmvvBN/a.png", "https://i.postimg.cc/fWfmvvBN/a.svg", "javascript:a.png", "https://i.postimg.cc/fWfmvvBN/a.png#fragment",
        "https://i.postimg.cc/fWfmvvBN/\uD800.png", "https://i.postimg.cc/fWfmvvBN/" + "x".repeat(1024) + ".png",
        "https://example.com/a.png", "https://i.imgur.com/a.png", "http://i.postimg.cc/fWfmvvBN/a.png", "https://postimg.cc/fWfmvvBN",
        "https://i.postimg.cc.example.com/fWfmvvBN/a.png", "https://i.postimg.cc@example.com/fWfmvvBN/a.png",
        "https://user@i.postimg.cc/fWfmvvBN/a.png", "https://i.postimg.cc:443/fWfmvvBN/a.png",
        "https://i.postimg.cc/fWfmvvBN/a.png?url=https://example.com/a.png", "https://i.postimg.cc/fWfmvvBN/%2Fa.png",
        "https://i.postimg.cc/a.png", "https://i.postimg.cc/fWfmvvBN/album/a.png", "https://i.postimg.cc\\@example.com/a.png"
    ].map(value => e.message(e.native.bottom, value, true));
    const late = e.add(e.native.messages[0], "", ["ChatMessage"]); e.start(); assert.equal(e.requests.length, 0);
    for (const row of rejected) {
        assert.equal(e.imageFor(row), undefined);
        assert.equal(row.label.style.visibility, undefined);
    }
    const contents = e.add(late, "MessageContents"), host = e.add(contents, "", ["MessageWrapper"]);
    const label = e.add(host, "MessageText", [], "Label"); label.text = "https://i.postimg.cc/fWfmvvBN/late.jpg";
    e.clock.advance(2700); assert.equal(e.requests.length, 1);
    e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("image disable and message retirement preserve current chat geometry and native presentation", () => {
    const e = fixture(), row = e.message(e.native.messages[0], "https://i.postimg.cc/fWfmvvBN/a.png");
    row.label.style.opacity = "0.6"; row.contents.style.opacity = "0.4"; row.host.style.maxWidth = "210px";
    row.label.style.visibility = "visible";
    row.host.style.flowChildren = "right";
    e.start(); const image = e.imageFor(row);
    e.images.onDisable(); e.clock.advance(0);
    assert.equal(image.IsValid(), false); assert.equal(e.native.chat.style.x, "30px");
    assert.equal(e.native.chat.style.y, "-20px"); assert.equal(e.native.chat.style.uiScale, "120%");
    assert.equal(row.label.style.opacity, "0.6"); assert.equal(row.contents.style.opacity, "0.4");
    assert.equal(row.host.style.maxWidth, "210px"); assert.equal(row.label.style.visibility, "visible");
    assert.equal(row.host.style.flowChildren, "right");
    e.images.onEnable(); e.clock.advance(0); assert.ok(e.imageFor(row));
    e.set("ql_chat_geometry", { ENABLE_CHAT: 0 }); assert.equal(e.native.chat.style.visibility, "collapse");
    e.set("ql_chat_images", { ENABLE_IMAGES_IN_CHAT: 0 });
    assert.equal(e.imageFor(row), undefined); assert.equal(e.native.chat.style.visibility, "collapse");
    assert.equal(row.label.style.visibility, "visible");
    e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("image owner retires living containers, messages, labels and moved image children", () => {
    const e = fixture(); const first = e.message(e.native.messages[0], "https://i.postimg.cc/fWfmvvBN/a.png"); e.start();
    const oldImage = e.imageFor(first); e.native.messages[0].SetParent(e.retired);
    const container = e.add(e.native.team1, "Messages"), row = e.message(container, first.label.text); e.clock.advance(220);
    assert.equal(oldImage.IsValid(), false); assert.ok(e.imageFor(row)); assert.equal(first.panel.IsValid(), true);
    const moved = e.imageFor(row); moved.SetParent(e.retired); e.clock.advance(220);
    assert.equal(moved.IsValid(), false); assert.ok(e.imageFor(row));
    const prior = e.imageFor(row), oldLabel = row.label; oldLabel.SetParent(e.retired);
    row.label = e.add(row.host, "MessageText", [], "Label"); row.label.text = "https://i.postimg.cc/fWfmvvBN/new.png";
    e.clock.advance(220); assert.equal(prior.IsValid(), false);
    assert.equal(oldLabel.style.visibility, undefined);
    assert.equal(row.label.style.visibility, "collapse");
    assert.equal(e.imageFor(row).requestedUrl, row.label.text);
    const final = e.imageFor(row); row.panel.SetParent(e.retired); e.clock.advance(220);
    assert.equal(final.IsValid(), false); assert.equal(row.panel.IsValid(), true);
    assert.equal(row.label.style.visibility, undefined);
    e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("image owner updates recycled messages and bounds cleanup to current records", () => {
    const e = fixture(), row = e.message(e.native.bottom, "https://i.postimg.cc/fWfmvvBN/a.png", true); e.start();
    const first = e.imageFor(row); row.label.text = "https://i.postimg.cc/fWfmvvBN/b.png"; e.clock.advance(700);
    assert.equal(first.IsValid(), false); assert.ok(e.imageFor(row).requestedUrl.includes("b.png"));
    const second = e.imageFor(row); row.label.text = "ordinary text"; e.clock.advance(1200);
    assert.equal(second.IsValid(), false);
    assert.equal(row.label.style.visibility, undefined);
    for (let i = 0; i < 100; i++) e.message(e.native.bottom, "https://i.postimg.cc/fWfmvvBN/" + i + ".png", true);
    e.clock.advance(2700);
    assert.equal(e.createdImages.filter(image => image.IsValid()).length, 80);
    e.images.onDisable(); e.clock.advance(0);
    assert.equal(e.createdImages.some(image => image.IsValid()), false);
    e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("native URL stays visible until the image request successfully dispatches", () => {
    const e = fixture(), row = e.message(e.native.bottom, "https://i.postimg.cc/fWfmvvBN/a.png", true);
    const create = e.$.CreatePanel; let failure = "create";
    e.$.CreatePanel = (type, parent, id, ...args) => {
        if (type === "Image" && id.startsWith("InjectedChatImage_") && failure === "create") {
            failure = "style"; throw new Error("native image creation rejected");
        }
        const panel = create(type, parent, id, ...args);
        if (type === "Image" && id.startsWith("InjectedChatImage_")) {
            panel.style = new Proxy(panel.style, { set(target, key, value) {
                if (key === "maxWidth" && failure === "style") { failure = "image"; throw new Error("native image size rejected"); }
                target[key] = value; return true;
            } });
            panel.SetImage = url => {
                assert.equal(row.label.style.visibility, undefined);
                if (failure === "image") { failure = null; throw new Error("native image dispatch rejected"); }
                panel.requestedUrl = url; e.requests.push({ panel, url });
            };
        }
        return panel;
    };
    e.start(); e.clock.advance(1200);
    assert.equal(e.requests.length, 1); assert.ok(e.imageFor(row));
    assert.equal(row.label.style.visibility, "collapse");
    e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("independent chat owners follow a new living HUD with the current accepted settings", () => {
    const e = fixture(), old = e.message(e.native.messages[0], "https://i.postimg.cc/fWfmvvBN/a.png"); e.start();
    const image = e.imageFor(old), hud = e.add(null, "Hud", [], "CitadelHud"), next = e.layout(hud);
    e.$.GetContextPanel = () => hud;
    const current = e.message(next.bottom, "https://i.postimg.cc/fWfmvvBN/b.png", true); e.clock.advance(550);
    assert.equal(image.IsValid(), false); assert.ok(e.imageFor(current));
    assert.equal(next.chat.style.x, "30px"); assert.equal(next.chat.style.uiScale, "120%");
    assert.equal(e.native.chat.style.x, undefined); assert.equal(e.native.chat.IsValid(), true);
    e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("chat geometry preserves native defaults, animation and input, and releases only attempted properties", () => {
    const e = fixture({ CHAT_X_OFFSET: 0, CHAT_Y_OFFSET: 0, CHAT_SCALE: 100 });
    const native = { x: "7px", y: "12px", uiScale: "77%", transform: "scaleY(-1)", preTransformScale2d: "0.8, 0.8", visibility: "visible" };
    Object.assign(e.native.chat.style, native); e.start();
    for (const [key, value] of Object.entries(native)) assert.equal(e.native.chat.style[key], value);
    e.set("ql_chat_geometry", { CHAT_X_OFFSET: 88, CHAT_Y_OFFSET: -40, CHAT_SCALE: 150 });
    assert.equal(e.native.chat.style.x, "88px"); assert.equal(e.native.chat.style.y, "40px"); assert.equal(e.native.chat.style.uiScale, "150%");
    assert.equal(e.native.chat.style.preTransformScale2d, native.preTransformScale2d);
    e.set("ql_chat_geometry", { CHAT_X_OFFSET: 0, CHAT_Y_OFFSET: 0, CHAT_SCALE: 100 });
    assert.equal(e.native.chat.style.x, undefined); assert.equal(e.native.chat.style.uiScale, undefined);
    assert.equal(e.native.chat.style.visibility, "visible"); assert.equal(e.native.chat.style.transform, "scaleY(-1)");
    assert.equal(e.native.input.text, "draft");
    e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("chat geometry releases living replaced native owners and retries partial apply/retirement", () => {
    const e = fixture(); e.start();
    const first = e.native.chat; let rejected = true;
    first.ClearPropertyFromCode = property => {
        if (property === "x" && rejected) { rejected = false; return false; }
        delete first.style[property.replace(/-([a-z])/g, (_match, char) => char.toUpperCase())]; return true;
    };
    first.SetParent(e.retired); const next = e.add(e.native.core, "Chat", [], "CitadelChat");
    let remaining = 2;
    next.style = new Proxy(next.style, { set(target, key, value) {
        if (key === "y" && remaining-- > 0) throw new Error("native chat y rejected");
        target[key] = value; return true;
    } });
    e.clock.advance(550); assert.equal(next.style.x, "30px"); assert.equal(next.style.y, undefined);
    e.clock.advance(1100); assert.equal(next.style.y, "-20px");
    assert.equal(first.style.x, undefined); assert.equal(first.style.uiScale, undefined);
    assert.equal(first.IsValid(), true); e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("chat geometry reasserts native feedback and completes rejected cleanup after disable", () => {
    const e = fixture(); e.start();
    const chat = e.native.chat;
    chat.style.x = "0px"; chat.style.uiScale = "100%";
    e.clock.advance(600);
    assert.equal(chat.style.x, "30px"); assert.equal(chat.style.uiScale, "120%");
    const clear = chat.ClearPropertyFromCode.bind(chat);
    let reject = true;
    chat.ClearPropertyFromCode = property => reject && property === "ui-scale" ? false : clear(property);
    e.stop();
    reject = false; e.clock.advance(600);
    assert.equal(chat.style.uiScale, undefined, "retirement continues after the feature loop stops");
    e.geometry.onSettingsChanged(); e.clock.advance(600);
    assert.equal(chat.style.x, undefined, "stopped hooks cannot revive presentation");
    assert.deepEqual(e.clock.errors, []);
});

test("chat geometry ignores a loading root and releases the previous living HUD", () => {
    const e = fixture(); e.start();
    const loading = e.add(null, "LoadingRoot");
    const decoy = e.layout(loading);
    e.$.GetContextPanel = () => loading;
    e.clock.advance(600);
    assert.equal(decoy.chat.style.x, undefined);
    assert.equal(e.native.chat.style.x, undefined);
    e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("chat owners ignore retired branches and unrelated duplicate IDs while native owners are missing", () => {
    const e = fixture();
    e.native.chat.SetParent(e.retired);
    e.native.messages[0].SetParent(e.retired);
    e.native.messages[1].SetParent(e.retired);
    const unrelated = e.add(e.root, "UnrelatedComponent");
    const chat = e.add(unrelated, "Chat");
    const messages = e.add(unrelated, "Messages");
    const decoy = e.message(messages, "https://i.postimg.cc/fWfmvvBN/decoy.png");
    e.start(); e.clock.advance(3000);
    assert.equal(chat.style.x, undefined);
    assert.equal(e.imageFor(decoy), undefined);
    assert.equal(e.requests.length, 0);
    e.native.chat.SetParent(e.native.core);
    const current = e.add(e.native.team1, "Messages");
    const late = e.message(current, "https://i.postimg.cc/fWfmvvBN/late.png");
    e.clock.advance(600);
    assert.equal(e.native.chat.style.x, "30px");
    assert.ok(e.imageFor(late));
    e.stop(); assert.deepEqual(e.clock.errors, []);
});

test("image observation detects a middle label replacement with unchanged count and tail", () => {
    const e = fixture();
    const rows = Array.from({ length: 6 }, (_, i) => e.message(e.native.bottom, "https://i.postimg.cc/fWfmvvBN/" + i + ".png", true));
    e.start(); e.clock.advance(6000);
    const row = rows[1], oldImage = e.imageFor(row);
    row.label.SetParent(e.retired);
    row.label = e.add(row.host, "", [], "Label"); row.label.text = "https://i.postimg.cc/fWfmvvBN/middle.png";
    e.clock.advance(2700);
    assert.equal(oldImage.IsValid(), false);
    assert.ok(e.imageFor(row).requestedUrl.includes("middle.png"));
    e.stop(); assert.deepEqual(e.clock.errors, []);
});
