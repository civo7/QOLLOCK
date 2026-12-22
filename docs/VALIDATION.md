# API validation

`npm run check:api` [parses runtime JS](../scripts/validate_game_api_usage.js)
against the [checked-in registry](../scripts/data/game_api_registry.json).
Unknown static commands or events, invalid JS, bad registry data and
empty or unreadable scans fail the gate.

- Check dispatch, targeted and unhandled listeners. For `CitadelConCommand`
  inspect the second argument, or the first in the supported command wrappers.
  Static concatenations and expression-free templates count. Command chains
  split outside quotes.
- Review cheat warnings and `UNVERIFIED_DYNAMIC_*` manually. Variables,
  arbitrary aliases, nested console languages, XML handlers and direct engine
  calls need separate evidence. A registry hit alone cannot establish
  dispatchability, signature or availability on the current build.

The checker retains a narrow compatibility exception for `CitadelUserMsg_ForceShopClosed`
in `core/ql_app.js`. The current app listens to `CitadelExitUpgradeShop`.
A protocol type alone cannot justify adding a Panorama listener.

## Historical name and signature evidence

These observations are build-specific. Check current sources before reuse.

`HTMLTitle` appears in `strings_dump/panoramauiclient.dll.strings.txt:1752` (2026-09-26).
Regenerating registry evidence with `scripts/extract_game_api.js` requires
maintainer game data. CI uses the checked-in snapshot.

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
name as a filter. Consumers read current panel state after notification.

`CitadelColorPickerColorChanged` was added on 2026-10-13 with exact ASCII-name
evidence at byte offset 45853624 in the installed `client.dll`. Its RGB callback
and `HexValue`/`TextEntryChanged` seeding follow HP Bars v2 in
`Hantu-Raya/Deadlock-mods-collection` at `e3a97015` (`origin/main`). The extracted
native `citadel_ui_color_picker.xml` supplies the panel and child IDs. Verify native input and rendering in the client after compilation.

`citadel_crosshair_enable_clip_status` was added on 2026-10-24 from
GameTracking's `DumpSource2/convars.txt`: a client release convar with a false
default. Native `hud_hero_testing.xml` and `hud_escape_menu.xml` dispatch
`CitadelConCommand` with one command string. The maintainer also confirmed in
client that enabling this convar starts the native magazine renderer. Recheck rendering in the client after changes.

See [offline checks](TESTING.md) for CI coverage.
