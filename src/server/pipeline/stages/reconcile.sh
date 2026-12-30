#!/usr/bin/env bash
# reconcile [--once]
#
# Scan input/, ingest anything not already in library/. Loops locally; becomes
# the CronJob in phase 3. Idempotent either way, since ingest is.
set -euo pipefail

AVE_STAGE=reconcile
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib.sh"

: "${AVE_RECONCILE_INTERVAL:=60}"
once=false
[ "${1:-}" = "--once" ] && once=true

scan() {
  local found=0 failed=0
  shopt -s nullglob
  for master in "$INPUT_DIR"/*.MP4 "$INPUT_DIR"/*.mp4; do
    local id out; id="$(basename "$master")"; id="${id%.*}"
    # Already ingested? Resolve by the name the operator dropped. This is only to
    # skip the settle-wait below for a source that is done; ingest itself is
    # idempotent either way.
    if out="$(resolve_source_dir "$id")" && [ -s "$out/master.mp4" ]; then continue; fi

    # A file still being copied off the SD card would be ingested half-written.
    # Require the size to hold steady across two looks.
    local size1 size2
    size1="$(stat -c %s "$master" 2>/dev/null || stat -f %z "$master")"
    sleep 2
    size2="$(stat -c %s "$master" 2>/dev/null || stat -f %z "$master")"
    if [ "$size1" != "$size2" ]; then
      log "still copying, skipping this pass: $id"
      continue
    fi

    found=$((found + 1))
    log "ingesting $id"
    if ! "$STAGES_DIR/ingest.sh" "$id"; then
      # One bad source must not stop the rest of the batch.
      log "FAILED: $id"
      failed=$((failed + 1))
    fi
  done
  shopt -u nullglob
  [ "$found" -gt 0 ] && log "pass complete: $found attempted, $failed failed"
  return 0
}

if $once; then
  scan
else
  log "watching $INPUT_DIR every ${AVE_RECONCILE_INTERVAL}s"
  while true; do
    scan
    sleep "$AVE_RECONCILE_INTERVAL"
  done
fi
