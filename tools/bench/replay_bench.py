#!/usr/bin/env python3
"""
Portable Deadlock replay benchmark runner for QOLLOCK.
Reads replay target & JS/PanoramaUI budgets from tools/bench/budget.json
and machine-local paths from tools/bench/local.json (gitignored).
"""

import argparse
import ctypes
import ctypes.wintypes as wt
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path

try:
    from fetch_replay import detect_citadel_dir, resolve_demo_path
    from vpk_audit import assert_clean_panorama_addons
except ModuleNotFoundError:
    from tools.bench.fetch_replay import detect_citadel_dir, resolve_demo_path
    from tools.bench.vpk_audit import assert_clean_panorama_addons

BENCH_DIR = Path(__file__).resolve().parent
BUDGET_FILE = BENCH_DIR / "budget.json"
LOCAL_FILE = BENCH_DIR / "local.json"
RUNS_DIR = BENCH_DIR / "runs"

user32 = None
kernel32 = None
if sys.platform == "win32":
    user32 = ctypes.windll.user32
    user32.GetForegroundWindow.restype = wt.HWND
    kernel32 = ctypes.windll.kernel32
    try:
        user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        pass

INPUT_MOUSE = 0
INPUT_KEYBOARD = 1
KEYEVENTF_KEYUP = 0x0002
MOUSEEVENTF_LEFTDOWN = 0x0002
MOUSEEVENTF_LEFTUP = 0x0004
CF_UNICODETEXT = 13
GMEM_MOVEABLE = 0x0002
ULONG_PTR = ctypes.c_uint64 if ctypes.sizeof(ctypes.c_void_p) == 8 else ctypes.c_uint32

READY_RE = re.compile(r"\[QLBench\] ready (\S+)")
SELECTED_RE = re.compile(r"\[QLBench\] selected (\S+) ([^\r\n]+)")
CONFIRM_RE = re.compile(r"\[QLBench\] (active|blocked|changed|empty) (\S+)(?: ([^\r\n]+))?")


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wt.LONG),
        ("dy", wt.LONG),
        ("mouseData", wt.DWORD),
        ("dwFlags", wt.DWORD),
        ("time", wt.DWORD),
        ("dwExtraInfo", ULONG_PTR),
    ]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wt.WORD),
        ("wScan", wt.WORD),
        ("dwFlags", wt.DWORD),
        ("time", wt.DWORD),
        ("dwExtraInfo", ULONG_PTR),
    ]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [("uMsg", wt.DWORD), ("wParamL", wt.WORD), ("wParamH", wt.WORD)]


class _INPUT_UNION(ctypes.Union):
    _fields_ = [("mi", MOUSEINPUT), ("ki", KEYBDINPUT), ("hi", HARDWAREINPUT)]


class INPUT(ctypes.Structure):
    _fields_ = [("type", wt.DWORD), ("union", _INPUT_UNION)]


if sys.platform == "win32":
    user32.SendInput.argtypes = [wt.UINT, ctypes.POINTER(INPUT), ctypes.c_int]
    user32.SendInput.restype = wt.UINT
    user32.MapVirtualKeyW.argtypes = [wt.UINT, wt.UINT]
    user32.MapVirtualKeyW.restype = wt.UINT
    kernel32.GlobalAlloc.argtypes = [wt.UINT, ctypes.c_size_t]
    kernel32.GlobalAlloc.restype = ctypes.c_void_p
    kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]
    user32.SetClipboardData.argtypes = [wt.UINT, ctypes.c_void_p]
    user32.SetClipboardData.restype = ctypes.c_void_p

VK = {
    "ESC": 0x1B, "ENTER": 0x0D, "SPACE": 0x20, "CTRL": 0x11, "ALT": 0x12,
    "A": 0x41, "V": 0x56, "L": 0x4C, "M": 0x4D, "P": 0x50,
    "F1": 0x70, "F2": 0x71, "F3": 0x72, "F4": 0x73, "F5": 0x74, "F6": 0x75,
    "F7": 0x76, "F8": 0x77, "F9": 0x78, "F10": 0x79, "F11": 0x7A, "F12": 0x7B,
}


