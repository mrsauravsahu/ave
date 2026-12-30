<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import { Button } from '$lib/components/ui/button'
  import { ButtonGroup } from '$lib/components/ui/button-group'
  import { Checkbox } from '$lib/components/ui/checkbox'
  import { Badge } from '$lib/components/ui/badge'
  import { Progress } from '$lib/components/ui/progress'
  import Activity from '@lucide/svelte/icons/activity'
  import Mic from '@lucide/svelte/icons/mic'
  import Play from '@lucide/svelte/icons/play'
  import Maximize from '@lucide/svelte/icons/maximize'
  import X from '@lucide/svelte/icons/x'
  import { onDestroy, onMount, tick } from 'svelte'
  import Clapperboard from '@lucide/svelte/icons/clapperboard'
  import { aiEnabled } from '$lib/servers.svelte'
  import {
    getReelJobs,
    getSourceMoments,
    sourceFrameUrl,
    sourceProxyUrl,
    startReels,
    type Moment,
    type ReelJob,
  } from '$lib/api'

  // Every moment the index found in one ingested clip: whole spoken thoughts and
  // action peaks. Reels pick from these; this shows all of them, so a moment a
  // reel left out is still there to look at and play.
  let {
    clip,
    player = null,
    onbuild,
    building = false,
    buildLabel = 'Build moments',
    busyLabel = 'Building…',
    emptyText = '',
  }: {
    clip: string
    player?: HTMLVideoElement | null
    onbuild?: () => void
    building?: boolean
    buildLabel?: string
    busyLabel?: string
    emptyText?: string
  } = $props()

  let moments = $state<Moment[] | null>(null)
  let error = $state('')
  let kind = $state<'all' | 'speech' | 'action'>('all')
  let order = $state<'time' | 'score'>('time')
  // The moment playing now; the player is paused when it reaches its end.
  let playing = $state<string | null>(null)

  // Ticked moments, and the reels the clip has (to mark the moments they play).
  let picked = $state<Set<string>>(new Set())
  let jobs = $state<ReelJob[]>([])
  let busy = $state(false)
  let poll: ReturnType<typeof setInterval> | null = null

  async function loadJobs() {
    if (!aiEnabled()) return
    try {
      jobs = (await getReelJobs(clip)).jobs
    } catch {
      /* the reels panel above shows the error */
    }
    const live = jobs[0] && (jobs[0].status === 'queued' || jobs[0].status === 'running')
    if (live && !poll) poll = setInterval(loadJobs, 2500)
    if (!live && poll) {
      clearInterval(poll)
      poll = null
    }
  }

  onMount(() => {
    ;(async () => {
      try {
        moments = await getSourceMoments(clip)
      } catch {
        // No index yet (an older clip): the Clip type card above offers to build it.
        moments = []
      }
    })()
    loadJobs()
    window.addEventListener('ave:reels-changed', loadJobs)
  })
  onDestroy(() => {
    if (poll) clearInterval(poll)
    window.removeEventListener('ave:reels-changed', loadJobs)
  })

  // The reels on show are the newest finished run's. A moment is used by the reels
  // that play at least half of it (a reel's spoken cut is the model's own span, not
  // the index moment, so the ids alone would miss most talk).
  const ready = $derived(jobs.find((j) => j.status === 'completed') ?? null)
  const pending = $derived(jobs[0] && (jobs[0].status === 'queued' || jobs[0].status === 'running') ? jobs[0] : null)
  function usedBy(m: Moment): string[] {
    return (ready?.edits ?? [])
      .filter((e) => {
        if (e.moments?.includes(m.id)) return true
        return (e.ranges ?? []).some(([a, b]) => Math.min(b, m.end) - Math.max(a, m.start) >= m.duration / 2)
      })
      .map((e) => e.name)
  }

  function toggle(id: string) {
    const next = new Set(picked)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    picked = next
  }

  async function makeReel() {
    busy = true
    error = ''
    try {
      // In the order they happen in the clip, which is the order they play.
      const ids = (moments ?? [])
        .filter((m) => picked.has(m.id))
        .sort((a, b) => a.start - b.start)
        .map((m) => m.id)
      await startReels(clip, { moments: ids })
      picked = new Set()
      window.dispatchEvent(new Event('ave:reels-changed'))
      await loadJobs()
    } catch (e: any) {
      error = e.message
    } finally {
      busy = false
    }
  }

  const counts = $derived({
    speech: moments?.filter((m) => m.kind === 'speech').length ?? 0,
    action: moments?.filter((m) => m.kind === 'action').length ?? 0,
  })

  const shown = $derived(
    (moments ?? [])
      .filter((m) => kind === 'all' || m.kind === kind)
      .sort((a, b) => (order === 'score' ? b.score - a.score : a.start - b.start)),
  )

  function mmss(s: number) {
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  }

  // A player of its own in this card (the page's big one is scrolled away by the
  // time you are down the list): native controls give pause, seek and full screen.
  let mini = $state<HTMLVideoElement | null>(null)
  let current = $state<Moment | null>(null)

  async function play(m: Moment) {
    player?.pause()
    current = m
    playing = m.id
    await tick()
    if (!mini) return
    mini.currentTime = m.start
    mini.play().catch((e) => (error = e.message))
  }

  // Pause at the end of the moment when playback reaches it (a seek past it is left alone).
  function onTime() {
    if (mini && current && mini.currentTime >= current.end && mini.currentTime < current.end + 1.5) {
      mini.pause()
      playing = null
    }
  }

  function closeMini() {
    mini?.pause()
    current = null
    playing = null
  }

  function fullscreen() {
    // iPhone Safari has no requestFullscreen; its video has its own call instead.
    const video = mini as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    if (video?.requestFullscreen) video.requestFullscreen().catch((e) => (error = e.message))
    else video?.webkitEnterFullscreen?.()
  }
