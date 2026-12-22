# Building QOLLOCK

Compilation, VPK creation and installation are maintainer operations.
Close Deadlock, unpack [Reduced CSDK 12](https://deadlockmodding.pages.dev/modding-tools/csdk-12)
to `C:\Reduced_CSDK_12` and open `build_mod.bat`. Keep both PS1 files together.

| Menu | Result |
| --- | --- |
| 1 | Local bundle under `build_mod/builds/` |
| 2 | Install in `game/citadel/addons/` |
| 3 | Local bundle and [release ZIP](../docs/RELEASING.md) with notices. Replaces the same version's ZIP without publishing. |
| 0 | Settings. Use 3 for Steam or 4 for CSDK paths. |

If the menu is skipped, restore `BuildDestination` to `Ask` and `ExecutionMode`
to `BuildOnly` in `data/config.json`. `BuildAndRestart` installs and restarts.
Use S to start, R to restart and `1 -f`, `2 -f`, `3 -f` or `build_mod.bat -Force`
for a full rebuild.

[Deadlock-Mod-Compiler](https://github.com/Predi-i/Deadlock-Mod-Compiler)
processes `panorama`, `sounds` and `soundevents`. Fonts and supported compiled
assets are staged directly. Changed or removed PNG/TGA inputs requeue texture
descriptors. Check unsupported formats and other dependencies manually.
Addon slots use pak01–pak99. Split-bundle replacement can be interrupted.
On rollback failure preserve the backup identified in the error. Test the
exact VPK in Deadlock before distribution.
