<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import Smartphone from '@lucide/svelte/icons/smartphone'
  import { Button } from '$lib/components/ui/button'
  import { Input } from '$lib/components/ui/input'
  import { Spinner } from '$lib/components/ui/spinner'
  import X from '@lucide/svelte/icons/x'
  import Check from '@lucide/svelte/icons/check'
  import { getDeviceClips, deviceClipPosterUrl, type DeviceClip } from '$lib/api'

  /**
   * A picker over the phone's gallery. It only chooses: what to do with the
   * chosen clips (here, copy them straight into one project) is the caller's.
   */
  interface Props {
    confirmLabel?: string
    onpick: (clips: DeviceClip[]) => void
    onclose: () => void
  }
  let { confirmLabel = 'Add', onpick, onclose }: Props = $props()

  const PAGE = 30
  let clips = $state<DeviceClip[]>([])
  let total = $state(0)
  let loading = $state(false)
  let error = $state('')
  let search = $state('')
  let chosen = $state<Record<string, DeviceClip>>({})
  const chosenList = $derived(Object.values(chosen))

  async function load(reset = false) {
    if (loading) return
    loading = true
    error = ''
    try {
      const data = await getDeviceClips(reset ? 0 : clips.length, PAGE, search)
      clips = reset ? data.files : [...clips, ...data.files]
      total = data.total
    } catch (e) {
      error = e instanceof Error ? e.message : 'Could not read the gallery'
    } finally {
      loading = false
    }
  }
  load(true)

  function toggle(c: DeviceClip) {
    if (chosen[c.id]) delete chosen[c.id]
    else chosen[c.id] = c
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<div
  class="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center"
  role="dialog"
  aria-label="Add from gallery"
  tabindex="-1"
  onkeydown={(e) => e.key === 'Escape' && onclose()}
>
  <div
    class="relative flex max-h-[85dvh] w-full max-w-lg flex-col rounded-t-box border border-border bg-card shadow-2xl sm:rounded-lg"
  >
    <div class="flex items-center gap-2 border-b border-border px-3 py-2">
      <h3 class="flex-1 text-sm font-semibold">Add from gallery</h3>
      <Button variant="ghost" size="xs" onclick={onclose} aria-label="Close"><X size={14} /></Button>
    </div>
    <form
      class="px-3 pt-2"
      onsubmit={(e) => {
        e.preventDefault()
        load(true)
      }}
    >
      <Input class="w-full" placeholder="Search by name" bind:value={search} />
    </form>
    <div class="grid flex-1 grid-cols-3 gap-1.5 overflow-y-auto p-3">
      {#each clips as c (c.id)}
        <button
          class="relative aspect-video overflow-hidden rounded-sm bg-black {chosen[c.id] ? 'ring-2 ring-primary' : ''}"
          onclick={() => toggle(c)}
          title={c.name}
        >
          <img src={deviceClipPosterUrl(c.id)} alt={c.name} loading="lazy" class="size-full object-cover" />
          {#if chosen[c.id]}
            <span
              class="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground"
            >
              <Check size={12} strokeWidth={3} />
            </span>
          {/if}
          <span
            class="absolute inset-x-0 bottom-0 truncate bg-black/60 px-1 text-left font-mono text-[0.625rem] text-white"
          >
            {c.name}
          </span>
        </button>
      {/each}
      {#if !clips.length && !loading && !error}
        <div class="col-span-3">
          <EmptyState compact icon={Smartphone} title={search.trim() ? 'No clips match' : 'No clips in the gallery'} />
        </div>
      {/if}
    </div>
    {#if error}<p class="px-3 text-xs text-destructive">{error}</p>{/if}
    {#if clips.length < total}
      <Button variant="ghost" class="mx-3" onclick={() => load()} disabled={loading}>
        {#if loading}<Spinner class="size-3.5" />{:else}Load more{/if}
      </Button>
    {/if}
    <div class="border-t border-border p-3">
      <Button size="lg" class="w-full" disabled={!chosenList.length} onclick={() => onpick(chosenList)}>
        {confirmLabel}{chosenList.length ? ` ${chosenList.length} clip${chosenList.length > 1 ? 's' : ''}` : ''}
      </Button>
    </div>
  </div>
</div>
