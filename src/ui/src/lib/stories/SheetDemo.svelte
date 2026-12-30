<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import Sheet from '$lib/Sheet.svelte'
  import RulerSlider from '$lib/RulerSlider.svelte'

  /** Story wrapper: a button that opens a Sheet beside itself, with live state. */
  let {
    withTabs = true,
    withFooter = false,
    buttonAt = 'bottom',
  }: { withTabs?: boolean; withFooter?: boolean; buttonAt?: 'top' | 'bottom' } = $props()

  let open = $state(true)
  let anchor = $state<DOMRect | null>(null)
  let tab = $state('scale')
  let value = $state(100)
  let btn = $state<HTMLButtonElement>()!

  $effect(() => {
    anchor = btn.getBoundingClientRect()
  })
</script>

<div class="flex h-screen flex-col p-6 {buttonAt === 'bottom' ? 'justify-end' : 'justify-start'}">
  <div class="flex gap-2">
    <Button
      variant={open ? 'default' : 'outline'}
      size="xs"
      bind:ref={btn}
      onclick={(e) => {
        anchor = e.currentTarget.getBoundingClientRect()
        open = !open
      }}
    >
      Open sheet
    </Button>
  </div>
</div>

{#snippet footer()}
  <Button variant="outline">Footer action</Button>
{/snippet}

<Sheet
  {open}
  {anchor}
  label="Demo"
  title="Grade this clip"
  bind:tab
  tabs={
    withTabs
      ? [
          ['scale', 'Scale'],
          ['rotation', 'Rotation'],
          ['position', 'Position'],
        ]
      : []
  }
  footer={withFooter ? footer : undefined}
  onclose={() => (open = false)}
>
  {#if !withTabs}
    <p class="py-3 text-xs text-muted-foreground">A sheet without tabs: a title and Done.</p>
  {:else}
    <RulerSlider
      label={tab}
      {value}
      min={-100}
      max={300}
      step={1}
      tick={5}
      pxPerUnit={1.6}
      onchange={(v) => (value = v)}
    />
  {/if}
</Sheet>
