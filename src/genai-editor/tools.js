// Tools the OpenAI SDK agent can call to read and write AVE projects.
//
// Each tool has a JSON Schema definition (for the model) and a handler that
// returns plain JSON. The agent loop in agent.js wires the two together.

import { createSavedEdit, editProject, proposeEdit, proposeSavedEdit, proposeStoryEdit } from './genai-editor.js'
import { fetchReference } from '../server/lib/reference.js'
import { listLibraryClips } from './library.js'
import {
  listProjects,
  listSources,
  projectDir,
  readAspect,
  readEditor,
  readSourceMeta,
  readTranscript,
  sourceDurations,
  originalName,
  subtitleState,
} from './projects.js'
import { buildSceneIndex } from './scenes.js'
import { computeSyncOffset, overlayPlan } from './sync.js'
import { detectSilences, detectRepeatedSpeech, analyseTranscript } from './clean.js'
import { checkCuts, loadWords } from './sentences.js'
import { readAve } from '../server/lib/ave-project.js'
import path from 'node:path'
import { readdirSync } from 'node:fs'

const VIDEO = /\.(mp4|mov|avi|mkv|webm)$/i

async function projectSources(project) {
  const sources = listSources(project)
  const durations = await sourceDurations(project, sources)
  return sources.map((s) => ({ name: s, duration: durations[s] ?? null }))
}

async function projectTranscripts(project, sources) {
  const out = {}
  for (const s of sources) {
    const t = readTranscript(project, s, { maxChars: 8000 })
    if (t) out[s] = t
  }
  return out
}

async function handleListProjects() {
  return { projects: listProjects() }
}

async function handleGetProject({ project }) {
  const sources = await projectSources(project)
  const transcripts = await projectTranscripts(
    project,
    sources.map((s) => s.name),
  )
  const editor = readEditor(project)
  const sourceMeta = Object.fromEntries(
    sources.map((s) => [s.name, readSourceMeta(project, s.name) ?? { originalName: originalName(project, s.name) }]),
  )
  return {
    project,
    sources,
    sourceMeta,
    aspectRatio: readAspect(project),
    currentClips: editor.clips ?? [],
    currentTextOverlays: editor.textOverlays ?? [],
    transcripts,
  }
}

async function handleListClips({ project }) {
  const sources = await projectSources(project)
  return { project, clips: sources }
}

async function handleListLibraryClips({ max }) {
  const clips = await listLibraryClips({ max: max ?? 50 })
  return {
    clips: clips.map((c) => ({ name: c.name, duration: c.duration, text: c.text })),
  }
}

async function handleSearchTranscripts({ project, query }) {
  const sources = listSources(project)
  const transcripts = await projectTranscripts(project, sources)
  const q = String(query).toLowerCase()
  const matches = []
  for (const [source, text] of Object.entries(transcripts)) {
    if (text.toLowerCase().includes(q)) {
      const lines = text.split('\n').filter((l) => l.toLowerCase().includes(q))
      matches.push({ source, matches: lines.slice(0, 10) })
    }
  }
  return { project, query, matches }
}

/**
 * What subtitles a project actually has. Asked before reading any, because
 * "none transcribed yet" and "transcribed, and nobody spoke" lead to different
 * answers, and neither is "I cannot see subtitles".
 */
async function handleListSubtitles({ project }) {
  const subtitles = listSources(project).map((s) => subtitleState(project, s))
  return {
    project,
    subtitles,
    ready: subtitles.filter((s) => s.state === 'ready').length,
    missing: subtitles.filter((s) => s.state === 'none').map((s) => s.source),
  }
}

/** One source's cues, with their timings. `source` left out means every source. */
async function handleGetSubtitles({ project, source, maxChars }) {
  const sources = source ? [source] : listSources(project)
  const out = sources.map((s) => {
    const state = subtitleState(project, s)
    return state.state === 'ready'
      ? { ...state, srt: readTranscript(project, s, { maxChars: maxChars ?? 8000 }) }
      : state
  })
  return { project, subtitles: out }
}

async function handleGetSceneIndex({ project, refresh }) {
  const index = await buildSceneIndex(project, { refresh: refresh === true })
  return { project, sources: index.length, index }
}

