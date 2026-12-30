<script lang="ts">
  import * as Dialog from '$lib/components/ui/dialog'
  import { Range } from '$lib/components/ui/range'
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import RotateCcw from '@lucide/svelte/icons/rotate-ccw'
  import Save from '@lucide/svelte/icons/save'
  import X from '@lucide/svelte/icons/x'
  /**
   * Pick a crop rectangle for one source video. The crop is stored as
   * fractions of the frame in ave.json and applied at preview and render time;
   * the file itself is never changed.
   */
  import * as api from '$lib/api'
  import { HANDLES, dragBox, type Handle } from '$lib/crop-box'

  interface Props {
    project: string
    file: string
    crop: api.SourceCrop | null
    onclose: () => void
    onsaved: (crop: api.SourceCrop | null) => void
  }

  let { project, file, crop, onclose, onsaved }: Props = $props()

  const FULL: api.SourceCrop = { x: 0, y: 0, width: 1, height: 1 }

  // Starts from the saved crop, then edits its own copy until Save.
  // svelte-ignore state_referenced_locally
  let rect = $state<api.SourceCrop>({ ...(crop ?? FULL) })
  let videoEl = $state<HTMLVideoElement | null>(null)
  let stage = $state<HTMLDivElement | null>(null)
  let duration = $state(0)
  let time = $state(0)
  let aspect = $state('16 / 9')
  let saving = $state(false)
  let error = $state('')

  const pct = (v: number) => `${(v * 100).toFixed(3)}%`
  const isFull = $derived(rect.x <= 0 && rect.y <= 0 && rect.width >= 1 && rect.height >= 1)

  function onMeta() {
    if (!videoEl) return
    duration = videoEl.duration || 0
    if (videoEl.videoWidth && videoEl.videoHeight) aspect = `${videoEl.videoWidth} / ${videoEl.videoHeight}`
    // The first frame is often black; a moment in is a better picture to crop.
    videoEl.currentTime = time = Math.min(1, duration / 2)
  }

  function seek(t: number) {
    time = t
    if (videoEl) videoEl.currentTime = t
  }

  const HANDLES_LIST = HANDLES

  function startDrag(e: PointerEvent, handle: Handle) {
    if (!stage) return
    e.preventDefault()
    e.stopPropagation()
    const box = stage.getBoundingClientRect()
    const start = { ...rect }
    const x0 = e.clientX,
      y0 = e.clientY
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)

    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / box.width
      const dy = (ev.clientY - y0) / box.height
      rect = dragBox(start, handle, dx, dy, ev.shiftKey)
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  function handleStyle(h: Exclude<Handle, 'move'>) {
    const top = h.includes('n') ? '0%' : h.includes('s') ? '100%' : '50%'
    const left = h.includes('w') ? '0%' : h.includes('e') ? '100%' : '50%'
    const cursor = { n: 'ns', s: 'ns', e: 'ew', w: 'ew', ne: 'nesw', sw: 'nesw', nw: 'nwse', se: 'nwse' }[h]
    return `top:${top};left:${left};cursor:${cursor}-resize`
  }

  async function save() {
    saving = true
    error = ''
    try {
      const r = isFull ? await api.clearSourceCrop(project, file) : await api.setSourceCrop(project, file, rect)
      onsaved(r.crop)
    } catch (e: any) {
      error = e.message
    } finally {
      saving = false
    }
  }
</script>

<Dialog.Root
  open
  onOpenChange={(open) => {
    if (!open) {
      !saving && onclose()
    }
  }}
>
  <Dialog.Content drawer showCloseButton={false} class="block max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
    <Dialog.Title class="text-base font-semibold">Crop <span class="font-mono text-sm">{file}</span></Dialog.Title>
    <p class="mt-1 text-xs text-muted-foreground">
      Drag the box or its handles; hold Shift while resizing to keep its shape. The crop applies to every clip of this
      video in the preview and the render; the file itself is not changed.
    </p>

    <div class="mt-3 flex justify-center bg-black">
      <div
        bind:this={stage}
        class="relative max-h-[60dvh] w-full select-none"
        style="aspect-ratio:{aspect};max-width:calc(60dvh * ({aspect}))"
      >
        <!-- svelte-ignore a11y_media_has_caption -->
        <video
          bind:this={videoEl}
          src={api.publicFileUrl(project, file)}
          class="absolute inset-0 h-full w-full object-fill"
          muted
          playsinline
          preload="auto"
          onloadedmetadata={onMeta}
        ></video>
        <!-- Everything outside the crop, dimmed. -->
        <div class="pointer-events-none absolute inset-x-0 top-0 bg-black/70" style="height:{pct(rect.y)}"></div>
        <div
          class="pointer-events-none absolute inset-x-0 bottom-0 bg-black/70"
          style="height:{pct(1 - rect.y - rect.height)}"
        ></div>
        <div
          class="pointer-events-none absolute left-0 bg-black/70"
          style="top:{pct(rect.y)};height:{pct(rect.height)};width:{pct(rect.x)}"
        ></div>
        <div
          class="pointer-events-none absolute right-0 bg-black/70"
          style="top:{pct(rect.y)};height:{pct(rect.height)};width:{pct(1 - rect.x - rect.width)}"
        ></div>
        <div
          class="absolute cursor-move touch-none border-2 border-white"
          style="left:{pct(rect.x)};top:{pct(rect.y)};width:{pct(rect.width)};height:{pct(rect.height)}"
          onpointerdown={(e) => startDrag(e, 'move')}
          role="slider"
          tabindex="0"
          aria-label="Crop area"
          aria-valuenow={Math.round(rect.width * 100)}
        >
          {#each HANDLES_LIST as h (h)}
            <div
              class="absolute size-3.5 -translate-x-1/2 -translate-y-1/2 touch-none rounded-sm border border-white bg-primary"
              style={handleStyle(h)}
              onpointerdown={(e) => startDrag(e, h)}
              role="slider"
              tabindex="0"
              aria-label="Resize crop {h}"
              aria-valuenow={Math.round(rect.width * 100)}
            ></div>
          {/each}
        </div>
      </div>
    </div>

    <Range
      class="mt-3 w-full"
      min="0"
      max={duration || 1}
      step="0.04"
      value={time}
      oninput={(e) => seek(Number(e.currentTarget.value))}
      aria-label="Scrub"
    />
    <div class="mt-1 font-mono text-[0.6875rem] text-muted-foreground">
      {Math.round(rect.x * 100)}%, {Math.round(rect.y * 100)}% · {Math.round(rect.width * 100)}% ×
      {Math.round(rect.height * 100)}%
    </div>

    {#if error}<p class="mt-2 text-sm text-destructive">{error}</p>{/if}
    <div class="mt-4 flex justify-end gap-2">
      <Button variant="ghost" class="mr-auto" onclick={() => (rect = { ...FULL })} disabled={saving || isFull}>
        <RotateCcw size={14} /> Reset
      </Button>
      <Button variant="ghost" onclick={onclose} disabled={saving}><X size={14} /> Cancel</Button>
      <Button onclick={save} disabled={saving}>
        {#if saving}<Spinner class="size-3.5" />{:else}<Save size={14} />{/if}
        Save
      </Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
