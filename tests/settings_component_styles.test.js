"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseStyle } = require("../scripts/trace_style_sources");
const { readStyleSource } = require("./helpers/style_source");

function rules() {
  return parseStyle(
    readStyleSource("panorama/styles/ql_settings.css"),
    "settings",
  ).rules;
}

function declarations(selector) {
  return rules()
    .filter((rule) =>
      rule.selector.split(",").some((item) => item.trim() === selector),
    )
    .flatMap((rule) => rule.declarations);
}

test("theme switches retain their final compact geometry without historical size writes", () => {
  const values = declarations("#SettingsWindow .ThemeSwitchBtn");
  for (const [property, expected] of [
    ["min-width", "48px"],
    ["max-width", "48px"],
    ["height", "21px"],
    ["min-height", "21px"],
    ["max-height", "21px"],
  ]) {
    const writes = values.filter((item) => item.property === property);
    assert.equal(writes.length, 1, `${property} has one current owner`);
    assert.equal(writes[0].value, expected);
  }
});

test("base components have named owners rather than historical presentation passes", () => {
  const folder = path.resolve(__dirname, "../panorama/styles/settings");
  const sheets = fs
    .readdirSync(folder)
    .filter((name) => name.endsWith(".css"))
    .map((name) => ({
      name,
      rules: parseStyle(fs.readFileSync(path.join(folder, name), "utf8"), name)
        .rules,
    }));
  for (const [selector, owner] of [
    ["#SettingsWindow .ThemeSwitchBtn", "controls.css"],
    ["#SettingsWindow .SegmentBtn", "controls.css"],
    [".SupportCtaBtn", "support.css"],
    [".PresetGridBtn", "tiles.css"],
    [".SupportThanksPlaque", "tiles.css"],
  ]) {
    const owners = sheets
      .filter((sheet) =>
        sheet.rules.some((rule) =>
          rule.selector.split(",").some((item) => item.trim() === selector),
        ),
      )
      .map((sheet) => sheet.name);
    assert.deepEqual(owners, [owner], selector);
  }
});

test("retired surfaces leave no branches while current config icon actions keep their IDs", () => {
  const selectors = rules().flatMap((rule) => rule.selector.split(","));
  const retired =
    /[.#](?:BuildSaveConfirm[\w-]*|OptimizeFilterModal[\w-]*|CommunityPresetHint[\w-]*|TestSkyrunnerActionBtn|ConfigSaveBuildBtn|ConfigSkyrunnerBtn|ConfigClearBuildBtn|ExportModalContainer|ExportTextEntry|TabActionBtn)(?![\w-])/;
  assert.ok(selectors.every((selector) => !retired.test(selector)));
  assert.ok(selectors.some((selector) => /#ConfigCopyBtn\b/.test(selector)));
  assert.ok(selectors.some((selector) => /#ConfigApplyBtn\b/.test(selector)));
  assert.ok(
    selectors.every(
      (selector) => !/\.(?:ConfigCopyBtn|ConfigApplyBtn)\b/.test(selector),
    ),
  );
});
