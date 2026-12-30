<script lang="ts">
  /**
   * A ruler the value is dragged under, as a phone editor's transform controls
   * work: the needle stays in the middle and the scale slides beneath it. The
   * label sits above on the left, the value above on the right.
   *
   * The ticks are a repeating gradient rather than elements, so a ruler that
   * spans hundreds of units costs the same as one that spans ten.
   */
  interface Props {
    label: string;
    value: number;
    min: number;
    max: number;
    /** Smallest change a drag can make, and what the arrow keys step by. */
    step?: number;
    /** Units between two minor ticks; every fifth tick is a tall one. */
    tick?: number;
    /** Screen pixels one unit takes up. Bigger = finer control, shorter reach. */
    pxPerUnit?: number;
    /** What the value reads as; the raw number rounded when not given. */
    format?: (v: number) => string;
    onchange: (v: number) => void;
  }

  let {
    label,
    value,
    min,
    max,
    step = 1,
    tick = 1,
    pxPerUnit = 1.8,
    format = (v: number) => String(Math.round(v)),
    onchange,
  }: Props = $props();

  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const snap = (v: number) => clamp(Math.round(v / step) * step);

  // The scale is drawn from `min`, so the needle sits this far into it.
  const offset = $derived((value - min) * pxPerUnit);
  const minorPx = $derived(tick * pxPerUnit);

  let dragging = $state(false);

  function start(e: PointerEvent) {
    e.preventDefault();
    dragging = true;
    const startX = e.clientX;
    const from = value;
    const move = (ev: PointerEvent) => onchange(snap(from - (ev.clientX - startX) / pxPerUnit));
    const up = () => {
      dragging = false;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  function onkeydown(e: KeyboardEvent) {
    const by = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    if (!by) return;
    e.preventDefault();
    onchange(snap(value + by * (e.shiftKey ? 10 : 1)));
  }
</script>

<div class="select-none">
  <div class="flex items-baseline justify-between px-0.5 text-[0.78125rem]">
    <span class="text-muted-foreground">{label}</span>
    <span class="tabular-nums text-foreground/80">{format(value)}</span>
  </div>
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="relative mt-1 h-11 cursor-ew-resize touch-none overflow-hidden rounded-md"
    role="slider"
    tabindex="0"
    aria-label={label}
    aria-valuemin={min}
    aria-valuemax={max}
    aria-valuenow={value}
    aria-valuetext={format(value)}
    onpointerdown={start}
    {onkeydown}
  >
    <!-- Minor ticks, and a tall one every fifth. Both scales are pinned to the
         needle in the middle and shifted by the value. -->
    <div
      class="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 opacity-30"
      style="background-image:repeating-linear-gradient(to right, currentColor 0 1.5px, transparent 1.5px {minorPx}px);
             background-position-x:calc(50% - {offset}px);"
    ></div>
    <div
      class="absolute inset-x-0 top-1/2 h-4 -translate-y-1/2 opacity-55"
      style="background-image:repeating-linear-gradient(to right, currentColor 0 1.5px, transparent 1.5px {minorPx * 5}px);
             background-position-x:calc(50% - {offset}px);"
    ></div>
    <!-- The needle: where the value is read off. -->
    <div
      class="absolute top-1/2 left-1/2 h-8 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground transition-opacity"
      class:opacity-100={dragging}
      class:opacity-80={!dragging}
    ></div>
  </div>
</div>
