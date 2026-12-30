<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import Check from '@lucide/svelte/icons/check'
  import CropBox from '$lib/CropBox.svelte'
  import type { Box } from '$lib/crop-box'
  import type { SourceCrop } from '$lib/api'

  /**
   * The crop stage: one clip's own picture, large, with the crop box on it. It does
   * not depend on the timeline, so any clip can be cropped whatever the needle is
   * on: a main clip, a layer, a freeze still. It covers the preview while the Crop
   * tool is open and changes nothing until Apply; Cancel (or Escape) leaves the
   * clip exactly as it was.
   */
  interface Props {
    /** The clip's source file, as the preview plays it. */
    src: string
    /** The source's own crop (set in the Source dialog): the picture the box sits on is what is left. */
    sourceCrop: SourceCrop | null
    /** Which moment of the file to show, seconds. */
    time: number
    label: string
    /** The box over the picture, in fractions of it; none while no shape is chosen. */
    box: Box | null
    /** Keep the box's shape while resizing. */
    lock: boolean
    canApply: boolean
    onchange: (box: Box) => void
    /** The video's own pixel size, once known. */
    onmeta: (dims: { w: number; h: number }) => void
    onapply: () => void
    oncancel: () => void
  }
  let { src, sourceCrop, time, label, box, lock, canApply, onchange, onmeta, onapply, oncancel }: Props = $props()

  let video = $state<HTMLVideoElement | null>(null)
  let dims = $state<{ w: number; h: number } | null>(null)

  const pct = (v: number) => `${(v * 100).toFixed(3)}%`
  // The picture is the video after the source's own crop.
  const aspect = $derived(dims ? (dims.w * (sourceCrop?.width ?? 1)) / (dims.h * (sourceCrop?.height ?? 1)) : 16 / 9)
  const viewBox = $derived(
    sourceCrop
      ? `object-view-box:inset(${pct(sourceCrop.y)} ${pct(1 - sourceCrop.x - sourceCrop.width)} ${pct(1 - sourceCrop.y - sourceCrop.height)} ${pct(sourceCrop.x)});`
      : '',
  )

  function loaded() {
    if (!video || !video.videoWidth) return
    dims = { w: video.videoWidth, h: video.videoHeight }
    onmeta(dims)
    video.currentTime = Math.min(Math.max(0, time), Math.max(0, (video.duration || 0) - 0.05))
  }

  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      oncancel()
    }
  }
</script>

<svelte:window onkeydowncapture={key} />

<div class="absolute inset-0 z-50 flex flex-col bg-black" role="dialog" aria-label="Crop" data-testid="crop-stage">
  <div class="flex shrink-0 items-center gap-2 px-3 py-2">
    <span class="text-xs font-semibold text-white">Crop</span>
    <span class="min-w-0 flex-1 truncate text-[0.6875rem] text-white/50">{label}</span>
    <Button variant="secondary" size="sm" onclick={oncancel}>Cancel</Button>
    <Button size="sm" disabled={!canApply} onclick={onapply}><Check size={14} /> Apply crop</Button>
  </div>
  <div class="min-h-0 flex-1 px-3 pb-3" style="container-type:size">
    <div class="relative mx-auto bg-black" style="width:min(100cqw, calc(100cqh * {aspect}));aspect-ratio:{aspect};">
      <!-- svelte-ignore a11y_media_has_caption -->
      <video
        bind:this={video}
        {src}
        class="pointer-events-none absolute inset-0 h-full w-full object-fill"
        style={viewBox}
        muted
        playsinline
        preload="auto"
        onloadedmetadata={loaded}
      ></video>
      {#if !dims}
        <div class="absolute inset-0 grid place-items-center">
          <Spinner class="size-5 text-white/70" aria-label="Loading picture" />
        </div>
      {/if}
      {#if box}
        <CropBox {box} {lock} {onchange} />
      {/if}
    </div>
  </div>
</div>
