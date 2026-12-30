---
notion: https://app.notion.com/p/3b68d9b5959f8138a4a5c979ab168a3d
---

# Measured facts

Measured from `library/inbox/`, 2026-08-08. The architecture rests on these. Re-measure
before changing it — two earlier design premises died here.

## Files

| | Original `.MP4` | Sidecar `.LRF` |
|---|---|---|
| Video | HEVC Main 10, 2688x1512, 10-bit | H.264 High, 1280x720, 8-bit |
| Audio | AAC LC 48 kHz stereo | AAC LC 48 kHz stereo |
| Frame rate | 23.976 | 23.976 |
| Size | ~300 MB/min, ~15 GB per 50 min | ~60 MB/min, ~3 GB per 50 min |

**`.LRF` is a browser-playable 720p proxy, not a log file.**
`ai/plan-inbox-to-mlt-clips.md:8` says otherwise and is wrong. It is frame-aligned with
the master — durations match to the microsecond on both tested pairs (`31.957333`,
`1910.933333`), so timecodes transfer unchanged.

Consequence: the Pi reads the 3 GB proxy and touches the 15 GB master exactly once, with
a keyframe-snapped `-c copy`. **No stage on the Pi decodes 10-bit HEVC**, and browser
preview needs no transcode.

## Audio

On a 31.8-minute source:

| Measurement | Result |
|---|---|
| `silencedetect` at -30 dB, whole file | zero hits |
| Mean / max volume | -17.1 dB / 0.0 dB, clipping |
| Channel 0 vs 1 mean, 120 s sample | -14.9 dB vs -16.1 dB |
| Audio-only decode of 31.8 min | 4.5 s, ~425x realtime |

**No silence anywhere.** That rules out energy-threshold segmentation, and it is exactly
the condition where small Whisper models hallucinate. The 1.2 dB channel gap means the
voice-vs-exhaust split premise in `docs/plans/dji-dlog-ingestion.md` is **not** confirmed.

425x realtime decode is why waveform generation on a Pi is cheap.

## Whisper on a Pi 5

Quantised, approximate. Benchmark on the real hardware before fixing a model size.

| Model | Speed | 50-minute file |
|---|---|---|
| `base.en` | ~2-4x realtime | ~15-25 min |
| `small.en` | ~1x realtime | ~50 min |
| `large-v3` | ~0.1-0.15x | 6-8 hours |

`large-v3` on the Pi is not viable. Hence the two-pass design: fast pass on the Pi,
operator reviews the waveform, re-runs large on the PC when suspicious.

Related: [[architecture]], [[pipeline]]
