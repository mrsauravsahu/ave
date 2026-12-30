<script lang="ts">
  // A clip's picture: first frame and length. The clip library and the Ingest page
  // both draw clips with it; whatever sits on top (badges, a tick) is the caller's.
  import Film from '@lucide/svelte/icons/film'
  import Music from '@lucide/svelte/icons/music'
  import type { Snippet } from 'svelte'
  import { clipPosterUrl } from '$lib/api'

  let {
    name,
    duration = null,
    audio = false,
    copying = false,
    class: className = '',
    children,
  }: {
    /** The clip's id, or the file stem of one still in the ingestion drop. */
    name: string
    duration?: number | null
    audio?: boolean
    /** Still landing on disk: there is no frame to read until the copy ends. */
    copying?: boolean
    class?: string
    children?: Snippet
  } = $props()

  // The poster that would not load, so a different clip gets its own try.
  let failed = $state('')

  /** 83 -> "1:23", 3725 -> "1:02:05". */
  function clipLength(sec: number) {
    const s = Math.round(sec)
    const h = Math.floor(s / 3600)
    const m = Math.floor((s % 3600) / 60)
    const ss = String(s % 60).padStart(2, '0')
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
  }
</script>

<div class="relative aspect-[3/4] overflow-hidden rounded-lg border bg-muted {className}">
  {#if audio}
    <!-- Audio has no frame to show. -->
    <span class="absolute inset-0 grid place-items-center text-muted-foreground/80"><Music size={24} /></span>
  {:else if copying || failed === name}
    <span class="absolute inset-0 grid place-items-center text-muted-foreground/80"><Film size={24} /></span>
  {:else}
    <img
      class="h-full w-full object-cover"
      src={clipPosterUrl(name)}
      alt=""
      loading="lazy"
      decoding="async"
      onerror={() => (failed = name)}
    />
  {/if}
  <!-- Length, bottom right, as YouTube does. -->
  {#if duration != null}
    <span
      class="absolute right-1 bottom-1 z-2 rounded-xs bg-black/80 px-1 py-px text-[0.6875rem] leading-tight font-medium text-white tabular-nums"
    >
      {clipLength(duration)}
    </span>
  {/if}
  {@render children?.()}
</div>
