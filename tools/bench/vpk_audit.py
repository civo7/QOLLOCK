#!/usr/bin/env python3
"""Inspect VPK directory indexes in game/citadel/addons/ to block extra Panorama mods during benchmarks."""

import argparse
import re
import struct
import sys
from pathlib import Path

VPK_MAGIC = 0x55AA1234
SHARD_RE = re.compile(r"^.+_\d{3}\.vpk$", re.IGNORECASE)
PANORAMA_CODE_EXTS = frozenset({"vxml_c", "vcss_c", "vjs_c", "xml", "css", "js"})


def _read_cstr(buf: bytes, pos: int, end: int) -> tuple[str, int]:
    nul = buf.find(b"\x00", pos, end)
    if nul < 0:
        raise ValueError("Truncated VPK directory string")
    return buf[pos:nul].decode("utf-8", errors="replace"), nul + 1


def read_vpk_index(path: Path) -> set[str]:
    """Read only the VPK v1/v2 directory tree (no archive payload reads) and return POSIX file paths."""
    with path.open("rb") as f:
        header = f.read(12)
        if len(header) < 12:
            raise ValueError(f"Truncated VPK header: {path.name}")
        magic, version, tree_size = struct.unpack("<III", header)
        if magic != VPK_MAGIC or version not in (1, 2):
            raise ValueError(f"Not a VPK v1/v2 directory file: {path.name}")
        if version == 2:
            extra = f.read(16)
            if len(extra) < 16:
                raise ValueError(f"Truncated VPK v2 header: {path.name}")
        tree = f.read(tree_size)
        if len(tree) < tree_size:
            raise ValueError(f"Truncated VPK directory tree: {path.name}")

    files: set[str] = set()
    pos = 0
    end = len(tree)
    while pos < end:
        ext, pos = _read_cstr(tree, pos, end)
        if not ext:
            break
        ext_norm = ext.strip().lower()
        while pos < end:
            folder, pos = _read_cstr(tree, pos, end)
            if not folder:
                break
            folder_norm = "" if folder == " " else folder.strip("/\\").replace("\\", "/").lower()
            while pos < end:
                stem, pos = _read_cstr(tree, pos, end)
                if not stem:
                    break
                if pos + 18 > end:
                    raise ValueError(f"Truncated VPK entry metadata: {path.name}")
                _, preload_bytes, _, _, _, term = struct.unpack_from("<IHHIIH", tree, pos)
                if term != 0xFFFF:
                    raise ValueError(f"Invalid VPK entry terminator in {path.name}")
                pos += 18 + preload_bytes
                if pos > end:
                    raise ValueError(f"Truncated VPK preload data in {path.name}")
                rel = f"{folder_norm}/{stem}.{ext_norm}" if folder_norm else f"{stem}.{ext_norm}"
                files.add(rel)
    return files


def scan_addons_panorama(addons_dir: Path) -> list[dict]:
    """Scan all directory/standalone VPKs in addons/ and classify their Panorama contents."""
    if not addons_dir.is_dir():
        return []
    results = []
    for vpk in sorted(addons_dir.glob("*.vpk")):
        if not vpk.is_file() or SHARD_RE.match(vpk.name):
            continue
        try:
            entries = read_vpk_index(vpk)
        except ValueError as err:
            results.append({
                "file": vpk.name,
                "error": str(err),
                "panorama_code": 0,
                "panorama_total": 0,
                "is_qollock": False,
                "sample": [],
            })
            continue
        pano_all = sorted(p for p in entries if p == "panorama" or p.startswith("panorama/"))
        pano_code = [p for p in pano_all if p.rsplit(".", 1)[-1] in PANORAMA_CODE_EXTS]
        is_qollock = "panorama/scripts/core/ql_app.vjs_c" in entries or "panorama/scripts/core/ql_app.js" in entries
        results.append({
            "file": vpk.name,
            "error": None,
            "panorama_code": len(pano_code),
            "panorama_total": len(pano_all),
            "is_qollock": is_qollock,
            "sample": pano_code[:5] or pano_all[:5],
        })
    return results


def assert_clean_panorama_addons(addons_dir: Path, mode: str) -> list[dict]:
    """
    Validate addons/ before a live benchmark run:
      - mode == "BASE_GAME": zero VPKs may contain Panorama code (.vxml_c/.vcss_c/.vjs_c) or panorama/ overrides.
      - mode == "MODDED": exactly one VPK may contain Panorama code/files, and it must be QOLLOCK.
    """
    scanned = scan_addons_panorama(addons_dir)
    pano_vpks = [item for item in scanned if item["panorama_code"] > 0 or item["panorama_total"] > 0]
    unreadable = [item for item in scanned if item["error"]]

    if unreadable:
        details = "\n".join(f"  - {x['file']}: {x['error']}" for x in unreadable)
        raise RuntimeError(f"Unreadable VPK in {addons_dir}:\n{details}")

    if mode == "BASE_GAME":
        if pano_vpks:
            details = "\n".join(
                f"  - {x['file']}: {x['panorama_code']} xml/css/js ({x['panorama_total']} total panorama files; e.g. {', '.join(x['sample'][:3])})"
                for x in pano_vpks
            )
            raise RuntimeError(
                f"BASE_GAME requires zero Panorama mods in {addons_dir}, found {len(pano_vpks)}:\n{details}\n"
                "Move them out of addons/ before capturing BASE_GAME (or pass --allow-extra-panorama-mods)."
            )
        return scanned

    qollock_vpks = [x for x in pano_vpks if x["is_qollock"]]
    other_pano = [x for x in pano_vpks if not x["is_qollock"]]

    if not qollock_vpks:
        raise RuntimeError(
            f"No QOLLOCK Panorama VPK found in {addons_dir} (expected panorama/scripts/core/ql_app.vjs_c)."
        )
    if len(qollock_vpks) > 1 or other_pano:
        details = "\n".join(
            f"  - {x['file']} ({'QOLLOCK' if x['is_qollock'] else 'OTHER PANORAMA MOD'}): "
            f"{x['panorama_code']} xml/css/js ({x['panorama_total']} total panorama files; e.g. {', '.join(x['sample'][:3])})"
            for x in pano_vpks
        )
        raise RuntimeError(
            f"Expected QOLLOCK to be the ONLY Panorama mod in {addons_dir}, found {len(pano_vpks)}:\n{details}\n"
            "Remove extra Panorama VPKs so VProfLite/FPS numbers are not contaminated "
            "(or pass --allow-extra-panorama-mods to override)."
        )
    return scanned


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("addons_dir", type=Path)
    ap.add_argument("--mode", choices=["scan", "BASE_GAME", "MODDED"], default="scan")
    args = ap.parse_args()
    if args.mode == "scan":
        for item in scan_addons_panorama(args.addons_dir):
            tag = "QOLLOCK" if item["is_qollock"] else ("PANORAMA" if item["panorama_total"] else "non-panorama")
            print(f"{item['file']}: {tag} (code={item['panorama_code']}, total={item['panorama_total']})")
        return 0
    assert_clean_panorama_addons(args.addons_dir, args.mode)
    print(f"[VPK Audit] {args.addons_dir} passed {args.mode} check.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
