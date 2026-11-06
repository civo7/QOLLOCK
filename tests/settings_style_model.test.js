"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { Document } = require("../scripts/simulator/panel");
const { engine, compile, matches } = require("./helpers/settings_style_model");

const rule = (selector, declarations) => ({
  selectors: [selector],
  ds: Object.entries(declarations).map(([property, value]) => ({
    property,
    value,
  })),
});
const values = (evaluate, panel, states = new Set()) =>
  Object.fromEntries(JSON.parse(evaluate(panel, states)));

test("settings style model distinguishes row hover from input focus and subject hover", () => {
  const doc = new Document();
  const row = doc.create("Panel", { classes: ["SettingRow"] });
  const input = doc.create("TextEntry", { classes: ["ValueInput"] });
  const contents = doc.create("Label", { id: "TextEntryContents" });
  row.addChild(input);
  input.addChild(contents);
  const evaluate = engine([
    rule(".ValueInput", { color: "white" }),
    rule(".SettingRow:hover .ValueInput", { color: "red" }),
    rule(".ValueInput:hover", { color: "blue" }),
    rule(".ValueInput:focus #TextEntryContents", { color: "green" }),
  ]);
  const state = new Map([
    [row._uid, new Set(["hover"])],
    [input._uid, new Set(["focus"])],
  ]);
  assert.equal(values(evaluate, input, state).color, "color=red");
  assert.equal(values(evaluate, contents, state).color, "color=green");
  assert.equal(values(evaluate, input).color, "color=white");
});

test("settings style model normalizes supported shorthands before comparing winners", () => {
  const panel = new Document().create("Panel", { classes: ["Example"] });
  const evaluate = engine([
    rule(".Example", {
      margin: "1px 2px 3px 4px",
      padding: "0px",
      align: "left center",
      border: "1px solid rgba(1, 2, 3, 0.5)",
    }),
    rule(".Example", { "margin-bottom": "0px", "border-left-color": "white" }),
  ]);
  const result = values(evaluate, panel);
  assert.equal(result["margin-top"], "margin-top=1px");
  assert.equal(result["margin-right"], "margin-right=2px");
  assert.equal(result["margin-bottom"], "margin-bottom=0px");
  assert.equal(result["margin-left"], "margin-left=4px");
  assert.equal(result["padding-bottom"], "padding-bottom=0px");
  assert.equal(result["vertical-align"], "vertical-align=center");
  assert.equal(
    result["border-right-color"],
    "border-right-color=rgba(1, 2, 3, 0.5)",
  );
  assert.equal(result["border-left-color"], "border-left-color=white");
});

test("settings style model preserves priority, source ties and negation semantics", () => {
  const panel = new Document().create("Label", {
    id: "Other",
    classes: ["Text"],
  });
  assert.deepEqual(compile(".Text:not(#Excluded)").parts.at(-1).c.ids, []);
  assert.equal(
    matches(compile(".Text:not(#Excluded)"), panel, new Set()),
    true,
  );
  const evaluate = engine([
    rule("#Other", { color: "red" }),
    rule(".Text", { color: "blue !important" }),
    rule("#Other", { width: "10px" }),
    rule("#Other", { width: "20px" }),
  ]);
  assert.equal(values(evaluate, panel).color, "color=blue");
  assert.equal(values(evaluate, panel).width, "width=20px");
});

test("settings style model refuses unsupported syntax instead of silently matching it", () => {
  for (const selector of [
    ".A:is(.B)",
    ".A:made-up",
    ".A[x=1]",
    ".A + .B",
    ".A:nth-child(2n+1)",
    ".A!unexpected",
    ".A:not()",
    "",
  ]) {
    assert.throws(() => compile(selector), /Unsupported/);
  }
});
