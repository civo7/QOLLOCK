# Better Builds

The Shop setting enables paul lock's [Better Build Browser](https://gamebanana.com/mods/725437)
in QOLLOCK. High MMR adds regional and player filters, build scores, author
cards, ability order and patch information. My Builds and Public Builds still
use the game's selector and list. The selected build in the shop gains an
update check. The browser settings control the optional views and automation.

## Ownership

- The HUD manifest publishes the QOLLOCK language on the common Panorama root.
  An empty attribute disables the feature. The manifest owns the shop service
  and retires both services before deleting their panels.
- The popup starts a session when the selector under `BuildsContent` has its
  own header, tabs, search entry, list and details. Temporary tabs dispatch the
  native filter event while the original tabs retain their XML actions.
  Preview and Use Build select the requested ID through the native selector.
  Confirmation requires the same active session, request and details ID.
  Closing, replacing the selector or changing language retires the session
  and restores native controls.
- `ql_better_builds/shop.xml` owns update checks, category fitting in the shop,
  quickbuy handling and optional sync. `ql_better_builds/worker.xml` owns the
  pool of native selectors, queued fetches, favourite actions and preference
  writes that can outlive one popup. Both layouts load in their own contexts.
  `sources.js` follows the direct children of the HUD, shop and popup owners.
  Category fitting also runs in the preview and restores the native heights
  on retirement.
- The HUD and dashboard overlay receives notifications and sync prompts.
  Its listener accepts the feature's carrier panels. The sync dialog and
  queue listener start on demand and are released when the shop retires.
  `messages.js` translates English templates through QOLLOCK's runtime
  catalogues before formatting numbers, plurals and inline controls.

## Data and side effects

The browser uses the upstream CEF relay at `https://relay.blackmore.academy/`.
The BG1 protocol carries requests for hero and player data, public build
information and browser preferences. Responses are matched by request ID
and assembled from numbered parts. The worker can also read the upstream
in-game data mirror when the relay is unavailable. The popup manager holds
session data. The relay saves browser choices separately from QOLLOCK's
settings export. The Shop toggle remains the only Better Builds field in
the QOLLOCK configuration.

The item note fix uses the game's copy action and can overwrite the system
clipboard. Automatic updates and quickbuy requeue can change the active
build and queue. These actions require their corresponding options.

Account sync is optional. Enabling it uses a temporary verification build
and a private sync key build. The site at `https://builds.blackmore.academy/`
receives the Steam ID, active and favourite builds, and private build names,
IDs and update times. Full private contents require a separate choice and
use the clipboard. Changes made on the site can be applied in game.
Use the browser's sync controls to unlink the account or remove shared data.
Turning off QOLLOCK's integration stops the local services and leaves saved
preferences and any existing site account in place.

## Verification

Run `node --test tests/better_builds.test.js` for the setting codec, separate
script contexts, simulated relay replies, native events, preference handling
and cleanup. The tracked HUD capture has no open browser. The standard HUD
profile covers the settings channel. Load the shop layout separately to
measure its lookups.

After maintainer compilation and repacking, check the live feed and mirror,
native popup and shop layout at different resolutions, keyboard and mouse
input, favourites, Use Build, update checks and category sizes. Confirm
preference persistence after restart. Only exercise clipboard replacement,
queue changes and account sync with the corresponding opt-in and a test
account suitable for real build changes.
