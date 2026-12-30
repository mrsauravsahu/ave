"""python3 -m unittest src/server/scripts/test_subtitle_spans.py (no model needed)"""
import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from subtitle_spans import SR, format_ts, part_words, speech_spans, timed_words


def audio_of(total, *voiced):
    a = np.full(int(total * SR), 1e-4, dtype=np.float32)
    for s, e in voiced:
        a[int(s * SR) : int(e * SR)] = 0.3
    return a


def seg(*words, nsp=0.05, lp=-0.3):
    return {"no_speech_prob": nsp, "avg_logprob": lp, "words": [{"start": s, "end": e, "word": w} for s, e, w in words]}


class Times(unittest.TestCase):
    def test_a_time_just_under_a_second_is_that_second(self):
        self.assertEqual(format_ts(116.99999999), "00:01:57,000")
        self.assertEqual(format_ts(3725.0424), "01:02:05,042")
        self.assertEqual(format_ts(0), "00:00:00,000")


class Repeats(unittest.TestCase):
    def test_a_repeat_whisper_skipped_is_heard_again(self):
        # Said at 1-2 s and again at 2.4-3.4 s: one stretch, and the first pass
        # returns only the first.
        audio = audio_of(6, (1, 2), (2.4, 3.4))
        self.assertEqual(len(speech_spans(audio)), 1)
        calls = []

        def transcribe(chunk):
            calls.append(len(chunk) / SR)
            return [seg((0.15, 0.6, " same"), (0.6, 1.1, " thing"))] if len(calls) == 1 else [seg((0.1, 0.5, " same"), (0.5, 1.0, " thing"))]

        words = timed_words(audio, transcribe)
        self.assertEqual([w[2] for w in words], ["same", "thing", "same", "thing"])
        self.assertAlmostEqual(words[2][0], 2.4, delta=0.1)
        self.assertEqual(len(calls), 2)

    def test_covered_speech_and_a_word_tail_are_not_heard_twice(self):
        audio = audio_of(5, (1, 2.2))
        calls = []

        def transcribe(chunk):
            calls.append(1)
            return [seg((0.15, 0.6, " one"), (0.6, 1.1, " two"))]  # ends 0.25 s early

        self.assertEqual(len(timed_words(audio, transcribe)), 2)
        self.assertEqual(len(calls), 1)

    def test_a_drawn_out_word_is_not_doubled(self):
        audio = audio_of(5, (1, 3))
        calls = []

        def transcribe(chunk):
            calls.append(1)
            return [seg((0.15, 1.2, " files,"))] if len(calls) == 1 else [seg((0, 0.7, " files."))]

        self.assertEqual(len(timed_words(audio, transcribe)), 1)
        self.assertEqual(len(calls), 2)

    def test_a_picked_part_trusts_what_it_hears_and_keeps_to_the_pick(self):
        audio = audio_of(6, (1, 2), (4, 5))
        words = part_words(audio, lambda c: [seg((0.0, 0.1, " before"), (0.4, 1.2, " again"), nsp=0.9, lp=-0.9)], 1.0, 2.5)
        self.assertEqual([w[2] for w in words], ["again"])
        self.assertAlmostEqual(words[0][0], 1.1, delta=0.2)

    def test_ghosts_go_but_sure_words_stay(self):
        audio = audio_of(4, (1, 2))
        ghost = timed_words(audio, lambda c: [seg((0, 1.2, " Thank you."), nsp=0.91, lp=-0.87)])
        self.assertEqual(ghost, [])
        real = timed_words(audio, lambda c: [seg((0, 1.2, " again"), nsp=0.74, lp=-0.34)])
        self.assertEqual(len(real), 1)


if __name__ == "__main__":
    unittest.main()
