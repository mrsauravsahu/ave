#!/usr/bin/env bash
# Shared helpers for the ave stages. Sourced, never executed.

STAGES_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AVE_ROOT="$(cd "$STAGES_DIR/../../../.." && pwd)"

# Unset, the stages use the checkout's library/ and projects/, as the server does.
# Set (a container's /media), projects stay inside it: nothing outside AVE_MEDIA.
if [ -z "${AVE_MEDIA:-}" ]; then
  AVE_MEDIA="$AVE_ROOT/library"
  : "${AVE_PROJECTS_DIR:=$AVE_ROOT/projects}"
fi
: "${AVE_PROJECTS_DIR:=$AVE_MEDIA/projects}"
# A Mac has Metal, and whisper.cpp uses it unless told -ng: a large-v3 pass
# over a ride's speech is a minute there and far longer on CPU. Elsewhere the
# default stays CPU; the GPU node sets cuda.
if [ -z "${AVE_DEVICE:-}" ]; then
  [ "$(uname -s)" = "Darwin" ] && AVE_DEVICE=metal || AVE_DEVICE=cpu
fi
# Ingest also writes the authoritative (large) transcript when a GPU is there,
# so a clip's first subtitles are already the good ones. 0 skips it, 1 forces it.
if [ -z "${AVE_INGEST_LARGE:-}" ]; then
  [ "$AVE_DEVICE" = "cpu" ] && AVE_INGEST_LARGE=0 || AVE_INGEST_LARGE=1
fi
: "${AVE_ENCODER:=libx264}"
: "${AVE_FAST_MODEL:=base.en}"
: "${AVE_LARGE_MODEL:=large-v3}"
# Voice-activity detection. whisper.cpp runs this first and only decodes the
# speech it finds, so engine, wind, and music never reach the transcript. Fetched
# like any other model: bin/fetch-model silero-v5.1.2
: "${AVE_VAD_MODEL:=silero-v5.1.2}"

INPUT_DIR="$AVE_MEDIA/input"
# Staging: a source sits here only while it is being ingested.
LIBRARY_DIR="$AVE_MEDIA/staging"
# A finished source does not stay in staging: it belongs with the other sources,
# in a dir named by the same id and holding the same `master.mp4` plus
# `source.json`. One list then shows card footage and hand-uploaded clips alike.
CLIPS_DIR="$AVE_MEDIA/sources"
QUARANTINE_DIR="$AVE_MEDIA/quarantine"
MODELS_DIR="$AVE_MEDIA/models"

# Duration mismatch allowed between a master and its .LRF sidecar. The two tested
# pairs in docs/non-functional/performance/measurements.md match to the microsecond, so this is generous.
DURATION_TOLERANCE=0.100

# Below this, the L-R difference signal is silence and the two channels carry the
# same audio. Exact dual-mono decodes to -inf; the margin is for lossy dither.
IDENTICAL_CHANNELS_DB=-70

# How much audio detect-speech listens to per window. Long enough to catch a
# sentence, short enough that three of them cost the same on any clip length.
: "${SPEECH_WINDOW_SECONDS:=45}"

log()  { printf '%s [%s] %s\n' "$(date +%H:%M:%S)" "${AVE_STAGE:-ave}" "$*" >&2; }
# Last error message, for stages that have to record why they failed. Set by die,
# so the common failure paths carry a real reason rather than an exit code.
AVE_ERROR=""
die()  { AVE_ERROR="$*"; log "ERROR: $*"; exit 1; }

need() {
  for cmd in "$@"; do
    command -v "$cmd" >/dev/null 2>&1 || die "missing required tool: $cmd"
  done
}

python_bin() {
  # asdf shims resolve per-directory and this repo pins a python that may not be
  # installed. Prefer the system interpreter, which is always present on macOS.
  if [ -x /usr/bin/python3 ]; then echo /usr/bin/python3; else echo python3; fi
}

