#!/usr/bin/env bash
# The only place that knows how whisper is invoked. Everything else asks for a
# transcript by model name and gets our schema back, never whisper's.
#
# Usage: transcribe_audio <wav> <model-name> <pass> <out.json>

transcribe_audio() {
  local wav="$1" model_name="$2" pass="$3" out="$4"
  local model vad raw_prefix device_flags=()

  need whisper-cli
  model="$(resolve_model "$model_name")"
  raw_prefix="$TMP_DIR/whisper.$pass"

  # AVE_DEVICE is the single switch the homelab flips. whisper.cpp uses Metal or
  # CUDA when built for it and falls back to CPU; -ng forces CPU explicitly.
  [ "$AVE_DEVICE" = "cpu" ] && device_flags+=(-ng)
  # Beam search, stated rather than left to the build's default.
  device_flags+=(-bs 5 -bo 5)

  # Spoken words only. Left to itself whisper labels non-speech - "(engine
  # revving)", "[crickets chirping]", "♪" - and those land in the transcript as if
  # they were said. Suppressing those tokens instead sends it into a loop on a
  # hallucinated sentence, so run voice-activity detection first and let it skip
  # the non-speech outright before any decoding happens. The VAD model is small
  # and fetched like any other (bin/fetch-model silero-v5.1.2).
  vad="$(resolve_model "$AVE_VAD_MODEL")"
  log "whisper: model=$model_name device=$AVE_DEVICE vad=$AVE_VAD_MODEL"
  whisper-cli \
    -m "$model" \
    -f "$wav" \
    "${device_flags[@]}" \
    --output-json --output-json-full \
    --max-len 1 --split-on-word \
    --vad -vm "$vad" \
    --output-file "$raw_prefix" \
    --no-prints \
    >&2

  [ -s "$raw_prefix.json" ] || die "whisper produced no JSON for $wav"

  "$(python_bin)" "$STAGES_DIR/normalize_transcript.py" \
    "$raw_prefix.json" "$model_name" "$pass" "$TMP_DIR/transcript.json"

  commit_artifact "$TMP_DIR/transcript.json" "$out"
}
