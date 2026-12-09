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
