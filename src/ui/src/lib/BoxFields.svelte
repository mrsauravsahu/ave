<script lang="ts">
  import { NativeSelect } from '$lib/components/ui/native-select'
  import { Range } from '$lib/components/ui/range'
  import { ColorInput } from '$lib/components/ui/color-input'
  // The box behind text: the default, none, or a box (colour, opacity). On a
  // reel run, unset means the account's default; on an account, the built-in
  // one (black at 35%).
  import { TEXT_BACKGROUND_DEFAULT, type TextBackground } from '$lib/api'

  let {
    label,
    value,
    inherit = false,
    onchange,
  }: {
    label: string
    /** undefined = the default (the account's when `inherit`), null = no box. */
    value: TextBackground | null | undefined
    inherit?: boolean
    onchange: (v: TextBackground | null | undefined) => void
  } = $props()

  const mode = $derived(value === undefined ? 'default' : value?.enabled ? 'on' : 'off')
  const b = $derived(value?.enabled ? value : TEXT_BACKGROUND_DEFAULT)

  function setMode(m: string) {
    onchange(m === 'default' ? undefined : m === 'on' ? { ...b, enabled: true } : null)
  }
  const set = (patch: Partial<TextBackground>) => onchange({ ...b, ...patch, enabled: true })
</script>

<div class="flex flex-col gap-1.5">
  <label class="flex items-center justify-between gap-2">
    <span class="text-xs">{label}</span>
    <NativeSelect size="sm" class="w-36" value={mode} onchange={(e) => setMode(e.currentTarget.value)}>
      <option value="default">{inherit ? 'Account default' : 'Default (black, 35%)'}</option>
      <option value="off">No box</option>
      <option value="on">Box</option>
    </NativeSelect>
  </label>
  {#if mode === 'on'}
    <div class="grid grid-cols-2 gap-2 text-[0.6875rem]">
      <label class="flex flex-col gap-0.5">
        <span class="text-muted-foreground">Opacity {Math.round(b.opacity * 100)}%</span>
        <Range
          min="0"
          max="1"
          step="0.05"
          value={b.opacity}
          oninput={(e) => set({ opacity: Number(e.currentTarget.value) })}
        />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-muted-foreground">Colour</span>
        <ColorInput
          class="h-6 w-full"
          value={`#${b.color}`}
          onchange={(e) => set({ color: e.currentTarget.value.replace('#', '') })}
        />
      </label>
    </div>
  {/if}
</div>
