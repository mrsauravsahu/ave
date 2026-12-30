#!/usr/bin/env python3
"""Cheap per-clip signals, read before anything expensive runs.

Two parsers for tool output the stage has already produced:

  vad    whisper-vad-speech-segments' text output (centiseconds) -> vad.json
  motion ffmpeg `metadata=print` of lavfi.scene_score on the keyframes -> motion.json

Neither decodes media itself; the stage runs the tools and hands the text here.

Usage: signals.py vad <vad.txt> <duration> <out.json>
       signals.py motion <scene.txt> <duration> <out.json>
"""
import json
import math
import re
import sys
from pathlib import Path

VAD_RE = re.compile(r"start\s*=\s*([\d.]+)\s*,\s*end\s*=\s*([\d.]+)")


def vad(text, duration):
    runs = []
    for m in VAD_RE.finditer(text):
        # The tool prints centiseconds, whatever the column says.
        s, e = float(m.group(1)) / 100.0, float(m.group(2)) / 100.0
        if e > s:
            runs.append([round(s, 2), round(min(e, duration or e), 2)])
    speech = sum(e - s for s, e in runs)
    return {
        "schema": 1,
        "duration": round(duration, 3),
        "speechSeconds": round(speech, 2),
        "speechRatio": round(speech / duration, 4) if duration else 0.0,
        "runs": runs,
    }


def motion(text, duration):
    """Max scene score per whole second. Keyframes only, so on DJI (1 s GOP) this
    is the change from one second to the next: a turn, a pass, a new view."""
    buckets = [0.0] * max(1, int(math.ceil(duration)))
    t = None
    for line in text.splitlines():
        if "pts_time:" in line:
            try:
                t = float(line.rsplit("pts_time:", 1)[1].split()[0])
            except ValueError:
                t = None
        elif line.startswith("lavfi.scene_score=") and t is not None:
            i = min(len(buckets) - 1, max(0, int(t)))
            buckets[i] = max(buckets[i], float(line.split("=", 1)[1]))
    ordered = sorted(buckets)
    median = ordered[len(ordered) // 2] if ordered else 0.0
    active = sum(1 for v in buckets if v >= 0.1) / len(buckets)
    return {
        "schema": 1,
        "duration": round(duration, 3),
        "median": round(median, 4),
        "activeRatio": round(active, 4),
        "perSecond": [round(v, 3) for v in buckets],
    }


def main():
    kind, src, duration, out = sys.argv[1], sys.argv[2], float(sys.argv[3]), sys.argv[4]
    text = Path(src).read_text(encoding="utf-8", errors="replace")
    doc = vad(text, duration) if kind == "vad" else motion(text, duration)
    Path(out).write_text(json.dumps(doc), encoding="utf-8")
    if kind == "vad":
        print(f"vad: {doc['speechSeconds']}s speech in {len(doc['runs'])} runs "
              f"({doc['speechRatio'] * 100:.1f}%)", file=sys.stderr)
    else:
        print(f"motion: median {doc['median']}, active {doc['activeRatio'] * 100:.0f}% of seconds",
              file=sys.stderr)


if __name__ == "__main__":
    main()
