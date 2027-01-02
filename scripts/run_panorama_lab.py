"""Drive an already prepared Panorama Lab build using the rewrite's Steam runner."""
import argparse
import ctypes
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import time


def module(path):
    spec = importlib.util.spec_from_file_location('replay_bench', path)
    runner = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(runner)
    return runner


def midtown(b, tail, key, hwnd):
    tail.reset_to_end()
    b.send_console_command("map dl_midtown", key, close_console=True)
    tail.wait_for(r'Host activate: Loading \(dl_midtown\)', 60)
    time.sleep(6)
    for x, y in [(761, 581), (192, 202)]:
        rect = b.wt.RECT()
        b.user32.GetClientRect(hwnd, ctypes.byref(rect))
        if (rect.right, rect.bottom) != (1920, 1080) or b.user32.GetForegroundWindow() != hwnd:
            raise RuntimeError("Midtown selection requires a focused 1920x1080 game")
        pt = b.wt.POINT(x, y)
        if not b.user32.ClientToScreen(hwnd, ctypes.byref(pt)):
            raise RuntimeError("Cannot locate the client area")
        b.click(pt.x, pt.y)
        time.sleep(2)
    tail.wait_for(r'\[VProf\] VProfLite started', 45)
    time.sleep(12)


def record(b, lab, dumper, tail, hwnd, key, output):
    mode = {"L": "live", "K": "bench", "N": "bus", "M": "css"}[key]
    folder = output / mode
    folder.mkdir()
    receiver = dumper / "tools/save_dump.py"
    with subprocess.Popen([sys.executable, "-u", str(receiver), "--output-dir", str(folder),
                           "--timeout", "170", "--label", "lab"]) as proc:
        try:
            time.sleep(1)
            if proc.poll() is not None or b.user32.GetForegroundWindow() != hwnd:
                raise RuntimeError("Receiver stopped or game lost focus")
            tail.reset_to_end()
            b.VK[key] = ord(key)
            b.press_key(key)
            trace = tail.wait_for(r"\[LAB\] (?:Dispatch complete|Aborted|Cannot start)", 160)
            if "Dispatch complete" not in trace or proc.wait(10):
                raise RuntimeError("Incomplete Lab export")
        finally:
            if proc.poll() is None:
                proc.terminate()
    capture, = folder.glob("deadlock_hud_watch_*.json")
    watch = json.loads(capture.read_text(encoding="utf-8"))["meta"]["watch"]
    if watch["mode"] != mode or not watch.get("samples"):
        raise RuntimeError("Unexpected Lab capture")
    subprocess.run([sys.executable, str(lab / "report.py"), str(capture)], check=True)
    print(mode, watch["build"], watch["samples"], flush=True)
    if mode == "live" and not watch["controls"]["passed"]:
        raise RuntimeError("Lab controls failed. Inspect the saved report.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bench", type=Path, default=Path(__file__).resolve().parents[1] / "tools" / "bench")
    parser.add_argument("--lab", type=Path, required=True)
    parser.add_argument("--dumper", type=Path, default=None, help="HUD-Dumper checkout (defaults to sibling of --lab)")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("keys", nargs="+", choices=list("LKMN"))
    args = parser.parse_args()
    if len(set(args.keys)) != len(args.keys):
        parser.error("Choose each mode once per run")
    dumper = args.dumper or (args.lab.parent / "HUD-Dumper")
    if not (args.lab / "report.py").is_file() or not (dumper / "tools/save_dump.py").is_file():
        parser.error("Expected Panorama-Lab report.py and HUD-Dumper/tools/save_dump.py (pass --dumper if separate)")
    b = module(args.bench / "replay_bench.py")
    local, _, game = b.load_config(b.LOCAL_FILE, b.BUDGET_FILE)
    if b.get_deadlock_pids():
        raise RuntimeError("Close the current game before running diagnostics")
    args.out.mkdir(parents=True)
    log = game / "console.log"
    ole = ctypes.windll.ole32
    ole.OleInitialize(None)
    clip = ctypes.c_void_p()
    saved = ole.OleGetClipboard(ctypes.byref(clip)) == 0
    hwnd = None
    sequence = None
    try:
        startup = b.LogTailer(log)
        tail = b.launch_deadlock(log, local["steamAppId"], 30)
        hwnd, _ = b.focus_deadlock()
        # -conclearlog can truncate the previous file and grow past its old length.
        recent = startup.read_new()
        if "[LAB] L = 60s" not in recent and "[LAB] L = 60s" not in log.read_text(
                encoding="utf-8", errors="replace").rsplit("layout hud loaded.", 1)[-1]:
            raise RuntimeError("Missing Lab startup message")
        midtown(b, tail, local["consoleKey"], hwnd)
        sequence = b.user32.GetClipboardSequenceNumber()
        for key in args.keys:
            record(b, args.lab, dumper, tail, hwnd, key, args.out)
            sequence = b.user32.GetClipboardSequenceNumber()
            time.sleep(1)
    finally:
        if saved and clip and sequence == b.user32.GetClipboardSequenceNumber():
            if ole.OleSetClipboard(clip) == 0:
                ole.OleFlushClipboard()
        win = b.find_deadlock_window()
        if win and (hwnd is None or hwnd == win[0]):
            b.user32.PostMessageW(win[0], 0x0010, 0, 0)
        ole.OleUninitialize()


if __name__ == "__main__":
    main()
