#!/usr/bin/env bash
# ingest <source-id>
#
# Reads the .LRF sidecar for everything; the 15 GB master is only renamed into
# place as `master.mp4`. No stage here decodes 10-bit HEVC.
#
# A source with no .LRF sidecar (a phone clip, an export, a non-DJI camera) is
# still ingestable: the proxy is transcoded down from the master instead. That is
# the one case where the master gets decoded, which is why the sidecar is
# preferred whenever the camera wrote one.
set -euo pipefail

AVE_STAGE=ingest
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"
. "$STAGES_DIR/whisper.sh"
. "$STAGES_DIR/classify.sh"

source_id="${1:-}"
[ -n "$source_id" ] || die "usage: ingest <source-id>"
need ffmpeg ffprobe bc jq

# Extensions vary by camera and by whatever wrote the file, so both the master
# and the sidecar are resolved by looking rather than by assuming .MP4/.LRF.
master_in=""
for ext in MP4 mp4 MOV mov WEBM webm MKV mkv; do
  [ -f "$INPUT_DIR/$source_id.$ext" ] && { master_in="$INPUT_DIR/$source_id.$ext"; break; }
done
master_in="${master_in:-$INPUT_DIR/$source_id.MP4}"
# Keep the path to the camera-original file so a WebM/Matroska normalization
# below does not replace what gets archived in the library.
original_in="$master_in"

proxy_in=""
for ext in LRF lrf; do
  [ -f "$INPUT_DIR/$source_id.$ext" ] && { proxy_in="$INPUT_DIR/$source_id.$ext"; break; }
done
proxy_in="${proxy_in:-$INPUT_DIR/$source_id.LRF}"

# The id is minted here and never derived from the name. Re-running the same
# file resolves back to the dir it already has, so ingest stays idempotent even
# though the library dir is a UUID rather than the file stem.
if ! out_dir="$(resolve_source_dir "$source_id")"; then
  out_dir="$LIBRARY_DIR/$(new_id)"
fi

# A clip that arrived another way (uploaded in the UI) already has its master in a
# clip dir and nothing in input/. Ingesting it works on that dir in place: the
# master is the input (the proxy is transcoded from it, as with any file without a
# .LRF) and it is never moved or quarantined, because it is not a copy of anything.
in_place=0
if [ ! -f "$master_in" ] && [ -s "$out_dir/master.mp4" ]; then
  master_in="$out_dir/master.mp4"
  original_in="$master_in"
  in_place=1
  log "in place: $out_dir/master.mp4"
fi

# Originals end up beside the artifacts once ingest is done with them, so the
# master and its full-quality source stay together and `input/` is emptied. Kept
# idempotent - moving something already moved (or absent) is a no-op - which is
# what lets the already-ingested path below sweep up leftovers from an older run.
keep_originals() {
  # The camera master is not copied beside the artifacts under its own name any
  # more: it *becomes* `master.mp4` (see the master section). Only a source whose
  # container had to be normalized still keeps a separate original, because then
  # `master.mp4` is the normalized file rather than what the camera wrote.
  if [ "$in_place" = 0 ] && [ -f "$original_in" ] && [ "$original_in" != "$master_in" ]; then
    mv -f "$original_in" "$out_dir/${original_in##*/}"
  fi
  if [ -f "$proxy_in" ]; then mv -f "$proxy_in" "$out_dir/${proxy_in##*/}"; fi
  return 0
}

# Move a finished source out of the staging library and into the clip pool, where
# the UI looks. The id is the dir name in both places, so nothing rewrites
# source.json and nothing else has to move. Idempotent: a source already in the
# pool - including one resolve_source_dir found there - is left where it is.
promote_to_clips() {
  local base="${out_dir##*/}"
  [ -d "$CLIPS_DIR/$base" ] && { out_dir="$CLIPS_DIR/$base"; return 0; }
  mkdir -p "$CLIPS_DIR"
  if mv -f "$out_dir" "$CLIPS_DIR/$base" 2>/dev/null; then
    out_dir="$CLIPS_DIR/$base"
  else
    # Promotion is a filing step, not part of the ingest contract: if it fails the
    # source is still fully ingested in the library, and the next run retries it.
    log "WARN: could not promote $base to $CLIPS_DIR"
  fi
  return 0
}

