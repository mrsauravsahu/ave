<script lang="ts">
  import * as Dialog from '$lib/components/ui/dialog'
  import { Range } from '$lib/components/ui/range'
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import Play from '@lucide/svelte/icons/play'
  import Pause from '@lucide/svelte/icons/pause'
  import X from '@lucide/svelte/icons/x'
  /**
   * Blur something that moves through a clip. The user outlines it on one frame
   * and confirms it, then the server tracks it and writes a blurred copy of the
   * video, which they check here before the clip uses it. Where the box slid off,
   * another one from that moment fixes it.
   */
  import * as api from '$lib/api'
  import TrackBox from '$lib/TrackBox.svelte'
  import type { Box } from '$lib/crop-box'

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

  let seeds = $state<api.TrackSeed[]>(saved)
  // The blurred copy being checked; '' while boxing the footage.
  // svelte-ignore state_referenced_locally
  let copy = $state(clip.tracked && saved.length ? clip.source : '')
  let box = $state<Box>({ x: 0.4, y: 0.4, width: 0.2, height: 0.2 })
  // svelte-ignore state_referenced_locally
  let blur = $state(clip.tracked?.blur ?? 30)
  // svelte-ignore state_referenced_locally
  let shape = $state<'rect' | 'ellipse'>(clip.tracked?.shape ?? 'rect')
  let videoEl = $state<HTMLVideoElement | null>(null)
  let aspect = $state('16 / 9')
  let time = $state(start)
  let playing = $state(false)
  let job = $state<api.TrackJob | null>(null)
  let working = $state(false)
  // The outline is held still on its frame until the user says it is the right one.
  let confirming = $state(false)
  let error = $state('')
  let lost = $state<[number, number][]>([])
  // The copy's own proxy is made after the copy; until then its file plays.
  let copyProxy = $state('')
  let closed = false

  const src = $derived(copy ? copyProxy || api.publicFileUrl(project, copy) : srcOf(footage))
  const clock = (t: number) => `${(t - start).toFixed(1)} s`
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

  function onMeta() {
    if (!videoEl) return
    if (videoEl.videoWidth && videoEl.videoHeight) aspect = `${videoEl.videoWidth} / ${videoEl.videoHeight}`
    videoEl.currentTime = time
  }

  function seek(t: number) {
    videoEl?.pause()
    time = t
    if (videoEl) videoEl.currentTime = t
  }

  /** Hold the frame on screen: tracking starts from exactly what the outline is seen on. */
  function confirm() {
    if (!videoEl) return
    videoEl.pause()
    time = Math.min(Math.max(videoEl.currentTime, start), end)
    error = ''
    confirming = true
  }

  function toggle() {
    if (!videoEl) return
    if (playing) return videoEl.pause()
    if (time >= end - 0.05) videoEl.currentTime = start
    videoEl.play().catch(() => {})
  }

  function onTime() {
    if (!videoEl || videoEl.paused) return
    time = videoEl.currentTime
    if (time >= end) videoEl.pause()
  }

  async function followCopyProxy(file: string) {
    while (!closed && copy === file) {
      const proxy = (await api.getProxies(project).catch(() => [])).find((p) => p.file === file)
      if (proxy?.state === 'ready') return void (copyProxy = api.proxyFileUrl(project, file))
      if (proxy?.state !== 'queued' && proxy?.state !== 'running') return
      await sleep(1500)
    }
  }

  async function run() {
    const seed = { t: time, x: box.x, y: box.y, w: box.width, h: box.height }
    // A box drawn on a frame that already has one replaces it.
    const next = [...seeds.filter((s) => Math.abs(s.t - time) > 0.05), seed]
    working = true
    confirming = false
    error = ''
    job = null
    try {
      let current = await api.startTrack(project, { source: footage, start, end, seeds: next, blur, shape })
      job = current
      while (current.state === 'queued' || current.state === 'running') {
        if (closed) return void api.cancelTrack(project, current.id)
        await sleep(700)
        job = current = await api.getTrack(project, current.id)
      }
      if (current.state === 'failed' || !current.file) throw new Error(current.error || 'Tracking failed')
      seeds = next
      lost = current.lost ?? []
      copyProxy = ''
      copy = current.file
      followCopyProxy(current.file)
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    } finally {
      working = false
    }
  }

  function fix() {
    videoEl?.pause()
    if (videoEl) time = videoEl.currentTime
    copy = ''
  }

  function close() {
    closed = true
    onclose()
  }

  function use() {
    onapply(copy, { source: footage, start, end, seeds: $state.snapshot(seeds), blur, shape })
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
  <Dialog.Content drawer showCloseButton={false} class="block max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
    <Dialog.Title class="text-base font-semibold">Blur a moving area</Dialog.Title>
    <p class="mt-1 text-xs text-muted-foreground">
      {#if copy}
        Watch the whole clip. The box can slide onto something else without saying so; where it does, pause and fix it
        from there.
      {:else if confirming}
        Is the red outline on what you want to track? Tracking goes both ways from this frame.
      {:else}
        On any frame, drag to outline what to hide, or move and resize the red outline.
      {/if}
    </p>

    <div class="mt-3 flex justify-center bg-black">
      <div class="relative max-h-[55dvh] w-full" style="aspect-ratio:{aspect};max-width:calc(55dvh * ({aspect}))">
        <!-- svelte-ignore a11y_media_has_caption -->
        <video
          bind:this={videoEl}
          {src}
          class="absolute inset-0 h-full w-full object-fill"
          muted
          playsinline
          preload="auto"
          onloadedmetadata={onMeta}
          ontimeupdate={onTime}
          onplay={() => (playing = true)}
          onpause={() => (playing = false)}
        ></video>
        {#if !copy}
          <TrackBox
            {box}
            round={shape === 'ellipse'}
            locked={confirming || working}
            onchange={(b) => (box = b)}
          />
        {/if}
      </div>
    </div>

    <div class="mt-3 flex items-center gap-2">
      <Button variant="ghost" size="sm" onclick={toggle} aria-label={playing ? 'Pause' : 'Play'} disabled={working || confirming}>
        {#if playing}<Pause size={14} />{:else}<Play size={14} />{/if}
      </Button>
      <Range
        class="w-full"
        min={start}
        max={end}
        step="0.04"
        value={time}
        oninput={(e) => seek(Number(e.currentTarget.value))}
        disabled={working || confirming}
        aria-label="Scrub"
      />
      <span class="w-14 shrink-0 text-right font-mono text-[0.6875rem] text-muted-foreground">{clock(time)}</span>
    </div>

    {#if !copy}
      <div class="mt-2 flex flex-wrap items-center gap-3 text-xs">
        <label class="flex flex-1 items-center gap-2">
          Strength
          <Range
            class="w-full"
            min="5"
            max="80"
            step="1"
            value={blur}
            oninput={(e) => (blur = Number(e.currentTarget.value))}
          />
        </label>
        {#each ['rect', 'ellipse'] as const as s (s)}
          <Button variant={shape === s ? 'default' : 'ghost'} size="sm" onclick={() => (shape = s)}>
            {s === 'rect' ? 'Rectangle' : 'Ellipse'}
          </Button>
        {/each}
      </div>
    {:else if lost.length}
      <p class="mt-2 text-xs text-destructive">
        Lost the box at
        {#each lost.slice(0, 4) as [from, to] (from)}
          <button class="mr-2 underline" onclick={() => seek(from)}>{clock(from)} to {clock(to)}</button>
        {/each}
      </p>
    {/if}

    {#if working}
      <p class="mt-2 flex items-center gap-2 text-sm">
        <Spinner class="size-3.5" />
        {job?.state === 'running' ? `${Math.round((job.progress ?? 0) * 100)}%` : 'Waiting'}
      </p>
    {/if}
    {#if error}<p class="mt-2 text-sm text-destructive">{error}</p>{/if}

    <div class="mt-4 flex flex-wrap justify-end gap-2">
      {#if clip.tracked}
        <Button variant="ghost" class="mr-auto" onclick={remove} disabled={working}>Remove blur</Button>
      {/if}
      <Button variant="ghost" onclick={close}><X size={14} /> Cancel</Button>
      {#if copy}
        <Button variant="ghost" onclick={fix}>Fix from here</Button>
        <Button onclick={use}>Use this</Button>
      {:else if confirming}
        <Button variant="ghost" onclick={() => (confirming = false)}>Change</Button>
        <Button onclick={run}>{seeds.length ? 'Track again' : 'Track this'}</Button>
      {:else}
        <Button onclick={confirm} disabled={working}>Confirm selection</Button>
      {/if}
    </div>
  </Dialog.Content>
</Dialog.Root>
