<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import Film from '@lucide/svelte/icons/film'
  import { Button } from '$lib/components/ui/button'
  import Pause from '@lucide/svelte/icons/pause'
  import Play from '@lucide/svelte/icons/play'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import Check from '@lucide/svelte/icons/check'
  import LoaderCircle from '@lucide/svelte/icons/loader-circle'
  import Plus from '@lucide/svelte/icons/plus'
  import Scissors from '@lucide/svelte/icons/scissors'
  import { onMount } from 'svelte'
  import { loadFont } from '$lib/fonts'
  import { page } from '$app/state'
  import * as api from '$lib/api'

  const name = $derived(page.params.name ?? '')

  let status = $state<api.ProjectStatus | null>(null)
  let config = $state<api.ProjectConfig | null>(null)
  let videoEl = $state<HTMLVideoElement | null>(null)
  let playing = $state(false)
  let currentTime = $state(0)
  let duration = $state(0)
  let activeSegment = $state<api.Segment | null>(null)
  let segmentsEl = $state<HTMLDivElement | null>(null)
  let addedSegments = $state<Set<number>>(new Set())
  let addingSegment = $state<number | null>(null)

  const isVertical = $derived(config?.composition ? config.composition.height > config.composition.width : false)

  const segments = $derived(status?.videos?.flatMap((v) => v.segments ?? []) ?? [])

  const videoFile = $derived(status?.videos?.[0]?.name ?? null)
  const videoUrl = $derived(videoFile ? api.publicFileUrl(name, videoFile) : null)
  const vttUrl = $derived(videoFile ? api.subtitleVttUrl(name, videoFile) : null)

  // CSS for ::cue built from config.mlt subtitle style
  const cueCss = $derived(buildCueCss(config?.subtitleStyle))
  $effect(() => {
    loadFont(config?.subtitleStyle?.fontFamily)
  })

  function buildCueCss(s: api.SubtitleStyle | undefined): string {
    if (!s) return ''
    const parts: string[] = []
    if (s.fontFamily) parts.push(`font-family: "${s.fontFamily}", sans-serif`)
    if (s.color) parts.push(`color: ${s.color}`)
    if (s.outlineColor) {
      const o = s.outlineColor
      parts.push(`text-shadow: -1px -1px 0 ${o}, 1px -1px 0 ${o}, -1px 1px 0 ${o}, 1px 1px 0 ${o}`)
    }
    return parts.join('; ')
  }

  function formatTime(s: number): string {
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const sec = Math.floor(s % 60)
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
    return `${m}:${String(sec).padStart(2, '0')}`
  }

  function seekToSegment(seg: api.Segment) {
    if (!videoEl) return
    videoEl.currentTime = seg.start
    activeSegment = seg
    videoEl.play()
    playing = true
    // Scroll the chip into view
    setTimeout(() => {
      segmentsEl
        ?.querySelector<HTMLElement>(`[data-index="${seg.index}"]`)
        ?.scrollIntoView({ inline: 'center', behavior: 'smooth' })
    }, 50)
  }

  function togglePlay() {
    if (!videoEl) return
    if (videoEl.paused) {
      videoEl.play()
      playing = true
    } else {
      videoEl.pause()
      playing = false
    }
  }

  function onTimeUpdate() {
    if (!videoEl) return
    currentTime = videoEl.currentTime
    const current = segments.find((s) => currentTime >= s.start && currentTime <= s.end)
    if (current && current.index !== activeSegment?.index) {
      activeSegment = current
      segmentsEl
        ?.querySelector<HTMLElement>(`[data-index="${current.index}"]`)
        ?.scrollIntoView({ inline: 'center', behavior: 'smooth' })
    }
  }

  function onLoadedMetadata() {
    if (videoEl) duration = videoEl.duration
  }

  function onPause() {
    playing = false
  }
  function onPlay() {
    playing = true
  }

  function seekFromBar(e: MouseEvent) {
    if (!videoEl || !duration) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const pct = (e.clientX - rect.left) / rect.width
    videoEl.currentTime = pct * duration
  }

  // Percentage helpers for the progress bar
  function segLeft(seg: api.Segment): string {
    return duration ? `${(seg.start / duration) * 100}%` : '0%'
  }
  function segWidth(seg: api.Segment): string {
    return duration ? `${(seg.duration / duration) * 100}%` : '0%'
  }
  function dotLeft(): string {
    return duration ? `${(currentTime / duration) * 100}%` : '0%'
  }

  // Inject dynamic ::cue style so we can use Bowlby One + colors from config.mlt
  let cueStyleEl: HTMLStyleElement | null = null
  $effect(() => {
    if (!cueCss) return
    if (!cueStyleEl) {
      cueStyleEl = document.createElement('style')
      document.head.appendChild(cueStyleEl)
    }
    cueStyleEl.textContent = `::cue { background: transparent; ${cueCss} }`
    return () => {
      cueStyleEl?.remove()
      cueStyleEl = null
    }
  })

  async function addSegmentToEditor(seg: api.Segment) {
    if (!videoFile || addingSegment === seg.index) return
    addingSegment = seg.index
    try {
      const current = await api.getEditorState(name)
      current.clips.push({
        id: `clip-${Date.now()}`,
        source: videoFile,
        inTime: seg.start,
        outTime: seg.end,
      })
      await api.saveEditorState(name, current)
      addedSegments = new Set([...addedSegments, seg.index])
    } finally {
      addingSegment = null
    }
  }

  onMount(async () => {
    ;[status, config] = await Promise.all([api.getStatus(name), api.getConfig(name).catch(() => null)])
  })
</script>

