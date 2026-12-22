# Choosing a Panorama helper

Check the [target layout](../ARCHITECTURE.md) and a caller first.
[ql_utils.js](../panorama/scripts/ql_utils.js) exposes `QOL_UTILS`.
[Panel helpers](../panorama/scripts/core/ql_panel_helpers.js) expose
`QOL.core.panel`, also `QOL.core.PanelHelpers` and `QOL.ui.PanelHelpers`.
A namespace placeholder alone does not provide these methods.

| Need | Use | Watch for |
| --- | --- | --- |
| Context or HUD | `findRoot`, `findHud` | Verify the result is the intended HUD. Root fallback and `isAlive` establish neither active ownership nor player life. |
| Direct ID or class | `findChild`, `findChildByClass` | Follow the verified owner chain. IDs can collide across components. |
| Descendant or ancestry | `findTraverse`, `isWithin`, `QOL_UTILS.HasClassInHierarchy` | Keep the search inside the smallest verified component. The class check includes the starting panel. |
| Repeated lookup | [QOL.panelCache](core/panel_cache.md) | Validate parent, subject and first match as needed. |
| Overlay or native styles | [Tree and style owners](core/panel_helpers.md) | Distinguish panels you create from fields you change on native panels. |
| Text | `readText`, `readTextDeep`, `QOL.core.chatMessages.findLabel` | A first nonempty descendant may be the wrong label. Chat has multiple native layouts. |
| Single property | `QOL_UTILS.SetStyleIfChanged` or `SetStyleSafe` | Compare stable readback only. Preserve deliberate reassertion after a native overwrite. |
| Attributes | `QOL_UTILS.SafeGetAttribute` and `SafeSetAttribute` | Use [publication](core/storage_bridge.md) for settings revisions. |
| Geometry and rotation | `QOL_UTILS.GetPanelPositionRelativeToAncestor`, `ShortestDegreesDelta` | Verify the ancestor and UI scale. Normalized angles use (−180°, 180°]. |
| Color | `QOL_UTILS.SupportsCustomColor`, `resolvePaletteColor` | Tagged RGB preserves literal black separately from native reset. Keep opacity and state-dependent effects independent. |
| Gameplay, clock or hero | [HUD evidence](core/hud.md) | Missing evidence may be transient. |
| Settings text | [Localization](LOCALIZATION.md) | Use the menu's localization path for complete phrases. |
| Repeating or delayed work | [Scheduler](MANIFEST_STYLE.md#events-and-schedules) | Pass the owner ID and release other subscriptions yourself. |

`QOL.core.Logger` keeps bounded local diagnostics. Guard expensive debug
arguments before building them. Registry failure counts and recovery are
independent of log throttling.
