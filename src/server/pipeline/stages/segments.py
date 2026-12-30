#!/usr/bin/env python3
"""Group transcript words into kept moments.

Per source, keyed by source id. The original extract-key-moments.py (gone)
wrote a shared root segments.json from the first video only, which silently
dropped the rest of a batch.

The audio has no silence anywhere (docs/non-functional/performance/measurements.md: zero silencedetect hits
at -30 dB over 31.8 minutes), so segmentation is driven by word timings, never
by energy thresholds.

Usage: segments.py <transcript.json> <duration> <out.json>
"""
import json
import os
import sys
from pathlib import Path

MERGE_GAP = float(os.environ.get("AVE_MERGE_GAP", "1.5"))
BUFFER_PRE = float(os.environ.get("AVE_BUFFER_PRE", "3.0"))
BUFFER_POST = float(os.environ.get("AVE_BUFFER_POST", "3.0"))


def main():
    transcript_path, duration_s, out_path = sys.argv[1:4]
    duration = float(duration_s)
    doc = json.loads(Path(transcript_path).read_text(encoding="utf-8"))

    words = [w for seg in doc.get("segments", []) for w in seg.get("words", [])]
    if not words:
        # No speech found. Keep the whole source rather than discarding it: a
        # missed moment is unrecoverable, an over-long master is not.
        runs = [(0.0, duration)]
    else:
        runs = []
        start, end = words[0]["start"], words[0]["end"]
        for w in words[1:]:
            if w["start"] - end <= MERGE_GAP:
                end = max(end, w["end"])
            else:
                runs.append((start, end))
                start, end = w["start"], w["end"]
        runs.append((start, end))

    padded = [(max(0.0, s - BUFFER_PRE), min(duration, e + BUFFER_POST)) for s, e in runs]

    merged = []
    for s, e in padded:
        if merged and s <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])

    segments = [
        {"start": round(s, 3), "end": round(e, 3), "duration": round(e - s, 3)}
        for s, e in merged
    ]
    kept = sum(s["duration"] for s in segments)

    Path(out_path).write_text(json.dumps({
        "schema": 1,
        "source_duration": round(duration, 3),
        "kept_duration": round(kept, 3),
        "merge_gap": MERGE_GAP,
        "buffer_pre": BUFFER_PRE,
        "buffer_post": BUFFER_POST,
        "segments": segments,
    }, indent=2), encoding="utf-8")

    pct = (kept / duration * 100) if duration else 0
    print(f"{len(segments)} segments, {kept:.1f}s of {duration:.1f}s kept ({pct:.0f}%)",
          file=sys.stderr)


if __name__ == "__main__":
    main()