<div
  class="app-screen fixed inset-0 z-50 flex flex-col overflow-hidden bg-background pb-[env(safe-area-inset-bottom)] text-foreground"
>
  <!-- Header -->
  <header
    class="flex shrink-0 items-center gap-2 border-b border-border bg-background px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:px-4"
  >
    <Button variant="ghost" size="icon" href="/project/{name}" aria-label="Back to {name}">
      <ArrowLeft size={18} />
    </Button>
    <h1 class="text-lg font-semibold tracking-tight">Preview</h1>
    <span class="truncate font-mono text-[0.6875rem] text-muted-foreground">{name}</span>
    <span class="flex-1"></span>
    <Button variant="secondary" href="/project/{name}/editor">
      <Scissors size={14} /><span class="hidden sm:inline">Editor</span>{addedSegments.size > 0
        ? ` (${addedSegments.size})`
        : ''}
    </Button>
  </header>

  <!-- Video -->
  <div class="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-3">
    {#if videoUrl}
      <div class="flex max-h-full max-w-full items-center justify-center {isVertical ? 'max-w-[min(45%,300px)]' : ''}">
        <!-- svelte-ignore a11y_media_has_caption -->
        <video
          bind:this={videoEl}
          class="block h-auto max-h-full w-auto max-w-full rounded-lg bg-black object-contain"
          src={videoUrl}
          ontimeupdate={onTimeUpdate}
          onloadedmetadata={onLoadedMetadata}
          onpause={onPause}
          onplay={onPlay}
          playsinline
        >
          {#if vttUrl}
            <track kind="subtitles" src={vttUrl} default label="Subtitles" />
          {/if}
        </video>
      </div>
    {:else}
      <div class="w-full max-w-sm p-4">
        <EmptyState icon={Film} title="No video to preview" description="Upload a video to this project first." />
      </div>
    {/if}
  </div>

  <!-- Controls: play button + progress bar -->
  <div class="flex shrink-0 items-center gap-2.5 border-t border-border bg-card px-3 py-2.5 sm:px-4">
    <Button
      variant="ghost"
      size="icon"
      class="rounded-full shrink-0"
      onclick={togglePlay}
      disabled={!videoUrl}
      aria-label={playing ? 'Pause' : 'Play'}
    >
      {#if playing}
        <Pause size={16} aria-hidden="true" />
      {:else}
        <Play size={16} aria-hidden="true" />
      {/if}
    </Button>

    <!-- Progress bar -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="relative h-1 flex-1 cursor-pointer bg-muted"
      onclick={seekFromBar}
      role="slider"
      aria-label="Seek"
      tabindex="0"
    >
      <!-- Segment highlight regions -->
      {#each segments as seg}
        <div
          class="pointer-events-none absolute top-0 h-full bg-warning/75"
          style="left: {segLeft(seg)}; width: {segWidth(seg)};"
        ></div>
      {/each}
      <!-- Playhead -->
      {#if duration > 0}
        <div
          class="pointer-events-none absolute -top-[3px] -bottom-[3px] w-0.5 -translate-x-1/2 bg-primary transition-[left] duration-100 ease-linear"
          style="left: {dotLeft()};"
        ></div>
      {/if}
    </div>

    <span class="shrink-0 font-mono text-[0.6875rem] tabular-nums whitespace-nowrap text-muted-foreground">
      {formatTime(currentTime)}{duration ? ` / ${formatTime(duration)}` : ''}
    </span>
  </div>

  <!-- Segments strip -->
  <div
    bind:this={segmentsEl}
    class="flex h-24 shrink-0 items-stretch gap-2 overflow-x-auto overflow-y-hidden border-t border-border bg-background px-3 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:h-[110px] sm:px-4"
  >
    {#if segments.length === 0}
      <p class="m-auto text-xs text-muted-foreground/80">No key moments extracted yet.</p>
    {:else}
      {#each segments as seg}
        <div
          class="flex w-45 shrink-0 overflow-hidden rounded-lg border transition-colors {activeSegment?.index ===
          seg.index
            ? 'border-primary bg-primary/10'
            : 'border-border bg-card hover:border-primary/50'}"
        >
          <button
            class="flex min-w-0 flex-1 flex-col justify-between bg-transparent px-2.5 py-2 text-left hover:bg-accent"
            onclick={() => seekToSegment(seg)}
            title={seg.text}
          >
            <span class="flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
              <span class="text-[0.59375rem] text-muted-foreground/80">#{seg.index}</span>
              <span class="text-[0.625rem] font-bold tracking-wide text-primary">{formatTime(seg.start)}</span>
              <span class="text-[0.59375rem] text-muted-foreground">{seg.duration.toFixed(1)}s</span>
            </span>
            <span class="line-clamp-2 text-xs leading-snug">
              {seg.preview.slice(0, 60)}{seg.preview.length > 60 ? '…' : ''}
            </span>
          </button>
          <button
            class="w-7 shrink-0 border-l border-border text-base font-extrabold transition-colors {addedSegments.has(
              seg.index,
            )
              ? 'bg-success/15 text-success'
              : 'bg-muted text-primary enabled:hover:bg-primary enabled:hover:text-primary-foreground'} disabled:opacity-50"
            onclick={() => addSegmentToEditor(seg)}
            disabled={addingSegment === seg.index}
            title="Add to editor"
          >
            {#if addedSegments.has(seg.index)}
              <Check size={14} />
            {:else if addingSegment === seg.index}
              <LoaderCircle size={14} class="animate-spin" />
            {:else}
              <Plus size={14} />
            {/if}
          </button>
        </div>
      {/each}
    {/if}
  </div>
</div>
