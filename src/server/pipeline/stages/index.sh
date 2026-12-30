#!/usr/bin/env bash
# index <source-id>
#
# Clip type and the moment index for a source that is already ingested: the
# same steps ingest now runs before it transcribes (classify.sh), for clips that
# went through an older ingest. A transcript already on disk is kept - this
# stage decides and indexes, it does not re-transcribe; `ingest` with force does.
#
# Writes vad.json, motion.json, clip-type.json, highlights.json. Reads the proxy
# and audio.16k.wav, never the master.
set -euo pipefail

AVE_STAGE=index
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"
. "$STAGES_DIR/whisper.sh"
. "$STAGES_DIR/classify.sh"

source_id="${1:-}"
[ -n "$source_id" ] || die "usage: index <source-id>"
need ffmpeg ffprobe jq

dir="$(resolve_source_dir "$source_id")" || die "not ingested: $source_id"
[ -s "$dir/proxy.mp4" ] || die "no proxy.mp4 for $source_id (ingest it first)"
[ -s "$dir/audio.16k.wav" ] || die "no audio.16k.wav for $source_id (ingest it first)"
[ -s "$dir/peaks.json" ] || die "no peaks.json for $source_id (ingest it first)"

name="$(jq -r '.originalName // empty' "$dir/source.json" 2>/dev/null)"
atomic_begin
started=$SECONDS
classify_clip "$dir" "${name:-$source_id}"
transcribe_by_type "$dir"
index_highlights "$dir"
log "indexed $source_id in $((SECONDS - started))s"
