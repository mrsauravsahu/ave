<script lang="ts">
  import { Badge } from '$lib/components/ui/badge'
  import { Button } from '$lib/components/ui/button'
  import { Checkbox } from '$lib/components/ui/checkbox'
  import { Spinner } from '$lib/components/ui/spinner'
  import AudioLines from '@lucide/svelte/icons/audio-lines'
  import CheckCheck from '@lucide/svelte/icons/check-check'
  import FolderPlus from '@lucide/svelte/icons/folder-plus'
  import RefreshCw from '@lucide/svelte/icons/refresh-cw'
  import RotateCw from '@lucide/svelte/icons/rotate-cw'
  import ScanSearch from '@lucide/svelte/icons/scan-search'
  import MomentsList from '$lib/MomentsList.svelte'
  import ReelMaker from '$lib/ReelMaker.svelte'
  import { aiEnabled } from '$lib/servers.svelte'
  import { onDestroy, onMount } from 'svelte'
  import { page } from '$app/state'
  import {
    getIngestSource,
    getPeaks,
    getRun,
    getRuns,
    getSourceSegments,
    sourceProxyUrl,
    startStage,
    type IngestSource,
    type Peaks,
    type SourceSegments,
    type StageRun,
  } from '$lib/api'

  const id = $derived(decodeURIComponent(page.params.id ?? ''))

  let source = $state<IngestSource | null>(null)
  let peaks = $state<Peaks | null>(null)
  let moments = $state<SourceSegments | null>(null)
  // Indexes kept for the project. Everything starts kept, so the default action
  // is "one project from all of it" and deselecting is the deliberate move.
  let chosen = $state<Set<number>>(new Set())
  let error = $state('')
  let run = $state<StageRun | null>(null)
  let player = $state<HTMLVideoElement | null>(null)
  let playhead = $state(0)

  let poll: ReturnType<typeof setInterval> | null = null
  onDestroy(() => {
    if (poll) clearInterval(poll)
  })

  const CHANNELS = ['left', 'right'] as const

  const TYPE_LABEL = { talking: 'Talking', ride: 'Ride / b-roll', mixed: 'Mixed' } as const
  const SCOPE_LABEL = {
    full: 'whole clip transcribed',
    'speech-only': 'only the speech transcribed',
    none: 'not transcribed',
  } as const

  function hhmmss(s: number | null) {
    if (s == null) return '—'
    const m = Math.floor(s / 60)
    const sec = Math.round(s % 60)
    return m ? `${m}m ${sec}s` : `${sec}s`
  }

  function mmss(s: number) {
    const m = Math.floor(s / 60)
    return `${String(m).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  }

  function toggle(index: number) {
    const next = new Set(chosen)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    chosen = next
  }

  function allOrNone() {
    chosen = chosen.size === (moments?.total ?? 0) ? new Set() : new Set(moments?.segments.map((s) => s.index))
  }

  /** Jump the proxy to a moment so it can be judged before it becomes a clip. */
  function preview(startSec: number) {
    if (!player) return
    player.currentTime = startSec
    player.play().catch(() => {})
  }

  const allChosen = $derived(moments != null && chosen.size === moments.total)
  const chosenDuration = $derived(
    (moments?.segments ?? []).filter((s) => chosen.has(s.index)).reduce((t, s) => t + s.duration, 0),
  )
  // 'all' keeps the server on its whole-source path rather than listing every index.
  // `name` is carried along so the project gets a sensible default name instead
  // of the uuid.
  const createHref = $derived(
    `/create?source=${encodeURIComponent(id)}&name=${encodeURIComponent(source?.name ?? id)}&segments=${
      allChosen ? 'all' : [...chosen].sort((a, b) => a - b).join(',')
    }`,
  )

  async function load() {
    try {
      source = await getIngestSource(id)
      peaks = await getPeaks(id).catch(() => null)
      moments = await getSourceSegments(id).catch(() => null)
      if (moments) chosen = new Set(moments.segments.map((s) => s.index))
      error = ''
    } catch (e: any) {
      error = e.message
    }
    // A stage started here keeps running on the server after you navigate away,
    // so pick it back up instead of showing an idle screen over a live run. The
    // newest unfinished run is adopted too, so a failure and its retry survive
    // the round trip; a succeeded run is left be.
    const { runs } = await getRuns().catch(() => ({ runs: [] }))
    const mine = runs.find((r) => r.arg === id && r.state !== 'succeeded')
    if (mine) {
      run = mine
      if (mine.state === 'running') startPoll()
    }
  }

  function startPoll() {
    if (poll) return
    poll = setInterval(async () => {
      if (!run) return
      const next = await getRun(run.id).catch(() => null)
      if (!next) return
      run = next
      if (next.state !== 'running') {
        if (poll) clearInterval(poll)
        poll = null
        // Only a finished base pass can start a queued large pass, and only
        // if it succeeded — otherwise the stale large transcript is left be.
        const chain = next.stage === 'ingest' && largeQueued && next.state === 'succeeded'
        if (chain) largeQueued = false
        await load()
        if (chain) await start('transcribe', true)
      }
    }, 1500)
  }

  async function start(stage: string, force = false) {
    error = ''
    try {
      const { run: r } = await startStage(stage, id, force)
      run = r
      startPoll()
    } catch (e: any) {
      error = e.message
    }
  }

  // Re-transcribing a source that has a large pass is two stages in order: the
  // base pass, which segmentation is built from, then the large pass, which the
  // moments prefer. The large pass can only start once the base has rewritten
  // segments.json, so it waits here until that run finishes.
  let largeQueued = false

  async function retranscribe() {
    if (source?.hasLargeTranscript) largeQueued = true
    await start('ingest', true)
  }

  // Retry the stage that failed, the same way the button that started it did, so
  // a re-transcribe still queues its large pass.
  function retryRun() {
    if (!run) return
    if (run.stage === 'ingest') return retranscribe()
    return start(run.stage, true)
  }

  // The theme owns the palette, so the canvas reads it rather than pinning hex.
  function cssVar(name: string) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  }

  function drawWave(el: HTMLCanvasElement, data: number[], speaking: boolean) {
    const dpr = window.devicePixelRatio || 1
    const w = el.clientWidth
    const h = el.clientHeight
    el.width = w * dpr
    el.height = h * dpr
    const ctx = el.getContext('2d')
    if (!ctx) return

    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, w, h)
    const mid = h / 2
    const step = w / data.length
    ctx.fillStyle = speaking ? cssVar('--color-primary') || '#6C86FF' : cssVar('--color-foreground') || '#888'
    ctx.globalAlpha = speaking ? 1 : 0.35
    for (let i = 0; i < data.length; i++) {
      const amp = Math.max(1, data[i] * (h / 2 - 1))
      ctx.fillRect(i * step, mid - amp, Math.max(1, step - 0.4), amp * 2)
    }
    // Centre line, so a silent channel still reads as a channel rather than a gap.
    ctx.globalAlpha = 0.18
    ctx.fillStyle = cssVar('--color-primary') || '#6C86FF'
    ctx.fillRect(0, mid, w, 1)
    ctx.globalAlpha = 1
  }

  function isSpeaking(ch: 'left' | 'right') {
    const v = source?.speech?.verdict
    return v === ch || v === 'both'
  }

  $effect(() => {
    if (!peaks) return
    for (const ch of CHANNELS) {
      const data = peaks.peaks[ch]
      const el = document.getElementById(`wave-${ch}`) as HTMLCanvasElement | null
      if (el && data) drawWave(el, data, isSpeaking(ch))
    }
  })

  function seekFromWave(e: MouseEvent) {
    if (!peaks || !player) return
    const el = e.currentTarget as HTMLElement
    const rect = el.getBoundingClientRect()
    player.currentTime = ((e.clientX - rect.left) / rect.width) * peaks.duration
  }

  const progressPct = $derived(peaks && peaks.duration ? (playhead / peaks.duration) * 100 : 0)

  onMount(load)
</script>

<svelte:head>
  <title>{source?.name ?? id} · ave</title>
</svelte:head>

<div class="mx-auto max-w-3xl">
  <div class="pb-3">
    <h1 class="truncate text-lg font-semibold">{source?.name ?? id}</h1>
    {#if source?.name && source.name !== id}
      <p class="truncate font-mono text-[0.6875rem] text-muted-foreground/80">{id}</p>
    {/if}
    <p class="text-xs text-muted-foreground">
      {#if source}
        {hhmmss(source.duration)} · {source.segments} segment{source.segments === 1 ? '' : 's'}{#if source.speech}
          · {source.speech.verdict}
        {/if}
      {:else}
        loading…
      {/if}
    </p>
  </div>

  {#if error}
    <p class="mb-2 text-xs whitespace-pre-wrap text-destructive">{error}</p>
  {/if}

  {#if source}
    <!-- The proxy keeps scrubbing responsive on mobile; the master stays on disk. -->
    <video
      bind:this={player}
      class="w-full rounded-lg bg-black"
      style="max-height:44dvh"
      src={sourceProxyUrl(id)}
      controls
      playsinline
      preload="metadata"
      ontimeupdate={(e) => (playhead = (e.currentTarget as HTMLVideoElement).currentTime)}
    ></video>

    <!-- What kind of clip ingest decided this is. It chose how much whisper ran:
		     a ride is indexed by what it shows, not by forty minutes of wind. -->
    <div class="mt-4 rounded-lg border border-border bg-muted p-3">
      <div class="mb-1 flex flex-wrap items-center gap-2">
        <h2 class="text-xs font-bold tracking-wider text-muted-foreground uppercase">Clip type</h2>
        {#if source.clipType}
          <Badge>{TYPE_LABEL[source.clipType.type]}</Badge>
          {#if source.transcriptScope}
            <Badge variant="secondary">{SCOPE_LABEL[source.transcriptScope]}</Badge>
          {/if}
        {/if}
      </div>
      {#if source.clipType}
        <ul class="ml-4 list-disc text-xs text-muted-foreground">
          {#each source.clipType.reasons as r}<li>{r}</li>{/each}
        </ul>
        <Button
          variant="ghost"
          size="xs"
          class="mt-1"
          disabled={run?.state === 'running'}
          onclick={() => start('index', true)}
        >
          <RotateCw size={12} /> Decide again
        </Button>
      {:else}
        <p class="text-xs text-muted-foreground">
          Ingested before clip types existed. Deciding reads the audio for speech and the video for motion, in seconds,
          and indexes the best moments.
        </p>
        <Button
          variant="secondary"
          class="mt-2"
          disabled={run?.state === 'running'}
          onclick={() => start('index', false)}
        >
          <ScanSearch size={14} /> Decide clip type
        </Button>
      {/if}
    </div>

    {#if aiEnabled()}
      <div class="mt-3"><ReelMaker clip={id} /></div>
    {/if}

    <div class="mt-3">
      <!-- Remounted when the index appears, so a finished build shows its moments. -->
      {#key source.indexed}
        <MomentsList clip={id} {player} onbuild={() => start('index', true)} building={run?.state === 'running'} />
      {/key}
    </div>

    <div class="mt-4 mb-2 flex items-center justify-between gap-2">
      <h2 class="text-xs font-bold tracking-wider text-muted-foreground uppercase">Audio channels</h2>
      {#if source.speech}
        <Badge>voice: {source.speech.verdict}</Badge>
      {/if}
    </div>

    {#if peaks}
      <div class="flex flex-col gap-2">
        {#each CHANNELS as ch}
          {@const stats = source.speech?.[ch]}
          {#if peaks.peaks[ch]}
            <div
              class="rounded-lg border p-2 {isSpeaking(ch)
                ? 'border-primary/40 bg-primary/10'
                : 'border-border bg-muted'}"
            >
              <div class="mb-1 flex flex-wrap items-center gap-2">
                <span
                  class="font-mono text-[0.6875rem] font-bold tracking-wider uppercase {isSpeaking(ch)
                    ? 'text-primary'
                    : 'text-muted-foreground'}"
                >
                  {ch}
                </span>
                {#if source.speech}
                  {#if isSpeaking(ch)}
                    <Badge variant="info">speech</Badge>
                  {:else}
                    <Badge variant="secondary">no speech</Badge>
                  {/if}
                  {#if stats}
                    <span class="font-mono text-[0.6875rem] text-muted-foreground">
                      best “{stats.topWord}” p{stats.topConfidence} · {stats.confidentWords} confident ·
                      {stats.windows} window{stats.windows !== 1 ? 's' : ''}
                    </span>
                  {/if}
                {/if}
              </div>
              <div class="relative h-12 cursor-crosshair" role="presentation" onclick={seekFromWave}>
                <canvas id="wave-{ch}" class="block h-full w-full"></canvas>
                <span
                  class="pointer-events-none absolute top-0 bottom-0 w-px bg-foreground/70"
                  style="left:{progressPct}%"
                ></span>
              </div>
            </div>
          {/if}
        {/each}
      </div>
    {:else}
      <p class="text-xs text-muted-foreground">No peaks.json for this source.</p>
    {/if}

    {#if moments && moments.total > 0}
      <div class="mt-4 mb-2 flex items-center justify-between gap-2">
        <h2 class="text-xs font-bold tracking-wider text-muted-foreground uppercase">Moments</h2>
        <span class="font-mono text-[0.6875rem] text-muted-foreground">
          {chosen.size} of {moments.total} · {hhmmss(chosenDuration)} of {hhmmss(moments.sourceDuration)}
        </span>
      </div>

      <div class="flex flex-col gap-1.5">
        {#each moments.segments as seg (seg.index)}
          <div
            class="flex items-start gap-2 rounded-lg border p-2 {chosen.has(seg.index)
              ? 'border-primary/40 bg-primary/10'
              : 'border-border bg-muted'}"
          >
            <label class="flex pt-1">
              <Checkbox checked={chosen.has(seg.index)} onCheckedChange={() => toggle(seg.index)} />
            </label>
            <button class="min-w-0 flex-1 text-left" type="button" onclick={() => preview(seg.start)}>
              <div class="flex items-baseline gap-2">
                <span class="font-mono text-xs text-primary">{mmss(seg.start)} – {mmss(seg.end)}</span>
                <span class="font-mono text-[0.6875rem] text-muted-foreground">{seg.duration.toFixed(1)}s</span>
              </div>
              {#if seg.text}
                <div class="text-sm">{seg.text}</div>
              {:else}
                <div class="text-sm text-muted-foreground/80 italic">no speech in this moment</div>
              {/if}
            </button>
          </div>
        {/each}
      </div>

      <div class="mt-2 flex items-center gap-2">
        <Button variant="ghost" onclick={allOrNone}>
          <CheckCheck size={14} /> {allChosen ? 'Select none' : 'Select all'}
        </Button>
        <span class="font-mono text-[0.6875rem] text-muted-foreground">
          Tap a moment to preview it in the player above.
        </span>
      </div>

      <div class="h-3"></div>
      {#if chosen.size === 0}
        <Button size="lg" class="w-full" disabled><FolderPlus size={16} /> Choose at least one moment</Button>
      {:else}
        <Button size="lg" class="w-full" href={createHref}>
          <FolderPlus size={16} /> Create project from {allChosen ? 'all' : chosen.size} moment{chosen.size === 1 &&
          !allChosen
            ? ''
            : 's'}
        </Button>
      {/if}
      <p class="mt-2 text-xs text-muted-foreground">
        The master and its transcripts move into the project — the ingestion library is a staging area, projects are the
        long-term storage. Each moment becomes an in/out point over the one file rather than a new cut, so the
        boundaries stay editable.
      </p>
    {:else if moments}
      <p class="mt-4 text-xs text-muted-foreground">
        No segments yet — transcribe this source and segmentation will produce its moments.
      </p>
    {/if}

    <div class="mt-4 flex flex-wrap items-center gap-2">
      <Button variant="ghost" disabled={run?.state === 'running'} onclick={retranscribe}>
        <RefreshCw size={14} /> Re-transcribe
      </Button>
      <span class="font-mono text-[0.6875rem] text-muted-foreground">
        base pass{source.hasLargeTranscript ? ' + large pass' : ''}
      </span>
    </div>

    {#if run?.state === 'running'}
      <div class="mt-3">
        <div class="flex items-center gap-2">
          <Badge class="font-mono">{run.stage}</Badge>
          <Spinner class="text-primary" />
          <span class="font-mono text-[0.6875rem] text-muted-foreground">{Math.round(run.durationMs / 1000)}s</span>
        </div>
        {#if run.log.length}
          <pre
            class="mt-1 max-h-24 overflow-auto rounded-lg bg-background p-2 font-mono text-[0.6875rem] whitespace-pre-wrap text-muted-foreground"
            >{run.log.slice(-4).join('\n')}</pre>
        {/if}
      </div>
    {:else if run?.state === 'failed'}
      <div class="mt-3">
        <div class="flex flex-wrap items-center gap-2">
          <Badge variant="destructive" class="font-mono">{run.stage} failed (exit {run.exitCode})</Badge>
          <Button variant="ghost" onclick={retryRun}><RotateCw size={14} /> Retry</Button>
        </div>
        {#if run.log.length}
          <pre
            class="mt-1 max-h-24 overflow-auto rounded-lg bg-background p-2 font-mono text-[0.6875rem] whitespace-pre-wrap text-muted-foreground"
            >{run.log.slice(-6).join('\n')}</pre>
        {/if}
      </div>
    {:else if !source.speech}
      <div class="h-3"></div>
      <Button size="lg" class="w-full" onclick={() => start('detect-speech', false)}>
        <AudioLines size={16} /> Detect which channel has speech
      </Button>
      <p class="mt-2 text-xs text-muted-foreground">
        Compares the two channels first; if they differ, transcribes sampled windows until one confidently-recognised
        word settles each side. Cost does not grow with clip length.
      </p>
    {:else if source.speech.verdict === 'identical'}
      <div class="h-3"></div>
      <p class="text-xs text-muted-foreground">
        Both channels carry the same signal
        {#if source.speech.differenceDb}(L−R at {source.speech.differenceDb} dB){/if} — stereo container, one recording.
        There is no channel to choose, and the two waveforms above are identical because the audio is.
      </p>
      <div class="h-2"></div>
      <Button variant="ghost" onclick={() => start('detect-speech', true)}>
        <RotateCw size={14} /> Try detection again
      </Button>
    {:else if source.speech.left || source.speech.right}
      <div class="h-3"></div>
      <h2 class="mb-1 text-xs font-bold tracking-wider text-muted-foreground uppercase">What each channel heard</h2>
      {#each CHANNELS as ch}
        {@const stats = source.speech[ch]}
        {#if stats}
          <p class="mb-1.5 text-xs text-muted-foreground">
            <b class="text-foreground">{ch}:</b>
            {stats.text ? `“${stats.text}…”` : 'nothing confident'}
          </p>
        {/if}
      {/each}
      <div class="h-2"></div>
      <Button variant="ghost" onclick={() => start('detect-speech', true)}>
        <RotateCw size={14} /> Try detection again
      </Button>
    {/if}
  {/if}
</div>
