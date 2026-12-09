"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");
const { auditQuickbuy } = require("../../scripts/audit_runtime_lifecycle.js");

describe("Clean runtime hot-path performance guards", () => {
    it("findShownGameplayHud performs zero panel.visible reads (avoids sync Panorama ApplyStyles)", () => {
        const env = bootHud();
        const QOL = env.sandbox.global.QOL;
        const hud = env.doc.root.FindChildTraverse("Hud") || env.doc.root;
        let core = null;
        for (let i = 0; i < hud.GetChildCount(); i++) {
            const c = hud.GetChild(i);
            if (c && c.BHasClass("HudCore")) { core = c; break; }
        }
        if (!core) {
            core = env.doc.create("Panel", { id: "HudCore" });
            core.AddClass("HudCore");
            hud.addChild(core);
        }
        const gameplayHud = core.FindChild("gameplay_hud") ||
            env.doc.create("Panel", { id: "gameplay_hud" });
        if (!gameplayHud.GetParent()) core.addChild(gameplayHud);

        let visibleReads = 0;
        for (const panel of [hud, gameplayHud]) {
            const orig = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(panel), "visible");
            Object.defineProperty(panel, "visible", {
                configurable: true,
                get() {
                    visibleReads++;
                    return orig && orig.get ? orig.get.call(this) : true;
                },
                set(v) {
                    if (orig && orig.set) orig.set.call(this, v);
                },
            });
        }

        hud.AddClass("joined_team");
        for (let i = 0; i < 20; i++) {
            const shown = QOL.core.hud.findShownGameplayHud(hud);
            assert.equal(shown, gameplayHud);
        }
        assert.equal(visibleReads, 0, `expected 0 panel.visible reads, got ${visibleReads}`);

        hud.AddClass("gShopOpen");
        assert.equal(QOL.core.hud.findShownGameplayHud(hud), null);
        assert.equal(visibleReads, 0, `expected 0 panel.visible reads when shop open, got ${visibleReads}`);
    });

    it("hud_quickbuy_total_summary performs zero redundant SetImage calls on steady ticks", () => {
        const result = auditQuickbuy({ cycles: 1, active: true });
        assert.deepEqual(result.failures, []);
        const fresh = result.phases[0];
        const redundant = fresh.images.calls - fresh.images.changed;
        assert.equal(redundant, 0, `expected 0 redundant SetImage calls, got ${redundant}/${fresh.images.calls}`);
    });
});