def load_config(local_path: Path, budget_path: Path):
    local = {}
    if local_path.exists():
        local = json.loads(local_path.read_text(encoding="utf-8-sig"))
    budget = json.loads(budget_path.read_text(encoding="utf-8-sig"))
    configured = str(local.get("deadlockCitadelDir") or "").strip()
    citadel_dir = Path(configured) if configured else detect_citadel_dir(local_path)
    if not citadel_dir or not citadel_dir.is_dir():
        raise FileNotFoundError(
            "Could not locate Deadlock's game/citadel folder automatically. "
            f"Copy tools/bench/local.example.json to {local_path} and set deadlockCitadelDir (or set DEADLOCK_CITADEL_DIR)."
        )
    local.setdefault("consoleKey", "F7")
    local.setdefault("unpauseKey", "F11")
    local.setdefault("steamAppId", "1422450")
    return local, budget, citadel_dir


def resolve_expected_build(spec: str | None) -> str | None:
    if not spec:
        return None
    candidate = Path(spec)
    if candidate.is_file():
        data = json.loads(candidate.read_text(encoding="utf-8"))
        build = data.get("build")
        if not isinstance(build, str) or not build.strip():
            raise ValueError(f"Missing build field in {candidate}")
        return build.strip()
    return spec.strip()


def resolve_manifest_build(manifest_path: Path) -> str | None:
    if not manifest_path.exists():
        return None
    entries = json.loads(manifest_path.read_text(encoding="utf-8"))
    ids = {
        entry["build"].strip()
        for entry in entries
        if isinstance(entry, dict)
        and entry.get("label") != "BASE_GAME"
        and isinstance(entry.get("build"), str)
        and entry["build"].strip()
    }
    if len(ids) > 1:
        raise RuntimeError(f"Manifest {manifest_path} already mixes builds: {sorted(ids)}")
    return next(iter(ids), None)


def expand_labels(raw_labels: list[str], profiles: dict) -> list[str]:
    core = [name for name in ("T0_DEFAULTS", "USER_FULL", "CHAT_HINT") if name in profiles]
    features = [name for name, spec in profiles.items() if isinstance(spec, dict) and name != "ALL_FEATURES"]
    groups = {
        "@core": core,
        "core": core,
        "@features": features,
        "features": features,
        "@all-modded": list(profiles.keys()),
        "all-modded": list(profiles.keys()),
    }
    resolved = []
    seen = set()
    for item in raw_labels:
        items = groups.get(item, [item])
        for label in items:
            if label != "BASE_GAME" and label not in profiles:
                raise ValueError(f"Unknown profile: {label}")
            if label not in seen:
                seen.add(label)
                resolved.append(label)
    return resolved


def parse_ready_build(log_text: str) -> str | None:
    matches = READY_RE.findall(log_text or "")
    return matches[-1] if matches else None


def set_clipboard(text: str):
    data = (text + "\0").encode("utf-16-le")
    for _ in range(10):
        if user32.OpenClipboard(None):
            try:
                user32.EmptyClipboard()
                hmem = kernel32.GlobalAlloc(GMEM_MOVEABLE, len(data))
                ptr = kernel32.GlobalLock(hmem)
                ctypes.memmove(ptr, data, len(data))
                kernel32.GlobalUnlock(hmem)
                user32.SetClipboardData(CF_UNICODETEXT, hmem)
                return
            finally:
                user32.CloseClipboard()
        time.sleep(0.05)
    raise RuntimeError("Failed to open Windows clipboard")


def _send_inputs(inputs):
    arr = (INPUT * len(inputs))(*inputs)
    if user32.SendInput(len(inputs), arr, ctypes.sizeof(INPUT)) != len(inputs):
        raise RuntimeError("SendInput failed")


def key_down(vk: int):
    inp = INPUT(type=INPUT_KEYBOARD)
    inp.union.ki = KEYBDINPUT(wVk=vk, wScan=user32.MapVirtualKeyW(vk, 0), dwFlags=0, time=0, dwExtraInfo=0)
    _send_inputs([inp])


def key_up(vk: int):
    inp = INPUT(type=INPUT_KEYBOARD)
    inp.union.ki = KEYBDINPUT(wVk=vk, wScan=user32.MapVirtualKeyW(vk, 0), dwFlags=KEYEVENTF_KEYUP, time=0, dwExtraInfo=0)
    _send_inputs([inp])


def press_key(name: str, hold: float = 0.05):
    vk = VK[name.upper()]
    key_down(vk)
    time.sleep(hold)
    key_up(vk)


def press_combo(mod: str, key: str, hold: float = 0.05):
    vk_m, vk_k = VK[mod.upper()], VK[key.upper()]
    key_down(vk_m)
    time.sleep(0.04)
    key_down(vk_k)
    time.sleep(hold)
    key_up(vk_k)
    time.sleep(0.04)
    key_up(vk_m)


