"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { gameplay, minimapHost, nativeHealthLabels } = require("./native_hud_fixture");
const { createHud } = require("../scripts/simulator");

function setup() {
    const env = createHud({ inHideout: false });
    env.assertLoaded();
    const Q = env.sandbox.global.QOL;
    Q.core.App.shutdown();
    return { ...env, Q, $: env.sandbox.global.$ };
}

// The fixture exercises lifetime logic, not native layout/composition.
function healthTree(env, healing) {
    const { $, root } = env;
    const health = $.CreatePanel("Panel", gameplay($, root), "health_and_abilities_container");
    const canvas = $.CreatePanel("Panel", health, "QOLHealthbarGeometry");
    const heartsRoot = $.CreatePanel("Panel", canvas, "MinecraftHeartsRoot");
    const hearts = $.CreatePanel("Panel", heartsRoot, "MinecraftHearts");
    nativeHealthLabels($, canvas, healing ? "500" : "100", "/ 1000");
    $.CreatePanel("Panel", canvas, "HudShieldsContainer");
    $.CreatePanel("Panel", canvas, "MinecraftTotemContainer");
    const content = $.CreatePanel("Panel", canvas, "HealthBarContent");
    const bars = $.CreatePanel("Panel", content, "hud_health_bars");
    const line = $.CreatePanel("Panel", bars, ""); line.AddClass("health_bar_line");
    const border = $.CreatePanel("Panel", line, ""); border.AddClass("health_bar_border");
    const healBar = healing ? $.CreatePanel("Panel", border, "pending_incoming_heal") : null;
    if (healBar) healBar.actuallayoutheight = 400;
    const heal = healing ? $.CreatePanel("Panel", healBar, "") : null;
    if (heal) { heal.AddClass("ProgressBarMiddle"); heal.actuallayoutheight = 0; }
    return { health, hearts, heal };
}

for (const hideoutClass of ["InHideout", "connectedToHideout"]) {
    for (const healing of [false, true]) {
        test(`healthbar stops ${healing ? "healing" : "low-health"} animation on ${hideoutClass} and recovers`, () => {
            const env = setup();
            const { Q, root, clock } = env;
            const initial = healthTree(env, healing);
            const cfg = { HEALTHBAR_TYPE: 5 };
            const feature = Q.core.FeatureRegistry.getManifest("ql_healthbar").create({ events: Q.core.EventBus, id: "ql_healthbar", config: { view: () => cfg } });
            feature.onEnable();
            clock.advance(150);
            if (initial.heal) {
                initial.heal.actuallayoutheight = 40;
                clock.advance(150);
            }
            const activeKey = healing ? "healing" : "lowHealth";
            assert.equal(Q.healthbar.mc.inspect()[activeKey], true, "actual variant must start an animation");
            assert.ok(Q.healthbar.mc.inspect().pendingAnimations > 0, "animation must have a pending managed callback");
            assert.ok(initial.hearts.GetChildCount() > 0);

            root.AddClass(hideoutClass);
            clock.advance(100);
            assert.equal(Q.healthbar.mc.inspect()[activeKey], false, "hideout must stop raw animation schedules");
            assert.equal(Q.healthbar.mc.inspect().pendingAnimations, 0);
            const work = Q.core.Scheduler.getWorkSnapshot().find(row => row.id === "ql_healthbar");
            assert.equal(work ? work.once : 0, 0, "hideout cancels every owned animation");

            initial.health.DeleteAsync(0);
            clock.advance(2000);
            const replacement = healthTree(env, healing);
            root.RemoveClass(hideoutClass);
            clock.advance(1000);
            if (replacement.heal) {
                replacement.heal.actuallayoutheight = 40;
                clock.advance(150);
            }
            assert.ok(replacement.hearts.GetChildCount() > 0, "same-size replacement must rebuild heart panels");
            assert.equal(Q.healthbar.mc.inspect()[activeKey], true, "next match must restart animation");
            assert.equal(Q.healthbar.mc.inspect().hearts, replacement.hearts.FindChildrenWithClassTraverse("HeartSlot").length);
            feature.onDisable();
            assert.equal(Q.healthbar.mc.inspect()[activeKey], false);
            assert.deepEqual(clock.errors, []);
            assert.equal(env.sandbox.messages.filter(line => /Error in|\[ERROR\]/.test(line)).length, 0);
        });
    }
}

test("Minecraft raw animation stops when its source disappears before the next HUD poll", () => {
    const env = setup();
    const { health } = healthTree(env, false);
    env.Q.healthbar.mc.update(env.root, { HEALTHBAR_TYPE: 5 }, env.clock.now(), true);
    assert.equal(env.Q.healthbar.mc.inspect().lowHealth, true);
    health.DeleteAsync(0);
    env.clock.advance(1000);
    assert.equal(env.Q.healthbar.mc.inspect().lowHealth, false);
    assert.equal(env.Q.healthbar.mc.inspect().pendingAnimations, 0);
    assert.equal(env.sandbox.messages.filter(line => /Error in|\[ERROR\]/.test(line)).length, 0);
    assert.deepEqual(env.clock.errors, []);
});

