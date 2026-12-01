// scripts/simulator/layout.js
// =============================================================================
// Reads script load order straight out of the real Panorama layout files.
// =============================================================================
// Why this exists: the old harness (panorama/scripts/tools/qollock_smoke_test.js)
// hardcoded a 22-entry load order array that drifted from panorama/layout/hud.xml
// — it listed a phantom ql_update_checker.js, put ql_core.js last instead of
// before the features, never loaded core/ql_app.js at all (so nothing was ever
// booted), and loaded ~20 deliberately commented-out includes. Deriving the
// order from the XML makes that class of drift impossible.
// =============================================================================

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
