import sys

import whisper

from subtitle_spans import DECODE, speech_sample, speech_spans, words_for, write_outputs

# Usage: generate-subtitles.darwin.py <audio.wav> <out.json> [language]
# Writes one subtitle per word to <out.json> and <out>.subtitle.srt.
# See subtitle_spans.py for why speech is transcribed stretch by stretch.

audio_file_path = sys.argv[1]
OUTPUT_JSON = sys.argv[2]
language = sys.argv[3] if len(sys.argv) > 3 else None

model = whisper.load_model("large-v3")
audio = whisper.load_audio(audio_file_path)

if not language:
    sample = whisper.pad_or_trim(speech_sample(audio, speech_spans(audio)))
    mel = whisper.log_mel_spectrogram(sample, n_mels=model.dims.n_mels).to(model.device)
    _, probs = model.detect_language(mel)
    language = max(probs, key=probs.get)
print(f"Transcribing with language: {language}")


def transcribe(chunk):
    return model.transcribe(chunk, language=language, fp16=False, **DECODE)["segments"]


write_outputs(words_for(audio, transcribe, OUTPUT_JSON), OUTPUT_JSON)
print("Finished.")
