"""
Verbatim, word-timed transcription shared by the generate-subtitles scripts.

Whisper decodes 30s windows as fluent text. When a take repeats the same line
several times it reads that as a hallucination loop: it re-decodes at a higher
temperature and paraphrases, drops or merges the repeats, and stretches word
timings across the pauses between them. So the audio is split at its pauses
first and every stretch of speech is transcribed on its own: a take cannot be
merged with the next one, and a word can never land outside the stretch it was
spoken in. Decoding is deterministic with the loop check off, so what comes
back is what was said.

Even so, a line said again within one stretch can come back once, with nothing
where the repeat was. So any part of a stretch that is voiced but has no words is
transcribed again on its own (fill_holes).
"""

import json
import os

import numpy as np

SR = 16000
FRAME = SR * 30 // 1000  # 30ms
MIN_PAUSE = 0.6  # a gap shorter than this is inside a take, not between two
MIN_SPEECH = 0.15
PAD = 0.15  # keep the attack of the first word and the tail of the last
# Whisper's stock ghosts ("Thank you.", "mm-hmm") on a stretch of noise come back
# with no_speech_prob around 0.9; real short takes measured 0.03-0.35, but one was
# 0.74. The ghosts are also unsure of their words (avg_logprob -0.83 to -0.93, that
# take -0.34), so both have to say noise.
NO_SPEECH_MAX = 0.6
GHOST_LOGPROB = -0.6
# A repeat Whisper skipped: at least this much voice with no word on it.
MIN_HOLE = 0.5
# Whisper's word ends run early: voice this short right after a word is its tail.
WORD_TAIL = 0.3
HOLE_PAD = 0.1
DECODE = dict(
    word_timestamps=True,
    temperature=0.0,
    compression_ratio_threshold=None,
    condition_on_previous_text=False,
    beam_size=5,
)


def voiced_frames(audio):
    """True for each 30ms frame that is louder than a threshold set per clip,
    between its noise floor and its speech level."""
    n = len(audio) // FRAME
    if n == 0:
        return np.zeros(0, dtype=bool)
    frames = audio[: n * FRAME].reshape(n, FRAME)
    db = 20 * np.log10(np.sqrt((frames**2).mean(axis=1)) + 1e-10)
    lo, hi = np.percentile(db, 10), np.percentile(db, 95)
    return db > lo + (hi - lo) * 0.3


def runs_of(on, min_pause):
    """[start, end] seconds of the True runs, joined over pauses under min_pause."""
    runs, start = [], None
    for i, v in enumerate(list(on) + [False]):
        if v and start is None:
            start = i
        elif not v and start is not None:
            s, e = start * FRAME / SR, i * FRAME / SR
            if runs and s - runs[-1][1] < min_pause:
                runs[-1][1] = e
            else:
                runs.append([s, e])
            start = None
    return runs


def speech_spans(audio, on=None):
    """(start, end) seconds of each stretch of speech."""
    runs = runs_of(voiced_frames(audio) if on is None else on, MIN_PAUSE)
    total = len(audio) / SR
    return [(max(0.0, s - PAD), min(total, e + PAD)) for s, e in runs if e - s >= MIN_SPEECH]


def speech_sample(audio, spans, seconds=30):
    """Up to `seconds` of speech, for detecting the language once per clip."""
    parts, have = [], 0.0
    for s, e in spans:
        parts.append(audio[int(s * SR) : int(e * SR)])
        have += e - s
        if have >= seconds:
            break
    return np.concatenate(parts) if parts else audio


def is_ghost(seg):
    """Words Whisper made up on a stretch of noise."""
    return seg["no_speech_prob"] > NO_SPEECH_MAX and seg.get("avg_logprob", -1.0) < GHOST_LOGPROB


def words_in(audio, transcribe, s, e, trust=False):
    """`trust`: someone says there is speech here, so nothing is dropped as noise."""
    words = []
    for seg in transcribe(audio[int(s * SR) : int(e * SR)]):
        if not trust and is_ghost(seg):
            continue
        for w in seg["words"]:
            text = w["word"].strip()
            if text:
                words.append((min(e, s + w["start"]), min(e, s + w["end"]), text))
    return words


