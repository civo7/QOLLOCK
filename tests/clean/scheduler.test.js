"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { bootHud } = require("./_harness.js");

test("changing poll rate inside a tick keeps a single chain until cancellation", () => {
    const { sandbox, clock } = bootHud();
    const calls = [];
    const start = clock.now();
    const loop = sandbox.global.QOL.core.Scheduler.createPollLoop(() => {
        calls.push(clock.now() - start);
        loop.reschedule(0.1);
    }, 0.2, "poll_rate_test");
    clock.advance(501);
    loop.stop();
    clock.advance(500);
    assert.deepEqual(calls, [200, 300, 400, 500]);
});

test("an external rate change preserves the pending tick and affects the next delay", () => {
    const { sandbox, clock } = bootHud();
    const calls = [];
    const start = clock.now();
    const loop = sandbox.global.QOL.core.Scheduler.createPollLoop(
        () => calls.push(clock.now() - start), 0.2, "poll_rate_test"
    );
    clock.advance(50);
    loop.reschedule(0.1);
    clock.advance(260);
    loop.stop();
    assert.deepEqual(calls, [200, 300]);
});

test("multiple active poll loops share a single master $.Schedule timer and clean up on stop", () => {
    const { sandbox, clock } = bootHud();
    const S = sandbox.global.QOL.core.Scheduler;
    S.cancelAll();
    const baselinePending = clock.pendingCount();
    const hits = { a: 0, b: 0, c: 0 };
    const a = S.createPollLoop(() => { hits.a++; }, 0.1, "coalesce_a");
    const b = S.createPollLoop(() => { hits.b++; }, 0.2, "coalesce_b");
    const c = S.createPollLoop(() => { hits.c++; }, 0.2, "coalesce_c");
    assert.equal(S.getActiveCount(), 3);
    assert.equal(clock.pendingCount() - baselinePending, 1, "3 poll loops should share 1 master timer");
    clock.advance(401);
    assert.deepEqual(hits, { a: 4, b: 2, c: 2 });
    a.stop(); b.stop(); c.stop();
    assert.equal(S.getActiveCount(), 0);
    assert.equal(clock.pendingCount(), baselinePending, "master timer should cancel when 0 loops remain");
});

test("cancelling the next deadline leaves no empty master wake-up", () => {
    const { sandbox, clock } = bootHud();
    const S = sandbox.global.QOL.core.Scheduler;
    S.cancelAll();
    const start = clock.now();
    const calls = [];
    const nearest = S.createPollLoop(() => calls.push("cancelled"), 0.1, "nearest");
    const later = S.createPollLoop(() => calls.push(clock.now() - start), 0.3, "later");
    nearest.stop();
    const fired = clock.stats.fired;
    clock.advance(299);
    assert.deepEqual(calls, []);
    assert.equal(clock.stats.fired, fired, "the native timer did not wake for a cancelled deadline");
    clock.advance(1);
    assert.deepEqual(calls, [300]);
    later.stop();
});

test("profiling keeps virtual time but dispatches on the client grid", () => {
    const { createProfiledHud } = require("../../scripts/simulator/perf/profile.js");
    const { sandbox, clock } = createProfiledHud({ enableAll: false, warmupMs: 0 });
    const scheduler = sandbox.global.QOL.core.Scheduler;
    const calls = [];
    const loop = scheduler.createPollLoop(() => calls.push(sandbox.eval("Date.now()")), 0.125, "grid_probe");
    clock.advance(600);
    loop.stop();
    assert.ok(calls.length >= 3);
    assert.ok(calls.every(t => t % 50 === 0));
    assert.equal(clock.now(), sandbox.eval("Date.now()"));
    assert.deepEqual(clock.errors, []);
});

test("purchase and crosshair scans stay on separate ticks on both client grids", () => {
    const { createProfiledHud } = require("../../scripts/simulator/perf/profile.js");
    const { sandbox, clock } = createProfiledHud({ enableAll: false, warmupMs: 0 });
    const scheduler = sandbox.global.QOL.core.Scheduler;
    const ids = ["ql_recent_purchases", "ql_crosshair_stats"];
    for (const fast of [false, true]) {
        for (const order of [ids, ids.slice().reverse()]) {
            scheduler.cancelAll();
            if (fast) scheduler.createPollLoop(() => {}, 0.05, "ql_compass");
            const calls = [[], []];
            scheduler.createPollLoop(() => calls[0].push(clock.now()), 0.2, order[0]);
            for (let i = 0; i < 3; i++) scheduler.createPollLoop(() => {}, 0.2, "filler_" + i);
            scheduler.createPollLoop(() => calls[1].push(clock.now()), 0.2, order[1]);
            clock.advance(2200);
            for (const ticks of calls) {
                assert.ok(ticks.length >= 10);
                assert.ok(ticks.slice(1).every((time, i) => time - ticks[i] === 200));
            }
            assert.ok(calls[0].every(t => !calls[1].includes(t)));
        }
    }
    scheduler.cancelAll();
    assert.deepEqual(clock.errors, []);
});
