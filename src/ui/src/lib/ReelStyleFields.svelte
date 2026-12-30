<script lang="ts">
  import { NativeSelect } from '$lib/components/ui/native-select'
  // A ready reel's text look: fonts, sizes, outlines, boxes and shadows for the title and the
  // subtitles. On an account (mode "account") these are its defaults; on a run
  // (mode "run") anything left unset falls back to the account's, and one font
  // sets both.
  import { onMount } from 'svelte'
  import FontPicker from '$lib/FontPicker.svelte'
  import ShadowFields from '$lib/ShadowFields.svelte'
  import BoxFields from '$lib/BoxFields.svelte'
  import { getFonts, REEL_STYLE_OUTLINES, REEL_STYLE_SIZES, type ReelStyle } from '$lib/api'

  let {
    value,
    mode,
    inheritFrom = {},
    onchange,
  }: {
    value: ReelStyle
    mode: 'account' | 'run'
    /** The account's style, shown as what an unset field resolves to. */
    inheritFrom?: ReelStyle
    onchange: (v: ReelStyle) => void
  } = $props()

  let fonts = $state<string[]>([])
  onMount(() => {
    getFonts()
      .then((f) => (fonts = f))
      .catch(() => {})
  })

  const run = $derived(mode === 'run')
  const SIZES = [48, 56, 64, 72, 84, 96, 110, 128, 150]
  const set = (patch: Partial<ReelStyle>) => {
    const next: ReelStyle = { ...value, ...patch }
    for (const k of Object.keys(next) as (keyof ReelStyle)[]) if (next[k] === undefined) delete next[k]
    onchange(next)
  }
  const sizeLabel = (n: number | undefined, d: number) => `${n ?? d}px`
  const OUTLINES = [0, 1, 2, 3, 4, 6, 8]
  const outlineLabel = (n: number | undefined, d: number) => ((n ?? d) === 0 ? 'none' : `${n ?? d}px`)
</script>

<div class="flex flex-col gap-3">
  {#if run}
    <label class="flex items-center justify-between gap-2">
      <span class="text-xs">Font</span>
      <FontPicker
        value={value.font ?? null}
        {fonts}
        inheritLabel="Account default"
        inheritFont={inheritFrom.subtitleFont ?? inheritFrom.titleFont ?? null}
        onchange={(f) => set({ font: f ?? undefined })}
      />
    </label>
  {:else}
    <label class="flex items-center justify-between gap-2">
      <span class="text-xs">Title font</span>
      <FontPicker
        value={value.titleFont ?? null}
        {fonts}
        inheritLabel="Project default"
        onchange={(f) => set({ titleFont: f })}
      />
    </label>
    <label class="flex items-center justify-between gap-2">
      <span class="text-xs">Subtitle font</span>
      <FontPicker
        value={value.subtitleFont ?? null}
        {fonts}
        inheritLabel="Project default"
        onchange={(f) => set({ subtitleFont: f })}
      />
    </label>
  {/if}
  <div class="grid grid-cols-2 gap-2">
    <label class="flex flex-col gap-1">
      <span class="block mb-1 text-xs">Title size</span>
      <NativeSelect
        class="w-full"
        value={value.titleSize ?? ''}
        onchange={(e) => set({ titleSize: e.currentTarget.value ? Number(e.currentTarget.value) : undefined })}
      >
        <option value="">
          {run
            ? `Account default (${sizeLabel(inheritFrom.titleSize, REEL_STYLE_SIZES.title)})`
            : `Default (${REEL_STYLE_SIZES.title}px)`}
        </option>
        {#each SIZES as n}<option value={n}>{n}px</option>{/each}
      </NativeSelect>
    </label>
    <label class="flex flex-col gap-1">
      <span class="block mb-1 text-xs">Subtitle size</span>
      <NativeSelect
        class="w-full"
        value={value.subtitleSize ?? ''}
        onchange={(e) => set({ subtitleSize: e.currentTarget.value ? Number(e.currentTarget.value) : undefined })}
      >
        <option value="">
          {run
            ? `Account default (${sizeLabel(inheritFrom.subtitleSize, REEL_STYLE_SIZES.subtitle)})`
            : `Default (${REEL_STYLE_SIZES.subtitle}px)`}
        </option>
        {#each SIZES as n}<option value={n}>{n}px</option>{/each}
      </NativeSelect>
    </label>
  </div>
  <div class="grid grid-cols-2 gap-2">
    {#each
      [
        ['titleOutline', 'Title outline', REEL_STYLE_OUTLINES.title],
        ['subtitleOutline', 'Subtitle outline', REEL_STYLE_OUTLINES.subtitle],
      ] as const as [key, label, d]
    }
      <label class="flex flex-col gap-1">
        <span class="block mb-1 text-xs">{label}</span>
        <NativeSelect
          class="w-full"
          value={value[key] ?? ''}
          onchange={(e) => set({ [key]: e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value) })}
        >
          <option value="">
            {run ? `Account default (${outlineLabel(inheritFrom[key], d)})` : `Default (${d}px)`}
          </option>
          {#each OUTLINES as n}<option value={n}>{n === 0 ? 'None' : `${n}px`}</option>{/each}
        </NativeSelect>
      </label>
    {/each}
  </div>
  <BoxFields label="Title box" value={value.titleBox} inherit={run} onchange={(v) => set({ titleBox: v })} />
  <BoxFields label="Subtitle box" value={value.subtitleBox} inherit={run} onchange={(v) => set({ subtitleBox: v })} />
  <ShadowFields
    label="Title shadow"
    value={value.titleShadow}
    inherit={run}
    onchange={(v) => set({ titleShadow: v })}
  />
  <ShadowFields
    label="Subtitle shadow"
    value={value.subtitleShadow}
    inherit={run}
    onchange={(v) => set({ subtitleShadow: v })}
  />
</div>
