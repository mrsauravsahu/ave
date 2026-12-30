#!/usr/bin/env bash
# Clip type first, then only the work that type needs. Sourced by ingest.sh and
# index.sh after lib.sh and whisper.sh; expects TMP_DIR from atomic_begin.
#
#   classify_clip <dir> <original-name>   vad.json, motion.json, clip-type.json
#   transcribe_by_type <dir>              transcript.base.json, per the plan
#   index_highlights <dir>                highlights.json
#
# Every step reads the proxy or the 16 kHz wav, never the master, and each one
# short-circuits on an output that already exists, like the other stages.

# Past either of these a clip is "large": over an hour, or a master over 5 GB.
: "${AVE_LARGE_SECONDS:=3600}"
: "${AVE_LARGE_BYTES:=5000000000}"

classify_clip() {
  local dir="$1" name="$2" master="${3:-$1/master.mp4}" duration bytes stride=""
  duration="$(duration_of "$dir/proxy.mp4")"
  : "${duration:=0}"
  bytes="$(stat -c %s "$master" 2>/dev/null || stat -f %z "$master" 2>/dev/null || echo 0)"
  # Size guard. Nothing here ever decodes the master: VAD reads the 16 kHz wav
  # and motion reads the proxy's keyframes. Past an hour the keyframes are
  # sampled too (every other one), which halves the one pass that grows with
  # length. Said in the log so a slow run on a huge file can be told apart.
  if [ "$(echo "$duration > $AVE_LARGE_SECONDS" | bc -l)" = "1" ]; then
    stride="framestep=2,"
    log "large clip ($((bytes / 1000000)) MB, ${duration%.*}s): proxy-only, every 2nd keyframe sampled for motion"
  elif [ "${bytes:-0}" -gt "$AVE_LARGE_BYTES" ]; then
    log "large clip ($((bytes / 1000000)) MB, ${duration%.*}s): proxy-only analysis, keyframes only, master never decoded"
  fi

  if [ ! -s "$dir/vad.json" ]; then
    need whisper-vad-speech-segments
    log "vad.json <- silero over audio.16k.wav"
    whisper-vad-speech-segments -np -t 8 -vm "$(resolve_model "$AVE_VAD_MODEL")" \
      -f "$dir/audio.16k.wav" > "$TMP_DIR/vad.txt" 2>/dev/null \
      || die "VAD failed on $dir/audio.16k.wav"
    "$(python_bin)" "$STAGES_DIR/signals.py" vad "$TMP_DIR/vad.txt" "$duration" "$TMP_DIR/vad.json"
    commit_artifact "$TMP_DIR/vad.json" "$dir/vad.json"
  fi

  if [ ! -s "$dir/motion.json" ]; then
    # Keyframes only: the decoder skips everything else, so 40 minutes of 720p is
    # seconds of work. DJI writes a keyframe a second, which is the resolution a
    # cut needs.
    log "motion.json <- keyframe scene scores over proxy.mp4"
    ffmpeg -nostdin -v error -skip_frame nokey -i "$dir/proxy.mp4" -map 0:v:0 \
      -vf "${stride}scale=160:-2,select='gte(scene,0)',metadata=print:key=lavfi.scene_score:file=$TMP_DIR/scene.txt" \
      -f null - || die "motion pass failed on $dir/proxy.mp4"
    "$(python_bin)" "$STAGES_DIR/signals.py" motion "$TMP_DIR/scene.txt" "$duration" "$TMP_DIR/motion.json"
    commit_artifact "$TMP_DIR/motion.json" "$dir/motion.json"
  fi

  if [ ! -s "$dir/clip-type.json" ]; then
    local speech_arg=()
    [ -s "$dir/speech.json" ] && speech_arg=("$dir/speech.json")
    "$(python_bin)" "$STAGES_DIR/classify.py" "$dir/vad.json" "$dir/motion.json" "$name" \
      "$TMP_DIR/clip-type.json" ${speech_arg[@]+"${speech_arg[@]}"}
    commit_artifact "$TMP_DIR/clip-type.json" "$dir/clip-type.json"
  fi
  log "clip type: $(jq -r '"\(.type) (transcribe: \(.transcribe))"' "$dir/clip-type.json")"
  jq -r '.reasons[] | "  - " + .' "$dir/clip-type.json" | while IFS= read -r line; do log "$line"; done
}

# transcribe_plan <dir> <model> <pass> <out>: as much of the clip as its type
# says (clip-type.json `transcribe`): nothing, the speech runs only (cut out of
# the wav and stitched, then mapped back to clip time), or the whole clip. Both
# passes go through here, so the large one is no slower than it has to be.
transcribe_plan() {
  local dir="$1" model="$2" pass="$3" out="$4" plan
  plan="$(jq -r '.transcribe // "full"' "$dir/clip-type.json" 2>/dev/null)"
  case "$plan" in
    none)
      log "$(basename "$out") <- none (clip type says there is no speech to read)"
      jq -n --arg model "$model" --arg pass "$pass" \
        '{schema: 1, model: $model, pass: $pass, scope: "none", language: null, duration: 0, segments: []}' \
        > "$TMP_DIR/transcript.json"
      commit_artifact "$TMP_DIR/transcript.json" "$out"
      ;;
    speech-only)
      log "$(basename "$out") <- speech runs only ($model)"
      "$(python_bin)" "$STAGES_DIR/speech_windows.py" cut "$dir/audio.16k.wav" "$dir/vad.json" \
        "$TMP_DIR/speech.wav" "$TMP_DIR/speech-map.json"
      transcribe_audio "$TMP_DIR/speech.wav" "$model" "$pass" "$TMP_DIR/speech-transcript.$pass.json"
      "$(python_bin)" "$STAGES_DIR/speech_windows.py" remap "$TMP_DIR/speech-transcript.$pass.json" \
        "$TMP_DIR/speech-map.json" "$TMP_DIR/transcript.remapped.$pass.json"
      commit_artifact "$TMP_DIR/transcript.remapped.$pass.json" "$out"
      ;;
    *)
      log "$(basename "$out") <- whole clip ($model)"
      transcribe_audio "$dir/audio.16k.wav" "$model" "$pass" "$out"
      ;;
  esac
}

transcribe_by_type() {
  local dir="$1"
  [ -s "$dir/transcript.base.json" ] && return 0
  transcribe_plan "$dir" "$AVE_FAST_MODEL" base "$dir/transcript.base.json"
}

# The authoritative pass, same plan, the large model. Skipped when it exists.
transcribe_large() {
  local dir="$1"
  [ -s "$dir/transcript.large.json" ] && return 0
  transcribe_plan "$dir" "$AVE_LARGE_MODEL" large "$dir/transcript.large.json"
}

index_highlights() {
  local dir="$1"
  # Schema 2 keeps whole thoughts; an older index is rebuilt.
  if [ -s "$dir/highlights.json" ] && [ "$(jq -r '.schema // 1' "$dir/highlights.json" 2>/dev/null)" -ge 2 ] 2>/dev/null; then
    return 0
  fi
  log "highlights.json <- motion, loudness, speech (whole thoughts)"
  "$(python_bin)" "$STAGES_DIR/highlights.py" "$dir" "$TMP_DIR/highlights.json"
  commit_artifact "$TMP_DIR/highlights.json" "$dir/highlights.json"
}
