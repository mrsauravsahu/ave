<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import Scissors from '@lucide/svelte/icons/scissors'
  import Type from '@lucide/svelte/icons/type'
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu'
  import { Input } from '$lib/components/ui/input'
  import { Button, buttonVariants } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import { ColorInput } from '$lib/components/ui/color-input'
  import { ButtonGroup } from '$lib/components/ui/button-group'
  import { Checkbox } from '$lib/components/ui/checkbox'
  import { Range } from '$lib/components/ui/range'
  import { NativeSelect } from '$lib/components/ui/native-select'
  import { Progress } from '$lib/components/ui/progress'
  import { Textarea } from '$lib/components/ui/textarea'
  import * as Dialog from '$lib/components/ui/dialog'
  import Settings from '@lucide/svelte/icons/settings'
  import Save from '@lucide/svelte/icons/save'
  import GripVertical from '@lucide/svelte/icons/grip-vertical'
  import ArchiveRestore from '@lucide/svelte/icons/archive-restore'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import AudioLines from '@lucide/svelte/icons/audio-lines'
  import Clapperboard from '@lucide/svelte/icons/clapperboard'
  import Crop from '@lucide/svelte/icons/crop'
  import Eye from '@lucide/svelte/icons/eye'
  import FolderOpen from '@lucide/svelte/icons/folder-open'
  import Pencil from '@lucide/svelte/icons/pencil'
  import { aiEnabled } from '$lib/servers.svelte'
  import { RATIOS, containersFor, joinAspect, splitAspect } from '$lib/aspects'
  import Copy from '@lucide/svelte/icons/copy'
  import Plus from '@lucide/svelte/icons/plus'
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal'
  import Sparkles from '@lucide/svelte/icons/sparkles'
  import Square from '@lucide/svelte/icons/square'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import Bold from '@lucide/svelte/icons/bold'
  import Italic from '@lucide/svelte/icons/italic'
  import Underline from '@lucide/svelte/icons/underline'
  import Upload from '@lucide/svelte/icons/upload'
  import X from '@lucide/svelte/icons/x'
  import Check from '@lucide/svelte/icons/check'
  import Download from '@lucide/svelte/icons/download'
  import ImageIcon from '@lucide/svelte/icons/image'
  import Music from '@lucide/svelte/icons/music'
  import Play from '@lucide/svelte/icons/play'
  import RefreshCw from '@lucide/svelte/icons/refresh-cw'
  import ScrollText from '@lucide/svelte/icons/scroll-text'
  import { onMount, onDestroy } from 'svelte'
  import { page } from '$app/state'
  import { goto } from '$app/navigation'
  import * as api from '$lib/api'
  import { parseProjectName, projectTitle } from '$lib/projectName'
  import FontPicker from '$lib/FontPicker.svelte'
  import SourceCropModal from '$lib/SourceCropModal.svelte'
  import GalleryPicker from '$lib/GalleryPicker.svelte'
  import EllipsisVertical from '@lucide/svelte/icons/ellipsis-vertical'
  import Smartphone from '@lucide/svelte/icons/smartphone'

  let project = $state<api.ProjectStatus | null>(null)
  // `yyyy-mm-dd-account-title` split out for the header.
  const nameParts = $derived(parseProjectName(project?.name ?? ''))
  let pollTimer: ReturnType<typeof setInterval> | null = null

  // Upload file tracking
  interface SelectedFile {
    file: File
    thumbUrl: string
    pct: number
    status: 'pending' | 'uploading' | 'done' | 'failed'
  }

  // UI state
  let selectedFiles = $state<SelectedFile[]>([])
  let uploading = $state(false)
  let uploadMsg = $state('')
  let stageMsg = $state('')
  // Render logs are opened one render at a time, from that render's Log button.
  let openLogId = $state<string | null>(null)
  let openLog = $state('')
  let openLogLoading = $state(false)
  let previewUrl = $state<string | null>(null)
  let published = $state(false)
  let aspectRatio = $state<api.ProjectAspect | null>('9:16')
  // Default caption font for the project — the same ave.json field the
  // editor's toolbar sets, so the two surfaces always agree.
  let defaultFont = $state<string | null>(null)
  let fonts = $state<string[]>([])
  let savingFont = $state(false)
  const BUILTIN_FONT = 'Bowlby One'
  let settingsOpen = $state(false)

  // Saved text looks. A project setting (ave.json settings.textPresets), not
  // part of the timeline, so loading an older edit never reverts them.
  let textPresets = $state<api.TextPreset[]>([])
  // The preset being written. null when the editor is closed; its `id` is null
  // for a new one, which is what decides POST from PUT on save.
  let presetDraft = $state<(Omit<api.TextPreset, 'id'> & { id: string | null }) | null>(null)
  let savingPreset = $state(false)
  let presetError = $state('')

  const BLANK_PRESET = () => ({
    id: null,
    name: '',
    font: null as string | null,
    size: 32,
    bold: false,
    italic: false,
    underline: false,
    color: 'ffffff',
    shadow: { enabled: false, dx: -4, dy: 4, opacity: 0.55, color: '000000' },
    // The box subtitles have always had, so a new style starts from that look.
    background: { ...api.TEXT_BACKGROUND_DEFAULT },
  })

  function newPreset() {
    presetError = ''
    presetDraft = BLANK_PRESET()
  }

  function editPreset(preset: api.TextPreset) {
    presetError = ''
    // A copy: cancelling has to leave the saved one untouched.
    presetDraft = {
      ...preset,
      shadow: { ...preset.shadow },
      background: { ...(preset.background ?? api.TEXT_BACKGROUND_DEFAULT) },
    }
  }

  async function savePreset() {
    if (!presetDraft || !project) return
    savingPreset = true
    presetError = ''
    try {
      const { id, ...body } = presetDraft
      const saved = id
        ? await api.updateTextPreset(project.name, id, body)
        : await api.createTextPreset(project.name, body)
      textPresets = id ? textPresets.map((p) => (p.id === id ? saved : p)) : [...textPresets, saved]
      presetDraft = null
    } catch (e) {
      presetError = e instanceof Error ? e.message : 'Could not save the style'
    } finally {
      savingPreset = false
    }
  }

  async function removePreset(preset: api.TextPreset) {
    if (!project) return
    if (!confirm(`Delete the style "${preset.name}"?`)) return
    try {
      await api.deleteTextPreset(project.name, preset.id)
      textPresets = textPresets.filter((p) => p.id !== preset.id)
      if (presetDraft?.id === preset.id) presetDraft = null
    } catch (e) {
      presetError = e instanceof Error ? e.message : 'Could not delete the style'
    }
  }

  /** Inline CSS for a preview chip, so the list shows the look rather than naming it. */
  function presetStyle(p: {
    font: string | null
    size: number
    bold: boolean
    italic: boolean
    underline: boolean
    color: string
    shadow: api.TextPresetShadow
    background?: api.TextBackground
  }): string {
    const family = p.font ?? defaultFont ?? BUILTIN_FONT
    // The chip is ~18px tall whatever the real size is: this shows the look,
    // not the scale, which only means anything against the actual frame.
    const shadow = p.shadow.enabled
      ? `text-shadow:${p.shadow.dx}px ${p.shadow.dy}px 2px rgba(${parseInt(p.shadow.color.slice(0, 2), 16)},${parseInt(p.shadow.color.slice(2, 4), 16)},${parseInt(p.shadow.color.slice(4, 6), 16)},${p.shadow.opacity});`
      : ''
    return [
      `font-family:'${family}'`,
      `font-weight:${p.bold ? 700 : 400}`,
      `font-style:${p.italic ? 'italic' : 'normal'}`,
      `text-decoration:${p.underline ? 'underline' : 'none'}`,
      `color:#${p.color}`,
      shadow,
      p.background?.enabled ? `background:${api.backgroundCss(p.background)};padding:1px 6px;border-radius:3px` : '',
    ]
      .filter(Boolean)
      .join(';')
  }

  // The source whose crop is being edited; null when the crop modal is closed.
  let croppingVideo = $state<api.VideoFile | null>(null)
  let renamingVideo = $state<string | null>(null)
  let renameValue = $state('')

  // Post-render channel mix. Slider moves have to be audible without spawning an
  // ffmpeg job, so the preview runs the editor's splitter/gain/limiter graph over
  // the finished render's own audio. Apply is the only thing that writes a file -
  // one deterministic output per render, overwritten, never one per slider drag.
  let mixId = $state<string | null>(null)
  let mixLeft = $state(0.5)
  let mixRight = $state(0.5)
  let mixApplying = $state(false)
  let mixVideoEl = $state<HTMLVideoElement | null>(null)
  let mixCtx: AudioContext | null = null
  let mixSource: MediaElementAudioSourceNode | null = null
  let mixGains: { gLL: GainNode; gLR: GainNode; gRL: GainNode; gRR: GainNode } | null = null

  function initMixGraph(el: HTMLVideoElement) {
    if (mixSource) return
    mixCtx = new AudioContext()
    mixSource = mixCtx.createMediaElementSource(el)
    const splitter = mixCtx.createChannelSplitter(2)
    const merger = mixCtx.createChannelMerger(2)
    const gLL = mixCtx.createGain()
    const gLR = mixCtx.createGain()
    const gRL = mixCtx.createGain()
    const gRR = mixCtx.createGain()
    mixSource.connect(splitter)
    splitter.connect(gLL, 0)
    gLL.connect(merger, 0, 0)
    splitter.connect(gLR, 0)
    gLR.connect(merger, 0, 1)
    splitter.connect(gRL, 1)
    gRL.connect(merger, 0, 0)
    splitter.connect(gRR, 1)
    gRR.connect(merger, 0, 1)
    // The same limiter curve the editor previews with, so the mix is judged
    // against what Apply will actually write.
    const limiter = mixCtx.createDynamicsCompressor()
    limiter.threshold.value = -1
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.002
    limiter.release.value = 0.1
    merger.connect(limiter)
    limiter.connect(mixCtx.destination)
    mixGains = { gLL, gLR, gRL, gRR }
    applyMixGains(mixLeft, mixRight)
  }

  // Both sources to both ears, each at its own level: the left slider is the gain
  // on the L source, the right slider the gain on the R source.
  function applyMixGains(left: number, right: number) {
    if (!mixGains) return
    mixGains.gLL.gain.value = left
    mixGains.gLR.gain.value = left
    mixGains.gRL.gain.value = right
    mixGains.gRR.gain.value = right
  }

  function openMixer(renderId: string) {
    mixId = renderId
    mixLeft = 0.5
    mixRight = 0.5
  }

  function closeMixer() {
    mixId = null
    mixVideoEl = null
    mixSource = null
    mixGains = null
    mixCtx?.close().catch(() => {})
    mixCtx = null
  }

  function setMixPreset(preset: 'left' | 'right' | 'both') {
    if (preset === 'left') {
      mixLeft = 1
      mixRight = 0
    } else if (preset === 'right') {
      mixLeft = 0
      mixRight = 1
    } else {
      mixLeft = 0.5
      mixRight = 0.5
    }
  }

  // Retune the live preview on every slider move - no job, no file.
  $effect(() => {
    applyMixGains(mixLeft, mixRight)
  })

  async function applyMix() {
    if (!mixId) return
    mixApplying = true
    stageMsg = `Mixing channels for render ${mixId}…`
    try {
      await api.channelMix(name, mixId, { left: mixLeft, right: mixRight })
      stageMsg = 'Mixing - the Mixed download appears when it is done'
      closeMixer()
      await loadStatus()
    } catch (e: any) {
      stageMsg = e.message
    } finally {
      mixApplying = false
    }
  }

  const aspectParts = $derived(splitAspect(aspectRatio ?? '9:16'))

  let duplicateNames = $state<string[]>([])
  let dragIndex = $state<number | null>(null)
  let dropIndex = $state<number | null>(null)

  // False until the list has answered, so "none yet" is not shown while it loads.
  let aveEditsLoaded = $state(false)
  let textPresetsLoaded = $state(false)
  let aveEdits = $state<{ filename: string; epoch: number; name: string | null; prompt: string | null }[]>([])

  // GenAI chat. One conversation with the editing agent per project, kept on
  // the server: a plan can take half an hour, so the messages and the run they
  // asked for have to survive a reload or a phone that went to sleep.
  // Scoped to the project's own clips: the model only reaches into the clip
  // library when the ask itself calls for outside footage. Library-wide
  // generation lives on the home page.
  let chat = $state<api.ProjectChat | null>(null)
  let chats = $state<api.ProjectChatSummary[]>([])
  let genaiAsk = $state('')
  let chatSending = $state(false)
  let chatError = $state('')
  let genaiTimer: ReturnType<typeof setInterval> | null = null
  // The run the open chat is waiting on, and what it left behind. All of it is
  // read off the chat, so a reload shows the same thing the server knows.
  const genaiJob = $derived(chat?.job ?? null)
  const genaiBusy = $derived(genaiJob?.status === 'running')
  // The edit the last run saved, so the card can offer to open it.
  const genaiEditFile = $derived(
    genaiJob?.status === 'completed' && !genaiJob.result?.answered ? (genaiJob.result?.filename ?? null) : null,
  )
  // A failed run keeps its finished batches, so the same ask carries on from them.
  const genaiCanContinue = $derived(genaiJob?.status === 'failed' && genaiJob.instruction === genaiAsk.trim())

  // Whether the model server answers. The send button is hidden while it does
  // not; checked again every 10s so it comes back by itself.
  let aiOnline = $state(false)
  let aiTimer: ReturnType<typeof setInterval> | null = null
  async function checkAi() {
    if (!aiEnabled()) return
    try {
      // An older server does not say, so only an explicit false hides.
      aiOnline = (await api.getGenaiStatus(name)).online !== false
    } catch {
      aiOnline = true
    }
  }

  const hasDuplicates = $derived(duplicateNames.length > 0)

  function onFilesSelected(e: Event) {
    const input = e.target as HTMLInputElement
    const files = input.files
    if (!files?.length) return
    uploadMsg = ''
    // Revoke old thumbnail URLs
    selectedFiles.forEach((f) => URL.revokeObjectURL(f.thumbUrl))

    const existingNames = new Set(project?.videos?.map((v) => v.name) ?? [])
    const newFiles = Array.from(files)
    duplicateNames = newFiles.filter((f) => existingNames.has(f.name)).map((f) => f.name)
    selectedFiles = newFiles
      .filter((f) => !existingNames.has(f.name))
      .map((file) => ({
        file,
        thumbUrl: URL.createObjectURL(file),
        pct: 0,
        status: 'pending' as const,
      }))
  }

  const name = $derived(page.params.name ?? '')

  // Status rank helpers
  function rank(s?: string): number {
    return { created: 0, empty: 0, uploaded: 1, configured: 2, rendered: 3 }[s ?? ''] ?? -1
  }
  const r = $derived(rank(project?.status))

  function stepEnabled(step: string): boolean {
    if (step === 'upload') return r >= 0
    if (step === 'subtitles' || step === 'preview' || step === 'render') return r >= 1
    if (step === 'download') return r >= 3
    return false
  }
  function stepDone(step: string): boolean {
    if (step === 'upload') return r >= 1
    if (step === 'render') return r >= 3
    return false
  }
  function stepActive(step: string): boolean {
    if (step === 'upload') return r === 0
    if (step === 'subtitles' || step === 'preview') return r === 1
    if (step === 'render') return r === 2
    if (step === 'download') return r === 3
    return false
  }

  // Step cards carry their state on the card itself: done turns the border
  // green, active turns it primary. Hue is never the only signal - the number
  // chip swaps to a tick and a status badge says "done" in words.
  function cardClass(step: string): string {
    const base = 'rounded-lg border bg-card'
    if (!stepEnabled(step)) return `${base} border-border opacity-40`
    if (stepDone(step)) return `${base} border-success/40`
    if (stepActive(step)) return `${base} border-primary/60`
    return `${base} border-border`
  }

  // Status is plain text; only a failure is coloured.
  function statusTag(s: string): string {
    return `text-xs ${s === 'failed' ? 'text-destructive' : 'text-muted-foreground'}`
  }

  async function loadStatus() {
    project = await api.getStatus(name)
    published = project?.published === true
    if (project?.aspectRatio) aspectRatio = project.aspectRatio
    // An open log follows its render while it runs.
    if (openLogId && project?.renders?.find((r) => r.id === openLogId)?.status === 'running') await fetchLog(openLogId)
  }

  async function fetchLog(id: string) {
    try {
      openLog = (await api.getRenderLog(name, id)).log
    } catch {
      openLog = ''
    }
  }

  async function toggleLog(id: string) {
    if (openLogId === id) {
      openLogId = null
      return
    }
    openLogId = id
    openLog = ''
    openLogLoading = true
    await fetchLog(id)
    openLogLoading = false
  }

  // `busy` is any stage at all; only a render should look like one. A new
  // project's setup stage used to spin the Render step.
  const rendering = $derived(project?.busyTask === 'render')
  // A render's first half is baking its sources, which can take minutes on a 4K
  // file; say which one and for how long so it does not look stuck.
  let bakeNow = $state(Date.now())
  $effect(() => {
    if (!rendering) return
    bakeNow = Date.now()
    const t = setInterval(() => (bakeNow = Date.now()), 1000)
    return () => clearInterval(t)
  })
  // The stage, clock and source belong to the Render card: a long filename in
  // the header squeezed the project title to nothing on a phone.
  const renderProgress = $derived.by(() => {
    if (!rendering) return null
    const b = project?.baking
    const startedAt = b ? b.startedAt : project?.renders?.find((r) => r.status === 'running')?.timestamp
    const secs = startedAt ? Math.max(0, Math.round((bakeNow - startedAt) / 1000)) : null
    return {
      stage: !b ? 'Rendering' : b.source ? 'Baking' : 'Preparing render',
      clock: secs == null ? '' : `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`,
      size: b?.bytes ? `${(b.bytes / 1e9).toFixed(1)} GB written` : '',
      source: b?.source ?? '',
    }
  })
  const busyLabel = $derived(
    project?.baking
      ? 'baking'
      : (({ project: 'setting up', subtitles: 'subtitles', render: 'rendering' } as Record<string, string>)[
          project?.busyTask ?? ''
        ] ?? 'working'),
  )

  function startPolling() {
    stopPolling()
    pollTimer = setInterval(loadStatus, 3000)
  }
  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  }

  async function loadDefaultFont() {
    try {
      defaultFont = (await api.getEditorState(name)).defaultFont ?? null
    } catch {
      /* keeps the current font */
    }
  }

  async function loadTextPresets() {
    try {
      textPresets = await api.getTextPresets(name)
    } catch {
      /* an older server has no presets; the section stays empty */
    }
    textPresetsLoaded = true
  }

  // What the delete modal is asking about; null when it is closed.
  let pendingDelete = $state<{ kind: 'edit' | 'render'; id: string; label: string } | null>(null)
  let deleting = $state(false)
  let deleteError = $state('')

  function askDelete(kind: 'edit' | 'render', id: string, label: string) {
    deleteError = ''
    pendingDelete = { kind, id, label }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    deleting = true
    deleteError = ''
    try {
      if (pendingDelete.kind === 'edit') {
        await api.deleteAveEdit(name, pendingDelete.id)
        await loadAveEdits()
      } else {
        await api.deleteRender(name, pendingDelete.id)
        await loadStatus()
      }
      pendingDelete = null
    } catch (e: any) {
      deleteError = e.message
    } finally {
      deleting = false
    }
  }

  async function loadAveEdits() {
    try {
      aveEdits = await api.getAveEdits(name)
    } catch {
      aveEdits = []
    }
    aveEditsLoaded = true
  }

  let renamingEdit = $state<string | null>(null)
  let editNameValue = $state('')
  let savingEditName = $state(false)
  let editNameError = $state('')

  type SavedEdit = { filename: string; epoch: number; name: string | null }
  const editLabel = (edit: SavedEdit) => edit.name ?? new Date(edit.epoch).toLocaleString()

  function startEditRename(edit: SavedEdit) {
    renamingEdit = edit.filename
    editNameValue = editLabel(edit)
    editNameError = ''
  }

  // The box stays open until the name is saved, so a failure is not mistaken for success.
  async function commitEditRename(e: SubmitEvent, edit: SavedEdit) {
    e.preventDefault()
    if (savingEditName) return
    const newName = editNameValue.trim()
    if (!newName || newName === editLabel(edit)) {
      renamingEdit = null
      return
    }
    savingEditName = true
    editNameError = ''
    try {
      await api.renameAveEdit(name, edit.filename, newName)
      await loadAveEdits()
      renamingEdit = null
    } catch (err: any) {
      editNameError = err.message
    } finally {
      savingEditName = false
    }
  }

  // New Edit empties the draft the editor opens on (or puts the only video on it). If
  // the draft holds work that was never saved, ask what to do with it first.
  let startingEdit = $state(false)
  let askUnsavedDraft = $state(false)
  let newEditError = $state('')
  async function startNewEdit(choice: { save?: boolean; discard?: boolean } = {}) {
    if (startingEdit) return
    startingEdit = true
    newEditError = ''
    try {
      const r = await api.newEdit(name, choice)
      if (r.unsaved) {
        askUnsavedDraft = true
        return
      }
      askUnsavedDraft = false
      await goto(`/project/${name}/editor?new=1`)
    } catch (e: any) {
      newEditError = e?.message ?? 'Could not start a new edit'
    } finally {
      startingEdit = false
    }
  }

  // A copy is a new snapshot of the same state, named "<name> copy", so the
  // original stays as it is while the copy is changed.
  let duplicatingEdit = $state<string | null>(null)
  async function duplicateEdit(edit: SavedEdit) {
    duplicatingEdit = edit.filename
    try {
      const state = await api.getAveEdit(name, edit.filename)
      await api.saveAveEdit(name, { ...state, name: `${editLabel(edit)} copy` })
      await loadAveEdits()
    } catch (e: any) {
      stageMsg = e.message
    } finally {
      duplicatingEdit = null
    }
  }

  function loadEdit(filename: string) {
    goto(`/project/${name}/editor?edit_id=${encodeURIComponent(filename)}`)
  }

  // Render a saved edit without opening it: its stored state goes to the same
  // Melt route the editor uses, tagged with the edit so the render links back.
  let renderingEdit = $state<string | null>(null)
  async function renderSavedEdit(edit: SavedEdit) {
    renderingEdit = edit.filename
    stageMsg = `Starting render of ${editLabel(edit)}…`
    try {
      const state = await api.getAveEdit(name, edit.filename)
      const r = await api.renderEditor(name, state, edit.filename)
      stageMsg = r.position > 0 ? `Render queued (${r.position} ahead)` : 'Render queued'
      await loadStatus()
    } catch (e: any) {
      stageMsg = e.message
    } finally {
      renderingEdit = null
    }
  }

  function stopGenaiPolling() {
    if (genaiTimer) {
      clearInterval(genaiTimer)
      genaiTimer = null
    }
  }

  function startGenaiPolling() {
    if (!genaiTimer) genaiTimer = setInterval(pollChat, 3000)
  }

  // Re-read the open chat. The server settles a finished run into a message of
  // its own, so polling the chat is all the card needs to stay current.
  async function pollChat() {
    const id = chat?.id
    if (!id) {
      stopGenaiPolling()
      return
    }
    try {
      const was = genaiJob?.status
      chat = await api.getProjectChat(name, id)
      if (chat.job?.status !== 'running') {
        stopGenaiPolling()
        // A run that saved an edit belongs in the list beside this card.
        if (was === 'running') await loadAveEdits()
      }
    } catch (err) {
      // A dropped poll is not a dropped run: the server carries on without us,
      // so a blip is ignored and the next tick tries again. Only a chat the
      // server no longer has ends the wait.
      const message = err instanceof Error ? err.message : String(err)
      if (/not found/i.test(message)) {
        stopGenaiPolling()
        chatError = message
      }
    }
  }

  async function loadChats() {
    try {
      chats = await api.getProjectChats(name)
    } catch {
      chats = []
    }
  }

  async function openChat(id: string) {
    stopGenaiPolling()
    chatError = ''
    try {
      chat = await api.getProjectChat(name, id)
      if (chat.job?.status === 'running') startGenaiPolling()
    } catch (err) {
      chatError = err instanceof Error ? err.message : String(err)
    }
  }

  // Start again in a new conversation. The old one is kept and can be reopened.
  function newChat() {
    stopGenaiPolling()
    chat = null
    genaiAsk = ''
    chatError = ''
  }

  // Arrive on the project's latest conversation, whichever page started it.
  async function loadChat() {
    if (!aiEnabled()) return
    await loadChats()
    if (chats[0]) await openChat(chats[0].id)
  }

  // Ask the local model for a whole edit, as a run the chat owns.
  async function sendChat() {
    const message = genaiAsk.trim()
    if (!message || chatSending) return
    chatSending = true
    chatError = ''
    try {
      chat = chat ? await api.sendProjectChatMessage(name, chat.id, message) : await api.startProjectChat(name, message)
      genaiAsk = ''
      if (chat.job?.status === 'running') startGenaiPolling()
      await loadChats()
    } catch (err) {
      chatError = err instanceof Error ? err.message : String(err)
    } finally {
      chatSending = false
    }
  }

  async function stopGenai() {
    if (!chat) return
    try {
      chat = await api.stopProjectChatJob(name, chat.id)
      stopGenaiPolling()
    } catch (err) {
      chatError = `Could not stop the run: ${err instanceof Error ? err.message : String(err)}`
    }
  }

  onMount(() => {
    void checkAi()
    aiTimer = setInterval(checkAi, 10000)
  })
  onMount(async () => {
    await loadStatus()
    await Promise.all([loadDefaultFont(), loadTextPresets(), loadAveEdits(), loadChat()])
    try {
      fonts = await api.getFonts()
    } catch {
      fonts = []
    }
    startPolling()
  })
  onDestroy(() => {
    stopPolling()
    stopGenaiPolling()
    if (aiTimer) clearInterval(aiTimer)
  })

  // Actions
  async function doUpload() {
    if (!selectedFiles.length || !project) return
    uploading = true
    uploadMsg = ''
    // Mark all as pending
    selectedFiles.forEach((f) => {
      f.pct = 0
      f.status = 'pending'
    })
    const files = selectedFiles.map((f) => f.file)
    try {
      const result = await api.uploadMultipleFiles(
        name,
        files,
        (fileIndex, filePct) => {
          selectedFiles[fileIndex].pct = filePct
          selectedFiles[fileIndex].status = 'uploading'
        },
        (fileIndex, success) => {
          selectedFiles[fileIndex].pct = success ? 100 : 0
          selectedFiles[fileIndex].status = success ? 'done' : 'failed'
        },
      )
      const total = result.filenames.length + result.failed.length
      if (result.failed.length === 0) {
        uploadMsg = `Uploaded ${result.filenames.length} file${result.filenames.length > 1 ? 's' : ''}`
      } else {
        uploadMsg = `Uploaded ${result.filenames.length}/${total} files (${result.failed.length} failed)`
      }
      await loadStatus()
      // Clear completed files — they now appear in project.videos
      selectedFiles.forEach((f) => URL.revokeObjectURL(f.thumbUrl))
      selectedFiles = selectedFiles.filter((f) => f.status === 'failed')
      duplicateNames = []
    } catch (e: any) {
      uploadMsg = e.message
    } finally {
      uploading = false
    }
  }

  // The phone's gallery. `onDevice` stays false until the probe answers, so the
  // menu entry only shows where the server runs on the phone.
  let onDevice = $state(false)
  let pickingGallery = $state(false)
  api
    .getDeviceInfo()
    .then((d) => (onDevice = d.onDevice))
    .catch(() => {})

  /**
   * Gallery clips go straight into THIS project's sources through the same
   * upload as the file picker. They never enter the main clips pool.
   */
  async function addFromGallery(clips: api.DeviceClip[]) {
    pickingGallery = false
    if (!project) return
    uploading = true
    uploadMsg = ''
    let ok = 0
    const failed: string[] = []
    for (const [i, c] of clips.entries()) {
      uploadMsg = `Copying ${c.name} (${i + 1}/${clips.length})`
      try {
        await api.uploadFile(name, await api.readDeviceClip(c), (pct) => {
          uploadMsg = `Copying ${c.name} (${i + 1}/${clips.length}) ${pct}%`
        })
        ok++
      } catch {
        failed.push(c.name)
      }
    }
    uploadMsg = failed.length
      ? `Added ${ok}/${clips.length} (failed: ${failed.join(', ')})`
      : `Added ${ok} clip${ok === 1 ? '' : 's'} from the gallery`
    await loadStatus()
    uploading = false
  }

  let subtitleLanguage = $state('')

  async function runSubtitles(filename: string) {
    if (!project) return
    stageMsg = `Generating subtitles for ${filename}…`
    try {
      await api.subtitles(name, filename, subtitleLanguage || undefined)
      stageMsg = `Subtitles started for ${filename}`
      await loadStatus()
    } catch (e: any) {
      stageMsg = e.message
    }
  }

  async function runRender() {
    if (!project) return
    stageMsg = 'Starting render…'
    try {
      // melt is the only renderer: the editor render builds config.mlt from
      // ave.json (Remotion was retired).
      const r = await api.renderEditor(name)
      stageMsg = r.position > 0 ? `Render queued (${r.position} ahead)` : 'Render queued'
      await loadStatus()
    } catch (e: any) {
      stageMsg = e.message
    }
  }

  // Read before writing: the editor may be open in another tab with a
  // newer state, and the timeline in ave.json is saved whole rather than patched.
  async function changeDefaultFont(font: string | null) {
    if (!name) return
    savingFont = true
    try {
      const state = await api.getEditorState(name)
      await api.saveEditorState(name, { ...state, defaultFont: font })
      defaultFont = font
    } catch {
      /* leave the picker showing the last known value */
    }
    savingFont = false
  }

  async function changeMusic(file: string | null) {
    if (!project) return
    project.backgroundMusic = file
    try {
      await api.setBackgroundMusic(name, file)
    } catch {
      await loadStatus()
    }
  }

  async function changePublished(v: boolean) {
    published = v
    try {
      await api.setPublished(name, v)
    } catch {}
  }

  async function changeAspect(v: api.ProjectAspect) {
    aspectRatio = v
    try {
      await api.setAspectRatio(name, v)
    } catch {}
  }

  function formatDate(ts: number): string {
    return new Date(ts).toLocaleString()
  }

  // Touch reorder: press and hold a source row, then drag it up or down. A mouse keeps
  // the native drag above. Moving before the hold is up is a scroll, so it cancels.
  const HOLD_MS = 350
  let holdTimer: ReturnType<typeof setTimeout> | null = null
  let lastPointer = 'mouse'
  function startHold(e: PointerEvent, i: number) {
    lastPointer = e.pointerType
    if (e.pointerType === 'mouse') return
    if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return
    const x0 = e.clientX
    const y0 = e.clientY
    const stop = () => {
      if (holdTimer) clearTimeout(holdTimer)
      holdTimer = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
    const onMove = (m: PointerEvent) => {
      if (holdTimer && Math.hypot(m.clientX - x0, m.clientY - y0) > 8) stop()
    }
    const onUp = () => stop()
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    holdTimer = setTimeout(() => {
      stop()
      navigator.vibrate?.(15)
      beginTouchDrag(i)
    }, HOLD_MS)
  }
  function beginTouchDrag(i: number) {
    dragIndex = i
    dropIndex = i
    const rowAt = (x: number, y: number) =>
      document
        .elementsFromPoint(x, y)
        .map((el) => (el as HTMLElement).closest?.('[data-source-row]') as HTMLElement | null)
        .find(Boolean)
    const noScroll = (t: TouchEvent) => t.cancelable && t.preventDefault()
    const onMove = (m: PointerEvent) => {
      const row = rowAt(m.clientX, m.clientY)
      if (row) dropIndex = Number(row.dataset.sourceRow)
    }
    const done = (commit: boolean) => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      window.removeEventListener('touchmove', noScroll)
      if (commit && dropIndex !== null) handleDrop(dropIndex)
      else {
        dragIndex = null
        dropIndex = null
      }
    }
    const onUp = () => done(true)
    const onCancel = () => done(false)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    window.addEventListener('touchmove', noScroll, { passive: false })
  }

  async function handleDrop(targetIdx: number) {
    const from = dragIndex
    dragIndex = null
    dropIndex = null
    if (from === null || from === targetIdx || !project?.videos) return
    const videos = [...project.videos]
    const [moved] = videos.splice(from, 1)
    videos.splice(targetIdx, 0, moved)
    await api.reorderVideos(
      name,
      videos.map((v) => v.name),
    )
    await loadStatus()
  }

  async function removeVideo(file: string) {
    if (!project) return
    await api.removeInput(name, file)
    await loadStatus()
  }

  async function restoreVideo(file: string) {
    if (!project) return
    await api.restoreInput(name, file)
    await loadStatus()
  }

  function startRename(file: string) {
    renamingVideo = file
    renameValue = file.replace(/\.[^.]+$/, '')
  }

  function focusOnMount(node: HTMLInputElement) {
    node.focus()
    node.select()
  }

  // Rename the project itself: only the title part, the date and account stay.
  let renamingProject = $state(false)
  let projectTitleValue = $state('')
  let projectRenameError = $state('')

  function startProjectRename() {
    projectTitleValue = nameParts.title.replace(/-/g, ' ')
    projectRenameError = ''
    renamingProject = true
  }

  async function commitProjectRename() {
    const title = projectTitleValue.trim().replace(/\s+/g, '-')
    if (!renamingProject) return
    if (!title || title === nameParts.title) {
      renamingProject = false
      return
    }
    const prefix = [nameParts.date, nameParts.account].filter(Boolean).join('-')
    try {
      const r = await api.renameProject(name, prefix ? `${prefix}-${title}` : title)
      renamingProject = false
      await goto(`/project/${r.name}`, { replaceState: true })
    } catch (e: any) {
      projectRenameError = e.message
    }
  }

  async function commitRename(file: string) {
    if (!project || !renameValue.trim()) {
      renamingVideo = null
      return
    }
    try {
      await api.renameInput(name, file, renameValue.trim())
      await loadStatus()
    } catch (e: any) {
      stageMsg = e.message
    }
    renamingVideo = null
    renameValue = ''
  }

  function cancelRename() {
    renamingVideo = null
    renameValue = ''
  }

  function focus(node: HTMLInputElement) {
    node.focus()
    node.select()
  }

  async function runChannelCenter(renderId: string, channel: 'left' | 'right' | 'both') {
    if (!project) return
    stageMsg = `Processing ${channel}-centered audio for render ${renderId}…`
    try {
      await api.channelCenter(name, renderId, channel)
      stageMsg = `${channel}-centered started`
    } catch (e: any) {
      stageMsg = e.message
    }
  }

  async function runAudioCenter(renderId: string) {
    if (!project) return
    stageMsg = `Centering audio for render ${renderId}…`
    try {
      await api.audioCenter(name, renderId)
      stageMsg = `Audio centering started`
    } catch (e: any) {
      stageMsg = e.message
    }
  }

  async function stopStage() {
    if (!project) return
    await api.stop(name)
    stageMsg = 'Stopped.'
    await loadStatus()
  }