async function handleGetSourceMeta({ project, source }) {
  const meta = readSourceMeta(project, source)
  return {
    project,
    source,
    publicName: source,
    originalName: originalName(project, source),
    meta,
  }
}

async function handleComputeSyncOffset({ project, sourceA, sourceB }) {
  const offset = await computeSyncOffset(project, sourceA, sourceB)
  return { project, sourceA, sourceB, offset }
}

async function handleOverlayPlan({ project, screenSource, cameraSource }) {
  const plan = await overlayPlan(project, screenSource, cameraSource)
  return { project, screenSource, cameraSource, plan }
}

async function handleDetectSilences({ project, source, threshold }) {
  const gaps = detectSilences(project, source, threshold ?? 0.5)
  return { project, source, threshold: threshold ?? 0.5, gaps }
}

async function handleDetectRepeatedSpeech({ project, source }) {
  const duplicates = detectRepeatedSpeech(project, source)
  return { project, source, duplicates }
}

async function handleAnalyseTranscript({ project, source }) {
  const result = analyseTranscript(project, source)
  return { project, source, ...result }
}

async function handleCheckCuts({ project, editId }) {
  let clips
  if (editId) {
    const edit = (readAve(project)?.edits ?? []).find((e) => e.id === editId || `${e.id}.json` === editId)
    if (!edit) throw new Error(`no saved edit "${editId}" in project "${project}"`)
    clips = edit.state?.clips ?? []
  } else {
    clips = readEditor(project).clips ?? []
  }
  const words = Object.fromEntries([...new Set(clips.map((c) => c.source))].map((s) => [s, loadWords(project, s)]))
  const cuts = checkCuts(clips, words)
  return { project, editId: editId ?? null, cuts, flagged: cuts.filter((c) => c.issues?.length).length }
}

async function handleProposeEdit({ project, instruction, maxSeconds, useLibrary }) {
  const result = await proposeEdit(project, instruction, { maxSeconds, library: useLibrary })
  return {
    project,
    summary: result.summary,
    clips: result.clips,
    previous: result.previous,
  }
}

async function handleProposeSavedEdit({ project, instruction, maxSeconds, useLibrary }) {
  const result = await proposeSavedEdit(project, instruction, { maxSeconds, library: useLibrary })
  return {
    project,
    name: result.state.name,
    summary: result.summary,
    duration: result.duration,
    clips: result.state.clips,
    textOverlays: result.state.textOverlays,
  }
}

async function handleProposeStoryEdit({ project, instruction, maxSeconds }) {
  const result = await proposeStoryEdit(project, instruction, { maxSeconds })
  return {
    project,
    name: result.state.name,
    summary: result.summary,
    duration: result.duration,
    lut: result.lut,
    clips: result.state.clips,
    textOverlays: result.state.textOverlays,
  }
}

async function handleEditTimeline({ project, instruction, maxSeconds, useLibrary, apply }) {
  const result = await editProject(project, instruction, { maxSeconds, library: useLibrary, apply: apply !== false })
  return {
    project,
    applied: result.applied,
    summary: result.summary,
    clips: result.clips,
    previous: result.previous,
  }
}

async function handleCreateSavedEdit({ project, instruction, maxSeconds, useLibrary, vision }) {
  const result = await createSavedEdit(project, instruction, {
    maxSeconds,
    library: useLibrary,
    vision: vision === true,
    save: true,
  })
  return {
    project,
    saved: result.saved,
    name: result.name,
    summary: result.summary,
    duration: result.duration,
    clips: result.edit.clips,
    textOverlays: result.edit.textOverlays,
  }
}