def click(x: int, y: int):
    user32.SetCursorPos(int(x), int(y))
    time.sleep(0.08)
    d = INPUT(type=INPUT_MOUSE)
    d.union.mi = MOUSEINPUT(dx=0, dy=0, mouseData=0, dwFlags=MOUSEEVENTF_LEFTDOWN, time=0, dwExtraInfo=0)
    u = INPUT(type=INPUT_MOUSE)
    u.union.mi = MOUSEINPUT(dx=0, dy=0, mouseData=0, dwFlags=MOUSEEVENTF_LEFTUP, time=0, dwExtraInfo=0)
    _send_inputs([d])
    time.sleep(0.04)
    _send_inputs([u])
    time.sleep(0.06)


def get_deadlock_pids():
    out = subprocess.check_output(
        ["powershell", "-NoProfile", "-Command", "(Get-Process -Name deadlock -ErrorAction SilentlyContinue).Id; exit 0"],
        text=True,
    ).strip()
    return [int(x) for x in out.splitlines() if x.strip().isdigit()]


def find_deadlock_window():
    pids = set(get_deadlock_pids())
    if not pids:
        return None
    found = []
    EnumWindowsProc = ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)

    def cb(hwnd, _):
        if not user32.IsWindowVisible(hwnd):
            return True
        pid = wt.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value in pids:
            rect = wt.RECT()
            user32.GetWindowRect(hwnd, ctypes.byref(rect))
            w, h = rect.right - rect.left, rect.bottom - rect.top
            if w >= 800 and h >= 600:
                found.append((w * h, hwnd, (rect.left + w // 2, rect.top + h // 2)))
        return True

    user32.EnumWindows(EnumWindowsProc(cb), 0)
    if not found:
        return None
    found.sort(reverse=True)
    return found[0][1], found[0][2]


def focus_deadlock():
    win = find_deadlock_window()
    if not win:
        raise RuntimeError("Deadlock window not found")
    hwnd, center = win
    user32.ShowWindow(hwnd, 9)
    press_key("ALT", hold=0.02)
    user32.SetForegroundWindow(hwnd)
    time.sleep(0.25)
    if user32.GetForegroundWindow() != hwnd:
        raise RuntimeError("Deadlock did not receive focus")
    return hwnd, center


class LogTailer:
    def __init__(self, path: Path):
        self.path = path
        self.pending = ""
        self.offset = path.stat().st_size if path.exists() else 0
        self.build_id = None
        self.has_probe = False

    def reset_to_end(self):
        self.pending = ""
        self.offset = self.path.stat().st_size if self.path.exists() else 0

    def read_new(self) -> str:
        if not self.path.exists():
            return ""
        size = self.path.stat().st_size
        if size < self.offset:
            self.offset = 0
        with open(self.path, "rb") as f:
            f.seek(self.offset)
            data = f.read()
            self.offset += len(data)
        return data.decode("utf-8", errors="replace")

    def wait_for(self, pattern: str, timeout: float = 60.0, poll: float = 0.25) -> str:
        rx = re.compile(pattern)
        buf, self.pending = self.pending, ""
        deadline = time.time() + timeout
        while time.time() < deadline:
            buf += self.read_new()
            match = rx.search(buf)
            if match:
                self.pending = buf[match.end():]
                return buf[:match.end()]
            time.sleep(poll)
        raise TimeoutError(f"Timed out after {timeout}s waiting for /{pattern}/ in console.log")


def send_console_command(cmd: str, console_key: str, open_console: bool = True, close_console: bool = False):
    focus_deadlock()
    if open_console:
        press_key(console_key)
        time.sleep(0.35)
    set_clipboard(cmd)
    time.sleep(0.05)
    press_combo("CTRL", "A")
    time.sleep(0.04)
    press_combo("CTRL", "V")
    time.sleep(0.08)
    press_key("ENTER")
    time.sleep(0.25)
    if close_console:
        press_key(console_key)
        time.sleep(0.25)


def parse_last_vprof(log_text: str) -> dict:
    blocks = log_text.split("-- Performance report --")
    if len(blocks) < 2:
        return {}
    block = blocks[-1]
    res = {}
    m_sum = re.search(r"Summary of (\d+) frames and (\d+) 1-second intervals", block)
    if m_sum:
        res["frames"] = int(m_sum.group(1))
        res["seconds"] = int(m_sum.group(2))
    m_fps = re.search(r"FPS: Avg=([\d.]+), P1=([\d.]+)", block)
    if m_fps:
        res["vprof_fps"] = float(m_fps.group(1))
        res["vprof_p1"] = float(m_fps.group(2))
    for metric in ["FrameTotal", "Client Rendering", "PanoramaUI", "Javascript"]:
        m = re.search(
            rf"\[VProf\]\s+{re.escape(metric)}\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)",
            block,
        )
        if m:
            res[metric] = {
                "avg": float(m.group(1)),
                "p99": float(m.group(2)),
                "active_n": int(m.group(3)),
                "active_avg": float(m.group(4)),
                "active_p99": float(m.group(5)),
                "max1s_p50": float(m.group(6)),
                "max1s_p95": float(m.group(7)),
            }
    return res


def is_capframex_running() -> bool:
    if sys.platform != "win32":
        return False
    try:
        out = subprocess.run(
            ["tasklist", "/FI", "IMAGENAME eq CapFrameX.exe", "/FO", "CSV", "/NH"],
            capture_output=True,
            text=True,
        ).stdout
        return "CapFrameX.exe" in out
    except Exception:
        return False


def check_capframex_hooked(cfx_log: Path | None, pid: int) -> bool:
    if not cfx_log or not cfx_log.is_file() or not pid:
        return False
    try:
        tail_text = cfx_log.read_text(encoding="utf-8", errors="ignore")[-48000:]
        return f'"pid":{pid},"runtime":"DXGI"' in tail_text or f'"pid":{pid},"process":"deadlock"' in tail_text
    except Exception:
        return False


def list_capframex_files(cfx_dir: Path | None) -> dict[str, Path]:
    if not cfx_dir or not cfx_dir.is_dir():
        return {}
    return {p.name: p for p in cfx_dir.glob("CapFrameX-*.json")}


def wait_for_new_capframex(cfx_dir: Path, before_names: set[str], timeout: float = 35.0) -> Path:
    deadline = time.time() + timeout
    while time.time() < deadline:
        now = list_capframex_files(cfx_dir)
        diff = [p for name, p in now.items() if name not in before_names]
        if diff:
            newest = max(diff, key=lambda p: p.stat().st_mtime)
            last_sz = -1
            for _ in range(20):
                sz = newest.stat().st_size
                if sz > 1000 and sz == last_sz:
                    return newest
                last_sz = sz
                time.sleep(0.2)
            return newest
        time.sleep(0.3)
    raise TimeoutError(f"No new CapFrameX capture appeared in {timeout}s")


def parse_capframex(path: Path) -> dict:
    d = json.loads(path.read_text(encoding="utf-8-sig"))
    r0 = d["Runs"][0]["CaptureData"]
    ft = r0["MsBetweenPresents"]
    ts = r0["TimeInSeconds"]
    cpu = r0.get("CpuActive", r0.get("CpuBusy", []))
    gpu = r0.get("GpuActive", r0.get("GpuBusy", []))
    avg_ft = sum(ft) / len(ft)
    fps = 1000.0 / avg_ft
    ft_sorted = sorted(ft)
    p99_ft = ft_sorted[int(0.99 * len(ft_sorted))]
    n1 = max(1, int(0.01 * len(ft_sorted)))
    low1_fps = 1000.0 / (sum(ft_sorted[-n1:]) / n1)
    win = [f for t, f in zip(ts, ft) if 6.0 <= t <= 17.0]
    win_sorted = sorted(win)
    med_6_17 = win_sorted[len(win_sorted) // 2] if win_sorted else 0.0
    avg_6_17 = sum(win) / len(win) if win else 0.0
    return {
        "file": path.name,
        "frames": len(ft),
        "fps": round(fps, 2),
        "avg_ms": round(avg_ft, 3),
        "p99_ms": round(p99_ft, 3),
        "max_ms": round(max(ft), 2),
        "low1_fps": round(low1_fps, 2),
        "med_6_17_ms": round(med_6_17, 3),
        "avg_6_17_ms": round(avg_6_17, 3),
        "cpu_avg_ms": round(sum(cpu) / len(cpu), 3) if cpu else None,
        "gpu_avg_ms": round(sum(gpu) / len(gpu), 3) if gpu else None,
    }


def kill_deadlock():
    if sys.platform != "win32":
        return
    if get_deadlock_pids():
        subprocess.run(
            ["powershell", "-NoProfile", "-Command", "Stop-Process -Name deadlock -Force -ErrorAction SilentlyContinue"],
            check=False,
        )
        for _ in range(40):
            if not get_deadlock_pids():
                break
            time.sleep(0.25)


def launch_deadlock(
    console_log: Path,
    steam_app_id: str,
    hideout_warmup_sec: float = 30.0,
    cfx_log: Path | None = None,
    require_cfx: bool = False,
) -> LogTailer:
    if get_deadlock_pids():
        raise RuntimeError("Close Deadlock before starting a capture")
    tail = None
    for cfx_try in range(2 if require_cfx else 1):
        if cfx_try > 0:
            kill_deadlock()
            time.sleep(1.5)
        tail = LogTailer(console_log)
        for attempt in range(3):
            os.startfile(f"steam://rungameid/{steam_app_id}")
            deadline = time.time() + 25.0
            while time.time() < deadline:
                if find_deadlock_window():
                    break
                time.sleep(0.5)
            if find_deadlock_window():
                break
            print(f"  [Launch] Deadlock window not found on attempt {attempt + 1}; retrying...", flush=True)
            time.sleep(3.0)
        else:
            raise TimeoutError("Deadlock window did not appear after 3 attempts")

        # Wait briefly for splash screen, then focus & click/press Space so Deadlock enters Hideout and starts compiling shaders.
        time.sleep(6.0)
        _, center = focus_deadlock()
        click(*center)
        press_key("SPACE", hold=0.05)
        time.sleep(1.5)

        start_wait = time.time()
        buf = ""
        last_click = time.time()
        while time.time() - start_wait < 120.0:
            chunk = tail.read_new()
            if chunk:
                buf += chunk
                if re.search(r"\[VProf\] VProfLite started", buf):
                    break
            if time.time() - last_click >= 6.0:
                _, center = focus_deadlock()
                click(*center)
                press_key("SPACE", hold=0.05)
                last_click = time.time()
            time.sleep(0.3)
        else:
            if not console_log.exists():
                raise TimeoutError(
                    f"console.log was not created at {console_log}. "
                    "Add -condebug to Deadlock's Steam Launch Options and retry."
                )
            raise TimeoutError(
                "Deadlock did not finish Hideout boot (VProfLite started). "
                "Verify -condebug is enabled in Deadlock's Steam Launch Options."
            )

        # Nudge once more after VProfLite starts so "press any key" splash is guaranteed dismissed and Hideout shaders compile.
        time.sleep(1.5)
        _, center = focus_deadlock()
        click(*center)
        press_key("SPACE", hold=0.05)

        pids = get_deadlock_pids()
        pid = pids[0] if pids else 0
        hooked = check_capframex_hooked(cfx_log, pid)
        if require_cfx and not hooked and cfx_try == 0:
            print(f"  [Launch] PID={pid} not hooked by CapFrameX; relaunching once before warmup...", flush=True)
            continue

        if hideout_warmup_sec > 0:
            print(f"  [Launch] Hideout live; warming up shaders for {hideout_warmup_sec:.0f}s...", flush=True)
            time.sleep(hideout_warmup_sec)
        hooked = check_capframex_hooked(cfx_log, pid)
        print(f"  [Launch] Ready (PID={pid}, CapFrameX DXGI hooked={hooked}).", flush=True)
        startup = buf + tail.read_new()
        tail.build_id = parse_ready_build(startup)
        tail.has_probe = tail.build_id is not None
        return tail
    return tail


def select_profile(tail, profiles, label, focus_fn=focus_deadlock, press_fn=press_key):
    if label == "BASE_GAME":
        return
    if not tail.build_id:
        raise RuntimeError("Missing QLBench startup marker")
    focus_fn()
    for _ in profiles:
        tail.reset_to_end()
        press_fn("L")
        chunk = tail.wait_for(r"\[QLBench\] selected \S+ [^\r\n]+[\r\n]", timeout=5.0)
        matches = SELECTED_RE.findall(chunk)
        if matches and matches[-1] == (tail.build_id, label):
            return
    raise RuntimeError(f"No matching QOLLOCK profile selection for {label} ({tail.build_id})")


def confirm_profile(tail, profiles, label, press_fn=press_key):
    if label == "BASE_GAME":
        return None
    if not tail.build_id:
        raise RuntimeError("Missing QLBench startup marker")
    tail.reset_to_end()
    press_fn("M")
    chunk = tail.wait_for(
        r"\[QLBench\] (?:active|blocked|changed|empty) \S+(?: [^\r\n]+)?[\r\n]",
        timeout=5.0,
    )
    matches = CONFIRM_RE.findall(chunk)
    if not matches:
        raise RuntimeError(f"Unexpected QLBench response while confirming {label}: {chunk.strip()}")
    event, build_id, detail = matches[-1]
    if event != "active" or build_id != tail.build_id or detail != label:
        raise RuntimeError(
            f"Profile {label} was not confirmed (expected active {tail.build_id} {label}, got {event} {build_id} {detail})"
        )
    return profiles[label]


def run_capture_session(
    local: dict,
    budget: dict,
    citadel_dir: Path,
    label: str,
    runs: int,
    hideout_warmup: float,
    manifest_path: Path,
    expected_build: str | None = None,
    use_capframex: bool = False,
    demo_override: str | None = None,
    tick_override: int | None = None,
    slot_override: int | None = None,
    allow_extra_panorama_mods: bool = False,
):
    profiles = budget["profiles"]
    if label != "BASE_GAME" and label not in profiles:
        raise ValueError(f"Unknown profile: {label}")
    if not allow_extra_panorama_mods:
        assert_clean_panorama_addons(
            citadel_dir / "addons",
            "BASE_GAME" if label == "BASE_GAME" else "MODDED",
        )
    manifest_build = resolve_manifest_build(manifest_path)
    if label != "BASE_GAME" and expected_build and manifest_build and expected_build != manifest_build:
        raise RuntimeError(
            f"Expected build {expected_build} does not match manifest build {manifest_build}"
        )

    replay = budget["replay"]
    demo = demo_override or replay["demo"]
    tick = int(tick_override if tick_override is not None else replay["tick"])
    slot = int(slot_override if slot_override is not None else replay["playerSlot"])
    demo_file = resolve_demo_path(citadel_dir, demo)
    if not demo_file.is_file():
        raise FileNotFoundError(
            f"Replay file not found: {demo_file}\n"
            "Run 'python tools/bench/fetch_replay.py' to download the reference replay, "
            "or pass --demo replays/<your_match> --tick <N> --slot <S>."
        )
    warmup_sec = float(replay["warmupSec"])
    measure_sec = float(replay["measureSec"])
    console_key = local.get("consoleKey", "F7")
    unpause_key = local.get("unpauseKey", "F11")
    steam_app_id = str(local.get("steamAppId", "1422450"))
    console_log = citadel_dir / "console.log"
    cfx_dir = Path(local["capframexCapturesDir"]) if local.get("capframexCapturesDir") else None
    cfx_log = Path(local["capframexLog"]) if local.get("capframexLog") else None
    use_cfx = bool(use_capframex and cfx_dir and cfx_dir.is_dir() and is_capframex_running())

    tail = None
    results = []
    try:
        tail = launch_deadlock(
            console_log,
            steam_app_id,
            hideout_warmup_sec=hideout_warmup,
            cfx_log=cfx_log,
            require_cfx=use_cfx,
        )

        if label == "BASE_GAME":
            if tail.has_probe:
                raise RuntimeError(f"Benchmark mod detected in base game (build {tail.build_id})")
        else:
            if not tail.build_id:
                raise RuntimeError("Missing QLBench startup marker")
            if expected_build and tail.build_id != expected_build:
                raise RuntimeError(
                    f"Installed build {tail.build_id} does not match expected {expected_build}"
                )
            if manifest_build and tail.build_id != manifest_build:
                raise RuntimeError(
                    f"Installed build {tail.build_id} does not match manifest build {manifest_build}"
                )
            select_profile(tail, profiles, label)

        # Warmup pass through the exact teamfight so shaders/VFX stay cached in VRAM.
        print(f"[{label}] Shader warmup: {demo} @ tick {tick} (+{warmup_sec:.0f}s)...", flush=True)
        tail.reset_to_end()
        send_console_command(
            f"citadel_spectate_directed_mode_enabled 0; spec_autodirector 0; playdemo {demo}",
            console_key,
            True,
            False,
        )
        tail.wait_for(r"playing demo from", timeout=45.0)
        tail.wait_for(r"\[VProf\] VProfLite started", timeout=60.0)
        time.sleep(4.0)
        tail.reset_to_end()
        send_console_command(f"demo_pause; demo_gototick {tick}", console_key, False, False)
        tail.wait_for(rf"Demo Skipping finished at tick {tick}\b", timeout=45.0)
        time.sleep(4.0)
        send_console_command(
            f"citadel_spectate_directed_mode_enabled 0; spec_autodirector 0; citadel_spectate_topbar_player {slot}",
            console_key,
            False,
            True,
        )
        time.sleep(1.5)
        focus_deadlock()
        confirm_profile(tail, profiles, label)
        # Resume warmup via console command (NOT unpause_key/F11) so CapFrameX does not record the warmup pass.
        tail.reset_to_end()
        send_console_command("demo_resume", console_key, True, True)
        tail.wait_for(r"CGameRules - unpaused", timeout=5.0)
        time.sleep(warmup_sec)

        for run_idx in range(1, runs + 1):
            print(f"[{label} #{run_idx}/{runs}] Clean measured run...", flush=True)
            tail.reset_to_end()
            send_console_command("disconnect", console_key, True, False)
            time.sleep(2.5)
            tail.reset_to_end()
            send_console_command(
                f"citadel_spectate_directed_mode_enabled 0; spec_autodirector 0; playdemo {demo}",
                console_key,
                False,
                False,
            )
            tail.wait_for(r"playing demo from", timeout=45.0)
            tail.wait_for(r"\[VProf\] VProfLite started", timeout=60.0)
            time.sleep(4.0)
            tail.reset_to_end()
            send_console_command(f"demo_pause; demo_gototick {tick}", console_key, False, False)
            tail.wait_for(rf"Demo Skipping finished at tick {tick}\b", timeout=45.0)
            time.sleep(6.0)
            send_console_command(
                f"citadel_spectate_directed_mode_enabled 0; spec_autodirector 0; citadel_spectate_topbar_player {slot}",
                console_key,
                False,
                True,
            )
            time.sleep(1.5)
            focus_deadlock()
            profile = confirm_profile(tail, profiles, label)

            pids = get_deadlock_pids()
            cfx_hooked = use_cfx and bool(pids) and check_capframex_hooked(cfx_log, pids[0])
            cfx_before = set(list_capframex_files(cfx_dir).keys()) if cfx_hooked else set()

            tail.reset_to_end()
            if cfx_hooked:
                # Use the shared CapFrameX + unpause hotkey only in opt-in --capframex mode.
                press_key(unpause_key, hold=0.08)
            else:
                send_console_command("demo_resume", console_key, True, True)
            tail.wait_for(r"CGameRules - unpaused", timeout=5.0)

            cfx = None
            if cfx_hooked and cfx_dir is not None:
                try:
                    cfx_path = wait_for_new_capframex(cfx_dir, cfx_before, timeout=max(25.0, measure_sec + 10.0))
                    cfx = parse_capframex(cfx_path)
                    time.sleep(0.5)
                except TimeoutError:
                    print(f"[{label} #{run_idx}/{runs}] [WARN] CapFrameX did not write JSON; using VProfLite only.", flush=True)
            else:
                time.sleep(measure_sec)

            tail.reset_to_end()
            send_console_command("disconnect", console_key, True, False)
            log_after = tail.wait_for(r"\[VProf\] VProfLite stopped", timeout=15.0)
            # The stop marker and report can arrive in separate writes.
            time.sleep(1.0)
            log_after += tail.pending + tail.read_new()
            press_key(console_key)
            time.sleep(0.5)

            vprof = parse_last_vprof(log_after)
            entry = {
                "label": label,
                "build": tail.build_id,
                "run_idx": run_idx,
                "demo": demo,
                "tick": tick,
                "measureSec": measure_sec,
                "profile": profile,
                "hero_slot": slot,
                "timestamp": time.strftime("%Y-%m-%d %H:%M:%S"),
                "capframex": cfx,
                "vprof": vprof,
            }
            if cfx:
                print(
                    f"[{label} #{run_idx}/{runs}] CFX: FPS={cfx['fps']} low1={cfx['low1_fps']} avg={cfx['avg_ms']}ms p99={cfx['p99_ms']}ms",
                    flush=True,
                )
            if vprof.get("PanoramaUI"):
                p = vprof["PanoramaUI"]
                j = vprof.get("Javascript", {})
                print(
                    f"[{label} #{run_idx}/{runs}] VProf: FPS={vprof.get('vprof_fps')} P1={vprof.get('vprof_p1')} | "
                    f"Pan={p.get('avg')}ms (p99={p.get('p99')}ms) | "
                    f"JS={j.get('avg')}ms (p99={j.get('p99')}ms, 1sP95={j.get('max1s_p95')}ms)",
                    flush=True,
                )
            manifest_path.parent.mkdir(parents=True, exist_ok=True)
            existing = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else []
            existing.append(entry)
            manifest_path.write_text(json.dumps(existing, indent=2), encoding="utf-8")
            results.append(entry)
        return results
    finally:
        try:
            if tail is not None:
                send_console_command("quit", console_key, True, False)
                deadline = time.time() + 15.0
                while time.time() < deadline and get_deadlock_pids():
                    time.sleep(0.3)
        except Exception as error:
            print(f"[Bench] Could not close the client: {error}", file=sys.stderr)
        time.sleep(1.5)


def main():
    ap = argparse.ArgumentParser(description="Portable Deadlock replay benchmark runner for QOLLOCK")
    ap.add_argument("--local", type=Path, default=LOCAL_FILE)
    ap.add_argument("--budget", type=Path, default=BUDGET_FILE)
    ap.add_argument("--manifest", type=Path, default=None)
    ap.add_argument("--build", dest="top_build", type=str, default=None, help=argparse.SUPPRESS)
    sub = ap.add_subparsers(dest="cmd", required=True)

    sub.add_parser("list", help="List available benchmark profile names and groups")

    p_cap = sub.add_parser(
        "capture",
        help="Run measured replay passes for one or more labels (supports @core, @features, @all-modded)",
    )
    p_cap.add_argument("labels", nargs="+")
    p_cap.add_argument("--runs", type=int, default=2)
    p_cap.add_argument("--warmup", type=float, default=30.0)
    p_cap.add_argument(
        "--build",
        type=str,
        default=None,
        help="Expected QLBench build ID or path to a prepared build.json",
    )
    p_cap.add_argument(
        "--capframex",
        action="store_true",
        help="Opt-in CapFrameX capture via unpauseKey (default is portable VProfLite only via demo_resume)",
    )
    p_cap.add_argument("--demo", type=str, default=None, help="Override replay path relative to game/citadel")
    p_cap.add_argument("--tick", type=int, default=None, help="Override demo_gototick target")
    p_cap.add_argument("--slot", type=int, default=None, help="Override topbar spectator slot")
    p_cap.add_argument(
        "--allow-extra-panorama-mods",
        action="store_true",
        help="Bypass the VPK index guard that enforces QOLLOCK as the sole Panorama mod in addons/",
    )

    p_eval = sub.add_parser("evaluate", help="Evaluate a manifest JSON against budget.json")
    p_eval.add_argument("manifest_file", type=Path)
    p_eval.add_argument("--allow-custom-replay", action="store_true")

    p_cmp = sub.add_parser("compare", help="Compare baseline and candidate manifests side by side")
    p_cmp.add_argument("baseline_file", type=Path)
    p_cmp.add_argument("candidate_file", type=Path)
    p_cmp.add_argument("--allow-custom-replay", action="store_true")

    args = ap.parse_args()
    if args.cmd == "list":
        budget = json.loads(args.budget.read_text(encoding="utf-8"))
        profiles = budget["profiles"]
        print("Groups:")
        for group in ("@core", "@features", "@all-modded"):
            print(f"  {group}: {', '.join(expand_labels([group], profiles))}")
        print("\nProfiles:")
        print("  BASE_GAME (unmodified client)")
        for name, spec in profiles.items():
            kind = "share-code" if isinstance(spec, str) else f"feature ({', '.join(spec.keys())})"
            print(f"  {name}: {kind}")
        return

    if args.cmd == "evaluate":
        cmd = ["node", str(BENCH_DIR / "evaluate.cjs"), str(args.manifest_file), "--budget", str(args.budget)]
        if args.allow_custom_replay:
            cmd.append("--allow-custom-replay")
        sys.exit(subprocess.run(cmd).returncode)

    if args.cmd == "compare":
        cmd = [
            "node",
            str(BENCH_DIR / "evaluate.cjs"),
            "--compare",
            str(args.baseline_file),
            str(args.candidate_file),
            "--budget",
            str(args.budget),
        ]
        if args.allow_custom_replay:
            cmd.append("--allow-custom-replay")
        sys.exit(subprocess.run(cmd).returncode)

    local, budget, citadel_dir = load_config(args.local, args.budget)
    labels = expand_labels(args.labels, budget["profiles"])
    expected_build = resolve_expected_build(args.build or args.top_build)
    manifest = args.manifest or (RUNS_DIR / f"bench-{time.strftime('%Y%m%d-%H%M%S')}.json")
    for label in labels:
        run_capture_session(
            local,
            budget,
            citadel_dir,
            label,
            args.runs,
            args.warmup,
            manifest,
            expected_build=expected_build,
            use_capframex=args.capframex,
            demo_override=args.demo,
            tick_override=args.tick,
            slot_override=args.slot,
            allow_extra_panorama_mods=args.allow_extra_panorama_mods,
        )
    print(f"[Bench] Saved manifest -> {manifest}", flush=True)


if __name__ == "__main__":
    main()
