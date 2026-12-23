// Read the XML include order so the simulator boots the same scripts as Panorama.

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const layoutScripts = require("../../tools/panorama/layout_scripts.cjs");

const REPO_ROOT = path.resolve(__dirname, "..", "..");

function resolveScriptSrc(src) {
    return layoutScripts.resolveScriptSrc(src, REPO_ROOT);
}

function parseLayoutScriptSource(raw, layoutPath, existsAt = fs.existsSync) {
    return layoutScripts.parseLayoutScriptSource(raw, layoutPath, {
        root: REPO_ROOT, existsAt, requireScripts: true
    });
}

function parseLayoutScripts(layoutPath) {
    return parseLayoutScriptSource(fs.readFileSync(layoutPath, "utf8"), layoutPath);
}

const HUD_LAYOUT = path.join(REPO_ROOT, "panorama", "layout", "hud.xml");
const SETTINGS_LAYOUT = path.join(REPO_ROOT, "panorama", "layout", "hud_escape_menu.xml");

function hudScripts() {
    return parseLayoutScripts(HUD_LAYOUT);
}

function settingsScripts() {
    return parseLayoutScripts(SETTINGS_LAYOUT);
}

module.exports = {
    REPO_ROOT,
    HUD_LAYOUT,
    SETTINGS_LAYOUT,
    stripXmlComments: layoutScripts.stripXmlComments,
    resolveScriptSrc,
    parseLayoutScripts,
    parseLayoutScriptSource,
    hudScripts,
    settingsScripts,
};
