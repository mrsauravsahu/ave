<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import TextStyleSheet, { type TextStyleValue } from '$lib/TextStyleSheet.svelte'

  /** Story wrapper: TextStyleSheet over a sample line that follows every change. */
  let {
    what = 'subtitles',
    withColour = false,
    tab = 'font',
  }: { what?: string; withColour?: boolean; tab?: 'font' | 'size' | 'outline' | 'box' } = $props()

  const FONTS = [
    'Bowlby One',
    'Georgia',
    'Helvetica Neue',
    'Courier New',
    'Futura',
    'Gill Sans',
    'Avenir Next',
    'Impact',
    'Menlo',
    'Times New Roman',
    'Trebuchet MS',
    'Verdana',
  ]

  let value = $state<TextStyleValue>({
    font: null,
    bold: true,
    italic: false,
    size: 96,
    outline: null,
    boxOn: true,
    boxOpacity: 0.35,
    shadow: null,
  })
  $effect(() => {
    if (withColour && value.color === undefined) value.color = '#ffffff'
    if (!withColour && value.color !== undefined) value.color = undefined
  })
  let open = $state(true)
  let anchor = $state<DOMRect | null>(null)
  let message = $state('')
  let current = $state<'font' | 'size' | 'outline' | 'box'>('font')
  $effect(() => {
    current = tab
  })
  let btn = $state<HTMLButtonElement>()!
  $effect(() => {
    anchor = btn.getBoundingClientRect()
  })

  const family = $derived(value.font ?? 'Bowlby One')
</script>

<div class="flex h-screen flex-col justify-between bg-black p-6">
  <div class="grid flex-1 place-items-center">
    <span
      class="rounded px-3 py-1 text-white"
      style="font-family:'{family}', system-ui, sans-serif; font-size:{value.size / 3}px; font-weight:{value.bold
        ? 700
        : 400}; font-style:{value.italic ? 'italic' : 'normal'};{value.color
        ? ` color:${value.color};`
        : ''} background:{value.boxOn ? `rgba(0,0,0,${value.boxOpacity})` : 'transparent'};{value.outline
        ? ` -webkit-text-stroke:${value.outline}px #000; paint-order:stroke fill;`
        : value.outline === null
          ? ' text-shadow:0 1px 6px #000;'
          : ''}"
    >
      Watch the wrong-side rider
    </span>
  </div>
  <div class="flex gap-2 bg-card p-2">
    <Button
      variant={open ? 'default' : 'outline'}
      size="xs"
      bind:ref={btn}
      onclick={(e) => {
        anchor = e.currentTarget.getBoundingClientRect()
        message = ''
        open = !open
      }}
    >
      Text style
    </Button>
  </div>
</div>

<TextStyleSheet
  {open}
  {anchor}
  {value}
  fonts={FONTS}
  {what}
  inheritLabel="Bowlby One"
  inheritFont="Bowlby One"
  {message}
  bind:tab={current}
  onchange={(p) => (value = { ...value, ...p })}
  onsave={() => (message = 'Saved style "Story"')}
  onclose={() => (open = false)}
/>
