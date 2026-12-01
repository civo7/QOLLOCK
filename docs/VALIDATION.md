# API validation and offline CI

`npm run check:api` parses runtime JavaScript with the installed ESLint parser and compares static command/event names against `scripts/data/game_api_registry.json`. It needs only the checked-in registry and npm development dependencies, not game binaries or a game installation.

## What fails the gate

- Unknown static commands, including the second argument of `$.DispatchEvent("CitadelConCommand", "...")` and the first argument of `DispatchCitadelConCommand` / `dispatchCitadelConCommand` wrappers.
- Unknown static names in `$.DispatchEvent`, `$.RegisterEventHandler`, and `$.RegisterForUnhandledEvent`. A `Citadel` prefix does not grant acceptance.
- JavaScript parse errors, missing or malformed registry sections, an unreadable scan directory, or a scan with no JavaScript files.

These cases return exit status 1. Static string concatenations, expression-free template literals, multiline calls, optional calls, and string-key member access are inspected. Command chains separated by semicolons/newlines are checked individually; separators inside quoted console arguments are preserved. Comments and string examples are not treated as executable calls.

## Warnings and limits

Dynamic command/event expressions are reported as `UNVERIFIED_DYNAMIC_*`, not successful validation. The checker does not resolve variables, arbitrary wrappers/aliases, nested console command languages (such as bind/alias payloads), or template expressions. It does not scan XML handlers, generated JavaScript, or excluded `tools`, `legacy`, and `node_modules` directories. Known cheat commands are warnings because a sandbox-only call can be intentional; callers still need context review.

A registry match establishes only that a name appears in the stored source evidence. Some registry entries come from DLL strings or official global functions, which do not prove that an event can be dispatched, that its signature matches, or that it is available in the running game version. The checker never claims complete engine verification. It does not inspect arbitrary direct engine function calls.

One existing compatibility probe remains explicitly unverified: `$.RegisterForUnhandledEvent("CitadelUserMsg_ForceShopClosed", ...)` in `panorama/scripts/core/ql_app.js`. The local client dump contains `CCitadelUserMsg_ForceShopClosed` at `strings_dump/client.dll.strings.txt:13225`, which is a protocol/C++ type and does **not** verify a Panorama event. This existing optional listener reports `UNVERIFIED_COMPATIBILITY_PROBE`. The exception does not cover dispatches or another file. The normal `CitadelExitUpgradeShop` listener remains separate.

`HTMLTitle` was added with exact-name evidence from `strings_dump/panoramauiclient.dll.strings.txt:1752` on 2026-09-26. The extractor now includes this name when present in that dump; previously it loaded but ignored this DLL's strings. The rest of the registry retains its original extraction metadata. Registry generation via `scripts/extract_game_api.js` is a maintainer task using local game data; CI never runs it.

`ClientUI_FireOutput` has exact-name evidence in the installed Deadlock
`client.dll`. The string dispatch and unhandled listener signatures follow the
[UMM integration](https://xaohs.github.io/universal-mod-manager/authors/integration/).
The simulator models the broadcast between the HUD and Escape Menu realms.

`GlobalClassChanged` comes from GameTracking-Deadlock's
`game/citadel/bin/win64/client_strings.txt` at `55463416`. In the installed
`client.dll` (SHA-256 `4b24981cef32b0ef862aff29f77197ac7857b4dbe7bbfb839dee33b45a655375`),
the registration at RVA `0x1b2c45` has two arguments. The `gDetailView` update
at `0x5eed4f` calls the global-class setter, which updates listeners and dispatches
the untargeted event at `0x1ac860f`. The event's symbol argument is marshalled as
a JavaScript string and the second argument is a boolean. App uses the class
name as a filter; consumers read current panel state after notification.

`CitadelColorPickerColorChanged` was added on 2026-10-13 with exact ASCII-name
evidence at byte offset 45853624 in the installed `client.dll`. Its RGB callback
and `HexValue`/`TextEntryChanged` seeding follow HP Bars v2 in
`Hantu-Raya/Deadlock-mods-collection` at `e3a97015` (`origin/main`). The extracted
native `citadel_ui_color_picker.xml` supplies the panel and child IDs. This
source evidence and the offline callback tests do not verify native input or
rendering in QOLLOCK; the maintainer must check them after compile/repack.

`citadel_crosshair_enable_clip_status` was added on 2026-10-24 from
GameTracking's `DumpSource2/convars.txt`: a client release convar with a false
default. Native `hud_hero_testing.xml` and `hud_escape_menu.xml` dispatch
`CitadelConCommand` with one command string. The maintainer also confirmed in
client that enabling this convar starts the native magazine renderer; offline
tests cover QOLLOCK's toggle/default command lifecycle, not native rendering.

## Regression tests and CI

`node --test tests/game_api_validator.test.js` checks known/unknown calls, comments, multiline calls, dynamic warnings, the scoped compatibility exception, and real CLI exit statuses. CLI fixtures use an isolated temporary registry/directory and do not require `G:` or `D:` game data.

`.github/workflows/test.yml` runs `npm ci` and `npm test` on pushes, pull requests, and manual dispatch with read-only repository permissions. It also runs the Python `*_automation_test.py` suites and `tests/updater_worker.test.mjs`; a separate Windows job runs isolated builder regressions on Windows PowerShell 5.1 and PowerShell 7. These extra checks are not included in `npm test`. Node 24 satisfies the checked-in ESLint 10 engine requirement (`^20.19.0 || ^22.13.0 || >=24`). Dependency installation needs the npm registry; the checks themselves need no running game, DLL extraction, VPK build, or publishing credentials. Local passage does not establish that the hosted workflow has run.
