"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { bootSettings } = require("./_harness");

const REPO_ROOT = path.resolve(__dirname, "../..");

function build411SettingsCode(overrides) {
    const readMain = rel => execSync(`git show origin/main:${rel}`, {
        cwd: REPO_ROOT,
        encoding: "utf8",
        maxBuffer: 20 * 1024 * 1024
    });
    const ctx = {
        console,
        $: { Msg: () => {}, Warning: () => {}, GetContextPanel: () => null }
    };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    for (const rel of [
        "panorama/scripts/core/ql_namespace.js",
        "panorama/scripts/ql_utils.js",
        "panorama/scripts/ql_shared_presets.js",
        "panorama/scripts/ql_settings_contract.js",
        "panorama/scripts/ql_settings_code.js",
        "panorama/scripts/ql_settings_persistence.js"
    ]) {
        vm.runInContext(readMain(rel), ctx, { filename: `origin/main:${rel}` });
    }
    const cfg = Object.assign({}, ctx.QOL_DEFAULT_CONFIG, overrides);
    const payload = ctx.QOL.settingsCode.serialize(cfg);
    return `[QOL-4-1-1]:${ctx.QOL.persistence.toBase64Url(payload)}`;
}

test("4.2.0 release metadata, update marker 11, and clean 4.1.1 -> 4.2.0 upgrade path", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
    assert.equal(pkg.version, "4.2.0");

    const { sandbox, clock } = bootSettings();
    const { QOL, QOL_DEFAULT_CONFIG, QOL_SCHEMA_SEMVER } = sandbox.global;

    assert.equal(QOL.VERSION, "4.2.0");
    assert.equal(QOL.updateChecker.marker, 11);
    assert.equal(QOL_SCHEMA_SEMVER, "4.0.5");

    // Dead unshipped key must not exist in defaults, fields, or settings code dictionary.
    assert.equal(Object.prototype.hasOwnProperty.call(QOL_DEFAULT_CONFIG, "ENABLE_LAZY_STATS_PANEL"), false);
    assert.equal(QOL.settings.get("ENABLE_LAZY_STATS_PANEL"), null);

    // 1. Real 4.1.1 (origin/main) clipboard code imports cleanly into 4.2.0.
    const code411 = build411SettingsCode({
        SHOW_RANK: 1,
        ENABLE_BETTER_BUILDS: 1,
        MINIMAP_HERO_HEALTH_STYLE: 1,
        LANGUAGE: 1
    });
    const imported411 = QOL.ui.modal.tryApplyImportStringWithDiagnostics(code411);
    assert.equal(imported411.ok, true);
    assert.equal(imported411.source, "settingsCode");
    assert.equal(imported411.candidateConfig.SHOW_RANK, 1);
    assert.equal(imported411.candidateConfig.ENABLE_BETTER_BUILDS, 1);
    assert.equal(imported411.candidateConfig.MINIMAP_HERO_HEALTH_STYLE, 1);
    assert.equal(imported411.candidateConfig.ENABLE_HUD_RATE_LIMIT, 0);
    assert.equal(imported411.candidateConfig.HUD_RATE_TOP_BAR, 2);
    assert.equal(imported411.candidateConfig.HUD_RATE_LOWER_HUD, 2);
    assert.equal(imported411.candidateConfig.HUD_RATE_MINIMAP, 3);

    // 2. Saved 4.1.1 CEF JSON envelope (schema 4.0.5, no HUD_RATE_* keys) loads cleanly in 4.2.0.
    const envelope411 = JSON.stringify({
        schema: "4.0.5",
        data: { SHOW_RANK: 1, ENABLE_BETTER_BUILDS: 1, MINIMAP_SMALL_SIZE: 450 }
    });
    const loaded411 = QOL.codec.ReadSettingsEnvelope(envelope411);
    assert.equal(loaded411.SHOW_RANK, 1);
    assert.equal(loaded411.ENABLE_BETTER_BUILDS, 1);
    assert.equal(loaded411.MINIMAP_SMALL_SIZE, 450);

    // 3. 4.2.0 exports [QOL-4-2-0]:... codes and round-trips all 4 new HUD rate limit keys.
    const cfg420 = Object.assign({}, QOL_DEFAULT_CONFIG, {
        ENABLE_HUD_RATE_LIMIT: 1,
        HUD_RATE_TOP_BAR: 1,
        HUD_RATE_LOWER_HUD: 3,
        HUD_RATE_MINIMAP: 2
    });
    const code420 = `[QOL-${QOL.VERSION.replace(/\./g, "-")}]:${QOL.persistence.toBase64Url(QOL.settingsCode.serialize(cfg420))}`;
    assert.match(code420, /^\[QOL-4-2-0\]:/);
    const imported420 = QOL.ui.modal.tryApplyImportStringWithDiagnostics(code420);
    assert.equal(imported420.ok, true);
    assert.equal(imported420.candidateConfig.ENABLE_HUD_RATE_LIMIT, 1);
    assert.equal(imported420.candidateConfig.HUD_RATE_TOP_BAR, 1);
    assert.equal(imported420.candidateConfig.HUD_RATE_LOWER_HUD, 3);
    assert.equal(imported420.candidateConfig.HUD_RATE_MINIMAP, 2);

    assert.deepEqual(clock.errors, []);
});
