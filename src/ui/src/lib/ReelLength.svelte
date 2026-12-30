<script lang="ts">
  import * as RadioGroup from '$lib/components/ui/radio-group'
  import { NativeSelect } from '$lib/components/ui/native-select'
  // How long a ready reel runs. Short and medium are ranges: a reel may run to
  // the top of its range so a spoken thought can finish (speech is never cut).
  // "Precise timing" is the exact-seconds control, behind its own radio.
  import type { ReelLengthMode } from '$lib/api'

  let {
    length = 'short',
    seconds = 30,
    name = 'reel-length',
    onchange,
  }: {
    length?: ReelLengthMode
    seconds?: number
    name?: string
    onchange: (v: { length: ReelLengthMode; seconds: number }) => void
  } = $props()

  const OPTIONS: { value: ReelLengthMode; label: string; hint: string }[] = [
    { value: 'short', label: 'Short', hint: '15-30 s' },
    { value: 'medium', label: 'Medium', hint: '30-60 s' },
    { value: 'precise', label: 'Precise timing', hint: 'exact seconds' },
  ]
</script>

<fieldset class="flex flex-col gap-1.5">
  <legend class="block mb-1 text-xs">Length</legend>
  <RadioGroup.Root
    {name}
    value={length}
    onValueChange={(v) => onchange({ length: v as ReelLengthMode, seconds })}
    class="flex w-auto flex-wrap items-center gap-x-4 gap-y-2"
  >
    {#each OPTIONS as o (o.value)}
      <label class="flex cursor-pointer items-center gap-1.5 text-sm">
        <RadioGroup.Item value={o.value} />
        <span>{o.label}</span>
        <span class="text-[0.6875rem] text-muted-foreground">{o.hint}</span>
      </label>
    {/each}
    {#if length === 'precise'}
      <NativeSelect
        class="w-24"
        aria-label="Exact length"
        value={seconds}
        onchange={(e) => onchange({ length, seconds: Number((e.currentTarget as HTMLSelectElement).value) })}
      >
        {#each [10, 15, 20, 30, 45, 60, 90] as n}<option value={n}>{n}s</option>{/each}
      </NativeSelect>
    {/if}
  </RadioGroup.Root>
  <p class="text-[0.6875rem] text-muted-foreground">
    {length === 'precise'
      ? 'Speech that would not fit is left out, never cut.'
      : 'Runs longer within the range when someone is mid-sentence, never cut.'}
  </p>
</fieldset>
