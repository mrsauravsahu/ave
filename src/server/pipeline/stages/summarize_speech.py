#!/usr/bin/env python3
"""Decide which channel carries the voice.

A channel has speech if the transcriber returns even one word it is *very* sure
of. Voice is unmistakable to the model; engine noise is not. That makes the whole
clip unnecessary - the first window with a confident word settles that channel,
which is what keeps this affordable on a Pi.

The catch is that whisper narrates non-speech confidently: "( car engine revving )"
comes back at p=0.95 on a channel with no voice on it. With a one-word rule those
annotations would decide the answer, so they are excluded at segment level - if a
segment's text is a bracketed annotation, none of its words count.

Usage: summarize_speech.py <out.json> mono
       summarize_speech.py <out.json> identical <l-r-db>
       summarize_speech.py probe <transcript.json>          # exit 0 if speech
       summarize_speech.py <out.json> stereo --left <t.json>... --right <t.json>...
"""
import json
import sys
from pathlib import Path

# One word at or above this is enough. Set high on purpose: the claim is "the
# model is certain this is a word", not "something was probably said".
HIGH_CONFIDENCE = 0.90

BRACKETS = ("(", "[", "{", "*", "♪")


def is_annotation(text):
    t = text.strip()
    return bool(t) and t[0] in BRACKETS


def real_words(doc):
    """Confident, lexical words, with annotation segments dropped whole."""
    out = []
    for seg in doc.get("segments", []):
        if is_annotation(seg.get("text", "")):
            continue
        for w in seg.get("words", []):
            text = w.get("word", "").strip()
            if not text or is_annotation(text) or text[-1] in (")", "]", "}"):
                continue
            if not any(ch.isalpha() for ch in text):
                continue
            out.append(w)
    return out


def summarize(paths):
    """Merge every window transcribed for one channel into a single verdict."""
    words, best, sample = [], None, []
    for p in paths:
        doc = json.loads(Path(p).read_text(encoding="utf-8"))
        for w in real_words(doc):
            words.append(w)
            if best is None or w.get("p", 0) > best.get("p", 0):
                best = w
            if len(sample) < 40:
                sample.append(w["word"])

    confident = [w for w in words if w.get("p", 0) >= HIGH_CONFIDENCE]
    return {
        "hasSpeech": bool(confident),
        "words": len(words),
        "confidentWords": len(confident),
        "topConfidence": round(best.get("p", 0), 3) if best else 0.0,
        "topWord": best["word"] if best else "",
        "windows": len(paths),
        "text": " ".join(sample),
    }


def verdict_for(left, right):
    if left["hasSpeech"] and right["hasSpeech"]:
        return "both"
    if left["hasSpeech"]:
        return "left"
    if right["hasSpeech"]:
        return "right"
    return "neither"


def split_args(argv):
    sides, current = {"--left": [], "--right": []}, None
    for a in argv:
        if a in sides:
            current = a
        elif current:
            sides[current].append(a)
    return sides["--left"], sides["--right"]


def main():
    # probe mode: used by the stage to stop as soon as a channel is decided.
    if sys.argv[1] == "probe":
        doc = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
        found = any(w.get("p", 0) >= HIGH_CONFIDENCE for w in real_words(doc))
        sys.exit(0 if found else 1)

    out_path, mode = sys.argv[1:3]

    if mode == "mono":
        doc = {"schema": 2, "channels": 1, "verdict": "mono", "left": None, "right": None}
    elif mode == "identical":
        # Stereo on paper, one signal in fact. Saying "both" would suggest a
        # choice exists; there is nothing to pick between.
        doc = {
            "schema": 2,
            "channels": 2,
            "verdict": "identical",
            "differenceDb": sys.argv[3] if len(sys.argv) > 3 else None,
            "left": None,
            "right": None,
        }
    else:
        left_paths, right_paths = split_args(sys.argv[3:])
        left, right = summarize(left_paths), summarize(right_paths)
        doc = {
            "schema": 2,
            "channels": 2,
            "verdict": verdict_for(left, right),
            "threshold": HIGH_CONFIDENCE,
            "left": left,
            "right": right,
        }

    Path(out_path).write_text(json.dumps(doc, indent=2), encoding="utf-8")
    print(f"speech verdict: {doc['verdict']}", file=sys.stderr)


if __name__ == "__main__":
    main()
