# GenAI editor

Work in progress, and off by default: start the server with `AVE_AI_FEATURES=1`.
Without it the routes answer 404 and the UI hides every AI control.

`src/genai-editor`, run per request as a fresh CLI process
(`bin/genai-editor <project> "<instruction>" [flags]`), so code changes apply to
the next request without a restart. No server restart needed for it.

## Entry points

| Caller | How | Does |
|---|---|---|
| Editor chat | `POST /genai {mode:"auto"}` -> `--auto` | `runRequest`: answer, change the open timeline, or create a saved edit; reply `kind` = `answer` / `change` / `create` |
| Project page GenAI box | `POST /genai-jobs` -> `--save-edit` (job in `.ave/genai-jobs/*.json/.log`) | `createSavedEdit` |
| CLI | `--plan` (write nothing), `--vision`, `--no-enhance`, `--max-seconds`, `--library` | |

Editor UI: a change is applied unsaved ("Changed this edit... Not saved yet" +
Save button); a create offers "Load edit" (asks to save unsaved changes first);
an answer is shown and nothing changes. Project page shows answers and an
"Open the new edit" link.

## Request flow

1. **Intent** (`enhance.js readIntent`): `question` | `change` | `create`.
   Plain no-edit wording ("no editor change", "don't touch the timeline", "no
   changes", "just explain") always means question (`forbidsEdit`); "don't change
   the music, make it shorter" stays an edit. Questions are answered from
   `projectContext` (sources + camera-log profile from names, timeline grades,
   LUT list) and nothing is written.
2. **Storyboard** (`storyboardRequest`): scenes in playback order (source,
   moment, seconds, lut, label, transition), `onScreenText` with scene + `top`,
   `labelTop`, `cropRatio`, `music` none/bed/leads, `cutToBeats`, `subtitles`,
   `targetSeconds`, `assumptions`. `checkStoryboard` keeps real sources and LUT
   ids only and gives text scenes a readable hold (>= 1.5 s). Saved with the edit
   as `storyboard`, the brief as `enhancedPrompt`, the request as `prompt`.
3. **Plan**: one call when transcripts are small; past ~10k chars of phrases
   (`GENAI_WINDOW_TRIGGER`) the main track is planned in parts
   (`windows.js`, ~6k chars each, `GENAI_WINDOW_CHARS`) with the last kept lines
   carried over. Parts plan the spoken main track only (no screencast layer,
   backlog 7.8; use the editor's Sync layers).
4. **After planning**: beat retime when there is music, a cut to the beats stops
   with the song, music bed volume (`musicVolume`, storyboard `leads` = 1),
   `holdToStoryboard` enforces title, subtitles, crop and on-screen text, and no
   edit-wide LUT when clips grade themselves.

Transcripts reach prompts as timed phrases (`sentences.js phrases`, split at
pauses/punctuation), never one line per word: a 23-minute talking head is 172
phrases / 18.7k chars (`GENAI_TRANSCRIPT_BUDGET` caps per source).

## Local model limits (MLX)

- Backend `mlx` (qwen 27B) runs without JSON mode; every schema request ends
  with "You have no tools... reply with only the JSON object" (backend.js),
  otherwise an agent-tuned model answers with prose and fake tool calls.
- Prefill measured under ~20 tokens/s: a ~11.7k-token prompt hit the server's
  600 s `MLX_VLM_TOKEN_QUEUE_TIMEOUT`. Keep prompts ~2-3k tokens (parts), or
  raise that timeout on the MLX server.
- One model serves every job; parallel jobs slow each other (backlog 7.3).
- `AVE_DEBUG=1` logs full requests/replies to the job log.

## Env

Set these in the shell that starts the API: the `/genai` route invokes the CLI
and the CLI inherits them.

**Which model answers.** `GENAI_BACKEND` picks the backend and `AVE_GENAI_MODEL`
the model:

| Backend | Set | Reaches |
|---|---|---|
| `ollama` (default) | `AVE_GENAI_MODEL=qwen3.8:27b-mlx` | `http://localhost:11434/v1`, assumed |
| `mlx` | `MLX_BASE_URL=http://localhost:8080` | an `mlx-lm.server` |
| any OpenAI-compatible | `AVE_OPENAI_COMPATIBLE_API_BASE_URL=http://localhost:8080` | preferred for a real MLX server |
| `openai` | `OPENAI_API_KEY=sk-...` | OpenAI |

`GENAI_DEBUG=1` puts the raw request and reply in the server log, which is where
to start on a model error.

**The rest.** `GENAI_ENHANCE=0` (skip intent + storyboard),
`GENAI_TRANSCRIPT_BUDGET`, `GENAI_WINDOW_TRIGGER`, `GENAI_WINDOW_CHARS`,
`GENAI_MUSIC_VOLUME`, `GENAI_MUSIC_FILE`, `GENAI_MAX_SECONDS`, `GENAI_TITLE`,
`GENAI_HANDLE`.

Related: [[feature-ai-edits]], [[pipeline]], [[editor]], [[backlog]]
