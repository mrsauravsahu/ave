#!/usr/bin/env python3
"""The visual-and-speech index of a clip: moments worth cutting to.

Two kinds of candidate:
  speech  one whole thought from the transcript: a sentence (or a few said in
          one breath), never cut mid-sentence, so a reel keeps what was
          said and what it meant
  action  a peak of visual change (keyframe scene score) and loudness: an
          overtake, a turn, a new view, the engine opening up

Cut points are put on action: an action moment starts on the strongest change
in the two seconds before its peak and ends on the next one, so the cut lands
where the picture moves rather than on a still stretch of road.

Scores are percentiles within the clip, so a calm ride and a busy one both
yield their own best moments.

Usage: highlights.py <clip-dir> <out.json>
  reads motion.json, peaks.json, vad.json, clip-type.json and, when there is
  one, transcript.large.json or transcript.base.json from <clip-dir>
"""
import json
import os
import sys
from pathlib import Path

ACTION_LEN = float(os.environ.get("AVE_ACTION_SECONDS", "3"))
SPREAD = float(os.environ.get("AVE_ACTION_SPREAD", "15"))  # min seconds between action peaks
EDGE = 5  # the first and last seconds are the camera being switched on and off
MAX_ACTION = 40
MAX_SPEECH = 40
SPEECH_MIN = 1.2
# A thought ends at a sentence end, or where the speaker stopped (LONG_GAP).
# Whisper often writes a ride's commentary as one long run-on sentence joined by
# commas: past THOUGHT_SOFT it ends at its next clause break, and past
# THOUGHT_MAX at its last one (its longest pause only when it has none). A
# thought too long for a short reel is left out of it, never cut.
# (Schema 1 split every 0.8 s pause and every 10 s, mid-sentence.)
LONG_GAP = 1.5
THOUGHT_SOFT = 30.0
THOUGHT_MAX = 45.0
SENTENCE_END = (".", "?", "!", "\u2026")
CLAUSE_END = SENTENCE_END + (",", ";", ":", "\u2014")
SCHEMA = 2


def read(p):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def percentiles(values):
    order = sorted(range(len(values)), key=lambda i: values[i])
    out = [0.0] * len(values)
    n = max(1, len(values) - 1)
    for rank, i in enumerate(order):
        out[i] = rank / n
    return out


def loudness(peaks, n):
    """Mean peak per second across channels, 0..1."""
    if not peaks:
        return [0.0] * n
    per = int(peaks.get("buckets_per_second", 20)) or 20
    chans = [v for v in (peaks.get("peaks") or {}).values() if v]
    out = []
    for i in range(n):
        vals = [max(c[j] for c in chans if j < len(c)) for j in range(i * per, (i + 1) * per)
                if any(j < len(c) for c in chans)]
        out.append(sum(vals) / len(vals) if vals else 0.0)
    return out


def spoken_words(transcript):
    """The transcript's words without whisper's annotations: "(engine revving)",
    "[music]" are not speech, so they are neither a spoken moment nor a reason
    to keep an action cut off the road."""
    out, depth = [], 0
    for w in (w for s in (transcript or {}).get("segments", []) for w in s.get("words", [])):
        t = w.get("word", "").strip()
        opens, closes = t.count("(") + t.count("["), t.count(")") + t.count("]")
        inside = depth > 0 or opens > 0 or closes > 0
        depth = max(0, depth + opens - closes)
        if not inside and t:
            out.append(w)
    return out


def thoughts(transcript):
    """Words into whole thoughts: never split mid-sentence unless it runs past
    THOUGHT_MAX, and then at its longest pause."""
    words = spoken_words(transcript)
    runs, cur = [], []

    def length(run):
        return run[-1]["end"] - run[0]["start"] if run else 0.0

    for w in words:
        if cur:
            last = cur[-1]["word"].strip()
            gap = w["start"] - cur[-1]["end"]
            ended = last.endswith(SENTENCE_END) and length(cur) >= SPEECH_MIN
            clause = last.endswith(CLAUSE_END) and length(cur) >= THOUGHT_SOFT
            if gap > LONG_GAP or ended or clause:
                runs.append(cur)
                cur = []
            elif w["end"] - cur[0]["start"] > THOUGHT_MAX and len(cur) > 1:
                # A monologue with no sentence end: split after its last clause
                # break, else at its longest pause.
                breaks = [i for i in range(1, len(cur)) if cur[i - 1]["word"].strip().endswith(CLAUSE_END)
                          and cur[i - 1]["end"] - cur[0]["start"] >= SPEECH_MIN]
                k = breaks[-1] if breaks else max(range(1, len(cur)), key=lambda i: cur[i]["start"] - cur[i - 1]["end"])
                runs.append(cur[:k])
                cur = cur[k:]
        cur.append(w)
    if cur:
        runs.append(cur)
    return runs


