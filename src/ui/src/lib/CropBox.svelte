<script lang="ts">
  import { HANDLES, dragBox, type Box, type Handle } from '$lib/crop-box'

  /**
   * A crop box over a picture, with a handle on each corner and edge, the area
   * outside it dimmed, and the box itself draggable. It fills its positioned
   * parent, so mount it inside the box that holds the picture; `box` is in
   * fractions of that parent. Handles sit just inside the box so they are never
   * cut off at the picture's edge, and are big enough for a thumb.
   */
  interface Props {
    box: Box
    /** Keep the box's shape while resizing (a preset ratio). */
    lock?: boolean
    onchange: (box: Box) => void
  }
  let { box, lock = false, onchange }: Props = $props()

  let root = $state<HTMLDivElement | null>(null)
  const pct = (v: number) => `${(v * 100).toFixed(3)}%`

  function start(e: PointerEvent, handle: Handle) {
    if (!root) return
    e.preventDefault()
    e.stopPropagation()
    const area = root.getBoundingClientRect()
    const from = { ...box }
    const x0 = e.clientX,
      y0 = e.clientY
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / area.width
      const dy = (ev.clientY - y0) / area.height
      // Shift also locks the shape, as in the source crop dialog.
      onchange(dragBox(from, handle, dx, dy, handle !== 'move' && (lock || ev.shiftKey)))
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

  /** Which way a handle's own box is nudged so it stays inside the crop box. */
  function place(h: Exclude<Handle, 'move'>) {
    const top = h.includes('n') ? '0%' : h.includes('s') ? '100%' : '50%'
    const left = h.includes('w') ? '0%' : h.includes('e') ? '100%' : '50%'
    const tx = h.includes('w') ? '0%' : h.includes('e') ? '-100%' : '-50%'
    const ty = h.includes('n') ? '0%' : h.includes('s') ? '-100%' : '-50%'
    const cursor = { n: 'ns', s: 'ns', e: 'ew', w: 'ew', ne: 'nesw', sw: 'nesw', nw: 'nwse', se: 'nwse' }[h]
    return `top:${top};left:${left};transform:translate(${tx},${ty});cursor:${cursor}-resize`
  }
  const corner = (h: string) => h.length === 2
</script>

<div bind:this={root} class="pointer-events-none absolute inset-0 select-none" data-testid="crop-box">
  <!-- Everything outside the box, dimmed. -->
  <div class="absolute inset-x-0 top-0 bg-black/65" style="height:{pct(box.y)}"></div>
  <div class="absolute inset-x-0 bottom-0 bg-black/65" style="height:{pct(1 - box.y - box.height)}"></div>
  <div class="absolute left-0 bg-black/65" style="top:{pct(box.y)};height:{pct(box.height)};width:{pct(box.x)}"></div>
  <div
    class="absolute right-0 bg-black/65"
    style="top:{pct(box.y)};height:{pct(box.height)};width:{pct(1 - box.x - box.width)}"
  ></div>
  <div
    class="pointer-events-auto absolute cursor-move touch-none border-2 border-white"
    style="left:{pct(box.x)};top:{pct(box.y)};width:{pct(box.width)};height:{pct(box.height)}"
    onpointerdown={(e) => start(e, 'move')}
    role="slider"
    tabindex="0"
    aria-label="Crop box"
    aria-valuenow={Math.round(box.width * 100)}
  >
    <!-- Thirds, to line things up by. -->
    <div class="pointer-events-none absolute inset-0 opacity-40">
      <div class="absolute inset-y-0 left-1/3 w-px bg-white"></div>
      <div class="absolute inset-y-0 left-2/3 w-px bg-white"></div>
      <div class="absolute inset-x-0 top-1/3 h-px bg-white"></div>
      <div class="absolute inset-x-0 top-2/3 h-px bg-white"></div>
    </div>
    {#each HANDLES as h (h)}
      <div
        class="absolute grid size-8 touch-none place-items-center"
        style={place(h)}
        onpointerdown={(e) => start(e, h)}
        role="slider"
        tabindex="0"
        aria-label="Resize crop {h}"
        aria-valuenow={Math.round(box.width * 100)}
        data-handle={h}
      >
        <span
          class="block rounded-sm bg-white shadow {corner(h)
            ? 'size-3'
            : h === 'n' || h === 's'
              ? 'h-1 w-6'
              : 'h-6 w-1'}"
        ></span>
      </div>
    {/each}
  </div>
</div>
