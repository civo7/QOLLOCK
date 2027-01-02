"""Prepare or inspect the 12 native player rows on the reference replay."""
import argparse
import ctypes
import json
from pathlib import Path
import re
import time

from prepare_user_full import prepare
from run_panorama_lab import module

# Store reference numbers, equality flags and dimensions. Never export player names.
PROBE = r"""
        const auditRefs = new Map();
        function ref(obj) {
            if (!obj) return 0;
            if (!auditRefs.has(obj)) auditRefs.set(obj, auditRefs.size + 1);
            return auditRefs.get(obj);
        }
        function sample(step) {
            const P = QOL.core.panel;
            const source = QOL.core.hud.getTopBarRosters(hud);
            const rows = [];
            for (const team of source.teams) for (const { player } of team.players) {
                const find = id => player.FindChildTraverse(id);
                const info = P.findChildByClass(player.FindChild("PlayerNameNWContainer"), "PlayerInfoContainer");
                const nativeName = P.readText(P.findChildByClass(info, "PlayerName"));
                const name = P.findChildByClass(player, "AlwaysPlayerName");
                const input = find("UltimateCooldownTextHidden"), output = find("UltimateCooldownTextShown");
                const base = find("RankPredictionBadgeTopBar"), overlay = find("RankPredictionBadgeTopBarOverlay");
                rows.push([ref(player), ref(nativeName), find("HeroBadge")?.heroid,
                    +(!!nativeName && nativeName === P.readText(name)), name?.actuallayoutwidth,
                    input?.text, output?.text, output?.actuallayoutwidth,
                    +!!base, +!!overlay, base?.actuallayoutwidth,
                    +!!P.findChildByClass(player, "HeroNameHidden"), +player.BHasClass("Empty"),
                    +player.BHasClass("SpectatorTarget")]);
            }
            const top = source.topBar;
            const buff = top?.FindChild("RejuvenatorCharges")?.FindChild("RejuvenatorTimer");
            const timers = ["RejuvHUD","BuffHUD","RejuvBuff"].map(id => {
                const panel = top?.FindChild(id);
                return [panel?.actuallayoutwidth, panel?.actuallayoutheight, panel?.GetChild(0)?.text];
            });
            $.Msg("[PlayerAudit] " + JSON.stringify({
                step, rows, seconds: QOL.core.time.readObservedGameTime(hud),
                rejuv: buff?.BHasClass("has_rejuv"), timers
            }));
        }
        $.RegisterKeyBind("", "key_k", () => {
            sample(0);
            for (const s of [1, 3, 6]) $.Schedule(s, () => sample(s));
        });
        $.Msg("[PlayerAudit] ready @BUILD@");"""


FIELDS = ("playerRef", "nameRef", "heroId", "nameMatches", "nameWidth", "nativeSeconds",
          "shownSeconds", "shownWidth", "rankBase", "rankOverlay", "rankWidth",
          "heroLabel", "empty", "spectatorTarget")


def run(bench, stage, out, demo="replays/141230379"):
    b = module(bench / "replay_bench.py")
    local, budget, game = b.load_config(b.LOCAL_FILE, b.BUDGET_FILE)
    build = json.loads((stage / "build.json").read_text(encoding="utf-8"))["build"]
    if out.exists() or b.get_deadlock_pids():
        raise RuntimeError("Use a new report path with the game closed")
    out.parent.mkdir(parents=True, exist_ok=True)
    log = game / "console.log"
    key = local["consoleKey"]
    ole = ctypes.windll.ole32
    ole.OleInitialize(None)
    clip = ctypes.c_void_p()
    saved = ole.OleGetClipboard(ctypes.byref(clip)) == 0
    hwnd = sequence = None
    samples = []

    def focus():
        if b.user32.GetForegroundWindow() != hwnd:
            raise RuntimeError("Lost focus")

    def command(cmd, opening=True, closing=True):
        nonlocal sequence
        focus()
        b.send_console_command(cmd, key, opening, closing)
        sequence = b.user32.GetClipboardSequenceNumber()

    try:
        tail = b.launch_deadlock(log, local["steamAppId"], 30)
        hwnd, _ = b.focus_deadlock()
        if tail.build_id != build or "[PlayerAudit] ready " + build not in log.read_text("utf8", "replace"):
            raise RuntimeError("Missing or incorrect diagnostic build")
        tail.reset_to_end()
        director = "citadel_spectate_directed_mode_enabled 0; spec_autodirector 0; "
        command(director + f"playdemo {demo}", True, False)
        tail.wait_for("playing demo from", 45)
        tail.wait_for(r"\[VProf\] VProfLite started", 60)
        time.sleep(4)
        b.VK["K"] = ord("K")
        # Forward seeks only. A long backward seek has crashed the native replay client.
        for tick, slot, menu in [(5100, 3, False), (146600, 10, False), (None, 3, True), (None, 10, False)]:
            if tick:
                tail.reset_to_end()
                command(f"demo_pause; demo_gototick {tick}", bool(samples), False)
                tail.wait_for(rf"Demo Skipping finished at tick {tick}\b", 45)
                time.sleep(4)
            command(director + f"citadel_spectate_topbar_player {slot}; demo_resume", not tick)
            time.sleep(2)
            focus()
            b.confirm_profile(tail, budget["profiles"], "USER_FULL")
            if menu:
                b.press_key("ESC")
                time.sleep(3)
            focus()
            tail.reset_to_end()
            b.press_key("K")
            lines = tail.wait_for(r'\[PlayerAudit\] \{"step":6,.*?\r?\n', 15)
            batch = [json.loads(v) for v in re.findall(r"\[PlayerAudit\] (\{[^\r\n]+\})", lines)]
            if [x["step"] for x in batch] != [0, 1, 3, 6]:
                raise RuntimeError("Incomplete samples")
            for sample in batch:
                sample["rows"] = [dict(zip(FIELDS, row, strict=True)) for row in sample["rows"]]
            samples.append(dict(seek=tick, requestedSlot=slot, escape=menu, samples=batch))
            print(f"Slot {slot}, {len(batch)} samples, {len(batch[-1]['rows'])} rows")
            if menu:
                focus()
                b.press_key("ESC")
                time.sleep(1)
    finally:
        if saved and clip and sequence == b.user32.GetClipboardSequenceNumber():
            if ole.OleSetClipboard(clip) == 0:
                ole.OleFlushClipboard()
        win = b.find_deadlock_window()
        if win and hwnd == win[0]:
            b.user32.PostMessageW(hwnd, 0x0010, 0, 0)
        ole.OleUninitialize()
        if samples:
            with out.open("x", encoding="utf-8") as file:
                json.dump(dict(build=build, complete=len(samples) == 4,
                               timerOrder=["RejuvHUD", "BuffHUD", "RejuvBuff"], passes=samples), file, indent=2)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bench", type=Path, default=Path(__file__).resolve().parents[1] / "tools" / "bench")
    parser.add_argument("--stage", type=Path, required=True)
    parser.add_argument("--demo", default="replays/141230379", help="Demo path relative to game/citadel")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--prepare", metavar="REF")
    mode.add_argument("--capture", type=Path)
    args = parser.parse_args()
    if args.prepare:
        prepare(args.bench, args.prepare, args.stage, None, PROBE)
    else:
        run(args.bench, args.stage, args.capture, demo=args.demo)
