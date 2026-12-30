#!/usr/bin/env python3
"""Waveform peaks for the review UI, read from raw interleaved s16le on stdin.

Peaks are per channel, not from the mono mix. docs/non-functional/performance/measurements.md measured only
a 1.2 dB gap between channel 0 and channel 1, so the voice-vs-exhaust split is
unconfirmed - collapsing to mono would hide exactly the difference the operator
is trying to judge.

Audio-only decode runs at ~425x realtime, which is why this is cheap enough to
do on a Pi during ingest.

Usage: ffmpeg ... -f s16le - | peaks.py <sample-rate> <channels> <out.json>
"""
import array
import json
import os
import sys
from pathlib import Path

BUCKETS_PER_SECOND = int(os.environ.get("AVE_PEAKS_PER_SECOND", "20"))
CHANNEL_NAMES = ["left", "right"]


def main():
    sample_rate = int(sys.argv[1])
    channels = int(sys.argv[2])
    out_path = sys.argv[3]

    per_bucket = max(1, sample_rate // BUCKETS_PER_SECOND)
    frame_bytes = 2 * channels
    chunk_frames = per_bucket * 16

    peaks = [[] for _ in range(channels)]
    pending = [0] * channels
    frames_total = 0
    remaining = per_bucket

    while True:
        chunk = sys.stdin.buffer.read(chunk_frames * frame_bytes)
        if not chunk:
            break
        # Never split a frame across reads, or the channels would swap.
        usable = len(chunk) - (len(chunk) % frame_bytes)
        samples = array.array("h")
        samples.frombytes(chunk[:usable])

        for i in range(0, len(samples), channels):
            for c in range(channels):
                v = abs(samples[i + c])
                if v > pending[c]:
                    pending[c] = v
            frames_total += 1
            remaining -= 1
            if remaining == 0:
                for c in range(channels):
                    peaks[c].append(round(pending[c] / 32768.0, 4))
                    pending[c] = 0
                remaining = per_bucket

    if remaining != per_bucket:
        for c in range(channels):
            peaks[c].append(round(pending[c] / 32768.0, 4))

    doc = {
        "schema": 2,
        "sample_rate": sample_rate,
        "channels": channels,
        "buckets_per_second": BUCKETS_PER_SECOND,
        "duration": round(frames_total / sample_rate, 3) if sample_rate else 0,
        "peaks": {
            CHANNEL_NAMES[c] if c < len(CHANNEL_NAMES) else f"ch{c}": peaks[c]
            for c in range(channels)
        },
    }
    Path(out_path).write_text(json.dumps(doc), encoding="utf-8")

    means = [
        round(sum(p) / len(p), 4) if p else 0.0 for p in peaks
    ]
    print(f"{len(peaks[0])} peaks/channel over {doc['duration']:.1f}s, "
          f"mean per channel: {means}", file=sys.stderr)


if __name__ == "__main__":
    main()