function minimapTree(env) {
    const host = minimapHost(env.$, env.root);
    const container = env.$.CreatePanel("Panel", host, "minimap_container");
    const inner = env.$.CreatePanel("Panel", container, "HudMinimapContainer");
    const map = env.$.CreatePanel("Panel", inner, "hud_minimap");
    const player = env.$.CreatePanel("Panel", map, "");
    player.AddClass("localplayer");
    player.AddClass("player");
    const image = env.$.CreatePanel("Image", player, "MainImage");
    image.style.preTransformRotate2d = "120deg";
    return { container, map };
}

for (const hideoutClass of ["InHideout", "connectedToHideout"]) {
    for (const mode of ["rotation", "flip", "overlay"]) {
        test(`compass ${mode} stops missing-map searches and repeated hide writes in ${hideoutClass}`, () => {
            const env = setup();
            const { Q, root, clock } = env;
            const initial = minimapTree(env);
            const cfg = {
                ENABLE_COMPASS: true, ENABLE_COMPASS_SPEED: true,
                MINIMAP_ROTATE_WITH_PLAYER: mode === "rotation", MINIMAP_FLIP: mode === "flip"
            };
            const feature = Q.core.FeatureRegistry.getManifest("ql_compass").create({ events: Q.core.EventBus, config: { view: () => cfg } });
            feature.onEnable();
            clock.advance(200);
            const overlay = root.FindChildTraverse("QOLCompassRoot");
            assert.equal(overlay.style.visibility, "visible");
            if (mode === "rotation") assert.ok(initial.map.style.preTransformRotate2d);
            assert.equal(initial.map.BHasClass("qol_minimap_flip_active"), mode === "flip");

            root.AddClass(hideoutClass);
            clock.advance(100);
            assert.equal(overlay.style.visibility, "collapse");
            assert.ok(!initial.map.style.preTransformRotate2d, "hideout releases owned rotation");
            assert.equal(initial.map.BHasClass("qol_minimap_flip_active"), false);
            assert.equal(initial.container.BHasClass("qol_minimap_flip_active"), false);
            initial.container.DeleteAsync(0);
            clock.advance(100);

            let traversals = 0;
            let writes = 0;
            const find = root.FindChildTraverse;
            root.FindChildTraverse = function(id) { traversals++; return find.call(this, id); };
            const style = overlay.style;
            overlay.style = new Proxy(style, { set(target, key, value) { writes++; target[key] = value; return true; } });
            clock.advance(2000);
            assert.equal(traversals, 0, "idle hideout must not search an absent minimap");
            assert.equal(writes, 0, "already-hidden overlay must not receive repeated style writes");
            root.FindChildTraverse = find;
            overlay.style = style;

            const replacement = minimapTree(env);
            root.RemoveClass(hideoutClass);
            clock.advance(1000);
            assert.equal(overlay.style.visibility, "visible");
            if (mode === "rotation") assert.ok(replacement.map.style.preTransformRotate2d);
            assert.equal(replacement.map.BHasClass("qol_minimap_flip_active"), mode === "flip");
            assert.equal(root.FindChildTraverse("QOLCompassDegree").text, "120°");
            feature.onDisable();
            assert.ok(!replacement.map.style.preTransformRotate2d);
            assert.equal(replacement.map.BHasClass("qol_minimap_flip_active"), false);
            assert.deepEqual(clock.errors, []);
            assert.equal(env.sandbox.messages.filter(line => /\[ERROR\]/.test(line)).length, 0);
        });
    }
}

test("compass starting in hideout does no discovery and wakes up for a match", () => {
    const env = setup();
    env.root.AddClass("connectedToHideout");
    let traversals = 0;
    const find = env.root.FindChildTraverse;
    env.root.FindChildTraverse = function(id) { traversals++; return find.call(this, id); };
    const feature = env.Q.core.FeatureRegistry.getManifest("ql_compass").create({ events: env.Q.core.EventBus,
        config: { view: () => ({ ENABLE_COMPASS: true }) }
    });
    feature.onEnable();
    env.clock.advance(2000);
    assert.equal(traversals, 0);
    env.root.FindChildTraverse = find;
    minimapTree(env);
    env.root.RemoveClass("connectedToHideout");
    env.clock.advance(1000);
    assert.equal(env.root.FindChildTraverse("QOLCompassRoot").style.visibility, "visible");
    feature.onDisable();
    assert.deepEqual(env.clock.errors, []);
});
