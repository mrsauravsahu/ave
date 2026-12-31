<script lang="ts">
  import type { Outline } from '$lib/api'

  /**
   * What is selected, lit and outlined in red over a dimmed frame, and the
   * gestures that select: a tap, or a circle drawn around something. It fills its
   * positioned parent; every point is a fraction of that parent.
   */
  interface Props {
    outline: Outline
    /** No new gestures, while one is being worked out or nothing may change. */
    locked: boolean
    /** How dark the rest of the frame goes. */
    shade?: number
    ontap?: (point: [number, number]) => void
    onloop?: (loop: [number, number][]) => void
  }
  let { outline, locked, shade = 0.65, ontap, onloop }: Props = $props()

  /** A press that stays within this many px is a tap; wider, it is a circle. */
  const TAP = 12
  let trail = $state<[number, number][]>([])
  /** The last tap, marked until its answer is in. */
  let dot = $state<[number, number] | null>(null)

  const path = (ring: [number, number][]) => 'M' + ring.map(([x, y]) => `${x} ${y}`).join('L')
  const rings = $derived(outline.map((r) => path(r) + 'Z').join(''))

  function start(e: PointerEvent) {
    if (locked || e.button !== 0) return
    e.preventDefault()
    const target = e.currentTarget as HTMLElement
    const area = target.getBoundingClientRect()
    const inside = (v: number) => Math.min(Math.max(v, 0), 1)
    const at = (ev: PointerEvent): [number, number] => [
      inside((ev.clientX - area.left) / area.width),
      inside((ev.clientY - area.top) / area.height),
    ]
    target.setPointerCapture(e.pointerId)
    let reach = 0
    const points = [at(e)]
    dot = null
    const move = (ev: PointerEvent) => {
      reach = Math.max(reach, Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY))
      points.push(at(ev))
      if (reach > TAP) trail = [...points]
    }
    const stop = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', cancel)
      trail = []
    }
    const up = () => {
      stop()
      if (reach <= TAP) {
        dot = points[0]
        ontap?.(points[0])
      } else if (points.length >= 3) onloop?.(points)
    }
    const cancel = () => stop()
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', cancel)
  }
</script>

<!-- data-no-swipe: a drag here circles, it must not pull a drawer closed. -->
<div
  class="absolute inset-0 touch-none select-none {locked ? '' : 'cursor-crosshair'}"
  data-testid="track-selection"
  data-no-swipe
  role="presentation"
  onpointerdown={start}
>
  <svg class="pointer-events-none h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
    {#if rings}
      <path d="M0 0H1V1H0Z{rings}" fill="black" fill-opacity={shade} fill-rule="evenodd" />
      <path
        data-testid="track-outline"
        d={rings}
        fill="none"
        stroke="var(--color-red-500)"
        stroke-width="2"
        stroke-linejoin="round"
        vector-effect="non-scaling-stroke"
      />
    {/if}
    {#if trail.length}
      <path
        d={path(trail)}
        fill="none"
        stroke="white"
        stroke-width="3"
        stroke-linecap="round"
        stroke-dasharray="6 6"
        vector-effect="non-scaling-stroke"
      />
    {/if}
  </svg>
  {#if locked && dot}
    <span
      class="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-red-500"
      style="left:{dot[0] * 100}%;top:{dot[1] * 100}%"
    ></span>
  {/if}
</div>
