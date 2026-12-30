<script lang="ts">
  import type { Snippet } from 'svelte'
  import Check from '@lucide/svelte/icons/check'
  import { swipeDismiss } from '$lib/actions/swipe-dismiss'

  /**
   * The one dialog every layer kind uses (text, shape, clip). On a phone it is
   * a drawer along the bottom, 30% of the screen, over an undimmed page so the
   * picture stays in view and another layer can still be tapped; on a wide
   * screen a popover next to the button that opened it. Tabs sit in a row (it
   * scrolls sideways when they do not fit) with Done at the end, one control on
   * show at a time. A click outside closes it on a wide screen; on a phone it
   * closes with Done.
   */
  interface Props {
    open: boolean
    /** The opening button's box; on a wide screen the sheet sits beside it. */
    anchor?: DOMRect | null
    /** Accessible name for the dialog. */
    label: string
    /** [id, title] pairs. Without tabs the header is the title and Done. */
    tabs?: readonly (readonly [string, string])[]
    /** The tab on show. */
    tab?: string
    /** Header text when there are no tabs. */
    title?: string
    /** Popover width on a wide screen, px. */
    width?: number
    /** A wide screen closes the sheet on a click outside it. Off, the page stays usable beside it (a crop box being dragged). */
    backdrop?: boolean
    onclose: () => void
    children: Snippet
    /** A row under the body, past a divider (e.g. Save as style). */
    footer?: Snippet
  }

  let {
    open,
    anchor = null,
    label,
    tabs = [],
    tab = $bindable(tabs[0]?.[0] ?? ''),
    title = '',
    width = 360,
    backdrop = true,
    onclose,
    children,
    footer,
  }: Props = $props()

  let narrow = $state(false)
  $effect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const sync = () => (narrow = mq.matches)
    sync()
    mq.addEventListener('change', sync)
    return () => mq.removeEventListener('change', sync)
  })

  // Beside the button on a wide screen: above it when there is room (tool
  // strips sit low), else below. Kept 16px inside the window. Without an
  // anchor, the bottom-right corner.
  const place = $derived.by(() => {
    if (narrow) return ''
    if (!anchor) return `right:16px;bottom:16px;width:${width}px;max-height:70dvh;`
    const left = Math.max(16, Math.min(anchor.left, window.innerWidth - width - 16))
    const v =
      anchor.top > window.innerHeight / 2
        ? `bottom:${window.innerHeight - anchor.top + 8}px;max-height:${anchor.top - 24}px;`
        : `top:${anchor.bottom + 8}px;max-height:${window.innerHeight - anchor.bottom - 24}px;`
    return `left:${left}px;width:${width}px;${v}`
  })
</script>

{#if open}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  {#if !narrow && backdrop}
    <div class="fixed inset-0 z-50 bg-transparent" role="presentation" onclick={onclose}></div>
  {/if}
  <div
    class="fixed z-60 overflow-y-auto border border-border bg-card shadow-2xl {narrow
      ? 'inset-x-0 bottom-0 h-[30dvh] rounded-t-2xl border-b-0 px-4 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
      : 'rounded-xl px-6 pt-5 pb-6'}"
    style={place}
    role="dialog"
    aria-label={label}
    use:swipeDismiss={{ onclose, enabled: narrow }}
  >
    {#if narrow}<div class="mx-auto mb-1 h-1 w-10 rounded-full bg-foreground/20"></div>{/if}
    <div class="sticky top-0 z-10 -mx-1 mb-1 flex items-center gap-5 border-b border-border bg-card px-1">
      <div class="flex min-w-0 flex-1 items-center gap-5 overflow-x-auto whitespace-nowrap">
        {#each tabs as [id, name] (id)}
          <button
            class="relative shrink-0 py-1.5 text-[0.84375rem] {tab === id
              ? 'font-medium text-foreground'
              : 'text-muted-foreground'}"
            onclick={() => (tab = id)}
            aria-pressed={tab === id}
          >
            {name}
            {#if tab === id}
              <span class="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-foreground"></span>
            {/if}
          </button>
        {:else}
          <span class="text-[0.84375rem] font-medium">{title}</span>
        {/each}
      </div>
      <button class="shrink-0 p-1 text-foreground" onclick={onclose} aria-label="Done">
        <Check size={20} />
      </button>
    </div>

    {@render children()}

    {#if footer}
      <div class="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-2">
        {@render footer()}
      </div>
    {/if}
  </div>
{/if}
