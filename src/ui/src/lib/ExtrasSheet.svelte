<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import Smile from '@lucide/svelte/icons/smile'
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import Music from '@lucide/svelte/icons/music'
  import Eye from '@lucide/svelte/icons/eye'
  import Plus from '@lucide/svelte/icons/plus'
  import Check from '@lucide/svelte/icons/check'
  import X from '@lucide/svelte/icons/x'
  import * as api from '$lib/api'
  import Sheet from '$lib/Sheet.svelte'

  /**
   * The funny clips and instant sounds, laid out like the editor's Source panel:
   * a tile each with its first frame, name and length, an eye to preview it and a
   * plus to add it at the playhead. The sheet stays open, so with the timeline
   * playing it works as a soundboard.
   */
  interface Props {
    open: boolean
    project: string
    /** Put the copied file on the timeline; the editor decides where and how. */
    onadd: (extra: api.AddedExtra) => void
    onclose: () => void
  }
  let { open, project, onadd, onclose }: Props = $props()

  let extras = $state<api.Extra[]>([])
  let loaded = $state(false)
  let error = $state('')
  let busy = $state<string | null>(null)
  let justAdded = $state<string | null>(null)
  let previewing = $state<api.Extra | null>(null)

  $effect(() => {
    if (!open) previewing = null
    if (!open || loaded) return
    api
      .getExtras()
      .then((r) => (extras = r.files))
      .catch((e) => (error = e instanceof Error ? e.message : 'Could not read the library'))
      .finally(() => (loaded = true))
  })

  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
  const label = (file: string) => file.replace(/\.[^.]+$/, '')

  async function add(e: api.Extra) {
    if (busy) return
    busy = e.file
    error = ''
    try {
      onadd(await api.addProjectExtra(project, e.file))
      justAdded = e.file
      setTimeout(() => (justAdded = null), 900)
    } catch (err) {
      error = err instanceof Error ? err.message : `Could not add ${e.file}`
    } finally {
      busy = null
    }
  }
</script>

<Sheet {open} label="Memes and sounds" title="Memes & sounds" {onclose}>
  <div class="grid grid-cols-2 gap-2 py-3 sm:grid-cols-3">
    {#each extras as e (e.file)}
      <div class="group relative aspect-square overflow-hidden rounded-md border border-border bg-muted">
        {#if e.kind === 'video'}
          <img
            class="absolute inset-0 size-full object-cover"
            src={api.extraPosterUrl(e.file)}
            alt=""
            loading="lazy"
            decoding="async"
          />
        {:else}
          <div class="absolute inset-0 grid place-items-center text-muted-foreground/60"><Music size={36} /></div>
        {/if}
        <div
          class="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-1.5 pt-4 pb-1 text-white"
        >
          <div class="truncate font-mono text-[0.65625rem] font-semibold" title={e.file}>{label(e.file)}</div>
          {#if e.duration}<div class="text-[0.625rem] opacity-75">{clock(e.duration)}</div>{/if}
        </div>
        <Button
          variant="secondary"
          size="icon-xs"
          class="rounded-full absolute top-1 right-1 border-0 bg-black/55 text-white hover:bg-black/75"
          onclick={() => (previewing = e)}
          aria-label="Preview {e.file}"
          title="Preview"
        >
          <Eye size={12} />
        </Button>
        <Button
          variant="secondary"
          size="icon-xs"
          class="rounded-full absolute top-1 left-1 border-0 bg-black/55 text-white hover:bg-primary"
          disabled={busy !== null}
          onclick={() => add(e)}
          aria-label="Add {e.file}"
          title="Add at the playhead"
        >
          {#if busy === e.file}
            <Spinner class="size-3.5" />
          {:else if justAdded === e.file}
            <Check size={12} />
          {:else}
            <Plus size={12} />
          {/if}
        </Button>
      </div>
    {/each}
    {#if loaded && !extras.length && !error}
      <div class="col-span-full">
        <EmptyState
          compact
          icon={Smile}
          title="No memes or sounds yet"
          description="Put video or audio files in the library's clips folder and they show up here."
        />
      </div>
    {/if}
  </div>
  {#if error}<p class="pb-2 text-xs text-destructive">{error}</p>{/if}
</Sheet>

{#if previewing}
  {@const p = previewing}
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4"
    role="dialog"
    tabindex="-1"
    aria-label="Preview {p.file}"
    onkeydown={(ev) => ev.key === 'Escape' && (previewing = null)}
  >
    <div class="flex max-h-full w-full max-w-md flex-col gap-2 rounded-lg border border-border bg-card p-3 shadow-2xl">
      <div class="flex items-center gap-2">
        <span class="min-w-0 flex-1 truncate font-mono text-xs font-semibold">{label(p.file)}</span>
        <Button variant="ghost" size="icon-xs" onclick={() => (previewing = null)} aria-label="Close preview">
          <X size={14} />
        </Button>
      </div>
      {#if p.kind === 'video'}
        <!-- svelte-ignore a11y_media_has_caption -->
        <video
          class="max-h-[55dvh] w-full rounded-md bg-black"
          src={api.extraContentUrl(p.file)}
          controls
          autoplay
          playsinline
        ></video>
      {:else}
        <audio class="w-full" src={api.extraContentUrl(p.file)} controls autoplay></audio>
      {/if}
      <Button disabled={busy !== null} onclick={() => add(p)}><Plus size={14} /> Add at the playhead</Button>
    </div>
  </div>
{/if}
