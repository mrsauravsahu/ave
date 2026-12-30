<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import { Badge } from '$lib/components/ui/badge'
  import { Spinner } from '$lib/components/ui/spinner'
  import { Range } from '$lib/components/ui/range'
  import { Input } from '$lib/components/ui/input'
  import * as Dialog from '$lib/components/ui/dialog'
  import Clapperboard from '@lucide/svelte/icons/clapperboard'
  import AudioLines from '@lucide/svelte/icons/audio-lines'
  import Captions from '@lucide/svelte/icons/captions'
  import Check from '@lucide/svelte/icons/check'
  import Crop from '@lucide/svelte/icons/crop'
  import Download from '@lucide/svelte/icons/download'
  import FileText from '@lucide/svelte/icons/file-text'
  import Import from '@lucide/svelte/icons/import'
  import FolderPlus from '@lucide/svelte/icons/folder-plus'
  import Music from '@lucide/svelte/icons/music'
  import Pencil from '@lucide/svelte/icons/pencil'
  import Play from '@lucide/svelte/icons/play'
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw'
  import RotateCw from '@lucide/svelte/icons/rotate-cw'
  import Scissors from '@lucide/svelte/icons/scissors'
  import Share2 from '@lucide/svelte/icons/share-2'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import VolumeOff from '@lucide/svelte/icons/volume-off'
  import VolumeX from '@lucide/svelte/icons/volume-x'
  import X from '@lucide/svelte/icons/x'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import ArrowLeftRight from '@lucide/svelte/icons/arrow-left-right'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import SlidersHorizontal from '@lucide/svelte/icons/sliders-horizontal'
  import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right'
  import MomentsList from '$lib/MomentsList.svelte'
  import { aiEnabled } from '$lib/servers.svelte'
  import ProjectPickerSheet from '$lib/ProjectPickerSheet.svelte'
  import { onDestroy, tick } from 'svelte'
  import { goto } from '$app/navigation'
  import { page } from '$app/state'
  import {
    clipContentUrl,
    getRun,
    getRuns,
    startStage,
    clipDownloadUrl,
    saveDownload,
    deleteClip,
    trashClip,
    getClipEdit,
    setClipRotation,
    startClipEdit,
    getClip,
    generateClipSubtitles,
    clipSubtitlesUrl,
    clipSubtitlesVttUrl,
    type Clip,
    type ClipAction,
    type ClipEdit,
  } from '$lib/api'

  // Quick actions: one clip in, one clip out, no project anywhere. Tapping a tile
  // runs it; only actions that genuinely need a parameter reveal one inline.
  // `clip` is the uuid; what to *call* the clip comes from its source.json.
  const clip = $derived(decodeURIComponent(page.params.name ?? ''))

  interface ActionDef {
    icon: typeof Crop
    id: ClipAction
    name: string
    desc: string
    params?: 'crop' | 'trim' | 'subtitles' | 'channel' | 'mix'
  }

  const ACTIONS: ActionDef[] = [
    { id: 'center', name: 'Center', icon: AudioLines, desc: 'Collapse stereo to centred mono audio' },
    {
      id: 'drop-channel',
      name: 'Remove channel',
      icon: VolumeX,
      desc: 'Silence the left or right side',
      params: 'channel',
    },
    {
      id: 'mix',
      name: 'Mix channels',
      icon: SlidersHorizontal,
      desc: 'Set left and right levels, previewed live',
      params: 'mix',
    },
    { id: 'crop', name: 'Crop', icon: Crop, desc: 'Centre crop to an aspect ratio', params: 'crop' },
    { id: 'trim', name: 'Trim', icon: Scissors, desc: 'Keep a section of the clip', params: 'trim' },
    { id: 'mute', name: 'Mute', icon: VolumeOff, desc: 'Drop the audio track' },
    {
      id: 'subtitles',
      name: 'Burn in subtitles',
      icon: Captions,
      desc: 'Transcribe and burn captions into a new clip',
      params: 'subtitles',
    },
    { id: 'extract-audio', name: 'Extract audio', icon: Music, desc: 'Save the audio as MP3' },
  ]

  // Each action writes a new clip carrying the same original file name and the
  // trail of actions behind it, so the header reads as a history rather than a
  // wall of uuids.
  let meta = $state<Clip | null>(null)

  // Moments: building them runs the ingest `index` stage; the list remounts when it
  // ends (momentsKey) so the finished index shows without a reload.
  let momentsBuilding = $state(false)
  let momentsKey = $state(0)
  async function buildMoments() {
    momentsBuilding = true
    try {
      const { run } = await startStage('index', clip, true)
      let r = run
      while (r.state === 'running') {
        await new Promise((res) => setTimeout(res, 1500))
        r = await getRun(r.id)
      }
    } catch {
      /* the list stays empty; the ingest page shows the stage's error */
    } finally {
      momentsBuilding = false
      momentsKey++
    }
  }
  const chain = $derived(meta?.chain ?? [])
  const sourceName = $derived(meta?.originalName ?? clip)

  let openParams = $state<ActionDef | null>(null)
  let channel = $state('left')
  let aspect = $state('9:16')
  let trimStart = $state(0)
  let trimEnd = $state(0)
  let language = $state('')
  let duration = $state(0)

  let job = $state<ClipEdit | null>(null)
  let error = $state('')
  let resultOpen = $state(false)
  let showBefore = $state(false)
  let deleting = $state(false)

  let poll: ReturnType<typeof setInterval> | null = null
  onDestroy(() => {
    if (poll) clearInterval(poll)
  })

  // --- Rotate -------------------------------------------------------------
  // The one tool here that changes the clip itself rather than deriving a new
  // one. A quarter turn is a rewrite of the display matrix, not a re-encode, so
  // it is quick, costs no quality and undoes by turning the other way — and it
  // covers the proxy as well, so what the ingest view scrubs matches what the
  // render will do.
  const rotation = $derived(meta?.rotation ?? 0)
  let rotating = $state(false)
  /** The turn waiting to be confirmed, in degrees from where the clip is now. */
  let pendingTurn = $state<number | null>(null)
  /** Bumped after a turn so the <video> and the poster are fetched again. */
  let mediaVersion = $state(0)

  /**
   * Ask first. The turn rewrites the clip's own file and its proxy — on a 600 MB
   * master with a 2 GB proxy that is a few seconds of disk, and there is no undo
   * beyond turning it back — so the press that starts it should be deliberate.
   */
  function askRotate(by: number) {
    if (rotating || running || meta?.audio) return
    pendingTurn = by
  }

  async function rotate(by: number) {
    pendingTurn = null
    if (rotating || running || meta?.audio) return
    rotating = true
    error = ''
    const at = videoEl?.currentTime ?? 0
    try {
      const { rotation: next } = await setClipRotation(clip, (((rotation + by) % 360) + 360) % 360)
      if (meta) meta = { ...meta, rotation: next }
      mediaVersion += 1
      // The element reloads with the turned file; put the playhead back.
      await tick()
      if (videoEl) videoEl.currentTime = at
    } catch (e: any) {
      error = e.message
    } finally {
      rotating = false
    }
  }

  // --- Transcript -----------------------------------------------------------
  // Separate from the Subtitles quick action, which burns captions into a new
  // clip. This writes an .srt beside the original and leaves the clip alone.
  let subState = $state<Clip['subtitles']>('none')
  let subBusy = $state(false)
  let subPoll: ReturnType<typeof setInterval> | null = null
  onDestroy(() => {
    if (subPoll) clearInterval(subPoll)
  })

  async function refreshSubState() {
    try {
      meta = await getClip(clip)
      subState = meta.subtitles
      if (openPoolClip()) return
    } catch {
      /* the page still works without the badge */
    }
    if (subState !== 'queued' && subState !== 'running' && subPoll) {
      clearInterval(subPoll)
      subPoll = null
    }
  }

  // Whenever the page points at a different clip - including after an action
  // stacks a new output - ask what that clip's transcript state is.
  $effect(() => {
    if (clip) {
      refreshSubState()
      resumeIngestWatch()
    }
  })

  // `default` on a <track> only counts at load. When a transcript finishes while
  // the page is open the track is added afterwards, so it has to be switched on
  // by hand or the captions sit there disabled.
  let videoEl = $state<HTMLVideoElement | null>(null)
  $effect(() => {
    if (subState !== 'ready' || !videoEl) return
    const tracks = videoEl.textTracks
    if (!tracks.length) return
    if (tracks[0].mode === 'disabled') tracks[0].mode = 'showing'
  })

  // A clip that has not been through ingest (uploaded here) has no moments, so
  // Transcribe also builds them: captions first, then the ingest stage in place.
  const needsMoments = $derived(!!meta && !meta.ingested && !meta.audio)
  let ingestPoll: ReturnType<typeof setInterval> | null = null
  onDestroy(() => {
    if (ingestPoll) clearInterval(ingestPoll)
  })

  function stopIngestWatch() {
    if (ingestPoll) clearInterval(ingestPoll)
    ingestPoll = null
    momentsBuilding = false
    momentsKey++
  }

  // A dropped file is addressed by its file name until ingest gives it an id. The
  // name still finds the clip afterwards, so move the page to its real address.
  function openPoolClip(): boolean {
    if (!meta || meta.dropped || meta.name === clip) return false
    goto(`/clip/${encodeURIComponent(meta.name)}`, { replaceState: true })
    return true
  }

  /** Ingest this clip: from the drop folder, or in place when it is already in the pool. */
  async function ingest() {
    error = ''
    if (!meta?.dropped) return transcribe(false, true)
    momentsBuilding = true
    try {
      await startStage('ingest', clip)
      watchIngest()
    } catch (err) {
      momentsBuilding = false
      error = err instanceof Error ? err.message : 'Could not start the ingest'
    }
  }

  // Until the clip is ingested (its moments exist), or its ingest run fails.
  function watchIngest() {
    momentsBuilding = true
    if (ingestPoll) return
    let idle = 0
    ingestPoll = setInterval(async () => {
      try {
        meta = await getClip(clip)
        subState = meta.subtitles
      } catch {
        /* try again next tick */
      }
      if (meta?.ingested) {
        stopIngestWatch()
        openPoolClip()
        return
      }
      if (subState === 'queued' || subState === 'running') return
      const mine = (await getRuns().catch(() => ({ runs: [] }))).runs.find(
        (r) => r.arg === clip && r.stage === 'ingest',
      )
      if (mine?.state === 'failed') {
        error = `Ingest failed: ${mine.log.slice(-2).join(' / ')}`
        if (meta?.dropped)
          error += '. The files are kept under Failed ingestion on the Ingest page, where you can retry.'
        return stopIngestWatch()
      }
      // Captions are done and no run appeared: give it a few ticks, then stop watching.
      if (!mine && ++idle > 4) stopIngestWatch()
    }, 4000)
  }

  // Back on the page while an ingest run is already going.
  async function resumeIngestWatch() {
    const { runs } = await getRuns().catch(() => ({ runs: [] }))
    if (runs.some((r) => r.arg === clip && r.stage === 'ingest' && r.state === 'running')) watchIngest()
  }

  async function transcribe(force = false, moments = needsMoments) {
    subBusy = true
    try {
      const r = await generateClipSubtitles(clip, force, moments)
      subState = r.state as Clip['subtitles']
      if ((subState === 'queued' || subState === 'running') && !subPoll) subPoll = setInterval(refreshSubState, 4000)
      if (moments) watchIngest()
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not start transcription'
    }
    subBusy = false
  }

  const running = $derived(job?.status === 'running')

  // --- Channel mixer ----------------------------------------------------------
  // The render page's post-render mixer, on the clip: the sliders retune a
  // Web Audio graph on the clip's own <video>, and Run writes a new clip with
  // ffmpeg. The graph is built on first open and kept, since an element can be
  // wired to a MediaElementSource only once.
  let mixLeft = $state(0.5)
  let mixRight = $state(0.5)
  let mixCtx: AudioContext | null = null
  let mixGains: {
    gLL: GainNode
    gLR: GainNode
    gRL: GainNode
    gRR: GainNode
    bypass: GainNode
    mixed: GainNode
  } | null = null
  const mixOpen = $derived(openParams?.params === 'mix')

  function initMixGraph(el: HTMLVideoElement) {
    if (mixCtx) return
    const ctx = new AudioContext()
    const src = ctx.createMediaElementSource(el)
    const splitter = ctx.createChannelSplitter(2)
    const merger = ctx.createChannelMerger(2)
    const [gLL, gLR, gRL, gRR, bypass, mixed] = Array.from({ length: 6 }, () => ctx.createGain())
    src.connect(bypass)
    bypass.connect(ctx.destination)
    src.connect(splitter)
    splitter.connect(gLL, 0)
    gLL.connect(merger, 0, 0)
    splitter.connect(gLR, 0)
    gLR.connect(merger, 0, 1)
    splitter.connect(gRL, 1)
    gRL.connect(merger, 0, 0)
    splitter.connect(gRR, 1)
    gRR.connect(merger, 0, 1)
    // Same limiter curve as the render mixer, so the preview matches the file.
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -1
    limiter.knee.value = 0
    limiter.ratio.value = 20
    limiter.attack.value = 0.002
    limiter.release.value = 0.1
    merger.connect(limiter)
    limiter.connect(mixed)
    mixed.connect(ctx.destination)
    mixCtx = ctx
    mixGains = { gLL, gLR, gRL, gRR, bypass, mixed }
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

  // Mixer open: hear the mix. Closed: the clip as it is.
  $effect(() => {
    const open = mixOpen
    const l = mixLeft
    const r = mixRight
    if (open && videoEl) initMixGraph(videoEl)
    if (!mixGains) return
    mixGains.gLL.gain.value = l
    mixGains.gLR.gain.value = l
    mixGains.gRL.gain.value = r
    mixGains.gRR.gain.value = r
    mixGains.mixed.gain.value = open ? 1 : 0
    mixGains.bypass.gain.value = open ? 0 : 1
    if (open) mixCtx?.resume().catch(() => {})
  })
  onDestroy(() => {
    mixCtx?.close().catch(() => {})
  })

  function onMeta(e: Event) {
    const v = e.target as HTMLVideoElement
    duration = v.duration
    if (!trimEnd) trimEnd = Math.round(v.duration * 10) / 10
  }

  function tileClick(a: ActionDef) {
    if (running) return
    error = ''
    if (a.params) {
      openParams = openParams?.id === a.id ? null : a
    } else {
      run(a)
    }
  }

  function paramsFor(a: ActionDef): Record<string, unknown> {
    if (a.params === 'channel') return { channel }
    if (a.params === 'mix') return { left: mixLeft, right: mixRight }
    if (a.params === 'crop') return { aspect }
    if (a.params === 'trim') return { start: trimStart, end: trimEnd }
    if (a.params === 'subtitles') return language ? { language } : {}
    return {}
  }

  async function run(a: ActionDef) {
    error = ''
    openParams = null
    try {
      job = await startClipEdit(clip, a.id, paramsFor(a))
    } catch (e: any) {
      error = e.message
      return
    }
    poll = setInterval(async () => {
      if (!job) return
      try {
        const next = await getClipEdit(clip, job.id)
        job = next
        if (next.status !== 'running') {
          if (poll) clearInterval(poll)
          poll = null
          if (next.status === 'completed') {
            showBefore = false
            resultOpen = true
          } else error = next.error ?? 'The action failed'
        }
      } catch (e: any) {
        if (poll) clearInterval(poll)
        poll = null
        error = e.message
      }
    }, 1500)
  }

  // Point the screen at the output so the next action stacks on top of this one.
  // State is reset by hand because the route param changes without a remount.
  async function keepEditing(output: string) {
    resultOpen = false
    job = null
    error = ''
    openParams = null
    meta = null
    trimStart = 0
    trimEnd = 0
    duration = 0
    await goto(`/clip/${encodeURIComponent(output)}`)
  }

  let confirmTrash = $state(false)
  let trashing = $state(false)

  async function moveToTrash() {
    trashing = true
    error = ''
    try {
      await trashClip(clip)
      // The clip pool is the root page, not /clips.
      await goto('/')
    } catch (e: any) {
      error = e.message
      trashing = false
      confirmTrash = false
    }
  }

  async function discardResult() {
    if (!job?.output) return
    deleting = true
    try {
      await deleteClip(job.output)
      resultOpen = false
      job = null
    } catch (e: any) {
      error = e.message
    } finally {
      deleting = false
    }
  }

  async function share() {
    if (!job?.output) return
    const url = new URL(clipContentUrl(job.output), location.origin).href
    const label = job.outputName ?? job.output
    // navigator.share needs the actual bytes to attach a file; fall back to the link.
    try {
      if (navigator.canShare) {
        const blob = await (await fetch(url)).blob()
        const file = new File([blob], label, { type: blob.type })
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: label })
          return
        }
      }
      if (navigator.share) {
        await navigator.share({ url, title: label })
        return
      }
      await navigator.clipboard.writeText(url)
      error = 'Sharing is unavailable here — link copied instead'
    } catch {
      /* user dismissed the share sheet */
    }
  }
  // "Use in a project" asks where: a new project, or one that exists.
  let pickClips = $state<string[] | null>(null)