# Completeness is checked before the inputs are, because a finished ingest has
# already moved its originals into the library. Checking inputs first would make a
# successful source look like a missing one on every re-run.
if have_all "$out_dir/master.mp4" "$out_dir/proxy.mp4" "$out_dir/audio.16k.wav" \
            "$out_dir/peaks.json" "$out_dir/transcript.base.json" "$out_dir/segments.json"; then
  log "already ingested: $source_id"
  keep_originals
  promote_to_clips
  exit 0
fi

# The originals are only needed for the two artifacts derived from them. Once
# proxy.mp4 and master.mp4 exist, everything else can be re-derived from the
# library alone, which is what makes regenerating a single artifact possible
# once the originals have been moved into the library.
if [ ! -s "$out_dir/proxy.mp4" ] || [ ! -s "$out_dir/master.mp4" ]; then
  [ -f "$master_in" ] || die "no master: $master_in"
fi

atomic_begin
mkdir -p "$out_dir"

# WebM and Matroska masters do not play reliably in the browser or in melt, and
# the master is about to be stream-copied into MP4 segments. Normalize them to
# H.264/AAC MP4 once, then the rest of the stage stays unchanged.
master_container="$(probe "$master_in" format=format_name)"
# An unreadable master (a recording cut off before the camera wrote the moov
# atom) would otherwise surface as a bare ffmpeg exit 1 at the proxy step.
[ -n "$master_container" ] || die "unreadable master (no moov atom? recording cut off): $master_in"
case "$master_container" in
  *webm*|*matroska*)
    log "master is $master_container; transcoding to H.264/AAC MP4 first"
    ffmpeg -nostdin -v error -y -i "$master_in" \
      -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p \
      -c:a aac -b:a 192k -movflags +faststart \
      "$TMP_DIR/master-normalized.mp4"
    master_in="$TMP_DIR/master-normalized.mp4"
    ;;
esac

# A failed ingest leaves one self-contained dir per source: the originals and a
# note saying what went wrong. Nothing is deleted, so a retry is "move it back
# into input/ and run again" rather than a re-copy from the card. The dir is named
# by the file stem, not the id: a failure has no library dir to be found by.
quarantine_originals() {
  local status="$1" stem q master_name sidecar_name
  stem="${source_id##*/}"
  q="$QUARANTINE_DIR/$stem"
  master_name="${original_in##*/}"
  sidecar_name="${proxy_in##*/}"
  mkdir -p "$q"
  if [ -f "$original_in" ]; then mv -f "$original_in" "$q/$master_name"; fi
  if [ -f "$proxy_in" ]; then mv -f "$proxy_in" "$q/$sidecar_name"; fi
  jq -n \
    --arg id "$stem" \
    --arg originalName "$master_name" \
    --arg sidecarName "$sidecar_name" \
    --arg reason "${AVE_ERROR:-ingest failed}" \
    --argjson exitCode "$status" \
    --arg failedAt "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    '{id: $id,
      originalName: $originalName,
      sidecarName: (if $sidecarName == "" then null else $sidecarName end),
      reason: $reason,
      exitCode: $exitCode,
      failedAt: $failedAt}' \
    > "$q/failure.json"
  log "originals moved to quarantine/$stem"
}

# A source that produced no artifact leaves nothing behind: the library is the
# record of what has been done, and reconcile reads it. Once an artifact exists
# the dir is kept, marker and all, so a retry of a half-ingested source resumes
# under the same id instead of minting a new one.
cleanup() {
  local status=$?
  rm -rf "$TMP_DIR"
  if [ "$status" -ne 0 ]; then
    if [ "$in_place" = 0 ] && { [ -f "$original_in" ] || [ -f "$proxy_in" ]; }; then
      quarantine_originals "$status"
    fi
  fi
  if [ -z "$(ls -A "$out_dir" 2>/dev/null | grep -vx source.json)" ]; then
    rm -rf "$out_dir"
  fi
}
trap cleanup EXIT