def join_words(run):
    """Tokens back into text: "didn" + "'t" is one word, not two."""
    out = ""
    for w in run:
        t = w["word"].strip()
        out += t if (not out or t[:1] in "'.,!?;:") else " " + t
    return out


def main():
    clip_dir, out_path = Path(sys.argv[1]), sys.argv[2]
    motion = read(clip_dir / "motion.json") or {}
    kind = (read(clip_dir / "clip-type.json") or {}).get("type", "mixed")
    m = motion.get("perSecond") or []
    n = len(m)
    duration = motion.get("duration") or n
    a = loudness(read(clip_dir / "peaks.json"), n)
    mp, ap = percentiles(m), percentiles(a)
    raw = [0.6 * mp[i] + 0.4 * ap[i] for i in range(n)]
    smooth = [sum(raw[max(0, i - 1):i + 2]) / len(raw[max(0, i - 1):i + 2]) for i in range(n)]

    transcript = read(clip_dir / "transcript.large.json") or read(clip_dir / "transcript.base.json")
    speech = []
    runs = thoughts(transcript)
    for run in runs:
        s, e = run[0]["start"], run[-1]["end"]
        if e - s < SPEECH_MIN:
            continue
        conf = sum(w.get("p", 0) for w in run) / len(run)
        lo, hi = max(0, int(s)), min(n, int(e) + 1)
        vis = sum(smooth[lo:hi]) / max(1, hi - lo) if n else 0.0
        speech.append({
            "kind": "speech",
            "start": round(max(0.0, s - 0.15, speech[-1]["end"] if speech else 0.0), 2),
            "end": round(min(duration, e + 0.25), 2),
            "score": round(0.55 + 0.3 * conf + 0.15 * vis, 3),
            "text": join_words(run)[:600],
        })
    speech.sort(key=lambda c: -c["score"])
    speech = speech[:MAX_SPEECH]

    # An action cut must not play part of something said: it would cut the
    # sentence (and its caption) mid-way. Every run of words counts, kept as a
    # candidate or not.
    spoken = [(r[0]["start"] - 0.15, r[-1]["end"] + 0.25) for r in runs]

    def busy(t0, t1):
        return any(a < t1 and t0 < b for a, b in spoken)

    action = []
    if kind != "talking":
        for i in sorted(range(EDGE, max(EDGE, n - EDGE)), key=lambda i: -smooth[i]):
            if len(action) >= MAX_ACTION:
                break
            if any(abs(i - c["peak"]) < SPREAD for c in action):
                continue
            # Start on the biggest change just before the peak: the cut lands on action.
            start = max(range(max(0, i - 2), i + 1), key=lambda j: m[j])
            end_lo, end_hi = start + 2, min(n - 1, start + int(ACTION_LEN) + 2)
            end = max(range(end_lo, end_hi + 1), key=lambda j: m[j]) if end_lo <= end_hi else start + ACTION_LEN
            if busy(start, end):
                continue
            action.append({
                "kind": "action",
                "peak": i,
                "start": float(start),
                "end": float(end),
                "score": round(smooth[i], 3),
                "motion": round(m[i], 3),
                "loudness": round(a[i], 3),
            })

    candidates = sorted(speech + action, key=lambda c: c["start"])
    for k, c in enumerate(candidates, 1):
        c["id"] = f"m{k}"
        c["duration"] = round(c["end"] - c["start"], 2)
        c.pop("peak", None)

    doc = {
        "schema": SCHEMA,
        "type": kind,
        "duration": duration,
        "candidates": candidates,
        # Every second's visual change, for snapping cut points later.
        "motion": m,
    }
    Path(out_path).write_text(json.dumps(doc), encoding="utf-8")
    print(f"highlights: {len(speech)} speech + {len(action)} action candidates ({kind})", file=sys.stderr)


if __name__ == "__main__":
    main()
