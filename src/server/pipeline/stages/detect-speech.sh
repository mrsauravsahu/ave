#!/usr/bin/env bash
# detect-speech <source-id>
#
# Which channel carries the voice? docs/non-functional/performance/measurements.md could not settle it from
# levels alone, and the ingested pairs disagree (0.253/0.445 vs 0.369/0.361), so
# level is not a usable signal. Ask the transcriber instead.
#
# Two things keep it cheap enough for a Pi. Channels that are bit-identical are
# caught by measuring L-R first, which needs no model at all. Otherwise a channel
# is called on a single confidently-recognised word, so only sampled windows are
# transcribed and each channel stops as soon as it is decided - cost is bounded by
# window count, not clip length.
#
# Writes speech.json. Reads the proxy, never the master.
set -euo pipefail

AVE_STAGE=detect-speech
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"
. "$STAGES_DIR/whisper.sh"

source_id="${1:-}"
[ -n "$source_id" ] || die "usage: detect-speech <source-id>"
need ffmpeg ffprobe jq

out_dir="$(resolve_source_dir "$source_id")" || die "not ingested: $source_id"
out="$out_dir/speech.json"

if have_all "$out"; then
  log "already detected: $source_id"
  exit 0
fi

# The mono audio.16k.wav that ingest wrote has already collapsed the channels, so
# this has to go back to a source that still has both. proxy.mp4 carries the same
# audio as the master and is 30 MB rather than 15 GB.
src="$out_dir/proxy.mp4"
[ -s "$src" ] || die "no proxy.mp4 for $source_id"

channels="$(probe "$src" stream=channels)"
: "${channels:=1}"

atomic_begin

if [ "$channels" -lt 2 ]; then
  log "mono source, nothing to compare"
  "$(python_bin)" "$STAGES_DIR/summarize_speech.py" "$TMP_DIR/speech.json" mono
  commit_artifact "$TMP_DIR/speech.json" "$out"
  exit 0
fi

# A file can be stereo on paper and dual-mono in fact: DJI_20260808194438_0145_D
# has L-R at -inf, two bit-identical channels. Transcribing both would burn two
# whisper passes to compare a signal with itself, so measure the difference first.
# Sampled over the first two minutes; a rig does not change wiring mid-clip.
log "checking whether the channels differ"
diff_db="$(ffmpeg -hide_banner -nostats -t 120 -i "$src" \
            -af "pan=mono|c0=0.5*FL-0.5*FR,astats" -f null - 2>&1 \
          | awk '/RMS level dB/ { v=$NF } END { print v }')"
: "${diff_db:=0}"
log "L-R difference: ${diff_db} dB"

# -inf is exact silence. The threshold covers lossy-codec dither around it.
if [ "$diff_db" = "-inf" ] || [ "$(echo "$diff_db < $IDENTICAL_CHANNELS_DB" | bc -l)" = "1" ]; then
  log "channels are identical — dual-mono, skipping both passes"
  "$(python_bin)" "$STAGES_DIR/summarize_speech.py" "$TMP_DIR/speech.json" identical "$diff_db"
  commit_artifact "$TMP_DIR/speech.json" "$out"
  exit 0
fi

# One confidently-recognised word is enough to call a channel, so there is no
# reason to transcribe the whole thing: sample a few windows and stop the moment
# a channel is decided. A 30 minute clip costs the same as a 2 minute one.
duration="$(duration_of "$src")"
: "${duration:=0}"

# Windows are spread across the clip rather than taken from the front: riders
# talk in bursts, and the opening seconds are often wind and engine only.
offsets=""
for frac in 10 45 80; do
  off="$(echo "scale=3; $duration * $frac / 100" | bc -l)"
  # Never start so late that the window runs past the end.
  if [ "$(echo "$off + $SPEECH_WINDOW_SECONDS > $duration" | bc -l)" = "1" ]; then
    off=0
  fi
  offsets="$offsets $off"
done
# A clip shorter than one window is just one pass from the start.
[ "$(echo "$duration <= $SPEECH_WINDOW_SECONDS" | bc -l)" = "1" ] && offsets="0"

python="$(python_bin)"
left_args=""; right_args=""
left_done=false; right_done=false
window=0

for off in $offsets; do
  $left_done && $right_done && break
  window=$((window + 1))

  for side in left right; do
    case "$side" in
      left)  expr="pan=mono|c0=FL"; $left_done  && continue ;;
      right) expr="pan=mono|c0=FR"; $right_done && continue ;;
    esac

    part="$TMP_DIR/$side.$window"
    # pan= rather than channelsplit so each side lands as a mono stream whisper
    # takes directly, at the 16 kHz it wants.
    ffmpeg -nostdin -v error -y -ss "$off" -t "$SPEECH_WINDOW_SECONDS" -i "$src" \
      -vn -af "$expr" -ac 1 -ar 16000 "$part.wav"

    log "window $window ($side, from ${off}s)"
    transcribe_audio "$part.wav" "$AVE_FAST_MODEL" "speech-$side-$window" "$part.json"

    if [ "$side" = left ]; then left_args="$left_args $part.json"
    else right_args="$right_args $part.json"; fi

    if "$python" "$STAGES_DIR/summarize_speech.py" probe "$part.json"; then
      log "  $side: confident speech found, no more windows needed"
      [ "$side" = left ] && left_done=true || right_done=true
    fi
  done
done

# shellcheck disable=SC2086 -- the arg lists are deliberately word-split
"$python" "$STAGES_DIR/summarize_speech.py" "$TMP_DIR/speech.json" stereo \
  --left $left_args --right $right_args

commit_artifact "$TMP_DIR/speech.json" "$out"
log "speech.json <- $(jq -r .verdict "$out")"