# Provenance first, before any artifact, so an interrupted ingest still resolves
# back to this id. The original file name lives here, not in the path.
if [ ! -s "$out_dir/source.json" ]; then
  original_name="${original_in##*/}"
  sidecar_name=""
  [ -f "$proxy_in" ] && sidecar_name="${proxy_in##*/}"
  jq -n \
    --arg id "${out_dir##*/}" \
    --arg originalName "$original_name" \
    --arg sidecarName "$sidecar_name" \
    --arg ingestedAt "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    '{id: $id,
      originalName: $originalName,
      sidecarName: (if $sidecarName == "" then null else $sidecarName end),
      ingestedAt: $ingestedAt}' \
    > "$TMP_DIR/source.json"
  commit_artifact "$TMP_DIR/source.json" "$out_dir/source.json"
fi

# --- proxy --------------------------------------------------------------------
# With a sidecar this is a remux: the .LRF is already 720p H.264. Without one the
# master has to be decoded and scaled down, which is slow and is the only reason
# to prefer a camera that writes the sidecar.
if [ ! -s "$out_dir/proxy.mp4" ]; then
  if [ -f "$proxy_in" ]; then
    # --- guard: the sidecar must be the same take as the master ----------------
    # Every timecode downstream is derived from the proxy and applied to the
    # master, so this is asserted per file rather than trusted.
    in_master_duration="$(duration_of "$master_in")"
    in_proxy_duration="$(duration_of "$proxy_in")"
    [ -n "$in_master_duration" ] || die "cannot probe duration: $master_in"
    [ -n "$in_proxy_duration" ]  || die "cannot probe duration: $proxy_in"

    if ! floats_equal "$in_master_duration" "$in_proxy_duration" "$DURATION_TOLERANCE"; then
      die "master/.LRF duration mismatch: $in_master_duration vs $in_proxy_duration (>$DURATION_TOLERANCE s)"
    fi
    log "durations match: ${in_master_duration}s"

    log "proxy.mp4 <- .LRF (stream copy)"
    ffmpeg -nostdin -v error -y -i "$proxy_in" \
      -map 0:v:0 -map 0:a:0 -c copy -movflags +faststart \
      "$TMP_DIR/proxy.mp4"
  else
    # No duration guard to run here: the proxy is derived from the master, so by
    # construction it is the same take and the same length.
    # -crf is an x264 knob; anything else (nvenc, videotoolbox) takes a bitrate.
    if [ "$AVE_ENCODER" = "libx264" ]; then
      quality=(-preset veryfast -crf 23)
    else
      quality=(-b:v 3M)
    fi
    log "proxy.mp4 <- master (no .LRF; transcoding to 720p with $AVE_ENCODER)"
    ffmpeg -nostdin -v error -y -i "$master_in" \
      -map 0:v:0 -map 0:a:0 \
      -vf scale=-2:720 -c:v "$AVE_ENCODER" "${quality[@]}" -pix_fmt yuv420p \
      -c:a aac -b:a 128k -movflags +faststart \
      "$TMP_DIR/proxy.mp4"
  fi
  commit_artifact "$TMP_DIR/proxy.mp4" "$out_dir/proxy.mp4"
fi

# The proxy is frame-aligned with the master, so it carries the source duration
# and can stand in for the original everywhere except the master cut itself.
source_duration="$(duration_of "$out_dir/proxy.mp4")"
[ -n "$source_duration" ] || die "cannot probe duration: $out_dir/proxy.mp4"

fps="$(fps_of "$out_dir/proxy.mp4")" || die "cannot probe frame rate: $out_dir/proxy.mp4"
log "${source_duration}s @ ${fps} fps, encoder ${AVE_ENCODER}, device ${AVE_DEVICE}"