# probe <file> <ffprobe-entry> -- single value, empty on failure
probe() {
  ffprobe -v error -show_entries "$2" -of default=nw=1:nk=1 "$1" 2>/dev/null | head -1
}

duration_of() { probe "$1" format=duration; }

# avg_frame_rate, not r_frame_rate: some DJI modes report the container maximum
# in r_frame_rate (docs/non-functional/deployment-and-operations/pipeline.md known bugs).
fps_of() {
  local raw num den
  raw="$(ffprobe -v error -select_streams v:0 -show_entries stream=avg_frame_rate \
        -of default=nw=1:nk=1 "$1" 2>/dev/null | head -1)"
  num="${raw%%/*}"; den="${raw##*/}"
  [ -n "$num" ] && [ "${den:-0}" != "0" ] || return 1
  echo "scale=6; $num / $den" | bc
}

# floats_equal <a> <b> <tolerance>
# Bounded both ways rather than via abs(): BSD bc has no usable function syntax.
floats_equal() {
  [ "$(echo "($1 - $2 <= $3) && ($2 - $1 <= $3)" | bc -l)" = "1" ]
}

# Every artifact is written to a temp path and moved into place, so an
# interrupted stage never leaves a half-written file that looks complete.
atomic_begin() {
  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/ave.XXXXXX")"
  trap 'rm -rf "$TMP_DIR"' EXIT
}

commit_artifact() {
  local from="$1" to="$2"
  [ -s "$from" ] || die "stage produced an empty artifact: $(basename "$to")"
  mv -f "$from" "$to"
}

# have_all <file>... -- true when every artifact already exists and is non-empty
have_all() {
  for f in "$@"; do [ -s "$f" ] || return 1; done
  return 0
}

resolve_model() {
  local name="$1" path="$MODELS_DIR/ggml-$1.bin"
  [ -s "$path" ] || die "model not found: $path (run src/server/pipeline/bin/fetch-model $name)"
  echo "$path"
}

# A source's identity is a UUIDv7 minted at ingest, never its file name. v7 is
# time-ordered, so ids sort by ingest time and the library reads chronologically
# for free. python is already a hard dependency of the stages (peaks, segments,
# whisper normalisation); the interpreter is picked by python_bin for the same
# reason it is elsewhere - asdf shims can point at a python that is not installed.
new_id() {
  "$(python_bin)" -c '
import os, time
ms = int(time.time() * 1000) & ((1 << 48) - 1)
rand_a = int.from_bytes(os.urandom(2), "big") & 0x0FFF
rand_b = int.from_bytes(os.urandom(8), "big") & ((1 << 62) - 1)
n = (ms << 80) | (0x7 << 76) | (rand_a << 64) | (0x2 << 62) | rand_b
h = f"{n:032x}"
print(f"{h[0:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:32]}")
'
}

# resolve_source_dir <name-or-id> -- the dir for a source, in either place it can
# be: still staging in library/, or already promoted to clips/ after a successful
# ingest. Matched by its original file name (as the drop dir and the CLI use) or
# by its id (as every URL and run arg does). A dir with no source.json is the
# pre-UUID layout, named by the file name, and still resolves so nothing breaks
# before the migration runs. Empty when the source is in neither place.
resolve_source_dir() {
  local key="$1" f dir name root
  [ -n "$key" ] || return 1
  for root in "$LIBRARY_DIR" "$CLIPS_DIR"; do
    for f in "$root"/*/source.json; do
      [ -f "$f" ] || continue
      dir="${f%/source.json}"
      name="$(jq -r '.originalName // empty' "$f" 2>/dev/null)"
      if [ -n "$name" ] && [ "${name%.*}" = "$key" ]; then echo "$dir"; return 0; fi
      if [ "${dir##*/}" = "$key" ]; then echo "$dir"; return 0; fi
    done
    if [ -d "$root/$key" ]; then echo "$root/$key"; return 0; fi
  done
  return 1
}
