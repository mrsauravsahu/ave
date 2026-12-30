#!/usr/bin/env python3
"""Transcribe only where someone speaks.

`cut` copies the VAD speech runs (merged and padded) out of audio.16k.wav into
one short wav, with a little silence between them, and writes the map from the
short clock back to the source clock. Only the runs are read, a window at a
time, so a 40 minute wav is never loaded whole.

`remap` puts a transcript of that short wav back on the source clock and drops
what whisper narrates rather than hears ("(engine revving)", music notes).

Usage: speech_windows.py cut <audio.16k.wav> <vad.json> <out.wav> <map.json>
       speech_windows.py remap <transcript.json> <map.json> <out.json>
"""
import json
import os
import sys
import wave
from pathlib import Path

MERGE_GAP = float(os.environ.get("AVE_SPEECH_MERGE_GAP", "1.0"))
PAD = float(os.environ.get("AVE_SPEECH_PAD", "0.4"))
MIN_RUN = float(os.environ.get("AVE_SPEECH_MIN_RUN", "0.6"))
SPACER = 0.5  # silence between runs, so whisper does not glue two remarks together

BRACKETS = ("(", "[", "{", "*", "♪")


def windows(runs, duration):
    merged = []
    for s, e in sorted(runs):
        if merged and s - merged[-1][1] <= MERGE_GAP:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    out = []
    for s, e in merged:
        if e - s < MIN_RUN:
            continue
        out.append([max(0.0, s - PAD), min(duration, e + PAD)])
    return out


def cut(wav_path, vad_path, out_wav, map_path):
    vad = json.loads(Path(vad_path).read_text(encoding="utf-8"))
    src = wave.open(wav_path, "rb")
    rate, width, ch = src.getframerate(), src.getsampwidth(), src.getnchannels()
    duration = src.getnframes() / rate
    spans = windows(vad.get("runs", []), duration)

    dst = wave.open(out_wav, "wb")
    dst.setnchannels(ch)
    dst.setsampwidth(width)
    dst.setframerate(rate)
    silence = b"\x00" * int(SPACER * rate) * width * ch
    mapping, clock = [], 0.0
    for s, e in spans:
        src.setpos(int(s * rate))
        frames = src.readframes(int((e - s) * rate))
        dst.writeframes(frames)
        n = len(frames) / (width * ch) / rate
        mapping.append({"dst": round(clock, 3), "src": round(s, 3), "len": round(n, 3)})
        clock += n
        dst.writeframes(silence)
        clock += SPACER
    dst.close()
    src.close()
    Path(map_path).write_text(json.dumps({"windows": mapping, "seconds": round(clock, 3)}), encoding="utf-8")
    print(f"speech windows: {len(mapping)} runs, {clock:.0f}s of {duration:.0f}s to transcribe", file=sys.stderr)


def to_source(t, mapping):
    """Short-clock time -> source time, via the window it falls in."""
    best = mapping[0]
    for w in mapping:
        if w["dst"] <= t:
            best = w
        else:
            break
    return round(best["src"] + min(max(0.0, t - best["dst"]), best["len"]), 3)


def is_annotation(text):
    t = text.strip()
    return bool(t) and (t[0] in BRACKETS or t[-1] in (")", "]", "}"))


def remap(transcript_path, map_path, out_path):
    doc = json.loads(Path(transcript_path).read_text(encoding="utf-8"))
    mapping = json.loads(Path(map_path).read_text(encoding="utf-8")).get("windows", [])
    kept, dropped = [], 0
    for seg in doc.get("segments", []):
        if is_annotation(seg.get("text", "")) or not mapping:
            dropped += 1
            continue
        words = [
            {**w, "start": to_source(w["start"], mapping), "end": to_source(w["end"], mapping)}
            for w in seg.get("words", [])
            if any(c.isalpha() for c in w.get("word", "")) and not is_annotation(w.get("word", ""))
        ]
        if not words:
            dropped += 1
            continue
        kept.append({**seg, "start": words[0]["start"], "end": words[-1]["end"], "words": words})
    doc["segments"] = kept
    doc["scope"] = "speech-only"
    doc["duration"] = kept[-1]["end"] if kept else 0.0
    Path(out_path).write_text(json.dumps(doc, indent=2), encoding="utf-8")
    print(f"speech-only transcript: {len(kept)} segments kept, {dropped} annotations/empties dropped",
          file=sys.stderr)


def main():
    if sys.argv[1] == "cut":
        cut(*sys.argv[2:6])
    else:
        remap(*sys.argv[2:5])


if __name__ == "__main__":
    main()
