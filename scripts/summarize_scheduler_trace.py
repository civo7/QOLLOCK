"""Aggregate QLTrace output, retaining raw tick boundaries and clock precision."""
import argparse
import collections
import json
from pathlib import Path
import re


def decode(log):
    windows = {}
    for kind, raw in re.findall(r"\[(QLTrace|QLRows)\] (\[.*\])", log):
        data = json.loads(raw)
        index = data[0]
        if kind == "QLTrace":
            if index in windows:
                raise ValueError("Repeated window ID. Use one client session per log.")
            windows[index] = dict(highRes=data[1], keys=data[2], expected=data[3], rows=[])
        else:
            if index not in windows:
                raise ValueError("Missing scheduler header")
            rows = windows[index]["rows"]
            if len(rows) != data[1]:
                raise ValueError("Missing or repeated scheduler rows")
            rows.extend(data[2])
    if not windows:
        raise ValueError("No scheduler data")
    for item in windows.values():
        if not item["rows"] or len(item["rows"]) != item["expected"]:
            raise ValueError("Incomplete scheduler window")
    return windows


def summarize(windows):
    samples = collections.defaultdict(list)
    batches = []
    for index, item in windows.items():
        for offset, duration, *calls in item["rows"]:
            if len(calls) % 2:
                raise ValueError("Incomplete callback pair")
            batch = []
            children = 0
            for key, us in zip(calls[::2], calls[1::2]):
                if not 0 <= key < len(item["keys"]):
                    raise ValueError("Invalid callback index")
                name = item["keys"][key]
                if name.startswith("second/"):
                    children += us
                if name == "ql_game_time":
                    us -= children
                    children = 0
                samples[name].append((us, duration))
                batch.append([name, us])
            batches.append(dict(window=index, offset=offset, duration=duration, calls=batch))
    rows = []
    for name, calls in samples.items():
        rows.append(dict(owner=name, calls=len(calls), total=sum(t for t, _ in calls),
                         max=max(t for t, _ in calls),
                         slow=sum(t for t, batch in calls if batch >= 2000),
                         over2ms=sum(t >= 2000 for t, _ in calls)))
    return dict(windows=len(windows), highRes=all(w["highRes"] for w in windows.values()),
                batches=len(batches), total=sum(x["duration"] for x in batches),
                slow=sum(x["duration"] >= 2000 for x in batches),
                owners=sorted(rows, key=lambda x: -x["total"]),
                longest=sorted(batches, key=lambda x: -x["duration"])[:20])


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("log", type=Path)
    cli.add_argument("--skip-warmup", action="store_true")
    args = cli.parse_args()
    traces = decode(args.log.read_text(encoding="utf-8", errors="replace"))
    if args.skip_warmup:
        if len(traces) < 2:
            cli.error("No measured windows after warmup")
        del traces[min(traces)]
    print(json.dumps(summarize(traces), indent=2))
