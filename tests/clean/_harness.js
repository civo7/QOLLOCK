// Black-box test harness for QOLLOCK clean runtime tests.
// Tests verify observable outcomes only — never internal polling, cache paths or readback.
"use strict";

const sim = require("../../scripts/simulator/index.js");

function bootHud(options = {}) {
    const env = sim.createHud({ inHideout: false, boot: true, ...options });
    env.assertLoaded();
    return env;
}

function bootSettings(options = {}) {
    const clock = new sim.Clock(options.startMs || 1000);
    const doc = new sim.Document(clock);
    const escapeMenu = doc.create("CitadelHudEscapeMenu", { id: "EscapeMenu" });
    doc.root.addChild(escapeMenu);
    const win = doc.create("Panel", { id: "SettingsWindow" });
    escapeMenu.addChild(win);
    const header = doc.create("Panel", { id: "SettingsHeader" });
    win.addChild(header);
    header.addChild(doc.create("Button", { id: "CloseBtn" }));
    const body = doc.create("Panel", { id: "SettingsBody" });
    win.addChild(body);
    body.addChild(doc.create("Panel", { id: "SettingsList" }));

    const sandbox = new sim.Sandbox({ clock, doc, name: "settings" });
    sandbox.global.$.GetContextPanel = () => escapeMenu;
    const scripts = sim.layout.settingsScripts();
    if (scripts.missing.length > 0) {
        const list = scripts.missing.map((m) => `${m.src} (hud_escape_menu.xml:${m.line})`).join(", ");
        throw new Error(`hud_escape_menu.xml references missing scripts: ${list}`);
    }
    for (const s of scripts.scripts) sandbox.load(s.absPath);
    if (sandbox.loadErrors.length > 0) {
        const first = sandbox.loadErrors[0];
        const err = new Error(`Settings script failed to load: ${first.file}: ${first.error.message}`);
        err.cause = first.error;
        throw err;
    }
    return { clock, doc, sandbox, escapeMenu, root: doc.root };
}

module.exports = { bootHud, bootSettings, sim };