</script>

<svelte:head>
  <title>{sourceName} · ave</title>
</svelte:head>

<div class="mx-auto max-w-3xl">
  <div class="pb-3">
    <h1 class="truncate text-base font-semibold">{sourceName}</h1>
    <div class="mt-0.5 truncate font-mono text-[0.625rem] text-muted-foreground/80" title={clip}>{clip}</div>
    {#if chain.length}
      <!-- Each action writes a new clip, so a stacked edit carries its history. -->
      <div class="mt-1 flex flex-wrap items-center gap-1.5">
        {#each chain as step, i (i)}
          {#if i > 0}<ArrowRight size={12} class="text-muted-foreground/80" />{/if}
          <span class="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-[0.6875rem] text-muted-foreground">
            {step.replace(/-/g, ' ')}
          </span>
        {/each}
      </div>
    {:else}
      <p class="text-xs text-muted-foreground">
        {meta?.dropped
          ? 'Waiting in the ingestion drop. Ingest it to edit it or use it in a project.'
          : 'Quick actions — no project needed'}
      </p>
    {/if}
    {#if meta?.ingested}
      <!-- The ingest stage's own view: the moments it found, the speech verdict
			     and the stage history. The clip pool is the list, this is the detail
			     the pipeline console used to link to. -->
      <a
        href="/ingest/{encodeURIComponent(clip)}"
        class="text-primary underline-offset-4 hover:underline mt-1 inline-block text-xs"
      >
        Kept moments, speech and stage history
      </a>
      <!-- Reels are made where the clip type and moments are shown. -->
      {#if aiEnabled()}
        <Button size="xs" class="mt-1 ml-2" href="/ingest/{encodeURIComponent(clip)}#reels">
          <Clapperboard size={12} /> Ready reels
        </Button>
      {/if}
    {/if}
  </div>

  <!-- svelte-ignore a11y_media_has_caption -->
  <video
    bind:this={videoEl}
    class="w-full rounded-lg bg-black"
    style="max-height:52dvh"
    src={mediaVersion ? `${clipContentUrl(clip)}?v=${mediaVersion}` : clipContentUrl(clip)}
    controls
    playsinline
    preload="metadata"
    crossorigin="anonymous"
    onloadedmetadata={onMeta}
    onplay={() => mixCtx?.resume().catch(() => {})}
  >
    {#if subState === 'ready'}
      <!-- Keyed on the clip so switching clips replaces the track rather than
			     leaving the previous transcript attached to new footage. -->
      {#key clip}
        <track kind="subtitles" srclang="en" label="Transcript" src={clipSubtitlesVttUrl(clip)} default />
      {/key}
    {/if}
  </video>

  {#if !meta?.audio && !meta?.dropped}
    <!-- Turning the clip, on the clip itself. Deliberately next to the picture
		     rather than in the Quick actions grid below: every tile there writes a
		     new clip, and this one does not. -->
    <div class="mt-2 flex items-center gap-2">
      <span class="text-xs font-bold tracking-wider text-muted-foreground uppercase">Rotate</span>
      <Button
        variant="outline"
        onclick={() => askRotate(90)}
        disabled={rotating || running}
        title="Turn a quarter anticlockwise"
      >
        <RotateCcw size={14} /> 90&deg;
      </Button>
      <Button
        variant="outline"
        onclick={() => askRotate(-90)}
        disabled={rotating || running}
        title="Turn a quarter clockwise"
      >
        <RotateCw size={14} /> 90&deg;
      </Button>
      {#if rotation}
        <Badge variant="secondary" class="tabular-nums">{rotation}&deg;</Badge>
        <Button
          variant="ghost"
          size="xs"
          class="text-muted-foreground"
          onclick={() => askRotate(-rotation)}
          disabled={rotating || running}
        >
          Upright
        </Button>
      {/if}
      {#if rotating}
        <Spinner class="size-3.5 text-primary" />
        <span class="text-[0.6875rem] text-muted-foreground">
          Turning the clip{meta?.hasProxy ? ' and its proxy' : ''}…
        </span>
      {/if}
      <span class="ml-auto hidden text-[0.6875rem] text-muted-foreground sm:inline">
        Changes this clip and its proxy. No re-encode.
      </span>
    </div>
  {/if}

  {#if pendingTurn !== null}
    {@const to = (((rotation + pendingTurn) % 360) + 360) % 360}
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60" role="dialog">
      <div class="relative z-10 mx-4 w-full max-w-sm rounded-lg border border-border bg-card p-5 shadow-2xl">
        <h3 class="mb-2 text-sm font-semibold">
          {to === 0 ? 'Set this clip upright?' : `Turn this clip to ${to}\u00b0?`}
        </h3>
        <p class="mb-4 text-xs leading-relaxed text-muted-foreground">
          This changes the clip itself{meta?.hasProxy ? ' and the proxy beside it' : ''}, not a copy. Nothing is
          re-encoded — only the rotation each file records is rewritten — but a large clip takes a few seconds, and the
          only way back is to turn it again.
        </p>
        <div class="flex justify-end gap-2">
          <Button variant="ghost" onclick={() => (pendingTurn = null)}>Cancel</Button>
          <Button onclick={() => rotate(pendingTurn!)}><RotateCw size={14} /> Turn</Button>
        </div>
      </div>
      <!-- svelte-ignore a11y_click_events_have_key_events -->
      <div class="absolute inset-0 z-0" role="presentation" onclick={() => (pendingTurn = null)}></div>
    </div>
  {/if}

  {#if running}
    <div class="mt-4">
      <h2 class="mb-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">Running {job?.action}</h2>
      <div class="flex items-center gap-2">
        <Spinner class="text-primary" />
        <span class="text-xs text-muted-foreground">You can leave this screen; the result stays in your clips.</span>
      </div>
    </div>
  {:else}
    <h2 class="mt-4 mb-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">Quick actions</h2>

    <div class="grid gap-2 sm:grid-cols-2">
      {#if needsMoments}
        <button
          class="flex flex-col gap-0.5 rounded-lg border border-primary bg-primary/10 p-3 text-left transition-colors hover:bg-primary/20 disabled:opacity-60"
          onclick={ingest}
          disabled={subBusy || momentsBuilding || meta?.copying || subState === 'running' || subState === 'queued'}
        >
          <span class="flex items-center gap-1.5 text-sm font-semibold">
            <Import size={14} /> {momentsBuilding ? 'Ingesting…' : 'Ingest'}
            {#if momentsBuilding}<Spinner class="size-3.5" />{/if}
          </span>
          <span class="text-xs text-muted-foreground">
            {meta?.copying
              ? 'Still being copied in; reload when the copy is finished'
              : 'Make the proxy, transcribe it and find its moments'}
          </span>
        </button>
      {/if}
      {#if !meta?.dropped}
        {#each ACTIONS as a (a.id)}
          <button
            class="flex flex-col gap-0.5 rounded-lg border p-3 text-left transition-colors {openParams?.id === a.id
              ? 'border-primary bg-primary/10'
              : 'border-border bg-muted hover:border-primary/50'}"
            onclick={() => tileClick(a)}
          >
            <span class="flex items-center gap-1.5 text-sm font-semibold"><a.icon size={14} /> {a.name}</span>
            <span class="text-xs text-muted-foreground">{a.desc}</span>
          </button>
        {/each}
        <!-- Transcribe writes an SRT inside the clip's dir and leaves the media
			     unchanged; that is what separates it from Burn in subtitles. -->
        <button
          class="flex flex-col gap-0.5 rounded-lg border p-3 text-left transition-colors {subState === 'ready'
            ? 'border-primary bg-primary/10'
            : 'border-border bg-muted hover:border-primary/50'}"
          onclick={() => transcribe(subState === 'ready' || subState === 'silent' ? meta?.ingested === true : false)}
          disabled={subBusy || momentsBuilding || subState === 'running' || subState === 'queued'}
        >
          <span class="flex items-center gap-1.5 text-sm font-semibold">
            <Captions size={14} />
            {subState === 'running' || subState === 'queued'
              ? 'Transcribing…'
              : subState === 'ready' || subState === 'silent'
                ? 'Transcribe again'
                : 'Transcribe'}
            {#if subState === 'running' || subState === 'queued'}
              <Spinner class="size-3.5" />
            {/if}
          </span>
          <span class="text-xs text-muted-foreground">
            {#if subState === 'ready'}
              Subtitles sit in this clip as an SRT
            {:else if subState === 'silent'}
              No speech was found in this clip
            {:else if subState === 'running' || subState === 'queued'}
              Running whisper over the audio
            {:else}
              Write subtitles inside this clip, without changing it
            {/if}
          </span>
        </button>
        {#if subState === 'ready'}
          <a
            class="flex flex-col gap-0.5 rounded-lg border border-border bg-muted p-3 text-left no-underline transition-colors hover:border-primary/50"
            href={clipSubtitlesUrl(clip)}
            target="_blank"
            rel="noreferrer"
          >
            <span class="flex items-center gap-1.5 text-sm font-semibold"><FileText size={14} /> View SRT</span>
            <span class="text-xs text-muted-foreground">Open the transcript for this clip</span>
          </a>
        {/if}
      {/if}
      <!-- Every other tile queues a job that writes a new clip; this one just
			     hands the file over, so it is marked as leaving the app. -->
      <a
        class="flex flex-col gap-0.5 rounded-lg border border-border bg-muted p-3 text-left transition-colors hover:border-primary/50"
        href={clipDownloadUrl(clip)}
        download={clip}
        onclick={(e) => saveDownload(e, clipDownloadUrl(clip), clip)}
      >
        <span class="inline-flex items-center gap-1 text-sm font-semibold">
          Save to device <ArrowUpRight size={14} />
        </span>
        <span class="text-xs text-muted-foreground">Download this clip as a file</span>
      </a>
    </div>

    {#if openParams}
      <div class="mt-2 rounded-lg border border-border bg-muted p-3">
        {#if openParams.params === 'channel'}
          <div class="mb-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase">Silence which side</div>
          <div class="inline-flex w-fit items-center gap-0.5 rounded-lg bg-muted/50 p-0.5">
            {#each
              [
                ['left', 'Left'],
                ['right', 'Right'],
              ] as [v, lbl]
            }
              <Button variant={channel === v ? 'secondary' : 'ghost'} size="sm" onclick={() => (channel = v)}>
                {lbl}
              </Button>
            {/each}
          </div>
        {:else if openParams.params === 'mix'}
          {#each
            [
              ['Left', 'left'],
              ['Right', 'right'],
            ] as [lbl, side]
          }
            <div class="flex items-center gap-2">
              <span class="w-12 shrink-0 text-xs font-semibold text-muted-foreground">{lbl}</span>
              {#if side === 'left'}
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
              {:else}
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
              {/if}
            </div>
          {/each}
          <div class="mt-1 flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="xs" onclick={() => setMixPreset('left')}><ArrowLeft size={12} /> Left</Button>
            <Button variant="ghost" size="xs" onclick={() => setMixPreset('right')}>
              <ArrowRight size={12} /> Right
            </Button>
            <Button variant="ghost" size="xs" onclick={() => setMixPreset('both')}>
              <ArrowLeftRight size={12} /> Both
            </Button>
          </div>
          <p class="mt-1 text-xs text-muted-foreground">
            Play the clip above and drag the sliders: the preview mixes in the browser. Run writes a new clip with this
            mix.
          </p>
        {:else if openParams.params === 'crop'}
          <div class="mb-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase">Aspect ratio</div>
          <div class="inline-flex w-fit items-center gap-0.5 rounded-lg bg-muted/50 p-0.5">
            {#each ['9:16', '1:1', '16:9'] as v}
              <Button variant={aspect === v ? 'secondary' : 'ghost'} size="sm" onclick={() => (aspect = v)}>{v}</Button>
            {/each}
          </div>
        {:else if openParams.params === 'trim'}
          <div class="flex gap-3">
            <fieldset class="flex min-w-0 flex-col gap-1.5 py-1 flex-1">
              <legend class="mb-1.5 text-sm font-medium">Start (s)</legend>
              <Input class="h-9 w-full" type="number" min="0" step="0.1" bind:value={trimStart} />
            </fieldset>
            <fieldset class="flex min-w-0 flex-col gap-1.5 py-1 flex-1">
              <legend class="mb-1.5 text-sm font-medium">End (s)</legend>
              <Input class="h-9 w-full" type="number" min="0" step="0.1" bind:value={trimEnd} />
            </fieldset>
          </div>
          {#if duration}
            <p class="mt-1 text-xs text-muted-foreground">Clip is {duration.toFixed(1)}s long.</p>
          {/if}
        {:else if openParams.params === 'subtitles'}
          <fieldset class="flex min-w-0 flex-col gap-1.5 py-1">
            <legend class="mb-1.5 text-sm font-medium">Language</legend>
            <Input class="h-9 w-full" placeholder="auto-detect" bind:value={language} />
          </fieldset>
          <p class="mt-1 text-xs text-muted-foreground">
            Transcription runs locally and can take a while on long clips.
          </p>
        {/if}
        <div class="h-3"></div>
        <Button size="lg" class="w-full" onclick={() => run(openParams!)}>
          <Play size={16} /> Run {openParams.name.toLowerCase()}
        </Button>
      </div>
    {/if}

    {#if error}
      <p class="mt-3 text-xs text-destructive">{error}</p>
    {/if}

    {#if !meta?.dropped}
      <div class="h-5"></div>
      <!-- Demoted on purpose: promoting to a project is never on the path to a quick fix. -->
      <Button variant="ghost" size="lg" class="w-full" onclick={() => (pickClips = [clip])}>
        <FolderPlus size={16} /> Use in a project
      </Button>

      <!-- Trash moves the file to library/trash rather than unlinking it, so a
		     mistake is recoverable in Finder. Two steps, since it navigates away. -->
      <div class="mt-3 flex justify-center">
        {#if confirmTrash}
          <div class="flex items-center gap-3 text-xs">
            <span class="text-muted-foreground">Move this clip to trash?</span>
            <Button variant="destructive" onclick={moveToTrash} disabled={trashing}>
              <Trash2 size={14} /> {trashing ? 'Moving…' : 'Move to trash'}
            </Button>
            <Button variant="ghost" onclick={() => (confirmTrash = false)} disabled={trashing}>
              <X size={14} /> Cancel
            </Button>
          </div>
        {:else}
          <Button variant="ghost" class="text-muted-foreground" onclick={() => (confirmTrash = true)}>
            <Trash2 size={14} /> Move to trash
          </Button>
        {/if}
      </div>
    {/if}
  {/if}

  {#if meta && !meta.audio && !meta.dropped}
    <div id="moments" class="mt-4">
      {#key momentsKey}
        {#if meta.ingested}
          <MomentsList {clip} onbuild={buildMoments} building={momentsBuilding} />
        {:else}
          <!-- Not through ingest yet: Transcribe reads the speech and finds the moments. -->
          <MomentsList
            {clip}
            onbuild={() => transcribe(false, true)}
            building={momentsBuilding || subState === 'queued' || subState === 'running'}
            buildLabel="Transcribe"
            busyLabel="Transcribing…"
            emptyText="This clip has no moments yet. Transcribe reads what was said and finds the moments (and the captions)."
          />
        {/if}
      {/key}
    </div>
  {/if}
</div>

{#if resultOpen && job?.output}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) {
        resultOpen = false
      }
    }}
  >
    <Dialog.Content drawer showCloseButton={false} class="block max-h-[90dvh] overflow-y-auto sm:max-w-md">
      <div class="pb-2.5">
        <Dialog.Title class="truncate text-base font-semibold">{job.action} — {sourceName}</Dialog.Title>
        <p class="text-xs text-muted-foreground">Saved to your clips as a new clip</p>
      </div>

      <div class="inline-flex w-fit items-center gap-0.5 rounded-lg bg-muted/50 p-0.5 mb-3">
        <Button variant={showBefore ? 'secondary' : 'ghost'} size="sm" onclick={() => (showBefore = true)}>
          Before
        </Button>
        <Button variant={!showBefore ? 'secondary' : 'ghost'} size="sm" onclick={() => (showBefore = false)}>
          After
        </Button>
      </div>

      {#key showBefore}
        <video
          class="w-full rounded-lg bg-black"
          style="max-height:40dvh"
          src={showBefore ? clipContentUrl(clip) : clipContentUrl(job.output)}
          controls
          playsinline
        ></video>
      {/key}

      <div class="mt-3 flex gap-2">
        <Button
          size="lg"
          class="flex-1"
          href={clipDownloadUrl(job.output)}
          download
          onclick={(e) => saveDownload(e, clipDownloadUrl(job!.output!), job!.outputName ?? job!.output!)}
        >
          <Download size={16} /> Save
        </Button>
        <Button variant="ghost" size="lg" onclick={share}><Share2 size={16} /> Share</Button>
      </div>

      <!-- Stacking: the result is itself a clip, so keep editing just means
			     pointing this screen at the output. -->
      <Button variant="ghost" size="lg" class="w-full mt-2" onclick={() => keepEditing(job!.output!)}>
        <Pencil size={16} /> Keep editing this result
      </Button>

      <div class="mt-2 flex items-center gap-2">
        <Button variant="ghost" onclick={() => (pickClips = [job!.output!])}>
          <FolderPlus size={14} /> Use in a project
        </Button>
        <Button variant="ghost" class="text-destructive" onclick={discardResult} disabled={deleting}>
          <Trash2 size={14} /> {deleting ? 'Discarding…' : 'Discard'}
        </Button>
        <span class="flex-1"></span>
        <Button variant="secondary" onclick={() => (resultOpen = false)}><Check size={14} /> Done</Button>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#if pickClips}
  <ProjectPickerSheet clips={pickClips} onclose={() => (pickClips = null)} />
{/if}
