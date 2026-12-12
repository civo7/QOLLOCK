# `panorama/scripts/core/ql_hero_probe.js`

## Purpose
Provides read-only native pregame/crosshair/top-bar hero evidence for the FG portrait.
It owns no configuration, confirmation history, schedules or shop/build actions.

## Dependencies
- `panorama/scripts/core/ql_namespace.js` (`QOL.core.heroProbe`)
- `panorama/scripts/core/ql_panel_helpers.js` (`QOL.core.panel`)
- `panorama/scripts/core/ql_hud.js` (`QOL.core.hud.getLiveTopBarRosters`)
- `panorama/scripts/ql_panelcache.js` (`QOL.panelCache`, available when readers are created)

## Key Interface (`QOL.core.heroProbe`)
- `createReader()`: Creates an instance-owned reader with the three read methods below and `reset()`. FG owns one reader per variant instance and resets it on release.
- `readHeroFromCrosshair(root)`: Discovers `#crosshair` -> `.citadel_ability_dash` and reads the active player pawn's `hero_<codename>` CSS class. Returns empty when evidence is absent, conflicting, or unreadable.
- `readHeroFromPregame(root)`: Reads the `ShowingHero hero_<codename>` classes on `#Pregame #HeroAbilities` while the HUD is in pregame or hero testing. Returns empty for missing or conflicting classes.
- `readHeroFromTopBar(root)`: Reader-only fallback using the current roster's `HeroBadge.heroid`. It selects a unique `SpectatorTarget`, otherwise a unique `LocalPlayer`, and rejects empty cards and unknown IDs. IDs come from native `scripts/heroes.vdata`.

## Engine reality and FG use

`readHeroFromCrosshair()` reads the crosshair itself and all live descendants
with `citadel_ability_dash`, accepting `hero_<alias>` and bare alias classes.
Every recognized class must agree; it returns empty for conflicts instead of
choosing the first entry in alias-map or panel order. Class-read failures also
return empty. A requested root cannot fall back to another context's crosshair;
missing/loading roots remain unresolved and later live sources are read afresh.
Native class/lookup failures also leave pregame evidence unresolved.

Readers validate the direct owner paths for `crosshair`, `Pregame` and
`HeroAbilities` on each resolver hit. A broken chain triggers immediate
rediscovery, even if the old handle is still live. Periodic refresh can pick
up a new first sibling; missing paths use the resolver's bounded retry.
FG controls when to probe. The reader schedules nothing and reads hero
classes afresh on each probe.

Every probe checks the crosshair and its direct children for live evidence.
The compatibility search for nested `.citadel_ability_dash` panels stays
inside that crosshair. Reads recheck cached hints' ancestry and class.
A moved or invalid hint, lost role, changed crosshair, or changed direct-child
handles (even at the same count) triggers rediscovery.

Nested discovery normally refreshes on the first read after one second.
After two misses on the same native `#dash` (`Citadel_AbilityHUDElement_Dash`
with `ability_element_charges`), this becomes five seconds. A new nested
hint under an otherwise unchanged native tree may therefore take until
the first FG probe after that longer deadline to appear. The charge panel
itself is not hero evidence. Reset clears all reader-owned handles and
deadlines. Root-level methods delegate to a lazy compatibility reader.

Unconsumed signature confirmation, loose panel/command scans and shop/build
navigation are removed with their root aliases and shared `State` writes. These
were retired loader implementations, separate from historical config decoding.

FG prefers the native pregame reveal while it is active, then uses the crosshair
and finally the top-bar badge. Current native captures have no hero classes on
the dash element. Weapon reticle classes are not a general replacement: some
are absent and others are shared by different heroes. The top-bar reader uses the
shared roster resolver and rereads its current membership before selecting
from live player classes. It does not cache the selection or hero. If the
selected nonempty card's details resolver is still waiting after a miss, the
reader checks the card's immediate `PlayerDetailsContainer` once.
From there it follows only direct children:
`HeroContents > HeroImageArea > .HeroIconContainer > HeroBadge`.
A badge elsewhere on the player is not evidence.
The pregame panel is confirmed in the Panorama Debugger during hero testing with
`ShowingHero hero_frank`; it is ignored in normal gameplay so an old reveal
cannot override a live pawn. Missing or ambiguous evidence hides the portrait.
These helpers read UI evidence, not a verified entity identity API. Class
freshness during spawn, hero changes, death/respawn and spectating still needs
client observation.
