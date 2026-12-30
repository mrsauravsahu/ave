<script lang="ts">
  import { Button, buttonVariants } from '$lib/components/ui/button'
  import * as InputGroup from '$lib/components/ui/input-group'
  import * as Popover from '$lib/components/ui/popover'
  import { cn } from '$lib/utils'
  import ChevronDown from '@lucide/svelte/icons/chevron-down'
  import { loadFont, loadLocalFonts } from '$lib/fonts'
  import Search from '@lucide/svelte/icons/search'

  /**
   * Font family picker. Each family is previewed in itself, so the choice is
   * made by eye rather than by name.
   *
   * Fonts come from the renderer's fontconfig, so the list is long — a filter
   * box keeps it usable. A locally missing family still renders in the fallback
   * rather than disappearing, since the renderer, not the browser, is the one
   * that has to resolve it.
   */
  interface Props {
    value: string | null
    fonts: string[]
    /**
     * Which way the menu opens; it flips when there is no room.
     */
    direction?: 'bottom' | 'top'
    /** Label for the "unset" entry — the project default, or the built-in. */
    inheritLabel?: string
    /** Family the unset entry actually resolves to, previewed alongside. */
    inheritFont?: string | null
    width?: string
    /** Type size for the previewed names. Larger where the row has room. */
    previewClass?: string
    /**
     * Show the search box and list in place instead of in a dropdown, for a
     * popup or sheet whose scrolling would clip a dropdown.
     */
    inline?: boolean
    onchange: (font: string | null) => void
  }

  let {
    value,
    fonts,
    direction = 'bottom',
    inheritLabel = 'Default',
    inheritFont = null,
    width = 'w-44',
    previewClass = 'text-xs',
    inline = false,
    onchange,
  }: Props = $props()

  let filter = $state('')
  let open = $state(false)

  // The system's fonts resolve by name on this machine; these may not.
  $effect(() => {
    loadLocalFonts()
    loadFont(value ?? inheritFont)
  })
  // The unset entry already offers the family it is named after.
  const shown = $derived(
    fonts.filter(
      (f) => f !== inheritLabel && (!filter.trim() || f.toLowerCase().includes(filter.trim().toLowerCase())),
    ),
  )

  const style = (f: string | null) => (f ? `font-family: "${f}", system-ui, sans-serif` : '')

  function pick(font: string | null) {
    onchange(font)
    if (inline) return
    filter = ''
    open = false
  }
</script>

{#snippet options()}
  <li>
    <Button
      variant={value === null ? 'secondary' : 'ghost'}
      size="sm"
      class="h-auto w-full justify-start py-1 {previewClass}"
      onclick={() => pick(null)}
    >
      <span style={style(inheritFont)}>{inheritLabel}</span>
    </Button>
  </li>
  {#each shown as f}
    <li>
      <Button
        variant={value === f ? 'secondary' : 'ghost'}
        size="sm"
        class="h-auto w-full justify-start py-1 {previewClass}"
        onclick={() => pick(f)}
      >
        <span class="truncate" style={style(f)}>{f}</span>
      </Button>
    </li>
  {/each}
  {#if shown.length === 0}
    <li class="px-2 py-1 text-xs text-muted-foreground">No font matches “{filter}”</li>
  {/if}
{/snippet}

{#snippet search()}
  <InputGroup.Root>
    <InputGroup.Addon><Search size={14} /></InputGroup.Addon>
    <InputGroup.Input type="search" placeholder="Search fonts" aria-label="Search fonts" bind:value={filter} />
  </InputGroup.Root>
{/snippet}

{#if inline}
  <div class="flex w-full flex-col gap-2">
    {@render search()}
    <ul class="flex max-h-60 w-full flex-col gap-0.5 overflow-y-auto rounded-lg bg-muted/50 p-1">
      {@render options()}
    </ul>
  </div>
{:else}
  <Popover.Root bind:open>
    <Popover.Trigger
      class={cn(
        buttonVariants({ variant: 'outline' }),
        'h-9 max-w-full shrink justify-between font-normal',
        width,
        previewClass,
      )}
    >
      <span class="truncate" style={style(value ?? inheritFont)}>{value ?? inheritLabel}</span>
      <ChevronDown class="size-4 text-muted-foreground" aria-hidden="true" />
    </Popover.Trigger>
    <!-- Not portalled: a picker inside a sheet has to stack with the sheet. -->
    <Popover.Content side={direction} align="start" portalProps={{ disabled: true }} class="w-64 gap-1 p-1">
      {@render search()}
      <ul class="flex max-h-60 flex-col gap-0.5 overflow-y-auto">
        {@render options()}
      </ul>
    </Popover.Content>
  </Popover.Root>
{/if}
