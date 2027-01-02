"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { execSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { bootSettings } = require("./_harness");

const REPO_ROOT = path.resolve(__dirname, "../..");
// Exact [QOL-4-1-1] payload produced by commit 9533c054 for the overrides below,
// so the test still runs cleanly on shallow clones without full git history.
const CODE_411_OVERRIDES = {
    SHOW_RANK: 1,
    ENABLE_BETTER_BUILDS: 1,
    MINIMAP_HERO_HEALTH_STYLE: 1,
    LANGUAGE: 1
};
const CODE_411_FIXTURE = "[QOL-4-1-1]:UQGSBJa_chQJBPwIuALtAUABBQktAQXoAZABc560sg";

function hasCommit(rev) {
    try {
        execSync(`git cat-file -e ${rev}^{commit}`, { cwd: REPO_ROOT, stdio: "ignore" });
        return true;
    } catch {
        return false;
    }
}

function build411SettingsCode(overrides) {
    const read411 = rel => execSync(`git show 9533c054:${rel}`, {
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
        vm.runInContext(read411(rel), ctx, { filename: `4.1.1:${rel}` });
    }
    const cfg = Object.assign({}, ctx.QOL_DEFAULT_CONFIG, overrides);
    const payload = ctx.QOL.settingsCode.serialize(cfg);
    return `[QOL-4-1-1]:${ctx.QOL.persistence.toBase64Url(payload)}`;
}

test("4.2.2 release metadata, update marker 14, native hud.xml, and clean 4.1.1/4.2.1 -> 4.2.2 upgrade path", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
    assert.equal(pkg.version, "4.2.2");

    const hudXml = fs.readFileSync(path.join(REPO_ROOT, "panorama/layout/hud.xml"), "utf8");
    assert.doesNotMatch(hudXml, /QOLRateSrc_|QOLRateMir_|QOLRateNull|ql_optimization/);

    const { sandbox, clock } = bootSettings();
    const { QOL, QOL_DEFAULT_CONFIG, QOL_SCHEMA_SEMVER } = sandbox.global;

    assert.equal(QOL.VERSION, "4.2.2");
    assert.equal(QOL.updateChecker.marker, 14);
    assert.equal(QOL_SCHEMA_SEMVER, "4.0.5");

    // Dead unshipped key must not exist in defaults, fields, or settings code dictionary.
    assert.equal(Object.prototype.hasOwnProperty.call(QOL_DEFAULT_CONFIG, "ENABLE_LAZY_STATS_PANEL"), false);
    assert.equal(QOL.settings.get("ENABLE_LAZY_STATS_PANEL"), null);

    // 1. Real 4.1.1 (9533c054) clipboard code imports cleanly into 4.2.2.
    const code411 = hasCommit("9533c054")
        ? build411SettingsCode(CODE_411_OVERRIDES)
        : CODE_411_FIXTURE;
    assert.equal(code411, CODE_411_FIXTURE);
    const imported411 = QOL.ui.modal.tryApplyImportStringWithDiagnostics(code411);
    assert.equal(imported411.ok, true);
    assert.equal(imported411.source, "settingsCode");
    assert.equal(imported411.candidateConfig.SHOW_RANK, 1);
    assert.equal(imported411.candidateConfig.ENABLE_BETTER_BUILDS, 1);
    assert.equal(imported411.candidateConfig.MINIMAP_HERO_HEALTH_STYLE, 1);

    // 2. Saved 4.1.1 CEF JSON envelope (schema 4.0.5) loads cleanly in 4.2.1.
    const envelope411 = JSON.stringify({
        schema: "4.0.5",
        data: { SHOW_RANK: 1, ENABLE_BETTER_BUILDS: 1, MINIMAP_SMALL_SIZE: 450 }
    });
    const loaded411 = QOL.codec.ReadSettingsEnvelope(envelope411);
    assert.equal(loaded411.SHOW_RANK, 1);
    assert.equal(loaded411.ENABLE_BETTER_BUILDS, 1);
    assert.equal(loaded411.MINIMAP_SMALL_SIZE, 450);

    // 3. 4.2.0 / 4.2.1 / 4.2.2 clipboard codes with legacy inert slots round-trip cleanly.
    const cfg422 = Object.assign({}, QOL_DEFAULT_CONFIG, {
        SHOW_RANK: 1,
        ENABLE_BETTER_BUILDS: 1,
        ENABLE_MINIMAP_ALWAYS_ON_MID_BOSS: 1
    });
    const code422 = `[QOL-${QOL.VERSION.replace(/\./g, "-")}]:${QOL.persistence.toBase64Url(QOL.settingsCode.serialize(cfg422))}`;
    assert.match(code422, /^\[QOL-4-2-2\]:/);
    const imported422 = QOL.ui.modal.tryApplyImportStringWithDiagnostics(code422);
    assert.equal(imported422.ok, true);
    assert.equal(imported422.candidateConfig.SHOW_RANK, 1);
    assert.equal(imported422.candidateConfig.ENABLE_BETTER_BUILDS, 1);

    assert.deepEqual(clock.errors, []);
});
