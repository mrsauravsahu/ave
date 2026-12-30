<script lang="ts" module>
  import { Button, buttonVariants } from '$lib/components/ui/button'
  import { NativeSelect } from '$lib/components/ui/native-select'
  import { ColorInput } from '$lib/components/ui/color-input'
  import { Switch } from '$lib/components/ui/switch'
  /** One text look as the sheet edits it: subtitles or a text layer. */
  export interface TextStyleValue {
    /** Family, or null for the inherited one. */
    font: string | null
    bold: boolean
    italic: boolean
    /** px at 1080 lines. */
    size: number
    /** px at 1080 lines; 0 = none, null = the render's default. */
    outline: number | null
    boxOn: boolean
    /** 0-1. */
    boxOpacity: number
    /** #rrggbb, or undefined to hide the colour control. */
    color?: string
    /** The shadow; null = off. */
    shadow: TextShadow | null
  }
</script>

<script lang="ts">
  import Bold from '@lucide/svelte/icons/bold'
  import Italic from '@lucide/svelte/icons/italic'
  import Highlighter from '@lucide/svelte/icons/highlighter'
  import Save from '@lucide/svelte/icons/save'
  import FontPicker from '$lib/FontPicker.svelte'
  import RulerSlider from '$lib/RulerSlider.svelte'
  import Sheet from '$lib/Sheet.svelte'
  import ShadowFields from '$lib/ShadowFields.svelte'
  import type { Snippet } from 'svelte'
  import type { TextShadow, TextPreset } from '$lib/api'

  /**
   * Text style: font, size, outline and the box behind, one tab at a time in a
   * Sheet. The editor uses it for the subtitles and for text layers, so both
   * are styled the same way. It holds no state of its own beyond the tab: each
   * change goes out through `onchange` as a patch of TextStyleValue.
   */
  interface Props {
    open: boolean
    anchor?: DOMRect | null
    value: TextStyleValue
    fonts: string[]
    /** What is being styled, for labels: "subtitles", "text". */
    what?: string
    /** The unset font entry's label and the family it resolves to. */
    inheritLabel?: string
    inheritFont?: string | null
    /** Size the Size tab's Reset goes back to. */
    defaultSize?: number
    /** What Auto outline means here, for its tooltip. */
    autoOutline?: string
    /** Shown beside Save as style (saved / error). */
    message?: string
    tab?: 'font' | 'size' | 'outline' | 'shadow' | 'box' | 'layout'
    /** Saved text styles to apply in one go (the footer's Style picker). */
    presets?: TextPreset[]
    onpreset?: (p: TextPreset) => void
    /** Placement controls (position, align, case, "All"); a Layout tab when given. */
    layout?: Snippet
    onchange: (patch: Partial<TextStyleValue>) => void
    /** Save as style; the button is hidden without it. */
    onsave?: () => void
    onclose: () => void
  }

  let {
    open,
    anchor = null,
    value,
    fonts,
    what = 'text',
    inheritLabel = 'Default',
    inheritFont = null,
    defaultSize = 96,
    autoOutline = "the render's default",
    message = '',
    tab = $bindable('font'),
    presets = [],
    onpreset,
    layout,
    onchange,
    onsave,
    onclose,
  }: Props = $props()

  const TABS = $derived([
    ['font', 'Font'],
    ['size', 'Size'],
    ['outline', 'Outline'],
    ['shadow', 'Shadow'],
    ['box', 'Box'],
    ...(layout ? [['layout', 'Layout'] as const] : []),
  ] as const)
  const OUTLINES = [null, 0, 1, 2, 3, 4, 6, 8] as const
</script>

