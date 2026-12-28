"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud, bootSettings } = require("./_harness.js");

test("Escape Menu does not spawn a CEF CitadelHTMLPanel at boot (lazy mount only)", () => {
    const settings = bootSettings();
    const bridge = settings.sandbox.global.QOL.core.storageBridge;
    assert.equal(bridge.getPanel(), null, "Escape Menu must not mount CitadelHTMLPanel until needed");
});

test("HUD disposes its CEF CitadelHTMLPanel once startup autoload completes", async () => {
    const hud = bootHud();
    const bridge = hud.sandbox.global.QOL.core.storageBridge;
    const panel = bridge.getPanel();
    assert.ok(panel, "HUD should mount temporary CitadelHTMLPanel for startup autoload");

    // Intercept SetURL to capture the outgoing fragment request ID
    let lastUrl = "";
    const origSetUrl = panel.SetURL?.bind(panel);
    panel.SetURL = (u) => { lastUrl = String(u || ""); origSetUrl?.(u); };

    // Simulate bridge ready + empty storage response from bridge.html
    bridge._onHtmlTitle(panel, "QOL_BRIDGE_READY:frag1:tok=0123456789abcdef0123456789abcdef");
    const match = /#(.+)$/.exec(lastUrl);
    assert.ok(match, "Expected autoload fragment request via SetURL");
    const msg = JSON.parse(decodeURIComponent(match[1]));
    const reqId = msg.a[1];
    bridge._onHtmlTitle(panel, "QOL_RES:" + JSON.stringify({ id: reqId, ok: true, data: "" }));

    await Promise.resolve();
    await Promise.resolve();
    assert.equal(bridge.getPanel(), null, "HUD must dispose CitadelHTMLPanel after startup autoload finishes");
});

test("Escape Menu disposes its lazy CEF panel once idle after saveSettings", async () => {
    const settings = bootSettings();
    const bridge = settings.sandbox.global.QOL.core.storageBridge;
    const panel = bridge.init(settings.escapeMenu, { autoload: false });
    assert.ok(panel);

    const reqIds = [];
    panel.SetURL = (u) => {
        const match = /#(.+)$/.exec(String(u || ""));
        if (!match) return;
        const msg = JSON.parse(decodeURIComponent(match[1]));
        if (msg.f === "save") reqIds.push({ id: msg.a[2], chunk: false });
        else if (msg.f === "saveChunk") reqIds.push({ id: msg.a[4], idx: msg.a[1], total: msg.a[2], chunk: true });
    };

    bridge._onHtmlTitle(panel, "QOL_BRIDGE_READY:frag1:tok=0123456789abcdef0123456789abcdef");
    const savePromise = bridge.saveStartupSettings(settings.sandbox.global.MOD_CONFIG);
    for (let guard = 0; guard < 30 && reqIds.length > 0; guard++) {
        const req = reqIds.shift();
        if (req.chunk && req.idx < req.total - 1) {
            bridge._onHtmlTitle(panel, "QOL_RES:" + JSON.stringify({ id: req.id, ok: true, savePartAck: req.idx }));
        } else {
            bridge._onHtmlTitle(panel, "QOL_RES:" + JSON.stringify({ id: req.id, ok: true, data: "ok" }));
        }
        await Promise.resolve();
    }
    await savePromise;
    assert.ok(bridge.getPanel(), "CEF panel remains warm briefly right after save");
    settings.clock.advance(5100);
    assert.equal(bridge.getPanel(), null, "Escape Menu must dispose CEF panel after idle grace period");
});

test("CEF arms once on dispatch and ignores duplicate titles during a multipart save", async () => {
    const { sandbox, clock } = bootSettings();
    const { QOL, $ } = sandbox.global;
    const transport = QOL.core.storageTransport;
    const panel = transport.init();
    transport._onHtmlTitle(panel, "QOL_BRIDGE_READY:frag1");
    const sent = [];
    panel.SetURL = url => sent.push(JSON.parse(decodeURIComponent(url.split("#")[1])));
    const schedule = $.Schedule;
    let timers = 0;
    $.Schedule = (delay, callback) => {
        if (delay === 5) timers++;
        return schedule(delay, callback);
    };
    const saved = transport.save("test", "x".repeat(2200));
    assert.equal(timers, 1);
    assert.equal(sent[0].f, "saveChunk");
    const id = sent[0].a[4];
    const queued = assert.rejects(transport.load("queued"), /timed out/);
    assert.equal(timers, 2);
    clock.advance(3000);
    const ack = "QOL_RES:" + JSON.stringify({ id, ok: true, savePartAck: 0, _seq: 1 });
    transport._onHtmlTitle(panel, ack);
    transport._onHtmlTitle(panel, ack);
    assert.equal(timers, 3);
    assert.equal(sent.length, 2);
    assert.equal(sent[1].a[1], 1);
    clock.advance(2100);
    await queued;
    transport._onHtmlTitle(panel, "QOL_RES:" + JSON.stringify({ id, ok: true, data: "ok", _seq: 2 }));
    await saved;
    assert.equal(sent.length, 2);
    assert.ok(transport.isIdle());
});