def holes_in(on, words, s, e):
    """Parts of the stretch s..e that are voiced but have no word on them."""
    edges = [s] + [t for w in words for t in (w[0], w[1])] + [e]
    out = []
    for k in range(0, len(edges), 2):
        a, b = edges[k], edges[k + 1]
        if b - a < MIN_HOLE:
            continue
        first = int(a * SR / FRAME)
        runs = [(a0 + first * FRAME / SR, b0 + first * FRAME / SR) for a0, b0 in runs_of(on[first : int(b * SR / FRAME)], 0.1)]
        # What is left of the word before is not a hole.
        if k and runs and runs[0][0] - a < 0.1 and runs[0][1] - a < WORD_TAIL:
            runs = runs[1:]
        if sum(y - x for x, y in runs) >= MIN_HOLE:
            out.append((max(a, runs[0][0] - HOLE_PAD), min(b, runs[-1][1] + HOLE_PAD)))
    return out


def bare(word):
    return "".join(c for c in word[2].lower() if c.isalnum())


def fill_holes(audio, transcribe, on, words, s, e, depth=3, trust=False):
    """The words of a stretch with what Whisper skipped put back: each voiced hole
    is transcribed on its own, and again while that turns up words (a line said
    three times can lose two)."""
    if depth == 0:
        return words
    found = []
    for a, b in holes_in(on, words, s, e):
        if (a, b) == (s, e):
            continue  # the same audio again would say the same
        fresh = words_in(audio, transcribe, a, b, trust)
        # One word, the same as the one it runs straight on from, is that word drawn
        # out ("fiiiles"), not said again.
        before = next((w for w in reversed(words) if w[1] <= a + 0.01), None)
        if len(fresh) == 1 and before and a - before[1] < HOLE_PAD and bare(fresh[0]) == bare(before):
            continue
        if fresh:
            print(f"Found skipped speech at {a:.2f}s: {' '.join(w[2] for w in fresh)}")
            found += fill_holes(audio, transcribe, on, fresh, a, b, depth - 1, trust)
    return sorted(words + found)


def timed_words(audio, transcribe):
    """Words with absolute times. `transcribe(chunk)` returns segments as dicts with
    no_speech_prob, avg_logprob and words [{start, end, word}] relative to the chunk."""
    on = voiced_frames(audio)
    words = []
    for s, e in speech_spans(audio, on):
        words += fill_holes(audio, transcribe, on, words_in(audio, transcribe, s, e), s, e)
    return words


def format_ts(seconds: float) -> str:
    # Rounded once, as whole ms: taking seconds and ms apart wrote 116.9999 as 1:57,999.
    ms = round(seconds * 1000)
    return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"


def write_outputs(words, output_json):
    """One subtitle per word, as JSON and as <base>.subtitle.srt beside it."""
    subtitles = [
        {"index": i, "start": format_ts(s), "end": format_ts(e), "text": t}
        for i, (s, e, t) in enumerate(words, start=1)
    ]
    with open(output_json, "w", encoding="utf-8") as f:
        json.dump({"subtitles": subtitles}, f, indent=2, ensure_ascii=False)

    srt_path = os.path.splitext(output_json)[0] + ".subtitle.srt"
    with open(srt_path, "w", encoding="utf-8") as f:
        for sub in subtitles:
            f.write(f"{sub['index']}\n{sub['start']} --> {sub['end']}\n{sub['text']}\n\n")
    print(f"Standard SRT written: {srt_path}")


# A retry from the editor transcribes only the stretches its clips use, given as
# "start-end,start-end" seconds of the source. Each is padded so a word at a cut
# is heard whole.
RANGE_PAD = 0.3