{#snippet saveRow()}
  {#if presets.length && onpreset}
    <NativeSelect
      size="sm"
      bind:value={() => '', () => {}}
      class="w-auto max-w-[150px]"
      aria-label="Apply a text style"
      title="Apply a text style (font, size, colour, shadow, box)"
      onchange={(e) => {
        const p = presets.find((x) => x.id === e.currentTarget.value)
        if (p) onpreset?.(p)
        e.currentTarget.value = ''
      }}
    >
      <option value="">Style…</option>
      {#each presets as p (p.id)}<option value={p.id}>{p.name}</option>{/each}
    </NativeSelect>
  {/if}
  {#if onsave}
    <Button variant="outline" onclick={onsave} title="Save the {what}' font, size, shadow and box as a text style">
      <Save size={14} /> Save as style
    </Button>
  {/if}
  {#if message}<span class="text-[0.6875rem] text-muted-foreground">{message}</span>{/if}
{/snippet}

<Sheet
  {open}
  {anchor}
  label="{what} text style"
  tabs={TABS}
  bind:tab={tab as string}
  {onclose}
  footer={onsave || presets.length ? saveRow : undefined}
>
  {#if tab === 'font'}
    <div class="flex flex-col gap-3 py-3">
      <FontPicker
        inline
        value={value.font}
        {fonts}
        previewClass="text-sm"
        {inheritLabel}
        {inheritFont}
        onchange={(font) => onchange({ font })}
      />
      <div class="flex items-center gap-2">
        <Button
          variant={value.bold ? 'default' : 'outline'}
          size="xs"
          onclick={() => onchange({ bold: !value.bold })}
          aria-pressed={value.bold}
          aria-label="Bold {what}"
          title="Bold {what}"
        >
          <Bold size={12} />
        </Button>
        <Button
          variant={value.italic ? 'default' : 'outline'}
          size="xs"
          onclick={() => onchange({ italic: !value.italic })}
          aria-pressed={value.italic}
          aria-label="Italic {what}"
          title="Italic {what}"
        >
          <Italic size={12} />
        </Button>
        {#if value.color !== undefined}
          <label class={buttonVariants({ variant: 'outline', size: 'xs' })} title="Text colour">
            <ColorInput
              class="h-3.5 w-5"
              value={value.color}
              oninput={(e) => onchange({ color: e.currentTarget.value })}
              aria-label="Text colour"
            />
            Colour
          </label>
        {/if}
      </div>
    </div>
  {:else if tab === 'size'}
    <RulerSlider
      label="Size"
      value={value.size}
      min={24}
      max={240}
      step={2}
      tick={5}
      pxPerUnit={1.6}
      onchange={(size) => onchange({ size })}
    />
    <Button
      variant="ghost"
      size="xs"
      class="mt-1 text-muted-foreground"
      onclick={() => onchange({ size: defaultSize })}
    >
      Reset
    </Button>
  {:else if tab === 'outline'}
    <!-- px at 1080 lines. -->
    <div class="flex flex-wrap gap-1.5 py-3">
      {#each OUTLINES as n (n)}
        <Button
          variant={value.outline === n ? 'default' : 'outline'}
          size="xs"
          title={n === null ? `Auto: ${autoOutline}` : undefined}
          onclick={() => onchange({ outline: n })}
        >
          {n === null ? 'Auto' : n === 0 ? 'None' : `${n}px`}
        </Button>
      {/each}
    </div>
  {:else if tab === 'shadow'}
    <div class="py-2">
      <ShadowFields label="Shadow" value={value.shadow} onchange={(v) => onchange({ shadow: v ?? null })} />
    </div>
  {:else if tab === 'layout' && layout}
    <div class="py-2">{@render layout()}</div>
  {:else}
    <label class="flex items-center gap-2 py-2 text-xs text-muted-foreground">
      <Switch size="sm" checked={value.boxOn} onCheckedChange={(v) => onchange({ boxOn: v })} />
      <Highlighter size={12} /> Dark box behind the {what}
    </label>
    {#if value.boxOn}
      <RulerSlider
        label="Opacity"
        value={Math.round(value.boxOpacity * 100)}
        min={0}
        max={100}
        step={5}
        tick={5}
        pxPerUnit={1.8}
        format={(v) => `${Math.round(v)}%`}
        onchange={(v) => onchange({ boxOpacity: v / 100 })}
      />
    {/if}
  {/if}
</Sheet>
