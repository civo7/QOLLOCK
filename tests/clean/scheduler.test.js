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