export const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'list_projects',
      description: 'List all AVE project names on disk.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
    handler: handleListProjects,
  },
  {
    type: 'function',
    function: {
      name: 'get_project',
      description:
        'Return details for one project: sources, durations, current timeline, transcripts, and aspect ratio.',
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
        },
        required: ['project'],
      },
    },
    handler: handleGetProject,
  },
  {
    type: 'function',
    function: {
      name: 'list_clips',
      description: "List the video clips available inside a project's public/ folder.",
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
        },
        required: ['project'],
      },
    },
    handler: handleListClips,
  },
  {
    type: 'function',
    function: {
      name: 'list_library_clips',
      description:
        'List extra footage available in the AVE clip library. These are not in the project and can be copied in when needed.',
      parameters: {
        type: 'object',
        properties: {
          max: { type: 'number', description: 'Maximum clips to return (default 50)' },
        },
      },
    },
    handler: handleListLibraryClips,
  },
  {
    type: 'function',
    function: {
      name: 'list_subtitles',
      description:
        "Report which of a project's sources have subtitles, with the cue count and the span each covers. Ask this before saying a project has no subtitles: it tells apart a source never transcribed from one transcribed where nobody spoke.",
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
        },
        required: ['project'],
      },
    },
    handler: handleListSubtitles,
  },
  {
    type: 'function',
    function: {
      name: 'get_subtitles',
      description:
        "Return a source's subtitles as SRT, with the cue count and the span they cover. Leave `source` out for every source in the project.",
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          source: { type: 'string', description: 'Public video filename; omit for all sources' },
          maxChars: { type: 'number', description: 'Truncate each SRT to this many characters (default 8000)' },
        },
        required: ['project'],
      },
    },
    handler: handleGetSubtitles,
  },
  {
    type: 'function',
    function: {
      name: 'search_transcripts',
      description:
        'Search all subtitle transcripts in a project for a phrase and return matching lines with timestamps.',
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          query: { type: 'string', description: 'Phrase to search for' },
        },
        required: ['project', 'query'],
      },
    },
    handler: handleSearchTranscripts,
  },
  {
    type: 'function',
    function: {
      name: 'get_source_meta',
      description: "Return the original upload filename and ingestion metadata for a project's video.",
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          source: { type: 'string', description: 'Public video filename in the project' },
        },
        required: ['project', 'source'],
      },
    },
    handler: handleGetSourceMeta,
  },
  {
    type: 'function',
    function: {
      name: 'compute_sync_offset',
      description:
        'Compute the time offset between two sources using creation_time metadata or original filename timestamps. Returns offset = startB - startA.',
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          sourceA: { type: 'string', description: 'Reference source filename' },
          sourceB: { type: 'string', description: 'Source to align' },
        },
        required: ['project', 'sourceA', 'sourceB'],
      },
    },
    handler: handleComputeSyncOffset,
  },
  {
    type: 'function',
    function: {
      name: 'overlay_plan',
      description:
        'Plan a picture-in-picture overlay for a screencast over a camera source. Returns the sync offset and any overlap interval.',
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          screenSource: { type: 'string', description: 'Screencast filename' },
          cameraSource: { type: 'string', description: 'Camera / talking-head filename' },
        },
        required: ['project', 'screenSource', 'cameraSource'],
      },
    },
    handler: handleOverlayPlan,
  },
  {
    type: 'function',
    function: {
      name: 'detect_silences',
      description: "Find long silence gaps in a source's subtitle transcript.",
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          source: { type: 'string', description: 'Video filename' },
          threshold: { type: 'number', description: 'Minimum silence length in seconds (default 0.5)' },
        },
        required: ['project', 'source'],
      },
    },
    handler: handleDetectSilences,
  },
  {
    type: 'function',
    function: {
      name: 'detect_repeated_speech',
      description: "Find repeated phrases / false starts in a source's subtitle transcript.",
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          source: { type: 'string', description: 'Video filename' },
        },
        required: ['project', 'source'],
      },
    },
    handler: handleDetectRepeatedSpeech,
  },
  {
    type: 'function',
    function: {
      name: 'analyse_transcript',
      description: 'Return both silences and repeated speech for a source in one call.',
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          source: { type: 'string', description: 'Video filename' },
        },
        required: ['project', 'source'],
      },
    },
    handler: handleAnalyseTranscript,
  },
  {
    type: 'function',
    function: {
      name: 'check_cuts',
      description:
        'Read every main-track cut of the current timeline (or a saved edit) as text, with the words just before and after it, ' +
        'and flag cuts that start or end mid-sentence, clip a word, or keep a false start. Read the text of each join: if two ' +
        'cuts played back to back do not make sense as a sentence, fix them with edit_timeline.',
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          editId: {
            type: 'string',
            description: 'Saved edit id (e.g. edit-1792952051605). Omit for the current timeline.',
          },
        },
        required: ['project'],
      },
    },
    handler: handleCheckCuts,
  },
  {
    type: 'function',
    function: {
      name: 'get_scene_index',
      description: 'Build or load a vision-based scene index for a project. Slow the first time; cached afterwards.',
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          refresh: { type: 'boolean', description: 'Force a fresh vision pass instead of using the cache' },
        },
        required: ['project'],
      },
    },
    handler: handleGetSceneIndex,
  },
  {
    type: 'function',
    function: {
      name: 'propose_edit',
      description: 'Propose clip cut points for the working timeline without writing anything.',
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string' },
          instruction: { type: 'string', description: 'Plain-language edit request' },
          maxSeconds: { type: 'number', description: 'Optional hard cap on total length' },
          useLibrary: { type: 'boolean', description: 'Allow library footage in the proposal' },
        },
        required: ['project', 'instruction'],
      },
    },
    handler: handleProposeEdit,
  },
  {
    type: 'function',
    function: {
      name: 'propose_saved_edit',
      description: 'Propose a complete saved edit (clips + overlays + name) without saving it.',
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string' },
          instruction: { type: 'string', description: 'Plain-language edit request' },
          maxSeconds: { type: 'number', description: 'Optional hard cap on total length' },
          useLibrary: { type: 'boolean', description: 'Allow library footage in the proposal' },
        },
        required: ['project', 'instruction'],
      },
    },
    handler: handleProposeSavedEdit,
  },
  {
    type: 'function',
    function: {
      name: 'propose_story_edit',
      description:
        'Propose a complete saved edit by looking at the footage first. Slower but grounded in actual frames.',
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string' },
          instruction: { type: 'string', description: 'Plain-language edit request' },
          maxSeconds: { type: 'number', description: 'Optional hard cap on total length' },
        },
        required: ['project', 'instruction'],
      },
    },
    handler: handleProposeStoryEdit,
  },
  {
    type: 'function',
    function: {
      name: 'edit_timeline',
      description:
        "Apply a proposed cut to the project's working timeline. Use this when the user wants to change the current edit.",
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string' },
          instruction: { type: 'string', description: 'Plain-language edit request' },
          maxSeconds: { type: 'number' },
          useLibrary: { type: 'boolean' },
          apply: { type: 'boolean', description: 'If false, return a preview without writing' },
        },
        required: ['project', 'instruction'],
      },
    },
    handler: handleEditTimeline,
  },
  {
    type: 'function',
    function: {
      name: 'create_saved_edit',
      description:
        "Create and save a complete edit under the project's 'Edits'. This writes a new .ave/edit-<epoch>.json file.",
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string' },
          instruction: { type: 'string', description: 'Plain-language edit request' },
          maxSeconds: { type: 'number' },
          useLibrary: { type: 'boolean' },
          vision: { type: 'boolean', description: 'Look at frames first before planning' },
        },
        required: ['project', 'instruction'],
      },
    },
    handler: handleCreateSavedEdit,
  },
  {
    type: 'function',
    function: {
      name: 'fetch_reference',
      description:
        "Download a reference reel or video (Instagram, YouTube, TikTok...) with yt-dlp into the project, extract its music as an audio file in public/ (usable as an audioClips filename), and return the music's duration, bpm, beat times and drop (the beat where it hits hardest; put a reveal or the key cut there). The reel itself is saved under .ave/references/ for study, not as an input.",
      parameters: {
        type: 'object',
        properties: {
          project: { type: 'string', description: 'Project directory name' },
          url: { type: 'string', description: 'Link to the reel / video' },
        },
        required: ['project', 'url'],
      },
    },
    handler: ({ project, url }) => fetchReference(projectDir(project), url),
  },
]

export function toolDefinitions() {
  return TOOLS.map(({ type, function: fn }) => ({ type, function: fn }))
}

export async function callTool(name, args) {
  const tool = TOOLS.find((t) => t.function.name === name)
  if (!tool) throw new Error(`unknown tool: ${name}`)
  return tool.handler(args ?? {})
}
