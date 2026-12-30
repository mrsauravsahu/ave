---
name: ave-word-cuts
description: Build a reel or Short in AVE from whisper's word timings — storyboard the beats, cut between words (whole sentences, fillers and profanity cut out, or a sentence built from picked phrases), caption in readable phrases, render and verify. Use when making or re-cutting an explorewithsahu / codewithsahu reel or Short in AVE, when captions flash one word at a time, when a cut lands mid-word or mid-sentence, or when swearing or "uh/um" needs removing.
---

# AVE word cuts

AVE stores each source's whisper words as `public/<base>.subtitle.srt` (one word per entry).
The `word-cuts` routes turn rough ranges into clips that start and end between words.
Server: `http://localhost:3000` (or the `PORT` it was started with). Project: `$B=/api/projects/<project>`.

## 1. Read the words

```bash
curl -s "$B/words/<source>" | jq '.sentences[] | "\(.start|floor)-\(.end|ceil)s \(.text)"'
```

Sentences end on `. ? !` or a pause > 0.8 s (whisper often drops the full stop).

## 2. Storyboard before cutting

Write the beats down first — a reel is one idea:

| Beat | Length | Job |
|---|---|---|
| Hook | ≤ 3 s | Most striking moment or line first. No intro, no logo. |
| 2–3 beats | 3–6 s each | Each one escalates or adds a new angle. |
| Payoff | 2–4 s | Close the loop the hook opened. |
| End card | 2–3 s | "Full rides on YouTube" + handle, over the last shot. |

Target **15–20 s** total. Pick the sentences for each beat from step 1.

**On a ride the action comes first, the reaction after.** A near miss, an
overtake or a squeeze happens 1–4 s before the rider says anything ("Oh that is
so close"). Starting a cut on the first word shows the reaction to something
the viewer never saw. For every beat, look at the footage *before* its first
word and find where the action starts:

```bash
# 2 frames a second for the 6 s before a line that starts at 8.9 s
ffmpeg -v error -ss 2.9 -t 6 -i public/<source> -vf "fps=2,scale=320:-1,tile=12x1" -frames:v 1 before.png
```

Then start the rough range there (step 3). If the action happens *between*
two sentences, raise that cut's `maxGap` so the pause is kept, or end the
range after the action (it becomes tail).

## 3. Cut

Rough ranges — snapped out to whole sentences, fillers and profanity cut from the middle:

```bash
curl -s -X POST "$B/word-cuts" -H 'content-type: application/json' -d '{
  "apply": "replace",
  "cuts": [
    { "source": "a.mov", "inTime": 8.5, "outTime": 12 },
    { "source": "b.mp4", "inTime": 48.8, "outTime": 54.2 }
  ]}'
```

Build a sentence from phrases (played in the order given, even across the source):

```json
{ "cuts": [ { "source": "a.mov", "picks": [ { "say": "that is so close" }, { "say": "I would never do that" } ] } ] }
```

A rough `inTime` before the first word is kept as lead-in footage (and an
`outTime` after the last word as tail), stopping at any earlier/later word so
no half-word plays. Sentence snapping only ever widens to whole sentences.

Options (top level, or per cut to override): `lead` / `tail` (extra seconds before the first / after the last word), `dropFillers` (default true), `dropProfanity` (default true; also drops "holy shit", "what the …" whole), `dropWords: ["basically"]`, `maxGap` (pause kept inside a clip, default 0.45 s), `pad` (breath before a clip, default 0.12 s), `tailPad` (breath after it, default 0.25 s: whisper's word ends run early). Per cut: `snap: "word"` keeps only the words inside the range. `apply`: `"replace"` / `"append"` writes the main track; omit to preview.

Picks also take `lead` / `tail`: `{ "say": "that was so scary", "lead": 2 }`.

Read the response: `clips[].text` is what will be heard, `dropped` what was cut, `missing` any `say` not found (match is word-for-word, punctuation ignored). Sum `outTime − inTime` against the target length.

## 4. Text and captions

`GET $B/editor`, set these, `PUT $B/editor` (send the whole state back):

```json
{
  "captionMode": "phrases", "captionStyle": { "maxChars": 28 },
  "defaultFont": "Britti Sans Trial", "defaultFontWeight": 700,
  "showSubtitles": true,
  "textOverlays": [
    { "id": "text-hook", "text": "<hook>", "inTime": 0, "outTime": 2.2, "pos": { "top": 24, "margin": 6, "size": 64, "halign": "centre" } },
    { "id": "text-end", "text": "Full rides on YouTube\n@explorewithsahu", "inTime": "<total-2.5>", "outTime": "<total>", "pos": { "top": 23, "margin": 6, "size": 46, "halign": "centre" } }
  ],
  "subtitlePos": { "top": 69, "margin": 6, "size": 52, "halign": "centre" }
}
```

Positions and sizes per container: see the `friday-video-layout` skill in the withsahu repo (`.friday/skills/friday-video-layout`). Phrase captions break at sentence ends, at every cut and at `maxChars`; cut words never appear.

## 5. Render and verify

```bash
curl -s -X POST "$B/editor/render" -H 'content-type: application/json' -d '{}'
until curl -s "$B/status" | grep -q '"busy":false'; do sleep 3; done
cat projects/<project>/editor-subtitles.srt     # every line a readable phrase, no cut words
```

Then the frame strip from `friday-video-layout` §5 (withsahu). Done means: each beat opens on its action (not on the reaction), length on target, no mid-word cut (listen to each join), captions read as phrases, hook + end card visible.

## Notes

- No words for a source → run AVE's subtitles (whisper) on it first.
- Profanity list is English + common Hindi slang (`src/server/lib/word-cuts.js`); add words with `dropWords` per call, or to the list if they recur.
- A voiceless edit (music only) still uses the words to choose moments; set `"showSubtitles": false` only if the speech is muted.