</script>

{#if project}
  <div class="w-full space-y-3">
    <!-- Header — facts above (date, account, who made it), project title below, status as text -->
    <div class="flex items-center gap-2">
      <div class="min-w-0">
        <div class="flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
          {#if nameParts.date}<span class="font-mono">{nameParts.date}</span><span aria-hidden="true">·</span>{/if}
          {#if nameParts.account}<span>@{nameParts.account}</span><span aria-hidden="true">·</span>{/if}
          <span title={project.origin === 'ai' ? 'Made by a ready-reel job or the AI chat' : 'Made by hand'}>
            {project.origin === 'ai' ? 'AI generated' : 'Human'}
          </span>
        </div>
        {#if renamingProject}
          <Input
            class="w-full max-w-xs text-[0.9375rem] font-semibold"
            bind:value={projectTitleValue}
            onkeydown={(e) => {
              if (e.key === 'Enter') commitProjectRename()
              if (e.key === 'Escape') renamingProject = false
            }}
            onblur={commitProjectRename}
            {@attach focusOnMount}
          />
          {#if projectRenameError}<p class="text-xs text-destructive">{projectRenameError}</p>{/if}
        {:else}
          <div class="flex items-center gap-1">
            <span class="truncate text-[0.9375rem] font-semibold" title={project.name}>
              {projectTitle(project.name)}
            </span>
            <Button
              variant="ghost"
              size="icon-xs"
              title="Rename project"
              aria-label="Rename project"
              onclick={startProjectRename}
              disabled={project.busy}
            >
              <Pencil size={12} />
            </Button>
          </div>
        {/if}
      </div>
      <span class="flex-1"></span>
      {#if project.busy}
        <span class="flex shrink-0 items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
          <Spinner class="size-3.5" />{busyLabel}
        </span>
      {:else}
        <span class={statusTag(project.status)}>{project.status}</span>
      {/if}
      <Button
        variant={settingsOpen ? 'secondary' : 'ghost'}
        size="icon"
        onclick={() => (settingsOpen = !settingsOpen)}
        title="Project settings"
        aria-label="Project settings"
        aria-expanded={settingsOpen}
      >
        <Settings class="size-5" aria-hidden="true" />
      </Button>
    </div>

    <!-- Project settings, opened from the gear in the header -->
    {#if settingsOpen}
      <div class="rounded-lg border border-border bg-card">
        <div class="flex flex-col gap-3 p-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="w-28 shrink-0 text-xs font-semibold text-muted-foreground">Default font</span>
            <span class="flex items-center gap-2">
              <FontPicker
                value={defaultFont}
                {fonts}
                width="w-56"
                previewClass="text-lg"
                inheritLabel={BUILTIN_FONT}
                inheritFont={BUILTIN_FONT}
                onchange={changeDefaultFont}
              />
              {#if savingFont}<span class="text-xs opacity-40">saving…</span>{/if}
            </span>
          </div>
          <!-- Text styles: a look built once here and applied to text and
				     subtitles, rather than rebuilt on every overlay. -->
          <div class="flex flex-wrap items-start gap-2">
            <span class="w-28 shrink-0 pt-1 text-xs font-semibold text-muted-foreground">Text styles</span>
            <div class="flex min-w-0 flex-1 flex-col gap-2">
              {#if textPresets.length}
                <div class="flex flex-col gap-1">
                  {#each textPresets as preset (preset.id)}
                    <div class="flex items-center gap-2 rounded-lg border border-border bg-muted px-2 py-1.5">
                      <span class="min-w-0 flex-1 truncate text-sm" style={presetStyle(preset)}>{preset.name}</span>
                      <span class="shrink-0 font-mono text-[0.625rem] text-muted-foreground/80">
                        {preset.size}px{preset.bold ? ' bold' : ''}{preset.italic ? ' italic' : ''}{preset.underline
                          ? ' underline'
                          : ''}{preset.shadow.enabled ? ' shadow' : ''}{preset.background?.enabled
                          ? ` box ${Math.round(preset.background.opacity * 100)}%`
                          : ''}
                      </span>
                      {#if preset.builtin}
                        <span class="shrink-0 text-[0.625rem] text-muted-foreground/80">built in</span>
                      {:else}
                        <Button variant="ghost" size="xs" onclick={() => editPreset(preset)}>Edit</Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          class="text-destructive"
                          onclick={() => removePreset(preset)}
                          aria-label="Delete {preset.name}"
                        >
                          <Trash2 size={12} />
                        </Button>
                      {/if}
                    </div>
                  {/each}
                </div>
              {:else if !textPresetsLoaded}
                <div class="flex justify-center py-3">
                  <Spinner class="size-4 text-muted-foreground" aria-label="Loading styles" />
                </div>
              {:else if !presetDraft}
                <EmptyState
                  compact
                  icon={Type}
                  title="No saved styles yet"
                  description="A style keeps a font, size, colour and shadow to reuse on any text."
                />
              {/if}

              {#if presetDraft}
                <div class="flex flex-col gap-2 rounded-lg border border-primary/40 bg-muted p-2.5">
                  <div class="flex flex-wrap items-center gap-2">
                    <Input class="w-44" bind:value={presetDraft.name} type="text" placeholder="Style name" />
                    <FontPicker
                      value={presetDraft.font}
                      {fonts}
                      width="w-52"
                      inheritLabel="Project default"
                      inheritFont={defaultFont ?? BUILTIN_FONT}
                      onchange={(f) => {
                        if (presetDraft) presetDraft.font = f
                      }}
                    />
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <label class="flex items-center gap-1 text-xs text-muted-foreground">
                      Size
                      <Input class="w-20" bind:value={presetDraft.size} type="number" min="8" max="200" />
                    </label>
                    <label class="flex items-center gap-1 text-xs text-muted-foreground">
                      Colour
                      <ColorInput
                        class="h-8 w-10"
                        value={`#${presetDraft.color}`}
                        oninput={(e) => {
                          if (presetDraft)
                            presetDraft.color = (e.currentTarget as HTMLInputElement).value.replace('#', '')
                        }}
                      />
                    </label>
                    <ButtonGroup>
                      <Button
                        variant={presetDraft.bold ? 'default' : 'ghost'}
                        size="xs"
                        onclick={() => {
                          if (presetDraft) presetDraft.bold = !presetDraft.bold
                        }}
                      >
                        <Bold size={12} />
                      </Button>
                      <Button
                        variant={presetDraft.italic ? 'default' : 'ghost'}
                        size="xs"
                        onclick={() => {
                          if (presetDraft) presetDraft.italic = !presetDraft.italic
                        }}
                      >
                        <Italic size={12} />
                      </Button>
                      <Button
                        variant={presetDraft.underline ? 'default' : 'ghost'}
                        size="xs"
                        onclick={() => {
                          if (presetDraft) presetDraft.underline = !presetDraft.underline
                        }}
                      >
                        <Underline size={12} />
                      </Button>
                    </ButtonGroup>
                  </div>
                  <div class="flex flex-wrap items-center gap-2">
                    <label class="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Checkbox
                        checked={presetDraft.shadow.enabled}
                        onCheckedChange={(v) => {
                          if (presetDraft) presetDraft.shadow.enabled = v
                        }}
                      />
                      Shadow
                    </label>
                    {#if presetDraft.shadow.enabled}
                      <label class="flex items-center gap-1 text-xs text-muted-foreground">
                        X <Input class="w-16" bind:value={presetDraft.shadow.dx} type="number" min="-24" max="24" />
                      </label>
                      <label class="flex items-center gap-1 text-xs text-muted-foreground">
                        Y <Input class="w-16" bind:value={presetDraft.shadow.dy} type="number" min="-24" max="24" />
                      </label>
                      <label class="flex items-center gap-1 text-xs text-muted-foreground">
                        Opacity
                        <Range class="w-24" bind:value={presetDraft.shadow.opacity} min="0" max="1" step="0.05" />
                      </label>
                      <label class="flex items-center gap-1 text-xs text-muted-foreground">
                        Colour
                        <ColorInput
                          class="h-8 w-10"
                          value={`#${presetDraft.shadow.color}`}
                          oninput={(e) => {
                            if (presetDraft)
                              presetDraft.shadow.color = (e.currentTarget as HTMLInputElement).value.replace('#', '')
                          }}
                        />
                      </label>
                    {/if}
                  </div>
                  <!-- The box behind the text: part of the look, like the shadow -->
                  <div class="flex flex-wrap items-center gap-2">
                    <label class="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Checkbox
                        checked={presetDraft.background.enabled}
                        onCheckedChange={(v) => {
                          if (presetDraft) presetDraft.background.enabled = v
                        }}
                      />
                      Box
                    </label>
                    {#if presetDraft.background.enabled}
                      <label class="flex items-center gap-1 text-xs text-muted-foreground">
                        Opacity
                        <Range class="w-24" bind:value={presetDraft.background.opacity} min="0" max="1" step="0.05" />
                        <span class="w-8 font-mono text-[0.625rem]">
                          {Math.round(presetDraft.background.opacity * 100)}%
                        </span>
                      </label>
                      <label class="flex items-center gap-1 text-xs text-muted-foreground">
                        Colour
                        <ColorInput
                          class="h-8 w-10"
                          value={`#${presetDraft.background.color}`}
                          oninput={(e) => {
                            if (presetDraft)
                              presetDraft.background.color = (e.currentTarget as HTMLInputElement).value.replace(
                                '#',
                                '',
                              )
                          }}
                        />
                      </label>
                    {/if}
                  </div>
                  <!-- The look itself, over a still-ish surface: a style is judged by
								     eye, not by reading back the numbers that made it. -->
                  <div class="grid min-h-12 place-items-center rounded-md bg-muted px-3 py-2">
                    <span class="truncate text-lg" style={presetStyle(presetDraft)}>
                      {presetDraft.name || 'The quick brown fox'}
                    </span>
                  </div>
                  {#if presetError}
                    <p class="text-xs text-destructive">{presetError}</p>
                  {/if}
                  <div class="flex items-center gap-2">
                    <Button size="xs" onclick={savePreset} disabled={savingPreset}>
                      {savingPreset ? 'Saving…' : presetDraft.id ? 'Save style' : 'Add style'}
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      onclick={() => {
                        presetDraft = null
                        presetError = ''
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              {:else}
                <Button variant="secondary" size="xs" class="w-fit" onclick={newPreset}>
                  <Plus size={12} /> New style
                </Button>
              {/if}
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="w-28 shrink-0 text-xs font-semibold text-muted-foreground">Published</span>
            <div class="flex flex-wrap gap-1">
              <Button variant={published ? 'ghost' : 'default'} size="xs" onclick={() => changePublished(false)}>
                <X size={12} /> No
              </Button>
              <Button variant={published ? 'default' : 'ghost'} size="xs" onclick={() => changePublished(true)}>
                <Check size={12} /> Yes
              </Button>
            </div>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="w-28 shrink-0 text-xs font-semibold text-muted-foreground">Aspect ratio</span>
            <div class="flex flex-wrap gap-1">
              {#each Object.keys(RATIOS) as ratio (ratio)}
                <Button
                  variant={aspectParts.frame === ratio ? 'default' : 'ghost'}
                  size="xs"
                  aria-pressed={aspectParts.frame === ratio}
                  onclick={() => changeAspect(joinAspect(ratio, aspectParts.container))}
                >
                  {ratio}
                </Button>
              {/each}
            </div>
          </div>
          {#if containersFor(aspectParts.frame).length}
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="w-28 shrink-0 text-xs font-semibold text-muted-foreground"
                title="The box the video sits in, always full width"
              >
                Content container
              </span>
              <div class="flex flex-wrap gap-1" role="group" aria-label="Content container">
                <Button
                  variant={!aspectParts.container ? 'default' : 'ghost'}
                  size="xs"
                  aria-pressed={!aspectParts.container}
                  onclick={() => changeAspect(aspectParts.frame)}
                >
                  Same
                </Button>
                {#each containersFor(aspectParts.frame) as ratio (ratio)}
                  <Button
                    variant={aspectParts.container === ratio ? 'default' : 'ghost'}
                    size="xs"
                    aria-pressed={aspectParts.container === ratio}
                    onclick={() => changeAspect(joinAspect(aspectParts.frame, ratio))}
                  >
                    {ratio}
                  </Button>
                {/each}
              </div>
            </div>
          {/if}
        </div>
      </div>
    {/if}

    <!-- Step 1: Upload Videos -->
    <div class={cardClass('upload')}>
      <div class="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <span class="grid size-6 shrink-0 place-items-center rounded-full bg-muted font-mono text-xs font-bold">
          {#if stepDone('upload')}<Check size={14} strokeWidth={3} />{:else}1{/if}
        </span>
        <span class="text-sm font-semibold">Upload Videos</span>
        <span class="flex-1"></span>
        {#if project.busy && stepActive('subtitles')}
          <Spinner />
        {/if}
        {#if stepDone('upload')}<span class="text-xs text-muted-foreground">done</span>{/if}
        {#if onDevice}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger
              class={buttonVariants({ variant: 'ghost', size: 'icon-xs' })}
              aria-label="Sources menu"
            >
              <EllipsisVertical size={14} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" class="w-52">
              <DropdownMenu.Item
                disabled={uploading || !stepEnabled('upload')}
                onSelect={() => (pickingGallery = true)}
              >
                <Smartphone /> Add from gallery
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        {/if}
      </div>
      <div class="p-3">
        {#if stepEnabled('subtitles') && project.videos?.length}
          <div class="mb-2 flex flex-wrap items-center gap-2">
            <label for="sub-lang" class="text-xs font-semibold text-muted-foreground">Subtitle language</label>
            <NativeSelect class="w-full sm:w-auto" id="sub-lang" bind:value={subtitleLanguage}>
              <option value="">Auto-detect</option>
              <option value="en">English</option>
              <option value="hi">Hindi</option>
              <option value="kn">Kannada</option>
              <option value="ta">Tamil</option>
              <option value="te">Telugu</option>
              <option value="mr">Marathi</option>
              <option value="bn">Bengali</option>
              <option value="gu">Gujarati</option>
              <option value="pa">Punjabi</option>
              <option value="zh">Chinese</option>
              <option value="ja">Japanese</option>
              <option value="ko">Korean</option>
              <option value="fr">French</option>
              <option value="de">German</option>
              <option value="es">Spanish</option>
            </NativeSelect>
          </div>
        {/if}
        {#if project.videos?.length || project.removedVideos?.length || selectedFiles.length}
          <div class="flex flex-col gap-1.5">
            {#each project.videos ?? [] as v, i (v.name)}
              <div
                data-source-row={i}
                class="flex flex-wrap items-center gap-2 rounded-lg border px-2 py-1.5 select-none {dropIndex === i
                  ? 'border-primary ring-1 ring-primary'
                  : 'border-border bg-card'} {dragIndex === i ? 'scale-[1.02] opacity-80 shadow-lg' : ''}"
                draggable="true"
                onpointerdown={(e) => startHold(e, i)}
                oncontextmenu={(e) => lastPointer !== 'mouse' && e.preventDefault()}
                ondragstart={(e) => {
                  // A touch hold is handled above; keep the browser's own drag out of it.
                  if (lastPointer !== 'mouse') return e.preventDefault()
                  dragIndex = i
                }}
                ondragover={(e) => {
                  e.preventDefault()
                  dropIndex = i
                }}
                ondragleave={() => {
                  if (dropIndex === i) dropIndex = null
                }}
                ondrop={(e) => {
                  e.preventDefault()
                  handleDrop(i)
                }}
                ondragend={() => {
                  dragIndex = null
                  dropIndex = null
                }}
              >
                <span
                  class="cursor-grab select-none text-muted-foreground/80"
                  title="Drag to reorder (on a phone, press and hold the row)"
                >
                  <GripVertical size={14} />
                </span>
                <video
                  src={api.publicFileUrl(name, v.name) + '#t=0.1'}
                  class="h-9 w-16 shrink-0 rounded-sm bg-black object-cover"
                  muted
                  preload="metadata"
                  crossorigin="anonymous"
                ></video>
                {#if renamingVideo === v.name}
                  <Input
                    class="h-6 min-w-[60%] flex-1 px-2 font-mono text-xs sm:min-w-0 md:text-xs"
                    type="text"
                    data-testid="rename-input"
                    bind:value={renameValue}
                    onkeydown={(e) => {
                      if (e.key === 'Enter') commitRename(v.name)
                      if (e.key === 'Escape') cancelRename()
                    }}
                    onblur={() => commitRename(v.name)}
                    {@attach focus}
                  />
                {:else}
                  <span
                    class="min-w-[60%] flex-1 truncate font-mono text-xs sm:min-w-0"
                    data-testid="source-name"
                    title={v.name}
                  >
                    {v.name}
                  </span>
                {/if}
                <span class="flex items-center gap-0.5 text-xs text-muted-foreground">
                  {#if v.hasSrt}<Check size={12} /> subtitles{:else}no subtitles{/if}
                </span>
                {#if v.hasSrt}
                  <Button variant="ghost" size="xs" href="/project/{name}/subtitles/{v.name}">
                    <Pencil size={12} /> Edit subtitles
                  </Button>
                {/if}
                <Button
                  variant={v.hasSrt ? 'ghost' : 'default'}
                  size="xs"
                  onclick={() => runSubtitles(v.name)}
                  disabled={project.busy || !stepEnabled('subtitles')}
                  title={v.hasSrt ? 'Regenerate subtitles' : 'Generate subtitles'}
                >
                  {#if v.hasSrt}<RefreshCw size={12} /> Regenerate{:else}Generate subtitles{/if}
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  href={api.publicFileUrl(name, v.name)}
                  download={v.name}
                  onclick={(e) => api.saveDownload(e, api.publicFileUrl(name, v.name), v.name)}
                >
                  <Download size={12} /> Download
                </Button>
                <Button
                  variant={v.crop ? 'default' : 'ghost'}
                  size="xs"
                  onclick={() => (croppingVideo = v)}
                  title={v.crop ? 'Cropped: change or reset the crop' : 'Crop this video for preview and render'}
                >
                  <Crop size={12} /> {v.crop ? 'Cropped' : 'Crop'}
                </Button>
                <Button variant="ghost" size="xs" onclick={() => startRename(v.name)}>
                  <Pencil size={12} /> Rename
                </Button>
                <Button variant="ghost" size="xs" class="text-destructive" onclick={() => removeVideo(v.name)}>
                  <Trash2 size={12} /> Remove
                </Button>
              </div>
            {/each}
            {#if project.removedVideos?.length}
              <div class="mt-1 text-xs font-bold tracking-wider text-muted-foreground uppercase">Removed</div>
              {#each project.removedVideos as rv (rv)}
                <div class="flex items-center gap-2 rounded-lg border border-border px-2 py-1.5 opacity-50">
                  <span class="min-w-0 flex-1 truncate font-mono text-xs line-through">{rv}</span>
                  <Button
                    variant="ghost"
                    size="xs"
                    class="text-success"
                    onclick={() => restoreVideo(rv)}
                    title="Restore"
                  >
                    <ArchiveRestore size={12} /> Restore
                  </Button>
                </div>
              {/each}
            {/if}
            {#each selectedFiles as sf, i (i)}
              <div
                class="flex flex-wrap items-center gap-2 rounded-lg border border-l-2 border-border border-l-primary bg-card px-2 py-1.5"
              >
                <video
                  src={sf.thumbUrl + '#t=0.1'}
                  class="h-9 w-16 shrink-0 rounded-sm bg-black object-cover"
                  muted
                  preload="metadata"
                  crossorigin="anonymous"
                ></video>
                <span class="min-w-0 flex-1 truncate font-mono text-xs">{sf.file.name}</span>
                {#if sf.status === 'uploading'}
                  <Progress class="w-24" value={sf.pct} max={100} />
                  <span class="w-9 text-right font-mono text-[0.625rem] text-primary">{sf.pct}%</span>
                {:else if sf.status === 'done'}
                  <span class="text-xs text-muted-foreground">done</span>
                {:else if sf.status === 'failed'}
                  <span class="text-xs text-destructive">failed</span>
                {:else}
                  <span class="text-xs text-muted-foreground">new</span>
                {/if}
              </div>
            {/each}
          </div>
        {/if}

        <Input
          class="h-9 mt-3 w-full"
          type="file"
          accept="video/*"
          multiple
          onchange={onFilesSelected}
          disabled={!stepEnabled('upload') || uploading}
        />

        {#if hasDuplicates}
          <p class="mt-2 text-xs text-warning">Already exists: {duplicateNames.join(', ')}</p>
        {/if}

        <Button
          variant={stepActive('upload') ? 'default' : 'ghost'}
          size="lg"
          class="mt-3 w-full"
          onclick={doUpload}
          disabled={!selectedFiles.length || uploading || !stepEnabled('upload')}
        >
          {#if uploading}<Spinner /> Uploading{:else}<Upload size={16} /> Upload{/if}
        </Button>
        {#if uploadMsg}
          <p class="mt-1 truncate text-xs text-success">{uploadMsg}</p>
        {/if}

        <!-- What a render with no edit plays under the sources above. -->
        <div class="mt-3 flex flex-col gap-1.5 border-t border-border pt-3">
          <div class="flex items-center gap-2">
            <Music size={14} class="shrink-0 text-muted-foreground" />
            <span class="text-xs font-semibold">Background music</span>
            <span class="flex-1"></span>
            <NativeSelect
              class="w-auto max-w-[60%]"
              value={project.backgroundMusic ?? ''}
              onchange={(e) => changeMusic(e.currentTarget.value || null)}
              disabled={!project.musicFiles?.length}
              aria-label="Background music"
            >
              <option value="">None</option>
              {#each project.musicFiles ?? [] as f (f)}
                <option value={f}>{f.replace(/^public\//, '')}</option>
              {/each}
            </NativeSelect>
          </div>
          {#if project.backgroundMusic}
            <audio
              src={api.publicFileUrl(name, project.backgroundMusic.replace(/^public\//, ''))}
              controls
              preload="none"
              class="h-8 w-full"
            ></audio>
          {/if}
          <p class="text-xs text-muted-foreground">
            Plays under the sources when the project has no edit. An edit brings its own music.
          </p>
        </div>
      </div>
    </div>

    <!-- Step 2: Preview -->
    <div class={cardClass('preview')}>
      <div class="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <span class="grid size-6 shrink-0 place-items-center rounded-full bg-muted font-mono text-xs font-bold">2</span>
        <span class="text-sm font-semibold">Preview</span>
      </div>
      <div class="p-3">
        {#if stepEnabled('preview')}
          <Button size="lg" class="w-full" href="/project/{name}/editor"><Play size={14} /> Open Video Editor</Button>
        {:else}
          <p class="text-xs text-muted-foreground">Upload a video first.</p>
        {/if}
      </div>
    </div>

    <!-- Step 3: Render -->
    <div class={cardClass('render')}>
      <div class="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <span class="grid size-6 shrink-0 place-items-center rounded-full bg-muted font-mono text-xs font-bold">
          {#if stepDone('render')}<Check size={14} strokeWidth={3} />{:else}3{/if}
        </span>
        <span class="text-sm font-semibold">Render Video</span>
        <span class="flex-1"></span>
        {#if rendering}
          <Spinner />
        {/if}
      </div>
      <div class="p-3">
        {#if stepEnabled('render')}
          <div class="flex gap-2">
            <Button
              variant={stepActive('render') ? 'default' : 'ghost'}
              size="lg"
              class="flex-1"
              onclick={runRender}
              disabled={project.busy}
              title={project.busy && !rendering ? `Waiting for ${busyLabel} to finish` : undefined}
            >
              {#if rendering}<Spinner class="size-3.5" /> Rendering…{:else}<Clapperboard size={16} /> Render{/if}
            </Button>
            {#if rendering}
              <Button variant="destructive" size="lg" onclick={stopStage}><Square size={16} /> Stop</Button>
            {/if}
          </div>
        {/if}

        {#if renderProgress}
          <div class="mt-2 min-w-0 text-xs text-muted-foreground" role="status">
            <p>{[renderProgress.stage, renderProgress.clock, renderProgress.size].filter(Boolean).join(' · ')}</p>
            {#if renderProgress.source}
              <p class="truncate font-mono text-[0.6875rem]" title={renderProgress.source}>{renderProgress.source}</p>
            {/if}
          </div>
        {/if}

        {#if project.renders?.length}
          <ul class="mt-3 flex flex-col divide-y divide-border rounded-lg border border-border">
            {#each project.renders as r (r.id)}
              {@const done = r.hasOutput && r.status === 'completed'}
              <li class="px-2.5 py-2">
                <!-- Identity and status on the left, the render's own controls on the right -->
                <div class="flex items-center gap-2">
                  <span
                    class="size-2 shrink-0 rounded-full {r.status === 'running'
                      ? 'animate-pulse bg-warning'
                      : r.status === 'completed'
                        ? 'bg-success'
                        : 'bg-destructive'}"
                    aria-hidden="true"
                  ></span>
                  <span class="min-w-0 truncate font-mono text-xs">{formatDate(r.timestamp)}</span>
                  {#if r.quality === 'max'}<span class="text-xs text-muted-foreground">max</span>{/if}
                  <span class="text-xs {r.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}">
                    {r.status === 'running' ? 'rendering…' : r.status === 'completed' ? 'done' : 'failed'}
                  </span>
                  <span class="flex-1"></span>
                  <Button
                    variant={openLogId === r.id ? 'secondary' : 'ghost'}
                    size="xs"
                    class={r.status === 'failed' ? 'text-destructive' : ''}
                    aria-expanded={openLogId === r.id}
                    title="Show this render's log"
                    onclick={() => toggleLog(r.id)}
                  >
                    <ScrollText size={12} /> Log
                  </Button>
                  {#if r.status !== 'running'}
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      class="text-destructive"
                      title="Delete render"
                      aria-label="Delete render"
                      onclick={() => askDelete('render', r.id, formatDate(r.timestamp))}
                    >
                      <Trash2 size={13} />
                    </Button>
                  {/if}
                </div>

                {#if done}
                  <div class="mt-2 flex flex-wrap items-center gap-1.5">
                    <Button size="xs" onclick={() => (previewUrl = api.renderOutputUrl(name, r.id))}>
                      <Eye size={12} /> Preview
                    </Button>
                    <Button
                      size="xs"
                      href={api.renderOutputUrl(name, r.id)}
                      download
                      onclick={(e) => api.saveDownload(e, api.renderOutputUrl(name, r.id), `${name}-${r.id}.mp4`)}
                    >
                      <Download size={12} /> Download
                    </Button>
                    <!-- The first frame, with the title on it: the cover image. -->
                    <Button
                      variant="ghost"
                      size="xs"
                      href={api.renderThumbnailUrl(name, r.id, true)}
                      download
                      onclick={(e) =>
                        api.saveDownload(e, api.renderThumbnailUrl(name, r.id, true), `${name}-${r.id}-thumbnail.jpg`)
                      }
                      title="The first frame, with the title, as a JPEG for the cover"
                    >
                      <ImageIcon size={12} /> Thumbnail
                    </Button>
                  </div>
                  <!-- Audio variants: a made one is a download, a missing one is the action that makes it -->
                  <div class="mt-1.5 flex flex-wrap items-center gap-1">
                    <span class="mr-1 text-[0.625rem] font-bold tracking-wider text-muted-foreground/80 uppercase">
                      Audio
                    </span>
                    {#if r.hasAudioCentered}
                      <Button
                        variant="outline"
                        size="xs"
                        href={api.renderAudioCenteredUrl(name, r.id)}
                        download
                        onclick={(e) =>
                          api.saveDownload(
                            e,
                            api.renderAudioCenteredUrl(name, r.id),
                            `${name}-${r.id}-audio-centered.mp4`,
                          )
                        }
                      >
                        Centered <Download size={12} />
                      </Button>
                    {:else}
                      <Button variant="ghost" size="xs" onclick={() => runAudioCenter(r.id)}>
                        <AudioLines size={12} /> Center
                      </Button>
                    {/if}
                    {#each
                      [
                        { ch: 'left', has: r.hasLeftCentered, label: 'Left', Icon: ArrowLeft },
                        { ch: 'right', has: r.hasRightCentered, label: 'Right', Icon: ArrowRight },
                        { ch: 'both', has: r.hasBothCentered, label: 'Both', Icon: ArrowLeftRight },
                      ] as v (v.ch)
                    }
                      {#if v.has}
                        <Button
                          variant="outline"
                          size="xs"
                          href={api.renderChannelCenteredUrl(name, r.id, v.ch as 'left' | 'right' | 'both')}
                          download
                          onclick={(e) =>
                            api.saveDownload(
                              e,
                              api.renderChannelCenteredUrl(name, r.id, v.ch as 'left' | 'right' | 'both'),
                              `${name}-${r.id}-${v.ch}-centered.mp4`,
                            )
                          }
                        >
                          {v.label} <Download size={12} />
                        </Button>
                      {:else}
                        <Button
                          variant="ghost"
                          size="xs"
                          onclick={() => runChannelCenter(r.id, v.ch as 'left' | 'right' | 'both')}
                          title="Center the {v.ch} channel"
                        >
                          <v.Icon size={12} /> {v.label}
                        </Button>
                      {/if}
                    {/each}
                    <Button variant="ghost" size="xs" onclick={() => openMixer(r.id)}>
                      <SlidersHorizontal size={12} /> Mix
                    </Button>
                    {#if r.hasMixed}
                      <Button
                        variant="outline"
                        size="xs"
                        href={api.renderMixedUrl(name, r.id)}
                        download
                        onclick={(e) =>
                          api.saveDownload(e, api.renderMixedUrl(name, r.id), `${name}-${r.id}-mixed.mp4`)
                        }
                      >
                        Mixed <Download size={12} />
                      </Button>
                    {/if}
                  </div>
                {/if}

                {#if openLogId === r.id}
                  <pre
                    class="mt-2 max-h-64 overflow-auto rounded-lg bg-muted p-2.5 font-mono text-[0.6875rem] whitespace-pre-wrap text-muted-foreground"
                  >{#if openLogLoading}Loading…{:else}{openLog || '— no log for this render —'}{/if}</pre>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    </div>

    <!-- Stage message -->
    {#if stageMsg}
      <p class="truncate text-xs text-muted-foreground">{stageMsg}</p>
    {/if}

    {#if aiEnabled()}
      <!-- GenAI -->
      <div class="rounded-lg border border-border bg-card">
        <div class="flex items-center gap-2 border-b border-border px-3 py-2.5">
          <span class="text-xs font-bold tracking-wider text-muted-foreground uppercase">GenAI</span>
          <span class="flex-1"></span>
          {#if chats.length}
            <NativeSelect
              size="sm"
              class="w-44 min-w-0 truncate pr-7"
              title={chat?.title}
              value={chat?.id ?? ''}
              onchange={(e) => {
                const id = (e.currentTarget as HTMLSelectElement).value
                if (id) openChat(id)
              }}
              aria-label="Conversation"
            >
              {#if !chat}<option value="">New chat</option>{/if}
              {#each chats as c (c.id)}
                <option value={c.id}>{c.title}</option>
              {/each}
            </NativeSelect>
            {#if chat}
              <Button variant="ghost" size="xs" onclick={newChat} title="Start a new conversation">
                <Plus size={12} /> New
              </Button>
            {/if}
          {/if}
          <span
            class="text-xs text-muted-foreground"
            title="The local model runs through Ollama — nothing leaves this machine"
          >
            Local model
          </span>
        </div>
        <div class="p-3">
          {#if chat}
            <!-- The conversation. Kept on the server, so this is what came back,
				     not what this page happened to see. -->
            <div class="mb-3 flex max-h-80 flex-col gap-2 overflow-y-auto">
              {#each chat.messages as m, i (i)}
                <div class="flex {m.role === 'user' ? 'justify-end' : 'justify-start'}">
                  <p
                    class="max-w-[85%] rounded-lg px-2.5 py-1.5 text-xs whitespace-pre-line {m.role === 'user'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted'}"
                  >
                    {m.text}
                  </p>
                </div>
              {/each}
              {#if genaiBusy}
                <div class="flex items-center gap-2 text-[0.71875rem] text-muted-foreground">
                  <Spinner />
                  {genaiJob?.progress ?? 'Working…'}
                </div>
              {/if}
            </div>
            {#if genaiEditFile}
              <Button size="xs" class="mb-2" href="/project/{name}/editor?edit_id={encodeURIComponent(genaiEditFile)}">
                <Pencil size={12} /> Open the new edit
              </Button>
            {/if}
          {/if}
          <Textarea
            class="w-full"
            rows={2}
            placeholder={
              chat
                ? 'Ask a question, ask for a change, or ask for a new edit'
                : 'e.g. a tight 30 second cafe-run edit, open with a title card'
            }
            bind:value={genaiAsk}
            disabled={chatSending}
          />
          {#if !chat}
            <div class="mt-2 flex flex-wrap gap-1.5">
              <Button
                variant="outline"
                size="xs"
                onclick={() =>
                  (genaiAsk =
                    'Polished 16:9 YouTube edit: add a title card, burn subtitles, sync the screencast with the camera, remove silences and duplicate speeches')
                }
                disabled={chatSending}
              >
                <Sparkles size={12} /> YouTube polish
              </Button>
              <Button
                variant="outline"
                size="xs"
                onclick={() =>
                  (genaiAsk = 'Remove silences and repeated takes, keep the strongest version of each sentence')
                }
                disabled={chatSending}
              >
                <Sparkles size={12} /> Clean dialogue
              </Button>
              <Button
                variant="outline"
                size="xs"
                onclick={() =>
                  (genaiAsk =
                    'Sync the screencast with the camera and use the screencast as picture-in-picture during the demo parts')
                }
                disabled={chatSending}
              >
                <Sparkles size={12} /> Sync screen + camera
              </Button>
            </div>
          {/if}
          <div class="mt-2 flex items-center gap-2">
            {#if aiOnline}
              <Button size="lg" onclick={sendChat} disabled={chatSending || !genaiAsk.trim()}>
                {#if chatSending}<Spinner />{/if}
                {genaiCanContinue ? 'Continue' : chat ? 'Send' : 'Start chat'}
              </Button>
            {/if}
            {#if genaiBusy}
              <Button variant="ghost" size="lg" onclick={stopGenai}><Square size={14} /> Stop</Button>
            {/if}
          </div>
          {#if chatError}<p class="mt-2 text-xs text-destructive">{chatError}</p>{/if}
          {#if genaiBusy}
            <p class="mt-1 text-[0.71875rem] text-muted-foreground">
              This keeps running on the server, so you can close this page and come back. Typing while it works is fine;
              only another run has to wait.
            </p>
          {:else if genaiCanContinue}
            <p class="mt-1 text-[0.71875rem] text-muted-foreground">
              Continue re-runs the same ask and skips whatever the last run already finished.
            </p>
          {/if}
          <p class="mt-2 text-[0.71875rem] text-muted-foreground">
            Asks are read for what they want: a question is answered, a change is applied to the edit open in the
            editor, and anything else is saved as a new edit. Cuts this project's clips; ask for footage from your
            library to pull clips out of the pool.
          </p>
        </div>
      </div>
    {/if}

    <!-- Edits -->
    <div class="rounded-lg border border-border bg-card">
      <div class="flex items-center gap-2 border-b border-border px-3 py-2.5">
        <span class="text-xs font-bold tracking-wider text-muted-foreground uppercase">Edits</span>
        <span class="flex-1"></span>
        <Button variant="ghost" size="xs" disabled={startingEdit} onclick={() => startNewEdit()}>
          <Plus size={12} /> New Edit
        </Button>
      </div>
      <div class="p-3">
        {#if newEditError && !askUnsavedDraft}
          <p role="alert" class="mb-2 text-xs text-destructive">{newEditError}</p>
        {/if}
        {#if aveEdits.length > 0}
          <div class="flex flex-col gap-1.5">
            {#each aveEdits as edit (edit.filename)}
              {#if renamingEdit === edit.filename}
                <form
                  class="rounded-lg border border-border bg-card px-2 py-1.5"
                  onsubmit={(e) => commitEditRename(e, edit)}
                >
                  <div class="flex flex-wrap items-center gap-2">
                    <Input
                      class="h-6 min-w-40 flex-1 px-2 text-xs md:text-xs"
                      type="text"
                      aria-label="Edit name"
                      enterkeyhint="done"
                      bind:value={editNameValue}
                      disabled={savingEditName}
                      onkeydown={(e) => {
                        if (e.key === 'Escape') renamingEdit = null
                      }}
                      {@attach focus}
                    />
                    <Button size="xs" type="submit" disabled={savingEditName}>
                      {#if savingEditName}<Spinner class="size-3.5" />{:else}<Save size={12} />{/if}
                      Save
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      type="button"
                      disabled={savingEditName}
                      onclick={() => (renamingEdit = null)}
                    >
                      <X size={12} /> Cancel
                    </Button>
                  </div>
                  {#if editNameError}<p class="mt-1 text-xs text-destructive">{editNameError}</p>{/if}
                </form>
              {:else}
                <!-- On a phone the buttons take their own line under the name and date. -->
                <div
                  class="flex flex-col gap-1.5 rounded-lg border border-border bg-card px-2 py-1.5 sm:flex-row sm:items-center sm:gap-2"
                >
                  <div class="min-w-0 sm:flex-1">
                    {#if edit.name}
                      <div class="flex flex-wrap items-baseline gap-x-2">
                        <span class="min-w-0 text-[0.78125rem] font-semibold break-words">{edit.name}</span>
                        <span class="font-mono text-[0.625rem] whitespace-nowrap text-muted-foreground/80">
                          {new Date(edit.epoch).toLocaleString()}
                        </span>
                      </div>
                    {:else}
                      <span class="block truncate font-mono text-xs">{new Date(edit.epoch).toLocaleString()}</span>
                    {/if}
                    {#if edit.prompt}
                      <p class="mt-0.5 truncate text-[0.6875rem] text-muted-foreground" title={edit.prompt}>
                        “{edit.prompt}”
                      </p>
                    {/if}
                  </div>
                  <div class="flex shrink-0 items-center justify-end gap-2">
                    <Button size="xs" onclick={() => loadEdit(edit.filename)}><FolderOpen size={12} /> Load</Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      title="Render this edit"
                      disabled={renderingEdit !== null || project?.renders?.some((r) => r.status === 'running')}
                      onclick={() => renderSavedEdit(edit)}
                    >
                      {#if renderingEdit === edit.filename}
                        <Spinner class="size-3.5" />
                      {:else}
                        <Clapperboard size={12} />
                      {/if}
                      Render
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      title="Duplicate edit"
                      aria-label="Duplicate edit"
                      disabled={duplicatingEdit !== null}
                      onclick={() => duplicateEdit(edit)}
                    >
                      {#if duplicatingEdit === edit.filename}<Spinner class="size-3.5" />{:else}<Copy size={12} />{/if}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      title="Rename edit"
                      aria-label="Rename edit"
                      onclick={() => startEditRename(edit)}
                    >
                      <Pencil size={12} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      class="text-destructive"
                      title="Delete edit"
                      aria-label="Delete edit"
                      onclick={() => askDelete('edit', edit.filename, editLabel(edit))}
                    >
                      <Trash2 class="size-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              {/if}
            {/each}
          </div>
        {:else if !aveEditsLoaded}
          <div class="flex justify-center py-4">
            <Spinner class="size-4 text-muted-foreground" aria-label="Loading edits" />
          </div>
        {:else}
          <EmptyState
            compact
            icon={Scissors}
            title="No saved edits yet"
            description={
              project.videos?.length
                ? 'Open the editor, cut your videos together and save.'
                : 'Upload a video first, then cut it in the editor.'
            }
          >
            {#if project.videos?.length}
              <Button variant="outline" size="sm" disabled={startingEdit} onclick={() => startNewEdit()}>
                <Plus size={14} /> New edit
              </Button>
            {/if}
          </EmptyState>
        {/if}
      </div>
    </div>
  </div>

  {#if croppingVideo}
    {#if pickingGallery}
      <GalleryPicker confirmLabel="Add" onpick={addFromGallery} onclose={() => (pickingGallery = false)} />
    {/if}
    <SourceCropModal
      project={name}
      file={croppingVideo.name}
      crop={croppingVideo.crop}
      onclose={() => (croppingVideo = null)}
      onsaved={async () => {
        croppingVideo = null
        await loadStatus()
      }}
    />
  {/if}

  <!-- Delete confirmation, for an edit or a render -->
  {#if pendingDelete}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          !deleting && (pendingDelete = null)
        }
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block max-h-[90dvh] overflow-y-auto sm:max-w-sm">
        <Dialog.Title class="text-base font-semibold">Delete {pendingDelete.kind}?</Dialog.Title>
        <p class="mt-2 text-sm text-muted-foreground">
          <span class="font-mono text-xs">{pendingDelete.label}</span> will be removed{pendingDelete.kind === 'render'
            ? ', with its video, centered and mixed versions, and log'
            : ''}. This cannot be undone.
        </p>
        {#if deleteError}<p class="mt-2 text-sm text-destructive">{deleteError}</p>{/if}
        <div class="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onclick={() => (pendingDelete = null)} disabled={deleting}>
            <X size={14} /> Cancel
          </Button>
          <Button variant="destructive" onclick={confirmDelete} disabled={deleting}>
            {#if deleting}<Spinner class="size-3.5" />{:else}<Trash2 size={14} />{/if}
            Delete
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <!-- New Edit over a draft that was never saved -->
  {#if askUnsavedDraft}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !startingEdit) askUnsavedDraft = false
      }}
    >
      <Dialog.Content drawer showCloseButton={false} class="block sm:max-w-md">
        <Dialog.Title class="text-base font-semibold">Save your draft first?</Dialog.Title>
        <p class="mt-2 text-sm text-muted-foreground">
          The editor has changes that are in no saved edit. A new edit replaces them.
        </p>
        {#if newEditError}<p role="alert" class="mt-2 text-sm text-destructive">{newEditError}</p>{/if}
        <div class="mt-4 flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onclick={() => (askUnsavedDraft = false)} disabled={startingEdit}>Cancel</Button>
          <Button
            variant="ghost"
            class="text-destructive"
            onclick={() => startNewEdit({ discard: true })}
            disabled={startingEdit}
          >
            Discard draft
          </Button>
          <Button onclick={() => startNewEdit({ save: true })} disabled={startingEdit}>
            {#if startingEdit}<Spinner class="size-3.5" />{:else}<Save size={14} />{/if} Save and start new
          </Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <!-- Render preview modal -->
  {#if previewUrl}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          previewUrl = null
        }
      }}
    >
      <Dialog.Content
        drawer
        showCloseButton={false}
        class="block max-h-[90dvh] overflow-y-auto sm:max-w-2xl p-0"
        aria-label="Render preview"
      >
        <video src={previewUrl} controls autoplay class="max-h-[80dvh] w-full"></video>
        <div class="flex items-center justify-between border-t border-border px-3 py-2">
          <Button
            size="xs"
            href={previewUrl}
            download
            onclick={(e) =>
              previewUrl && api.saveDownload(e, previewUrl, `${name}-${previewUrl.split('/').at(-2)}.mp4`)
            }
          >
            <Download size={12} /> Download
          </Button>
          <Button variant="ghost" size="xs" onclick={() => (previewUrl = null)}><X size={12} /> Close</Button>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}

  <!-- Post-render channel mix. The sliders retune a browser-side preview; Apply is
     the only thing that runs ffmpeg, and it writes one file per render. -->
  {#if mixId}
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) {
          closeMixer()
        }
      }}
    >
      <Dialog.Content
        drawer
        showCloseButton={false}
        class="block max-h-[90dvh] overflow-y-auto sm:max-w-2xl p-0"
        aria-label="Mix audio"
      >
        <!-- svelte-ignore a11y_media_has_caption -->
        <video
          bind:this={mixVideoEl}
          src={api.renderOutputUrl(name, mixId)}
          controls
          playsinline
          crossorigin="anonymous"
          onloadedmetadata={() => mixVideoEl && initMixGraph(mixVideoEl)}
          onplay={() => mixCtx?.resume()}
          class="max-h-[55dvh] w-full"
        ></video>
        <div class="border-t border-border p-3">
          <div class="flex flex-wrap items-center gap-2">
            <span class="w-28 shrink-0 text-xs font-semibold text-muted-foreground">Left</span>
            <span class="flex max-w-80 flex-1 items-center gap-2">
              <Range
                class="flex-1"
                min="0"
                max="2"
                step="0.05"
                bind:value={mixLeft}
                title="Gain on the left source channel"
              />
              <span class="w-10 text-right font-mono text-[0.6875rem] text-muted-foreground">
                {Math.round(mixLeft * 100)}%
              </span>
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="w-28 shrink-0 text-xs font-semibold text-muted-foreground">Right</span>
            <span class="flex max-w-80 flex-1 items-center gap-2">
              <Range
                class="flex-1"
                min="0"
                max="2"
                step="0.05"
                bind:value={mixRight}
                title="Gain on the right source channel"
              />
              <span class="w-10 text-right font-mono text-[0.6875rem] text-muted-foreground">
                {Math.round(mixRight * 100)}%
              </span>
            </span>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="w-28 shrink-0 text-xs font-semibold text-muted-foreground">Presets</span>
            <span class="flex items-center gap-2">
              <Button variant="ghost" size="xs" onclick={() => setMixPreset('left')}>
                <ArrowLeft size={12} /> Left
              </Button>
              <Button variant="ghost" size="xs" onclick={() => setMixPreset('right')}>
                <ArrowRight size={12} /> Right
              </Button>
              <Button variant="ghost" size="xs" onclick={() => setMixPreset('both')}>
                <ArrowLeftRight size={12} /> Both
              </Button>
            </span>
          </div>
          <p class="mt-2 text-xs text-muted-foreground">
            Press play, then drag the sliders — the preview mixes in the browser, no render. Apply writes one file per
            render, overwriting the previous mix.
          </p>
          <div class="mt-2 flex items-center justify-end gap-2">
            <Button size="xs" onclick={applyMix} disabled={mixApplying}>
              <Check size={12} /> {mixApplying ? 'Applying…' : 'Apply mix'}
            </Button>
            <Button variant="ghost" size="xs" onclick={closeMixer}><X size={12} /> Close</Button>
          </div>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  {/if}
{/if}