</script>

<div class="rounded-lg border border-border bg-muted p-3">
  <div class="mb-2 flex flex-wrap items-center gap-2">
    <h2 class="text-xs font-bold tracking-wider text-muted-foreground uppercase">Moments</h2>
    {#if moments?.length}
      <span class="text-xs text-muted-foreground">{counts.speech} spoken · {counts.action} action</span>
    {/if}
  </div>

  {#if moments === null}
    <p class="text-xs text-muted-foreground">Loading…</p>
  {:else if !moments.length}
    <EmptyState
      compact
      icon={Activity}
      title="No moments yet"
      description={
        emptyText ||
        "Building them reads the clip's speech and motion, and uses its transcript. If the clip was never transcribed, use Re-transcribe at the bottom of the page first."
      }
    >
      {#if onbuild}
        <Button variant="outline" size="sm" disabled={building} onclick={onbuild}>
          {building ? busyLabel : buildLabel}
        </Button>
      {/if}
    </EmptyState>
  {:else}
    <div class="mb-2 flex flex-wrap items-center gap-2">
      <ButtonGroup>
        {#each ['all', 'speech', 'action'] as k}
          <Button variant={kind === k ? 'default' : 'secondary'} size="xs" onclick={() => (kind = k as typeof kind)}>
            {k}
          </Button>
        {/each}
      </ButtonGroup>
      <ButtonGroup>
        {#each ['time', 'score'] as o}
          <Button variant={order === o ? 'default' : 'secondary'} size="xs" onclick={() => (order = o as typeof order)}>
            by {o}
          </Button>
        {/each}
      </ButtonGroup>
    </div>
    {#if aiEnabled()}
      <div class="mb-2 flex flex-wrap items-center gap-2">
        <Button size="xs" disabled={!picked.size || busy || !!pending} onclick={makeReel}>
          <Clapperboard size={12} /> Make a reel from {picked.size || 'picked'} moment{picked.size === 1 ? '' : 's'}
        </Button>
        {#if picked.size}
          <Button variant="ghost" size="xs" onclick={() => (picked = new Set())}>Clear</Button>
        {/if}
        {#if pending}
          <span class="text-xs text-muted-foreground">Reels are being made ({pending.step ?? 'queued'})…</span>
        {/if}
      </div>
    {/if}
    {#if error}<p class="mb-1 text-xs whitespace-pre-wrap text-destructive">{error}</p>{/if}
    {#if current}
      <div class="mb-2 overflow-hidden rounded-lg bg-black">
        <video
          bind:this={mini}
          class="mx-auto block max-h-72 w-full"
          src={sourceProxyUrl(clip)}
          controls
          playsinline
          preload="metadata"
          ontimeupdate={onTime}
          onended={() => (playing = null)}
        ></video>
        <div class="flex items-center justify-between gap-2 bg-background px-2 py-1 text-xs">
          <span class="font-mono">{mmss(current.start)}–{mmss(current.end)}</span>
          <span class="flex gap-1">
            <Button variant="ghost" size="xs" onclick={() => play(current!)}>Replay</Button>
            <Button variant="ghost" size="xs" onclick={fullscreen}><Maximize size={12} /> Full screen</Button>
            <Button
              variant="ghost"
              size="icon-xs"
              class="rounded-full"
              aria-label="Close the player"
              onclick={closeMini}
            >
              <X size={12} />
            </Button>
          </span>
        </div>
      </div>
    {/if}
    <ul class="flex max-h-96 flex-col gap-1 overflow-y-auto">
      {#each shown as m (m.id)}
        <li
          class="flex items-start gap-2 rounded-lg border border-border p-2 {playing === m.id ? 'bg-primary/10' : ''}"
        >
          {#if aiEnabled()}
            <Checkbox
              class="mt-1.5"
              aria-label="Use this moment in a reel"
              checked={picked.has(m.id)}
              onCheckedChange={() => toggle(m.id)}
            />
          {/if}
          <Button
            variant="ghost"
            size="icon-xs"
            class="rounded-full mt-0.5"
            aria-label="Play this moment"
            onclick={() => play(m)}
          >
            <Play size={14} />
          </Button>
          <!-- Video: what it looks like, from the middle of the moment. -->
          <img
            class="h-14 w-24 shrink-0 rounded bg-black object-cover"
            src={sourceFrameUrl(clip, (m.start + m.end) / 2)}
            alt=""
            loading="lazy"
          />
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2 text-[0.6875rem] text-muted-foreground">
              {#if m.kind === 'speech'}<Mic size={12} />{:else}<Activity size={12} />{/if}
              <span class="font-mono">{mmss(m.start)}–{mmss(m.end)}</span>
              <span>{m.duration.toFixed(1)}s</span>
              <Badge variant="secondary" class="h-4 px-1.5 text-[0.625rem]">score {m.score.toFixed(2)}</Badge>
              {#if usedBy(m).length}
                <Badge variant="success" class="h-4 px-1.5 text-[0.625rem]" title={usedBy(m).join(', ')}>
                  in a reel
                </Badge>
              {/if}
            </div>
            <!-- Audio: what was said, or for an action peak how loud it is and how much moves. -->
            {#if m.text}
              <p class="text-sm">{m.text}</p>
            {:else if m.loudness != null}
              <div class="mt-1 flex items-center gap-3 text-[0.6875rem] text-muted-foreground">
                <span class="flex items-center gap-1">sound <Progress class="w-14" value={m.loudness} max={1} /></span>
                <span class="flex items-center gap-1">
                  motion <Progress class="w-14" value={Math.min(1, (m.motion ?? 0) * 5)} max={1} />
                </span>
              </div>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>
