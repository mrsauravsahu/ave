<script lang="ts">
  import { Dialog as DialogPrimitive } from 'bits-ui'
  import XIcon from '@lucide/svelte/icons/x'
  import { Button } from '$lib/components/ui/button/index.js'
  import { cn, type WithoutChildrenOrChild } from '$lib/utils.js'
  import DialogOverlay from './dialog-overlay.svelte'
  import DialogPortal from './dialog-portal.svelte'
  import { swipeDismiss } from '$lib/actions/swipe-dismiss.js'
  import type { Snippet } from 'svelte'
  import type { ComponentProps } from 'svelte'

  let {
    ref = $bindable(null),
    class: className,
    portalProps,
    children,
    showCloseButton = true,
    drawer = false,
    ...restProps
  }: WithoutChildrenOrChild<DialogPrimitive.ContentProps> & {
    portalProps?: WithoutChildrenOrChild<ComponentProps<typeof DialogPortal>>
    children: Snippet
    showCloseButton?: boolean
    /** On a phone: a bottom drawer with a grab handle, drag down to close. */
    drawer?: boolean
  } = $props()

  $effect(() => {
    if (!drawer || !ref) return
    const a = swipeDismiss(ref, { onclose: () => closeBtn?.click(), enabled: narrow })
    return () => a.destroy()
  })

  let closeBtn = $state<HTMLElement | null>(null)
  let narrow = $state(false)
  $effect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const sync = () => (narrow = mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  })
</script>

<DialogPortal {...portalProps}>
  <DialogOverlay />
  <DialogPrimitive.Content
    bind:ref
    data-slot="dialog-content"
    class={cn(
      'bg-popover text-popover-foreground data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 data-closed:zoom-out-95 data-open:zoom-in-95 ring-foreground/10 grid max-w-[calc(100%_-_2rem)] gap-4 rounded-xl p-4 text-sm ring-1 duration-100 sm:max-w-sm fixed top-1/2 left-1/2 z-50 w-full -translate-x-1/2 -translate-y-1/2 outline-none',
      drawer &&
        'max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[max(1rem,env(safe-area-inset-bottom))] max-sm:max-h-[90dvh] max-sm:overflow-y-auto max-sm:overscroll-contain max-sm:data-open:slide-in-from-bottom max-sm:data-closed:slide-out-to-bottom max-sm:data-open:zoom-in-100 max-sm:data-closed:zoom-out-100 max-sm:duration-200',
      className,
    )}
    {...restProps}
  >
    {#if drawer}
      <div
        class="mx-auto -mt-1 mb-1 h-1 w-10 shrink-0 rounded-full bg-foreground/20 sm:hidden"
        aria-hidden="true"
      ></div>
      <DialogPrimitive.Close class="hidden" tabindex={-1} aria-hidden="true">
        {#snippet child({ props })}<button {...props} bind:this={closeBtn} type="button"></button>{/snippet}
      </DialogPrimitive.Close>
    {/if}
    {@render children?.()}
    {#if showCloseButton}
      <DialogPrimitive.Close data-slot="dialog-close">
        {#snippet child({ props })}
          <Button variant="ghost" class="absolute top-2 right-2" size="icon-sm" {...props}>
            <XIcon />
            <span class="sr-only">Close</span>
          </Button>
        {/snippet}
      </DialogPrimitive.Close>
    {/if}
  </DialogPrimitive.Content>
</DialogPortal>
