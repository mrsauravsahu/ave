#!/usr/bin/env python3
"""Normalise whisper.cpp JSON into the ave transcript schema.

The fast pass and the large pass must be drop-in replaceable for each other,
which only holds if neither leaks whisper's own output shape downstream.

Usage: normalize_transcript.py <whisper.json> <model> <pass> <out.json>
"""
import json
import sys
from pathlib import Path


def to_seconds(ms):
    """whisper.cpp reports offsets in milliseconds."""
    return round(ms / 1000.0, 3)


def main():
    raw_path, model, pass_name, out_path = sys.argv[1:5]
    raw = json.loads(Path(raw_path).read_text(encoding="utf-8"))

    segments = []
    for seg in raw.get("transcription", []):
        text = seg.get("text", "").strip()
        if not text:
            continue

        tokens = []
        for tok in seg.get("tokens", []):
            tok_text = tok.get("text", "")
            # whisper.cpp emits special tokens like [_BEG_] alongside real words.
            if tok_text.startswith("[_") or not tok_text.strip():
                continue
            off = tok.get("offsets") or {}
            if "from" not in off or "to" not in off:
                continue
            tokens.append({
                "text": tok_text.strip(),
                "from": off["from"],
                "to": off["to"],
                "p": tok.get("p", 1.0),
            })

        # whisper.cpp runs the VAD before decoding, so a token offset is a
        # position in the speech-only stream: the silence has been cut out and
        # the clock runs shorter than the source. Only the segment offsets are
        # mapped back to the source clock, so a segment's start is the one
        # trustworthy anchor. Place its tokens relative to that anchor and throw
        # their absolute times away — otherwise word timings collapse towards
        # zero and every kept moment lands at the head of the video.
        off = seg.get("offsets") or {}
        anchor_ms = off.get("from", 0)
        if tokens:
            anchor_ms -= tokens[0]["from"]

        words = [{
            "start": to_seconds(anchor_ms + tok["from"]),
            "end": to_seconds(anchor_ms + tok["to"]),
            "word": tok["text"],
            "p": round(tok["p"], 4),
        } for tok in tokens]

        # A segment that ends where the next one starts is whisper padding the
        # gap; the last word is the honest end, and burn-in reads the segment.
        segments.append({
            "start": words[0]["start"] if words else to_seconds(anchor_ms),
            "end": words[-1]["end"] if words else to_seconds(off.get("to", anchor_ms)),
            "text": text,
            "words": words,
        })

    doc = {
        "schema": 1,
        "model": model,
        "pass": pass_name,
        "language": (raw.get("result") or {}).get("language"),
        "duration": segments[-1]["end"] if segments else 0.0,  # source offset of last word
        "segments": segments,
    }
    Path(out_path).write_text(json.dumps(doc, indent=2), encoding="utf-8")
    print(f"normalized {len(segments)} segments", file=sys.stderr)


if __name__ == "__main__":
    main()
