<script lang="ts">
  import { NativeSelect } from '$lib/components/ui/native-select'
  import { Input } from '$lib/components/ui/input'
  import { ColorInput } from '$lib/components/ui/color-input'
  // A text shadow: off, on (offset, opacity, colour), or, on a reel run, left
  // to the account's default. The render draws it as four fading copies of
  // the text behind the face (melt has no shadow of its own).
  import { TEXT_SHADOW_DEFAULT, type TextShadow } from '$lib/api'

  let {
    label,
    value,
    inherit = false,
    onchange,
  }: {
    label: string
    /** undefined = the account's default (only when `inherit`), null = off. */
    value: TextShadow | null | undefined
    inherit?: boolean
    onchange: (v: TextShadow | null | undefined) => void
  } = $props()

  const mode = $derived(value === undefined ? (inherit ? 'inherit' : 'off') : value?.enabled ? 'on' : 'off')
  const s = $derived(value?.enabled ? value : TEXT_SHADOW_DEFAULT)

  function setMode(m: string) {
    onchange(m === 'inherit' ? undefined : m === 'on' ? { ...s, enabled: true } : null)
  }
  const set = (patch: Partial<TextShadow>) => onchange({ ...s, ...patch, enabled: true })
</script>

<div class="flex flex-col gap-1.5">
  <label class="flex items-center justify-between gap-2">
    <span class="text-xs">{label}</span>
    <NativeSelect size="sm" class="w-36" value={mode} onchange={(e) => setMode(e.currentTarget.value)}>
      {#if inherit}<option value="inherit">Account default</option>{/if}
      <option value="off">No shadow</option>
      <option value="on">Shadow</option>
    </NativeSelect>
  </label>
  {#if mode === 'on'}
    <div class="grid grid-cols-4 gap-2 text-[0.6875rem]">
      <label class="flex flex-col gap-0.5">
        <span class="text-muted-foreground">X</span>
        <Input
          class="h-6 px-2 text-xs md:text-xs w-full"
          type="number"
          min="-24"
          max="24"
          value={s.dx}
          onchange={(e) => set({ dx: Number(e.currentTarget.value) })}
        />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-muted-foreground">Y</span>
        <Input
          class="h-6 px-2 text-xs md:text-xs w-full"
          type="number"
          min="-24"
          max="24"
          value={s.dy}
          onchange={(e) => set({ dy: Number(e.currentTarget.value) })}
        />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-muted-foreground">Opacity</span>
        <Input
          class="h-6 px-2 text-xs md:text-xs w-full"
          type="number"
          min="0"
          max="100"
          step="5"
          value={Math.round(s.opacity * 100)}
          onchange={(e) => set({ opacity: Number(e.currentTarget.value) / 100 })}
        />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-muted-foreground">Colour</span>
        <ColorInput
          class="h-6 w-full"
          value={`#${s.color}`}
          onchange={(e) => set({ color: e.currentTarget.value.replace('#', '') })}
        />
      </label>
    </div>
  {/if}
</div>
