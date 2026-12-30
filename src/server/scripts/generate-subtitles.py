import sys

from ctranslate2 import get_cuda_device_count
from faster_whisper import WhisperModel, decode_audio

from subtitle_spans import DECODE, SR, speech_sample, speech_spans, words_for, write_outputs

# Usage: generate-subtitles.py <audio.wav> <out.json> [language]
# faster-whisper twin of generate-subtitles.darwin.py, for Linux/CUDA hosts.
# See subtitle_spans.py for why speech is transcribed stretch by stretch.

audio_file_path = sys.argv[1]
OUTPUT_JSON = sys.argv[2]
language = sys.argv[3] if len(sys.argv) > 3 else None

# CPUs have no float16 kernels: ctranslate2 refuses it there rather than falling back.
model = WhisperModel("small", compute_type="float16" if get_cuda_device_count() else "int8")
audio = decode_audio(audio_file_path, sampling_rate=SR)

if not language:
    _, info = model.transcribe(speech_sample(audio, speech_spans(audio)))
    language = info.language
print(f"Transcribing with language: {language}")


def transcribe(chunk):
    segments, _ = model.transcribe(chunk, language=language, **DECODE)
    return [
        {
            "no_speech_prob": seg.no_speech_prob,
            "avg_logprob": seg.avg_logprob,
            "words": [{"start": w.start, "end": w.end, "word": w.word} for w in seg.words or []],
        }
        for seg in segments
    ]


write_outputs(words_for(audio, transcribe, OUTPUT_JSON), OUTPUT_JSON)
print("Finished.")
