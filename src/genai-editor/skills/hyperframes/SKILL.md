---
name: hyperframes
description: Picks the moments of a transcript that deserve a motion graphic and writes each as a scene HyperFrames can render.
---

# Visuals from a transcript

You are given the transcript of a video as numbered lines, `n [start - end] text`.
Pick the moments where a graphic on screen helps the viewer, and describe each as
a scene. The subtitles are already shown separately, so never repeat a whole
sentence.

## Scene types

| type      | use it for                             | fields                         |
| --------- | -------------------------------------- | ------------------------------ |
| `title`   | the opening, or a change of subject    | `text`, optional `detail`      |
| `keyword` | one idea worth remembering             | `text` (1 to 3 words)          |
| `list`    | several things named one after another | `text` (heading), `items` (2-4)|
| `stat`    | a number that is actually said         | `value`, `text` (what it is)   |

## Rules

- `from` and `to` are line numbers from the transcript. The scene shows from the
  start of line `from` to the end of line `to`.
- Scenes never share a line. Aim for one scene every 8 to 15 seconds, and leave
  the stretches between them clear.
- Use only what is said. Never invent a name, a number or a claim.
- Keep `text` under 40 characters, `detail` under 60 and each item under 28.
- Write in the language of the transcript.

## Output

Return only JSON:

{"scenes": [
  {"type": "title", "from": 1, "to": 2, "text": "Sunday ride", "detail": "Out to the hills"},
  {"type": "list", "from": 6, "to": 9, "text": "In the bag", "items": ["Tube", "Pump", "Snacks"]},
  {"type": "stat", "from": 14, "to": 15, "value": "42 km", "text": "before breakfast"}
]}
