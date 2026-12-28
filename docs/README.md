# QOLLOCK field guide

Start with the task. [Architecture](../ARCHITECTURE.md) maps the script
contexts. [Contributing](../CONTRIBUTING.md) covers setup and [AGENTS.md](../AGENTS.md)
holds project rules.

| Task | Read in order as needed |
| --- | --- |
| Change a feature | [Manifest catalog](features/README.md) → [lifecycle and scheduler](MANIFEST_STYLE.md) → [HUD signals](core/hud.md) |
| Find or style a panel | [Native layouts](NATIVE_LAYOUTS.md) → [helper selection](HELPERS.md) → [cache](core/panel_cache.md) or [panel owners](core/panel_helpers.md) → [known issues](KNOWN_GOTCHAS.md) |
| Add a setting | [Change path](ADDING_SETTINGS.md) → [controls](ui/controls.md) → [localization](LOCALIZATION.md) → [Customize](ui/customize.md) |
| Trace lost edits | [Store](core/config_store.md) → [publication and disk](core/storage_bridge.md) → [sharing codes](core/settings_codes.md) or [presets](PRESET_BINDINGS.md) |
| Investigate HUD cost | [Midtown and replay automation](PROFILING.md#live-automation) · [offline profiling](PROFILING.md) · [capture requirements](CAPTURE_TESTING.md) |
| Verify a change | [Offline suite](TESTING.md) → [API evidence](VALIDATION.md) → [walkthrough](ui/visual_check.md) and [client cases](TEST_CHECKLIST.md) |
| Maintain a release | [Game update audit](GAME_UPDATE_AUDIT.md) → [maintainer build](../build_mod/README.md) → [publication](RELEASING.md) |

Keep facts with one owner. Link to code for values and APIs. Document
cross-context behavior, compatibility decisions and client observations
that a reader cannot recover from a single implementation.
