# HUD feature lifecycle

Start with [the registry](../panorama/scripts/core/ql_feature_registry.js)
and a neighboring manifest under `panorama/scripts/manifests/` with the same activation and cleanup needs.
Load feature scripts through `hud.xml` before `core/ql_app.js`. A shared
namespace does not load a script. Check XML callbacks and global registrations
before treating an unused-import or duplication report as deletion evidence.

## Registration and updates

1. Register a unique ID, settings dependencies, activation policy and `create(ctx)`.
   Use [catalog fields](ADDING_SETTINGS.md) for persistent controls. Keep the
   factory free of UI and scheduling side effects.
2. The app boots the registry against the flat `ConfigStore`.
   `ctx.config.view()` returns the live object—reading an undeclared key can work
   while its changes never reach your hook, so register every dependency.
   Custom `isEnabled` takes priority. Otherwise inspect `enableKey`, any of
   `enableKeys` and default activation. A controller that hides a native
   element may need to stay active when that element is hidden.
3. Attach work in `onEnable`. The instance becomes visible to registry queries
   only after successful enable. On failure the registry releases context
   subscriptions, calls available `onDisable` and cancels managed work by ID.
   A throwing factory leaves no instance to clean up.
4. `onSettingsChanged(payload)` runs on the surviving instance after activation
   checks. Read `payload.changes` for batches. Recompute settings-only inputs
   here. Preserve independent settings sharing a key.
5. On disable or source replacement, release [owned effects](HELPERS.md),
   stop work and invalidate pending results. Cleanup must tolerate partial setup.
   Keep callbacks synchronous. Own asynchronous operations separately and
   check both request and context before publishing.

## Events and schedules

`ctx.events.on/off` track callbacks by event and function. `emit` prefixes
outgoing names with the feature ID. The underlying [EventBus](../panorama/scripts/core/ql_event_bus.js)
dispatches a snapshot and isolates listener failures. Retiring a context
deactivates its wrappers. Raw events, schedules and external requests need
explicit cleanup.

[Scheduler](../panorama/scripts/core/ql_scheduler.js) takes seconds and a
feature ID in `createPollLoop(callback, rateSec, id)` and
`scheduleOnce(callback, delaySec, id)`. Keep the returned `stop` handle.
Poll `reschedule` changes the next interval without restarting an outstanding
tick. Client polls share a master timer and staggered due slots. Eligible
one-shots join that timer when work is active. The simulated clock has a
separate timing path. Neither requested rate nor slot predicts frame delivery.

A thrown scheduled callback emits `scheduler:error`. A recovery tick can reset
the streak. The registry suppresses an owner at its error threshold.
`getErrorCounts()` reports streaks, `getErrorTotals()` includes other failures
such as settings hook errors. Explicit disable and failed enable also suppress
automatic reactivation. Retry through explicit enable, a configured off/on
transition or a new session. Unrelated setting edits must not revive an owner.

Exercise real registration, partial enable, late and still-live replaced
panels, settings batches and rapid re-enable. See [tests](TESTING.md).
