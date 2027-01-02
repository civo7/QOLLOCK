#!/usr/bin/env python3
"""Download or verify the reference Deadlock benchmark replay for QOLLOCK."""

import argparse
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

BENCH_DIR = Path(__file__).resolve().parent
BUDGET_FILE = BENCH_DIR / "budget.json"
LOCAL_FILE = BENCH_DIR / "local.json"


def detect_citadel_dir(local_path: Path = LOCAL_FILE) -> Path | None:
    """Resolve Deadlock's game/citadel directory from local.json, env, or Windows Steam registry."""
    if local_path.is_file():
        data = json.loads(local_path.read_text(encoding="utf-8-sig"))
        configured = str(data.get("deadlockCitadelDir") or "").strip()
        if configured:
            candidate = Path(configured)
            if candidate.is_dir():
                return candidate
    env_dir = os.environ.get("DEADLOCK_CITADEL_DIR", "").strip()
    if env_dir and Path(env_dir).is_dir():
        return Path(env_dir)

    steam_roots: list[Path] = []
    if sys.platform == "win32":
        try:
            import winreg
            for hive, subkey in (
                (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\WOW6432Node\Valve\Steam"),
                (winreg.HKEY_LOCAL_MACHINE, r"SOFTWARE\Valve\Steam"),
                (winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam"),
            ):
                try:
                    with winreg.OpenKey(hive, subkey) as key:
                        val, _ = winreg.QueryValueEx(key, "InstallPath")
                        if val and Path(val).is_dir():
                            steam_roots.append(Path(val))
                            break
                except OSError:
                    continue
        except ImportError:
            pass
        for default in (Path(r"C:\Program Files (x86)\Steam"), Path(r"C:\Program Files\Steam")):
            if default.is_dir() and default not in steam_roots:
                steam_roots.append(default)

    libraries: list[Path] = []
    for root in steam_roots:
        libraries.append(root)
        vdf = root / "steamapps" / "libraryfolders.vdf"
        if vdf.is_file():
            text = vdf.read_text(encoding="utf-8", errors="ignore")
            for raw in re.findall(r'"path"\s*"([^"]+)"', text):
                lib = Path(raw.replace("\\\\", "\\"))
                if lib.is_dir() and lib not in libraries:
                    libraries.append(lib)

    for lib in libraries:
        citadel = lib / "steamapps" / "common" / "Deadlock" / "game" / "citadel"
        if citadel.is_dir():
            return citadel
    return None


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def resolve_demo_path(citadel_dir: Path, demo_ref: str) -> Path:
    rel = demo_ref if demo_ref.endswith(".dem") else demo_ref + ".dem"
    return citadel_dir / Path(rel)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--budget", type=Path, default=BUDGET_FILE)
    ap.add_argument("--citadel-dir", type=Path, default=None)
    ap.add_argument("--check-only", action="store_true", help="Verify presence and SHA-256 without downloading")
    ap.add_argument("--url", type=str, default=None, help="Override download URL")
    args = ap.parse_args()

    budget = json.loads(args.budget.read_text(encoding="utf-8-sig"))
    replay = budget["replay"]
    citadel_dir = args.citadel_dir or detect_citadel_dir()
    if not citadel_dir or not citadel_dir.is_dir():
        print(
            "[Replay] Could not locate Deadlock's game/citadel folder.\n"
            "Pass --citadel-dir <path> or set deadlockCitadelDir in tools/bench/local.json.",
            file=sys.stderr,
        )
        return 1

    target = resolve_demo_path(citadel_dir, replay["demo"])
    expected_sha = str(replay.get("sha256") or "").lower()

    if target.is_file():
        actual_sha = sha256_file(target)
        if expected_sha and actual_sha != expected_sha:
            print(
                f"[Replay] SHA-256 mismatch for {target}:\n"
                f"  expected: {expected_sha}\n"
                f"  actual:   {actual_sha}",
                file=sys.stderr,
            )
            return 1
        print(f"[Replay] Verified {target} ({target.stat().st_size:,} bytes, SHA-256 OK).")
        return 0

    url = args.url or replay.get("downloadUrl") or ""
    if args.check_only:
        print(f"[Replay] Missing {target}.")
        if url:
            print(f"[Replay] Download with: python tools/bench/fetch_replay.py (source: {url})")
        return 1

    if not url:
        print(
            f"[Replay] Missing {target} and no downloadUrl is configured in budget.json.\n"
            "Use your own local match replay via: replay_bench.py capture ... --demo replays/<name> --tick <N> --slot <S>",
            file=sys.stderr,
        )
        return 1

    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_suffix(".dem.part")
    print(f"[Replay] Downloading {url} -> {target} ...")
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "QOLLOCK-ReplayFetch"})
        with urllib.request.urlopen(req, timeout=60) as resp, tmp.open("wb") as out:
            total = int(resp.headers.get("Content-Length") or 0)
            written = 0
            while True:
                chunk = resp.read(1024 * 1024)
                if not chunk:
                    break
                out.write(chunk)
                written += len(chunk)
                if total:
                    pct = 100.0 * written / total
                    print(f"\r[Replay] {written / 1048576:.1f} / {total / 1048576:.1f} MB ({pct:.0f}%)", end="", flush=True)
        print()
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        if tmp.exists():
            tmp.unlink()
        print(
            f"[Replay] Download failed: {exc}\n"
            f"If the release asset '{replay.get('releaseTag', 'bench-replay-v1')}' is not published yet or a Deadlock patch\n"
            "invalidated old demos, test A/B against your own match replay with:\n"
            "  python tools/bench/replay_bench.py capture USER_FULL --demo replays/<match> --tick <tick> --slot <slot>",
            file=sys.stderr,
        )
        return 1

    actual_sha = sha256_file(tmp)
    if expected_sha and actual_sha != expected_sha:
        tmp.unlink()
        print(
            f"[Replay] Downloaded file failed SHA-256 verification:\n"
            f"  expected: {expected_sha}\n"
            f"  actual:   {actual_sha}",
            file=sys.stderr,
        )
        return 1

    tmp.replace(target)
    print(f"[Replay] Ready: {target} (SHA-256 verified).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
