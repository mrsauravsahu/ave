<script lang="ts">
  import { cn, type WithElementRef } from '$lib/utils.js'
  import type { HTMLInputAttributes } from 'svelte/elements'

  // A native range input in the shadcn slider's clothes, the way native-select
  // is to select: callers keep plain input events and numeric bind:value.
  let {
    ref = $bindable(null),
    value = $bindable(),
    class: className,
    ...restProps
  }: WithElementRef<Omit<HTMLInputAttributes, 'type'>, HTMLInputElement> = $props()
</script>

<input
  bind:this={ref}
  data-slot="range"
  type="range"
  class={cn(
    'h-4 w-full min-w-0 cursor-pointer appearance-none bg-transparent outline-none disabled:pointer-events-none disabled:opacity-50',
    '[&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-input',
    '[&::-webkit-slider-thumb]:-mt-1 [&::-webkit-slider-thumb]:size-3 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary',
    '[&::-moz-range-track]:h-1 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-input [&::-moz-range-progress]:h-1 [&::-moz-range-progress]:rounded-full [&::-moz-range-progress]:bg-primary',
    '[&::-moz-range-thumb]:size-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-primary',
    className,
  )}
  bind:value
  {...restProps}
/>
