<script lang="ts">
  import * as Dialog from '$lib/components/ui/dialog'
  import { Input } from '$lib/components/ui/input'
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import Folder from '@lucide/svelte/icons/folder'
  import Plus from '@lucide/svelte/icons/plus'
  import X from '@lucide/svelte/icons/x'
  import { goto } from '$app/navigation'
  import { addInputFromInbox, getProjects, type ProjectSummary } from '$lib/api'

  // Where should these clips go: a new project, or one that exists. The same
  // choice the gallery's destination sheet asks, for clips already in the pool.
  let { clips, onclose }: { clips: string[]; onclose: () => void } = $props()

  let projects = $state<ProjectSummary[]>([])
  let query = $state('')
  let busy = $state('')
  let error = $state('')

  $effect(() => {
    getProjects()
      .then((p) => (projects = p))
      .catch((e) => (error = e.message))
  })

  const q = $derived(query.trim().toLowerCase())
  const matching = $derived(projects.filter((p) => !q || p.name.toLowerCase().includes(q)))

  function toNewProject() {
    busy = '__project__'
    goto(`/create?clips=${clips.map(encodeURIComponent).join(',')}`)
  }

  async function toProject(name: string) {
    busy = name
    error = ''
    try {
      for (const clip of clips) await addInputFromInbox(name, clip)
      await goto(`/project/${name}`)
    } catch (e: any) {
      error = e.message
      busy = ''
    }
  }
</script>

<Dialog.Root
  open
  onOpenChange={(open) => {
    if (!open) {
      if (!busy) onclose()
    }
  }}
>
  <Dialog.Content drawer showCloseButton={false} class="block max-h-[90dvh] overflow-y-auto sm:max-w-md">
    <Dialog.Title class="text-base font-semibold">Use in a project</Dialog.Title>

    <Input class="h-9 mt-3 w-full" placeholder="Search projects" bind:value={query} disabled={!!busy} />

    <div class="mt-3 flex flex-col gap-1">
      <Button
        variant="ghost"
        size="lg"
        class="h-auto w-full justify-start gap-3 py-2.5"
        onclick={toNewProject}
        disabled={!!busy}
      >
        <span class="grid size-6 shrink-0 place-items-center rounded-lg bg-muted"><Plus size={14} /></span>
        <span class="flex flex-col items-start text-left">
          <span class="text-sm font-semibold">New project</span>
          <span class="text-xs font-normal text-muted-foreground">Start editing this clip</span>
        </span>
      </Button>

      {#if matching.length}
        <h3 class="mt-3.5 mb-1.5 px-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">
          Existing projects
        </h3>
        {#each matching as p (p.name)}
          <Button
            variant="ghost"
            size="lg"
            class="h-auto w-full justify-start gap-3 px-2 py-2.5"
            onclick={() => toProject(p.name)}
            disabled={!!busy}
          >
            <span class="flex min-w-0 flex-1 flex-col items-start text-left">
              <span class="max-w-full truncate text-sm font-semibold">{p.name}</span>
              <span class="text-xs font-normal text-muted-foreground">
                {p.status}{p.videoCount ? ` · ${p.videoCount} clip${p.videoCount !== 1 ? 's' : ''}` : ''}
              </span>
            </span>
            {#if busy === p.name}<Spinner class="size-3.5" />{:else}<Folder size={16} />{/if}
          </Button>
        {/each}
      {:else if q}
        <p class="py-4 text-center text-xs text-muted-foreground">Nothing matches “{query}”.</p>
      {/if}
    </div>

    {#if error}
      <p class="mt-2 text-xs text-destructive">{error}</p>
    {/if}

    <div class="mt-4 flex justify-end gap-2">
      <Button variant="secondary" size="lg" onclick={onclose} disabled={!!busy}><X size={16} /> Close</Button>
    </div>
  </Dialog.Content>
</Dialog.Root>