# --- audio: 16 kHz mono, what whisper wants ----------------------------------
if [ ! -s "$out_dir/audio.16k.wav" ]; then
  log "audio.16k.wav <- proxy"
  ffmpeg -nostdin -v error -y -i "$out_dir/proxy.mp4" \
    -vn -ac 1 -ar 16000 -c:a pcm_s16le \
    "$TMP_DIR/audio.16k.wav"
  commit_artifact "$TMP_DIR/audio.16k.wav" "$out_dir/audio.16k.wav"
fi

# --- peaks: per channel, from the stereo source, not the mono whisper mix ----
if [ ! -s "$out_dir/peaks.json" ]; then
  channels="$(probe "$out_dir/proxy.mp4" stream=channels)"
  channels="${channels:-2}"
  log "peaks.json (${channels} channel(s))"
  ffmpeg -nostdin -v error -i "$out_dir/proxy.mp4" \
    -vn -f s16le -ac "$channels" -ar 16000 - \
    | "$(python_bin)" "$STAGES_DIR/peaks.py" 16000 "$channels" "$TMP_DIR/peaks.json"
  commit_artifact "$TMP_DIR/peaks.json" "$out_dir/peaks.json"
fi

# --- clip type ---------------------------------------------------------------
# Decided from cheap signals (VAD, keyframe motion, the file name) before any
# whisper runs: a 40 minute ride is wind and engine with the odd remark, and
# transcribing all of it is slow and writes "(engine revving)" for the rest.
classify_clip "$out_dir" "$(jq -r '.originalName // empty' "$out_dir/source.json" 2>/dev/null || echo "$source_id")" "$master_in"

# --- fast transcript, as much as the type needs -------------------------------
transcribe_by_type "$out_dir"

# --- the good transcript, when a GPU is there ---------------------------------
# The fast model is for deciding things quickly; it mishears a rider over wind.
# Subtitles, captions and the reel storyboard all prefer transcript.large.json,
# so with Metal or CUDA it is written now rather than left for a later stage.
if [ "$AVE_INGEST_LARGE" = "1" ]; then
  transcribe_large "$out_dir"
fi

# --- segments ----------------------------------------------------------------
if [ ! -s "$out_dir/segments.json" ]; then
  log "segments.json"
  "$(python_bin)" "$STAGES_DIR/segments.py" \
    "$out_dir/transcript.base.json" "$source_duration" "$TMP_DIR/segments.json"
  commit_artifact "$TMP_DIR/segments.json" "$out_dir/segments.json"
fi

# --- moment index ------------------------------------------------------------
index_highlights "$out_dir"

# --- master: the original itself ---------------------------------------------
# `master.mp4` is the full-length camera file, renamed. Nothing is cut and nothing
# is re-encoded: the original is the master, and `source.json` keeps the name it
# arrived as. Trimming here used to throw away footage that only the timeline can
# decide about, and left the clip dir holding two multi-GB copies of the same take.
# `segments.json` still records where the speech is, so the editor can still cut.
if [ ! -s "$out_dir/master.mp4" ]; then
  [ -f "$master_in" ] || die "no master: $master_in"
  log "master.mp4 <- original (renamed, full length)"
  if [ "$master_in" = "$original_in" ]; then
    # The camera file moves in place of a copy, so a 15 GB ingest needs no extra
    # 15 GB. A move across filesystems falls back to a copy inside mv itself.
    mv -f "$master_in" "$out_dir/master.mp4"
  else
    # A normalized container is already in TMP_DIR; commit it like any artifact.
    commit_artifact "$master_in" "$out_dir/master.mp4"
  fi
fi

# --- sidecar -----------------------------------------------------------------
# The master is already in the dir under its artifact name, so what is left to
# keep is the .LRF (and the camera file itself when the container was normalized).
# A failure takes the other branch (see cleanup): the originals move to
# quarantine/<source>/ with a note on what went wrong.
keep_originals
log "sidecar kept in the clip dir"

# --- promote -----------------------------------------------------------------
# Then file it where it belongs. Only now, with every artifact present and the
# sidecar beside them, is the dir worth showing: the pool's listing picks it up
# as a clip, and the ingest view stops offering it as work still to do.
promote_to_clips
log "ingested $source_id -> $out_dir"
