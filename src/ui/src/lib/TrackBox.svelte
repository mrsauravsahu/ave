<script lang="ts">
  import { boxBetween, dragBox, type Box, type Handle } from '$lib/crop-box'

  /**
   * The red outline around what is to be tracked, over a frame. Drag on the
   * frame to draw it, drag it to move it, drag a dot to resize it. It fills its
   * positioned parent; `box` is in fractions of that parent.
   */
  interface Props {
    box: Box
    /** Draw the outline as the ellipse that will be blurred. */
    round: boolean
    /** Only show it: the selection is waiting to be confirmed. */
    locked: boolean
    onchange: (box: Box) => void
  }
  let { box, round, locked, onchange }: Props = $props()

  /** The smallest side, as a fraction of the picture: a number plate is small. */
  const MIN = 0.02
  let root = $state<HTMLDivElement | null>(null)
  const pct = (v: number) => `${(v * 100).toFixed(3)}%`

  /** `handle` of the outline, or 'draw' for a new one from where the finger lands. */
  function start(e: PointerEvent, handle: Handle | 'draw') {
    if (!root || locked) return
    e.preventDefault()
    e.stopPropagation()
    const area = root.getBoundingClientRect()
    const from = { ...box }
    const at = (ev: PointerEvent) => ({
      x: (ev.clientX - area.left) / area.width,
      y: (ev.clientY - area.top) / area.height,
    })
    const anchor = at(e)
    const target = e.currentTarget as HTMLElement
    target.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const to = at(ev)
      const dx = to.x - anchor.x
      const dy = to.y - anchor.y
      if (handle !== 'draw') return onchange(dragBox(from, handle, dx, dy, false, MIN))
      // A tap, or the wobble of one, keeps the outline there is.
      if (Math.hypot(dx * area.width, dy * area.height) > 6) onchange(boxBetween(anchor, to, MIN))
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

  // Corners only, set just outside the outline: what is selected is often small,
  // and dots on it would hide it.
  const CORNERS = ['nw', 'ne', 'se', 'sw'] as const
  const OUT = 9

  function dot(h: (typeof CORNERS)[number]) {
    const [y, x] = [h[0] === 'n', h[1] === 'w']
    const shift = (before: boolean) => `calc(-50% ${before ? '-' : '+'} ${OUT}px)`
    const cursor = h === 'ne' || h === 'sw' ? 'nesw' : 'nwse'
    return `top:${y ? 0 : 100}%;left:${x ? 0 : 100}%;translate:${shift(x)} ${shift(y)};cursor:${cursor}-resize`
  }
</script>

<!-- data-no-swipe: a drag here draws, it must not pull the dialog's drawer closed. -->
<div
  bind:this={root}
  class="absolute inset-0 touch-none select-none {locked ? '' : 'cursor-crosshair'}"
  data-testid="track-box"
  data-no-swipe
  role="presentation"
  onpointerdown={(e) => start(e, 'draw')}
>
  <div
    class="absolute {locked ? '' : 'cursor-move'}"
    style="left:{pct(box.x)};top:{pct(box.y)};width:{pct(box.width)};height:{pct(box.height)}"
    onpointerdown={(e) => start(e, 'move')}
    role="slider"
    tabindex="0"
    aria-label="Selected area"
    aria-valuenow={Math.round(box.width * 100)}
  >
    <div class="pointer-events-none absolute inset-0 border-[3px] border-red-500 {round ? 'rounded-[50%]' : ''}"></div>
    {#if !locked}
      {#each CORNERS as h (h)}
        <!-- A wider target than the dot, for a thumb. -->
        <div
          class="absolute flex size-7 items-center justify-center"
          style={dot(h)}
          onpointerdown={(e) => start(e, h)}
          role="slider"
          tabindex="0"
          aria-label="Resize selection {h}"
          aria-valuenow={Math.round(box.width * 100)}
        >
          <div class="size-2.5 rounded-full border border-white bg-red-500"></div>
        </div>
      {/each}
    {/if}
  </div>
</div>
