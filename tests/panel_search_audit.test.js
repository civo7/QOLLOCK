"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { scanSource } = require("../scripts/audit_panel_searches");

test("panel audit follows local aliases and reports fallback assignments and repeat searches", () => {
    const result = scanSource(`
        const { panel: P } = QOL.core;
        const scan = P.findTraverse;
        const resolver = QOL.panelCache.createIdResolver("TopBar", { ownerPath: [{ className: "HudCore" }] });
        function sample(hud) {
            let owner = resolver.resolve(hud);
            if (!owner) owner = hud;
            return scan(owner, "Readout");
        }
        function retry(top, hud) {
            return top.FindChild("Readout") || hud?.["FindChildTraverse"]("Readout");
        }
        function local(top) {
            const hits = top.FindChildrenWithClassTraverse("Readout") || [];
            return hits.length;
        }
        function floating(searchRoots, id) {
            for (let i = 0; i < searchRoots.length; i++) {
                const menuRoot = searchRoots[i];
                const menu = menuRoot.FindChildTraverse(id);
                if (menu) return menu;
            }
        }
    `);
    assert.deepEqual(result.functions.map(fn => fn.name), ["sample", "retry", "local", "floating"]);
    const alternate = result.findings.find(row => row.kind === "search-with-alternate-roots");
    assert.equal(alternate.function, "sample");
    assert.deepEqual(alternate.roots, ["resolver.resolve(hud)", "hud"]);
    const retry = result.findings.find(row => row.kind === "target-searched-from-multiple-roots");
    assert.deepEqual(retry.roots, ["top", "hud"]);
    assert.equal(result.findings.some(row => row.function === "local"), false);
    const indexed = result.findings.find(row => row.kind === "search-from-indexed-roots");
    assert.equal(indexed.function, "floating");
    assert.deepEqual(indexed.roots, ["searchRoots[i]"]);
    assert.ok(result.sites.some(row => row.kind === "breadcrumbs"));
});
