#!/usr/bin/env bash
# transcribe <source-id>
#
# The authoritative pass: the large model over as much of the clip as its type
# says (a ride's speech runs, not 40 minutes of engine). On the homelab this
# lands on the GPU node with AVE_DEVICE=cuda; on a Mac it uses Metal. Ingest
# runs it too when a GPU is there (AVE_INGEST_LARGE).
set -euo pipefail

AVE_STAGE=transcribe
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"
. "$STAGES_DIR/whisper.sh"
. "$STAGES_DIR/classify.sh"

source_id="${1:-}"
[ -n "$source_id" ] || die "usage: transcribe <source-id>"
need jq

# Accepts either the id or the original file name, like every stage that reads
# the library.
out_dir="$(resolve_source_dir "$source_id")" || die "not ingested: $source_id"
wav="$out_dir/audio.16k.wav"
out="$out_dir/transcript.large.json"

[ -s "$wav" ] || die "no audio for $source_id — run ingest first"

if [ -s "$out" ]; then
  log "already transcribed: $source_id"
  exit 0
fi

atomic_begin
transcribe_large "$out_dir"
log "wrote $out"
