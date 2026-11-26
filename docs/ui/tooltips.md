# Settings tooltip ownership

`panorama/scripts/ql_settings_tooltips.js` owns one floating tooltip tree and one
current hover in the settings XML context. A hover has a placement anchor and an
event source. Usually they are the same panel. A voice dropdown option places its
tooltip beside the underlying row and sends mouseout for that specific option.
`hideRowTooltip()` ends the hover immediately on close or tab changes.

One cancelable callback advances the current hover through the initial delay,
scroll tracking and deferred hide. It samples scroll from the start of the
hover. Motion hides the tooltip and restarts the quiet period. When scrolling
settles, the same request may show if the anchor is still in scope and within the
list viewport. Mouseout ends that request even while it is waiting. Only the
current callback may update the hover, including after a native cancellation
failure. Context and SettingsWindow replacement retire the old tree. Anchor
ancestry and visibility are checked before a deferred update.

The tooltip reconciles its owned rows and labels before the first paint of each
hover. Partial construction stays hidden and can retry on a new hover.
`QOL.tooltip.dispose()` retires every owned child, including reparented children.
Placement uses native geometry when available and keeps the scroll fallback
scoped to SettingsList. Position writes use host UI units. Metadata and prefixes
use the existing settings localization catalogs. Offline tests model scroll and
lifetime behavior. Native cursor, scrollbar and placement checks require a
maintainer compile and repack.
