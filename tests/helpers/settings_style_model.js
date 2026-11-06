"use strict";

// Source-only model for the selector subset used by QOLLOCK settings.
// Does not perform native parsing, inheritance, layout, animation or rendering.
// Native defaults remain explicit unknowns rather than inferred browser values.
function compound(s) {
  const type = /^[\w-]+|^\*/.exec(s)?.[0] || null;
  const ids = [],
    classes = [],
    pseudo = [],
    not = [];
  const rx = /([.#])([\w-]+)|:([\w-]+)(?:\(([^)]*)\))?/g;
  let cursor = type?.length || 0;
  for (const m of s.matchAll(rx)) {
    if (m.index !== cursor) throw new Error("Unsupported settings selector: " + s);
    cursor = m.index + m[0].length;
    if (m[1] === "#") ids.push(m[2]);
    else if (m[1] === ".") classes.push(m[2]);
    else if (m[3] === "not") not.push(compound(m[4]));
    else {
      if (
        ![
          "first-child",
          "last-child",
          "nth-child",
          "hover",
          "focus",
          "active",
          "selected",
          "disabled",
        ].includes(m[3])
      )
        throw new Error("Unsupported pseudo-state: " + m[3]);
      if (m[3] === "nth-child" && !/^\d+$/.test(m[4]))
        throw new Error("Unsupported nth-child expression");
      pseudo.push([m[3], m[4]]);
    }
  }
  if (!s || cursor !== s.length)
    throw new Error("Unsupported settings selector: " + s);
  const specificity = [
    ids.length,
    classes.length + pseudo.length,
    type && type !== "*" ? 1 : 0,
  ];
  for (const n of not)
    for (let i = 0; i < 3; i++) specificity[i] += n.specificity[i];
  return { type, ids, classes, pseudo, not, specificity };
}
function compile(s) {
  if (/[\[\]\\+~]/.test(s))
    throw new Error("Unsupported settings selector: " + s);
  const tokens = s
    .trim()
    .replace(/\s*>\s*/g, " > ")
    .split(/\s+/);
  const parts = [];
  let relation = " ";
  for (const token of tokens) {
    if (token === ">") {
      relation = ">";
      continue;
    }
    parts.push({ c: compound(token), relation });
    relation = " ";
  }
  const specificity = [0, 0, 0];
  for (const p of parts)
    for (let i = 0; i < 3; i++) specificity[i] += p.c.specificity[i];
  const last = parts.at(-1).c;
  return {
    source: s,
    parts,
    specificity,
    index: last.ids.length
      ? "#" + last.ids[0]
      : last.classes.length
        ? "." + last.classes[0]
        : last.type || "*",
  };
}
function matchCompound(c, p, states) {
  const state =
    states instanceof Map ? states.get(p?._uid) || new Set() : states;
  if (!p) return false;
  if (c.type && c.type !== "*" && c.type !== p.paneltype) return false;
  if (
    c.ids.some((id) => id !== p.id) ||
    c.classes.some((name) => !p._classes.has(name))
  )
    return false;
  if (c.not.some((n) => matchCompound(n, p, states))) return false;
  for (const [name, arg] of c.pseudo) {
    const siblings = p._parent?._children || [p];
    if (name === "first-child" && siblings[0] !== p) return false;
    if (name === "last-child" && siblings.at(-1) !== p) return false;
    if (name === "nth-child" && siblings.indexOf(p) + 1 !== Number(arg))
      return false;
    if (
      ["hover", "focus", "active", "selected"].includes(name) &&
      !state.has(name)
    )
      return false;
    if (name === "disabled" && !state.has(name) && p.enabled !== false)
      return false;
  }
  return true;
}
function matches(selector, p, state) {
  const ps = selector.parts;
  function find(i, node) {
    if (!matchCompound(ps[i].c, node, state)) return false;
    if (i === 0) return true;
    if (ps[i].relation === ">") return find(i - 1, node._parent);
    for (let a = node._parent; a; a = a._parent)
      if (find(i - 1, a)) return true;
    return false;
  }
  return find(ps.length - 1, p);
}
function slots(p) {
  if (["padding", "margin"].includes(p))
    return ["top", "right", "bottom", "left"].map((s) => p + "-" + s);
  if (p === "align") return ["horizontal-align", "vertical-align"];
  if (p === "border")
    return ["top", "right", "bottom", "left"].flatMap((s) =>
      ["width", "style", "color"].map((x) => "border-" + s + "-" + x),
    );
  if (/^border-(top|right|bottom|left)$/.test(p))
    return ["width", "style", "color"].map((x) => p + "-" + x);
  if (p === "border-color")
    return ["top", "right", "bottom", "left"].map(
      (s) => "border-" + s + "-color",
    );
  return [p];
}
function words(value) {
  const result = [];
  let start = 0,
    depth = 0;
  for (let i = 0; i <= value.length; i++) {
    if (value[i] === "(") depth++;
    else if (value[i] === ")") depth--;
    if (i === value.length || (!depth && /\s/.test(value[i]))) {
      if (value.slice(start, i).trim())
        result.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  return result;
}
function project(d) {
  const p = d.property,
    v = d.value.replace(/\s*!important\s*$/, "");
  const out = [];
  if (["padding", "margin"].includes(p)) {
    const a = words(v),
      vals = [a[0], a[1] || a[0], a[2] || a[0], a[3] || a[1] || a[0]];
    for (let i = 0; i < 4; i++) out.push([slots(p)[i], vals[i]]);
  } else if (p === "align") {
    const a = words(v);
    out.push(["horizontal-align", a[0]], ["vertical-align", a[1] || a[0]]);
  } else if (p === "border" || /^border-(top|right|bottom|left)$/.test(p)) {
    const a = words(v),
      width = a[0],
      style = a[1] || "<native-default>",
      color = a.slice(2).join(" ") || "<native-default>";
    for (const slot of slots(p))
      out.push([
        slot,
        slot.endsWith("width") ? width : slot.endsWith("style") ? style : color,
      ]);
  } else for (const slot of slots(p)) out.push([slot, v]);
  return out;
}

function engine(rules, trace = false) {
  const index = new Map();
  let order = 0;
  for (const r of rules) {
    for (const s of r.selectors) {
      const selector = compile(s),
        entry = { selector, ds: r.ds, order };
      if (!index.has(selector.index)) index.set(selector.index, []);
      index.get(selector.index).push(entry);
    }
    order++;
  }
  return (panel, state) => {
    const keys = [
      "*",
      panel.paneltype,
      "#" + panel.id,
      ...[...panel._classes].map((c) => "." + c),
    ];
    const entries = keys
      .flatMap((k) => index.get(k) || [])
      .filter((e) => matches(e.selector, panel, state));
    entries.sort((a, b) => {
      for (let i = 0; i < 3; i++) {
        const d = a.selector.specificity[i] - b.selector.specificity[i];
        if (d) return d;
      }
      return a.order - b.order;
    });
    const values = new Map();
    for (const important of [false, true])
      for (const e of entries)
        for (const d of e.ds)
          if (/!important\s*$/.test(d.value) === important)
            for (const [slot, value] of project(d))
              values.set(
                slot,
                slot + "=" + value + (trace ? " @ " + e.selector.source : ""),
              );
    return JSON.stringify([...values].sort((a, b) => a[0].localeCompare(b[0])));
  };
}
module.exports = { compile, matches, engine, project };
