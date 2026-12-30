#!/usr/bin/env python3
"""Decide what kind of clip this is, and so what to run on it.

Ride footage is mostly wind and engine with the odd remark. Whisper over 40
minutes of that is slow and writes "(engine revving)" for most of it, so the
type is settled from cheap signals first (VAD, keyframe motion, the name), and
the transcription plan follows from it.

Usage: classify.py <vad.json> <motion.json> <original-name> <out.json> [speech.json]
"""
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

# DJI Osmo Action / Pocket: DJI_<yyyymmddhhmmss>_<nnnn>_D.MP4
DJI_RE = re.compile(r"^DJI_\d{14}_\d{4}_[A-Z]\.", re.I)

TALKING_RATIO = 0.40       # mostly speech: cut on what is said
TALKING_STATIC_RATIO = 0.25  # plenty of speech and a camera that does not move
STATIC_MOTION = 0.03       # median keyframe scene score of a tripod / desk shot
RIDE_RATIO = 0.12          # speech under this is commentary in passing
RIDE_RATIO_DJI_LONG = 0.18  # a long action-cam file is ride footage unless it talks a lot
LONG_SECONDS = 300
MIN_SPEECH_SECONDS = 3.0   # below this there is nothing worth transcribing


def read(p):
    try:
        return json.loads(Path(p).read_text(encoding="utf-8")) if p else None
    except (OSError, ValueError):
        return None


def classify(vad, motion, name, speech=None):
    duration = vad.get("duration") or motion.get("duration") or 0.0
    ratio = vad.get("speechRatio", 0.0)
    speech_s = vad.get("speechSeconds", 0.0)
    median = motion.get("median", 0.0)
    active = motion.get("activeRatio", 0.0)
    dji = bool(DJI_RE.match(name or ""))
    verdict = (speech or {}).get("verdict")

    pct = f"{ratio * 100:.1f}%"
    reasons = [f"VAD hears speech in {speech_s:.0f}s of {duration:.0f}s ({pct})"]
    reasons.append(f"camera motion: median {median:.3f}, {active * 100:.0f}% of seconds change view")
    if dji:
        reasons.append("DJI action-camera file name")
    if verdict:
        reasons.append(f"speech verdict from detect-speech: {verdict}")

    if ratio >= TALKING_RATIO:
        kind = "talking"
        reasons.append(f"speech ratio >= {TALKING_RATIO:.0%}: commentary-led")
    elif ratio >= TALKING_STATIC_RATIO and median < STATIC_MOTION:
        kind = "talking"
        reasons.append(f"speech ratio >= {TALKING_STATIC_RATIO:.0%} with a static camera: talking head")
    elif ratio < RIDE_RATIO:
        kind = "ride"
        reasons.append(f"speech ratio < {RIDE_RATIO:.0%}: footage with remarks in passing")
    elif verdict == "neither" and ratio < TALKING_STATIC_RATIO:
        kind = "ride"
        reasons.append("no channel carried confident words and speech is sparse")
    elif dji and duration > LONG_SECONDS and ratio < RIDE_RATIO_DJI_LONG:
        kind = "ride"
        reasons.append(f"long DJI file with speech under {RIDE_RATIO_DJI_LONG:.0%}")
    else:
        kind = "mixed"
        reasons.append("speech and riding both carry the clip")

    if kind == "talking":
        transcribe = "full"
    elif speech_s >= MIN_SPEECH_SECONDS:
        transcribe = "speech-only"
    else:
        transcribe = "none"
    reasons.append({
        "full": "transcribe the whole clip",
        "speech-only": f"transcribe only the {len(vad.get('runs', []))} VAD speech runs",
        "none": f"skip transcription (under {MIN_SPEECH_SECONDS:.0f}s of speech)",
    }[transcribe])

    return {
        "schema": 1,
        "type": kind,
        "transcribe": transcribe,
        # Talking clips are cut on speech; everything else is indexed by what it shows.
        "visualIndex": kind != "talking",
        "reasons": reasons,
        "signals": {
            "duration": round(duration, 3),
            "speechSeconds": speech_s,
            "speechRatio": ratio,
            "speechRuns": len(vad.get("runs", [])),
            "motionMedian": median,
            "motionActive": active,
            "dji": dji,
            "speechVerdict": verdict,
        },
        "decidedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def main():
    vad_p, motion_p, name, out = sys.argv[1:5]
    speech = read(sys.argv[5]) if len(sys.argv) > 5 else None
    doc = classify(read(vad_p) or {}, read(motion_p) or {}, name, speech)
    Path(out).write_text(json.dumps(doc, indent=2), encoding="utf-8")
    # The reasons are logged by the stage (classify.sh), with timestamps.
    print(f"clip type: {doc['type']}, transcribe: {doc['transcribe']}", file=sys.stderr)


if __name__ == "__main__":
    main()