def requested_ranges():
    """The source ranges to re-transcribe (AVE_SUBTITLE_RANGES), merged; None for all."""
    raw = os.environ.get("AVE_SUBTITLE_RANGES", "").strip()
    if not raw:
        return None
    ranges = []
    for part in raw.split(","):
        try:
            s, e = (float(x) for x in part.split("-", 1))
        except ValueError:
            continue
        if e > s:
            ranges.append([max(0.0, s - RANGE_PAD), e + RANGE_PAD])
    ranges.sort()
    merged = []
    for s, e in ranges:
        if merged and s <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], e)
        else:
            merged.append([s, e])
    return merged or None


def _parse_ts(ts):
    h, m, rest = ts.strip().split(":")
    s, ms = rest.split(",")
    return int(h) * 3600 + int(m) * 60 + int(s) + int(ms) / 1000


def read_words(srt_path):
    """The words of an existing <base>.subtitle.srt, as (start, end, text)."""
    if not os.path.exists(srt_path):
        return []
    words = []
    with open(srt_path, encoding="utf-8") as f:
        for block in f.read().strip().split("\n\n"):
            lines = block.strip().split("\n")
            if len(lines) >= 3 and "-->" in lines[1]:
                a, b = lines[1].split("-->")
                try:
                    words.append((_parse_ts(a), _parse_ts(b), " ".join(lines[2:]).strip()))
                except ValueError:
                    continue
    return words


def requested_part():
    """One stretch picked by hand to hear again (AVE_SUBTITLE_PART, "start-end"), or None."""
    raw = os.environ.get("AVE_SUBTITLE_PART", "").strip()
    if not raw:
        return None
    s, e = (float(x) for x in raw.split("-", 1))
    return (max(0.0, s), e) if e > s else None


def part_words(audio, transcribe, s, e):
    """The words of a stretch picked because some are missing. It is heard two ways,
    as one piece (a quiet word is below what counts as speech, so splitting would leave
    it out) and split at its pauses (which keeps repeats apart), and the way that
    found more words wins. Words in the padding round the pick are left out."""
    total = len(audio) / SR
    a, b = max(0.0, s - RANGE_PAD), min(total, e + RANGE_PAD)
    if b <= a:
        return []
    clip = audio[int(a * SR) : int(b * SR)]
    on = voiced_frames(clip)
    length = len(clip) / SR
    whole = fill_holes(clip, transcribe, on, words_in(clip, transcribe, 0.0, length, True), 0.0, length, trust=True)
    split = []
    for x, y in speech_spans(clip, on):
        split += fill_holes(clip, transcribe, on, words_in(clip, transcribe, x, y, True), x, y, trust=True)
    keep = lambda words: [(ws + a, we + a, t) for ws, we, t in words if s <= (ws + we) / 2 + a < e]
    whole, split = keep(whole), keep(split)
    print(f"As one piece: {len(whole)} words, split at pauses: {len(split)}")
    return split if len(split) >= len(whole) else whole


def words_for(audio, transcribe, output_json):
    """Every word of the clip, or with AVE_SUBTITLE_RANGES set, the existing
    transcript with just those ranges transcribed again: words whose middle falls
    in a range are replaced, the rest of the transcript is kept as it was."""
    part = requested_part()
    if part:
        return part_words(audio, transcribe, *part)
    ranges = requested_ranges()
    if ranges is None:
        return timed_words(audio, transcribe)
    total = len(audio) / SR
    fresh = []
    for s, e in ranges:
        e = min(e, total)
        if e <= s:
            continue
        print(f"Transcribing {s:.2f}s-{e:.2f}s")
        fresh += [(ws + s, we + s, t) for ws, we, t in timed_words(audio[int(s * SR) : int(e * SR)], transcribe)]
    inside = lambda w: any(s <= (w[0] + w[1]) / 2 < e for s, e in ranges)
    # The transcript the editor reads: <base>.subtitle.srt, else the plain .srt
    # an import left (which this run is about to overwrite with JSON).
    old = read_words(os.path.splitext(output_json)[0] + ".subtitle.srt") or read_words(output_json)
    kept = [w for w in old if not inside(w)]
    return sorted(kept + fresh)
