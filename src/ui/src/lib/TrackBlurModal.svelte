<script lang="ts">
  import * as Dialog from '$lib/components/ui/dialog'
  import { Range } from '$lib/components/ui/range'
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import Play from '@lucide/svelte/icons/play'
  import Pause from '@lucide/svelte/icons/pause'
  import Undo2 from '@lucide/svelte/icons/undo-2'
  import Redo2 from '@lucide/svelte/icons/redo-2'
  import CirclePlus from '@lucide/svelte/icons/circle-plus'
  import CircleMinus from '@lucide/svelte/icons/circle-minus'
  /**
   * Blur something that moves through a clip. The user taps or circles it on one
   * frame, sees it lit and outlined, and adds to or takes from the selection
   * until it is right. The server then tracks it, filling a bar, and writes a
   * blurred copy of the video, which plays here with the outline on it: Done
   * gives it to the clip, Cancel does not. Where the outline slid off, selecting
   * again from that moment fixes it.
   */
  import * as api from '$lib/api'
  import TrackSelection from '$lib/TrackSelection.svelte'
  import { outlineAt } from '$lib/track-outline'

  interface Props {
    project: string
    clip: api.EditorClip
    /** What to play for a file of the project: its proxy when there is one. */
    srcOf: (file: string) => string
    onclose: () => void
    /** The clip should play `source` with `tracked` (undefined: the footage again). */
    onapply: (source: string, tracked: api.TrackedBlur | undefined) => void
  }

  let { project, clip, srcOf, onclose, onapply }: Props = $props()

  // The modal works on the clip as it was when opened.
  // svelte-ignore state_referenced_locally
  const footage = clip.tracked?.source ?? clip.source
  // svelte-ignore state_referenced_locally
  const start = clip.inTime
  // svelte-ignore state_referenced_locally
  const end = clip.outTime
  // svelte-ignore state_referenced_locally
  const saved = clip.tracked?.seeds.filter((s) => s.t >= start && s.t <= end) ?? []

  const FRAMES = 10
  const step = (end - start) / FRAMES
  // svelte-ignore state_referenced_locally
  const strip = api.publicFileFilmChunkUrl(project, footage, start + step / 2, step, FRAMES)

  let seeds = $state<api.TrackSeed[]>(saved)
  // The blurred copy being checked; '' while selecting on the footage.
  // svelte-ignore state_referenced_locally
  let copy = $state(clip.tracked && saved.length ? clip.source : '')
  // Each tap or circle makes a new selection, on the frame it was made on.
  let history = $state<{ t: number; outline: api.Outline }[]>([])
  let at = $state(-1)
  let add = $state(true)
  let selecting = $state<AbortController | null>(null)
  // svelte-ignore state_referenced_locally
  let blur = $state(clip.tracked?.blur ?? 30)
  let videoEl = $state<HTMLVideoElement | null>(null)
  let ratio = $state(16 / 9)
  let time = $state(start)
  let playing = $state(false)
  let job = $state<api.TrackJob | null>(null)
  // The run whose progress the bar shows; aborting it cancels the tracking.
  let tracking = $state<AbortController | null>(null)
  const working = $derived(tracking !== null)
  // What the copy on screen followed, to draw over it.
  let followed = $state<api.Track | null>(null)
  // The copy plays by itself until the user pauses it.
  let autoplay = true
  let error = $state('')
  let lost = $state<[number, number][]>([])
  // The copy's own proxy is made after the copy; until then its file plays.
  let copyProxy = $state('')
  let closed = false
  const span = Math.max(end - start, 0.001)
  const share = (t: number) => Math.min(Math.max((t - start) / span, 0), 1) * 100

  const src = $derived(copy ? copyProxy || api.publicFileUrl(project, copy) : srcOf(footage))
  const current = $derived(at >= 0 ? history[at] : null)
  // A selection is only of its own frame.
  const here = $derived(current !== null && Math.abs(current.t - time) < 0.03)
  const selected = $derived(here && current && current.outline.length ? current.outline : [])
  const elsewhere = $derived(current !== null && current.outline.length > 0 && !here)
  const overlay = $derived(copy && followed ? outlineAt(seeds, followed, time) : [])
  const clock = (t: number) => {
    const s = Math.max(0, t - start)
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`
  }
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

  function onMeta() {
    if (!videoEl) return
    if (videoEl.videoWidth && videoEl.videoHeight) ratio = videoEl.videoWidth / videoEl.videoHeight
    videoEl.currentTime = time
    if (copy && autoplay) videoEl.play().catch(() => {})
  }

  function seek(t: number) {
    selecting?.abort()
    videoEl?.pause()
    time = Math.min(Math.max(t, start), end)
    if (videoEl) videoEl.currentTime = time
  }

  function scrubStrip(e: PointerEvent) {
    if (working) return
    const bar = e.currentTarget as HTMLElement
    const area = bar.getBoundingClientRect()
    const to = (ev: PointerEvent) => seek(start + ((ev.clientX - area.left) / area.width) * (end - start))
    bar.setPointerCapture(e.pointerId)
    bar.onpointermove = to
    bar.onpointerup = bar.onpointercancel = () => (bar.onpointermove = null)
    to(e)
  }

  function toggle() {
    if (!videoEl) return
    autoplay = !playing
    if (playing) return videoEl.pause()
    selecting?.abort()
    if (time >= end - 0.05) videoEl.currentTime = start
    videoEl.play().catch(() => {})
  }

  // `timeupdate` comes a few times a second, too seldom for an outline that moves.
  $effect(() => {
    if (!playing) return
    let frame = requestAnimationFrame(function tick() {
      frame = requestAnimationFrame(tick)
      if (!videoEl || videoEl.paused) return
      // The copy is checked on a loop; the footage stops at the clip's end.
      if (videoEl.currentTime >= end) {
        if (copy) videoEl.currentTime = start
        else videoEl.pause()
      }
      time = Math.min(videoEl.currentTime, end)
    })
    return () => cancelAnimationFrame(frame)
  })

  /** A copy that runs to the end of the file starts over from the clip's start. */
  function onEnded() {
    if (!videoEl || !copy || !autoplay) return
    videoEl.currentTime = start
    videoEl.play().catch(() => {})
  }

  async function followCopyProxy(file: string) {
    while (!closed && copy === file) {
      const proxy = (await api.getProxies(project).catch(() => [])).find((p) => p.file === file)
      if (proxy?.state === 'ready') return void (copyProxy = api.proxyFileUrl(project, file))
      if (proxy?.state !== 'queued' && proxy?.state !== 'running') return
      await sleep(1500)
    }
  }

  function push(t: number, outline: api.Outline) {
    history = [...history.slice(0, at + 1), { t, outline }]
    at = history.length - 1
  }

  /** One tap or circle on the frame on screen. */
  async function select(gesture: { point: [number, number] } | { loop: [number, number][] }) {
    if (!videoEl || selecting) return
    // Hold the frame: the selection and the tracking start from exactly what is seen.
    videoEl.pause()
    time = Math.min(Math.max(videoEl.currentTime, start), end)
    const t = time
    const before = selected
    // Nothing to take away from yet.
    if (!add && !before.length) return
    const abort = new AbortController()
    selecting = abort
    error = ''
    try {
      const request = { source: footage, t, add, outline: $state.snapshot(before), ...gesture }
      const outline = await api.selectArea(project, request, abort.signal)
      if (!abort.signal.aborted) push(t, outline)
    } catch (e) {
      if (!abort.signal.aborted) error = e instanceof Error ? e.message : String(e)
    } finally {
      if (selecting === abort) selecting = null
    }
  }

  function goTo(i: number) {
    at = i
    if (history[i]) seek(history[i].t)
  }

  /** The seed for a selection: its outline and the box around it. */
  function seedOf(t: number, outline: api.Outline): api.TrackSeed {
    const xs = outline.flat().map((p) => p[0])
    const ys = outline.flat().map((p) => p[1])
    const x = Math.min(...xs)
    const y = Math.min(...ys)
    return { t, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, outline }
  }

  async function track() {
    if (!current || !selected.length) return
    const seed = seedOf(current.t, $state.snapshot(current.outline))
    // A selection made on a frame that already has one replaces it.
    const next = [...seeds.filter((s) => Math.abs(s.t - seed.t) > 0.05), seed]
    const run = new AbortController()
    tracking = run
    error = ''
    job = null
    try {
      const request = { source: footage, start, end, seeds: next, blur, shape: 'outline' as const }
      let state = await api.startTrack(project, request)
      job = state
      while (state.state === 'queued' || state.state === 'running') {
        if (run.signal.aborted) return void api.cancelTrack(project, state.id)
        await sleep(700)
        job = state = await api.getTrack(project, state.id)
      }
      if (run.signal.aborted) return
      if (state.state === 'failed' || !state.file) throw new Error(state.error || 'Tracking failed')
      seeds = next
      lost = state.lost ?? []
      followed = state.track ?? null
      copyProxy = ''
      autoplay = true
      time = start
      copy = state.file
      followCopyProxy(state.file)
    } catch (e) {
      if (!run.signal.aborted) error = e instanceof Error ? e.message : String(e)
    } finally {
      if (tracking === run) tracking = null
    }
  }

  /** Stop the tracking and keep the selection; with nothing running, leave. */
  function cancel() {
    if (tracking) {
      tracking.abort()
      tracking = null
    } else close()
  }

  function fix() {
    videoEl?.pause()
    if (videoEl) time = videoEl.currentTime
    history = []
    at = -1
    add = true
    followed = null
    copy = ''
  }

  function close() {
    closed = true
    tracking?.abort()
    selecting?.abort()
    onclose()
  }

  function use() {
    onapply(copy, { source: footage, start, end, seeds: $state.snapshot(seeds), blur, shape: 'outline' })
    close()
  }

  function remove() {
    onapply(footage, undefined)
    close()
  }
</script>

<Dialog.Root
  open
  onOpenChange={(open) => {
    if (!open) close()
  }}
>
  <Dialog.Content
    showCloseButton={false}
    class="dark flex h-dvh max-h-dvh w-full max-w-full flex-col gap-3 rounded-none bg-[#0b0e13] px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-white sm:h-[92dvh] sm:max-w-3xl sm:rounded-xl"
  >
    <div class="grid grid-cols-[1fr_auto_1fr] items-center">
      <Button variant="ghost" class="justify-self-start px-2 text-base" onclick={cancel}>Cancel</Button>
      <Dialog.Title class="text-base font-semibold">Blur area</Dialog.Title>
      {#if clip.tracked}
        <Button variant="ghost" size="sm" class="justify-self-end" onclick={remove} disabled={working}>
          Remove blur
        </Button>
      {/if}
    </div>
    <p class="text-xs text-white/60">
      {#if copy}
        Watch the whole clip. The outline can slide onto something else without saying so; where it does, pause and fix
        it from there.
      {:else if selected.length}
        What is lit and outlined in red is what gets tracked. Use + and − until it is right.
      {:else}
        Tap what you want to blur, or draw a circle around it.
      {/if}
    </p>

    <!-- The picture takes what height is left, at its own shape. -->
    <div class="flex min-h-0 flex-1 items-center justify-center" style="container-type:size">
      <div class="relative" style="width:min(100cqw, calc(100cqh * {ratio}));aspect-ratio:{ratio}">
        <!-- svelte-ignore a11y_media_has_caption -->
        <video
          bind:this={videoEl}
          {src}
          class="absolute inset-0 h-full w-full object-fill"
          muted
          playsinline
          preload="auto"
          onloadedmetadata={onMeta}
          onended={onEnded}
          onplay={() => (playing = true)}
          onpause={() => (playing = false)}
        ></video>
        {#if !copy}
          <TrackSelection
            outline={selected}
            locked={working || selecting !== null}
            ontap={(point) => select({ point })}
            onloop={(loop) => select({ loop })}
          />
        {:else if overlay.length}
          <div class="pointer-events-none absolute inset-0">
            <TrackSelection outline={overlay} locked shade={0.45} />
          </div>
        {/if}
        {#if selecting || working}
          <p
            class="pointer-events-none absolute bottom-2 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/80 px-3 py-1 text-xs whitespace-nowrap"
            role="status"
          >
            <Spinner class="size-3.5" />
            {#if selecting}
              Outlining
            {:else}
              {job?.state === 'running' ? `Tracking ${Math.round((job.progress ?? 0) * 100)}%` : 'Waiting'}
            {/if}
          </p>
        {:else if elsewhere && !copy && !playing}
          <Button
            size="sm"
            variant="secondary"
            class="absolute bottom-2 left-1/2 -translate-x-1/2"
            onclick={() => current && seek(current.t)}
          >
            Back to your selection
          </Button>
        {/if}
      </div>
    </div>

    {#if error}<p class="text-sm text-destructive">{error}</p>{/if}
    {#if copy && lost.length}
      <p class="text-xs text-destructive">
        Lost it at
        {#each lost.slice(0, 4) as [from, to] (from)}
          <button class="mr-2 underline" onclick={() => seek(from)}>{clock(from)} to {clock(to)}</button>
        {/each}
      </p>
    {/if}

    <div class="grid grid-cols-[1fr_auto_1fr] items-center">
      <Button
        variant="ghost"
        size="icon"
        class="justify-self-start"
        onclick={toggle}
        aria-label={playing ? 'Pause' : 'Play'}
        disabled={working}
      >
        {#if playing}<Pause size={18} />{:else}<Play size={18} />{/if}
      </Button>
      <p class="text-center font-mono text-xs leading-tight">
        {clock(time)}<br /><span class="text-white/60">{clock(end)}</span>
      </p>
      <div class="flex justify-self-end">
        {#if !copy}
          <Button
            variant="ghost"
            size="icon"
            onclick={() => goTo(at - 1)}
            disabled={working || selecting !== null || at < 0}
            aria-label="Undo"
          >
            <Undo2 size={20} />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onclick={() => goTo(at + 1)}
            disabled={working || selecting !== null || at >= history.length - 1}
            aria-label="Redo"
          >
            <Redo2 size={20} />
          </Button>
        {/if}
      </div>
    </div>

    <!-- The scrubber, which fills as the tracking goes and stays filled where it was followed. -->
    <div class="relative h-4 shrink-0">
      {#if working || copy}
        <div
          class="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 overflow-hidden rounded-full bg-white/15"
          role="progressbar"
          aria-label="Tracking"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow={working ? Math.round((job?.progress ?? 0) * 100) : 100}
        >
          <div
            class="h-full bg-green-500 transition-[width] duration-700 ease-linear"
            style="width:{working ? (job?.progress ?? 0) * 100 : 100}%"
          ></div>
          {#if copy}
            {#each lost as [from, to] (from)}
              <div
                class="absolute inset-y-0 bg-red-500"
                style="left:{share(from)}%;width:{share(to) - share(from)}%"
              ></div>
            {/each}
          {/if}
        </div>
      {/if}
      <Range
        class="absolute inset-0 {working || copy ? 'opacity-0' : ''}"
        min={start}
        max={end}
        step="0.04"
        value={time}
        oninput={(e) => seek(Number(e.currentTarget.value))}
        disabled={working}
        aria-label="Scrub"
      />
    </div>
    <div
      class="relative h-12 shrink-0 cursor-pointer touch-none overflow-hidden rounded-md bg-white/10 bg-no-repeat"
      style="background-image:url('{strip}');background-size:100% 100%"
      data-no-swipe
      role="presentation"
      onpointerdown={scrubStrip}
    >
      <span
        class="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-white"
        style="left:clamp(2px, {share(time)}%, calc(100% - 2px))"
      ></span>
    </div>

    {#if !copy}
      <label class="flex items-center gap-3 text-xs">
        Blur strength
        <Range
          class="flex-1"
          min="5"
          max="80"
          step="1"
          value={blur}
          oninput={(e) => (blur = Number(e.currentTarget.value))}
          disabled={working}
        />
      </label>
      <div class="flex items-center gap-3">
        {#each
          [
            { value: true, label: 'Add to selection', icon: CirclePlus },
            { value: false, label: 'Take away from selection', icon: CircleMinus },
          ] as mode (mode.label)
        }
          <button
            class="flex size-14 items-center justify-center rounded-xl border-2 bg-white/10 {add === mode.value
              ? 'border-yellow-400'
              : 'border-transparent'}"
            onclick={() => (add = mode.value)}
            aria-label={mode.label}
            aria-pressed={add === mode.value}
          >
            <mode.icon size={24} />
          </button>
        {/each}
        <button
          class="ml-auto h-14 rounded-full bg-white px-7 text-base font-medium text-black disabled:opacity-40"
          onclick={track}
          disabled={working || selecting !== null || !selected.length}
        >
          Track object
        </button>
      </div>
    {:else}
      <div class="flex justify-between gap-3">
        <Button variant="ghost" class="h-14 rounded-full px-6 text-base" onclick={fix}>Fix from here</Button>
        <button class="h-14 rounded-full bg-white px-9 text-base font-medium text-black" onclick={use}>Done</button>
      </div>
    {/if}
  </Dialog.Content>
</Dialog.Root>
