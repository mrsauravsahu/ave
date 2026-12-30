<script lang="ts">
  import X from '@lucide/svelte/icons/x'
  /**
   * Small round remove button for timeline chips (text overlays, clips, audio).
   *
   * The chips it sits on are themselves draggable, so both mousedown and click
   * stop propagation — without that, pressing the button starts a drag or a
   * trim instead of removing anything.
   */
  interface Props {
    onremove: () => void
    title?: string
    /** Stacking above the chip's own handles; they differ per track. */
    zClass?: string
  }

  let { onremove, title = 'Remove', zClass = 'z-20' }: Props = $props()
</script>

<button
  type="button"
  {title}
  aria-label={title}
  class="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-card border border-border
         text-destructive flex items-center justify-center leading-none shadow-sm
         hover:bg-destructive hover:text-card hover:border-destructive transition-colors {zClass}"
  onmousedown={(e) => e.stopPropagation()}
  onclick={(e) => {
    e.stopPropagation()
    onremove()
  }}
>
  <X class="w-3 h-3" aria-hidden="true" />
</button>
