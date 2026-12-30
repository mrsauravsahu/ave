<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import Folder from '@lucide/svelte/icons/folder'
  import ListFilter from '@lucide/svelte/icons/list-filter'
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import Film from '@lucide/svelte/icons/film'
  import List from '@lucide/svelte/icons/list'
  import Plus from '@lucide/svelte/icons/plus'
  import ChevronRight from '@lucide/svelte/icons/chevron-right'
  import { onMount } from 'svelte'
  import { getProjects, publicFilePosterUrl } from '$lib/api'
  import type { ProjectSummary } from '$lib/api'
  import { parseProjectName, projectTitle } from '$lib/projectName'
  import { accounts, setAccount } from '$lib/accounts.svelte'
  import { useConnection } from '$lib/connection.svelte'

  const connection = useConnection()

  let projects = $state<ProjectSummary[]>([])
  let loading = $state(true)
  let filter = $state<'all' | 'uploaded' | 'configured' | 'rendered' | 'published'>('all')

  // Lifecycle order: clipped in → arranged → rendered → sent out.
  const FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'uploaded', label: 'Uploaded' },
    { key: 'configured', label: 'Configured' },
    { key: 'rendered', label: 'Rendered' },
    { key: 'published', label: 'Published' },
  ] as const

  // Published is layered over the pipeline, so it wins over the derived status.
  // Everything else files by the status the server already derives. Extra tags
  // (failed, empty, created, running) intentionally have no filter and stay in All.
  function bucket(p: ProjectSummary): 'uploaded' | 'configured' | 'rendered' | 'published' | 'other' {
    if (p.published) return 'published'
    if (p.status === 'uploaded' || p.status === 'configured' || p.status === 'rendered') return p.status
    return 'other'
  }

  // The account switcher scopes this list and nothing else — clips, library and
  // ingest stay global. With no account in scope every project shows.
  let inScope = $derived(
    accounts.current ? projects.filter((p) => parseProjectName(p.name).account === accounts.current) : projects,
  )
  let hidden = $derived(projects.length - inScope.length)

  let visible = $derived(
    inScope.filter(
      (p) => (filter === 'all' || bucket(p) === filter) && (origin === 'all' || (p.origin ?? 'human') === origin),
    ),
  )
  let counts = $derived.by(() => {
    const c = { all: inScope.length, uploaded: 0, configured: 0, rendered: 0, published: 0 }
    for (const p of inScope) {
      const b = bucket(p)
      if (b in c) c[b as keyof typeof c]++
    }
    return c
  })

  // Who made it: a ready-reel job or the chat agent ("ai"), or someone by hand.
  let origin = $state<'all' | 'human' | 'ai'>('all')
  const ORIGINS = [
    { key: 'all', label: 'Anyone' },
    { key: 'human', label: 'Human' },
    { key: 'ai', label: 'AI generated' },
  ] as const
  const originLabel = (p: ProjectSummary) => (p.origin === 'ai' ? 'AI generated' : 'Human')

  onMount(async () => {
    if (connection.online) projects = await getProjects()
    loading = false
  })
</script>

<section>
  <div class="mt-4 mb-2 flex items-center justify-between gap-2">
    <h2 class="text-xs font-bold tracking-wider text-muted-foreground uppercase">
      Projects{accounts.current ? ` · ${accounts.current}` : ''}
    </h2>
    <div class="flex items-center gap-3">
      {#if visible.length}
        <span class="text-xs text-muted-foreground/80">{visible.length}</span>
      {/if}
      <Button href="/create" disabled={!connection.online}><Plus size={14} /> New project</Button>
    </div>
  </div>

  {#if projects.length}
    <div class="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
      <div
        class="inline-flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-lg bg-muted/50 p-0.5 [scrollbar-width:none]"
      >
        {#each FILTERS as f (f.key)}
          <Button variant={filter === f.key ? 'secondary' : 'ghost'} size="sm" onclick={() => (filter = f.key)}>
            {f.label}{counts[f.key] ? ` · ${counts[f.key]}` : ''}
          </Button>
        {/each}
      </div>
      <!-- Made by: plain text toggles, the current one underlined -->
      <div class="flex items-center gap-3 text-xs" role="group" aria-label="Made by">
        {#each ORIGINS as o (o.key)}
          <button
            class="cursor-pointer underline-offset-4 {origin === o.key
              ? 'font-semibold text-foreground underline'
              : 'text-muted-foreground hover:text-foreground'}"
            aria-pressed={origin === o.key}
            onclick={() => (origin = o.key)}
          >
            {o.label}
          </button>
        {/each}
      </div>
    </div>
  {/if}

  {#if loading}
    <div class="py-6 flex justify-center"><Spinner /></div>
  {:else if projects.length === 0}
    <EmptyState
      icon={Folder}
      title="No projects yet"
      description="A project is several clips cut into one video. Start an empty one and upload into it, or pick clips you already have."
    >
      <Button href="/create" disabled={!connection.online}><Plus size={14} /> New project</Button>
      <Button variant="outline" href="/"><Film size={14} /> Pick from Clips</Button>
    </EmptyState>
  {:else if inScope.length === 0}
    <!-- Scoped to an account that has no projects yet. -->
    <EmptyState
      icon={Folder}
      title="No projects for @{accounts.current}"
      description="{hidden} project{hidden === 1 ? ' belongs' : 's belong'} to other accounts and {hidden === 1
        ? 'is'
        : 'are'} hidden."
    >
      <Button href="/create" disabled={!connection.online}><Plus size={14} /> New project</Button>
      <Button variant="outline" onclick={() => setAccount(null)}><List size={14} /> Show all accounts</Button>
    </EmptyState>
  {:else if visible.length === 0}
    <EmptyState
      icon={ListFilter}
      title="No {filter === 'all' ? '' : `${filter} `}projects{origin === 'all'
        ? ''
        : ` made by ${origin === 'ai' ? 'AI' : 'hand'}`}"
      description="Other projects are hidden by the filters above."
    >
      <Button
        variant="outline"
        onclick={() => {
          filter = 'all'
          origin = 'all'
        }}
      >
        <List size={14} /> Show all
      </Button>
    </EmptyState>
  {:else}
    <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {#each visible as p (p.name)}
        {@const parts = parseProjectName(p.name)}
        <a
          href="/project/{p.name}"
          class="flex flex-col rounded-xl border group border-border bg-card transition-colors hover:border-primary hover:bg-accent"
        >
          <div class="flex flex-row items-center gap-3 p-3 lg:gap-3.5 lg:p-3 2xl:gap-4 2xl:p-4">
            <!-- Clips inside the project, as a stack of first frames. Posters are
						     JPEGs, so a long list costs nothing in video bandwidth. -->
            {#if p.videos.length}
              <div
                class="relative mr-1 h-[calc(var(--sh)+var(--dy)*2)] w-[calc(var(--sw)+var(--dx)*3)] shrink-0 [--sw:40px] [--sh:46px] [--dx:7px] [--dy:3px] lg:[--sw:52px] lg:[--sh:60px] lg:[--dx:9px] lg:[--dy:4px] 2xl:[--sw:66px] 2xl:[--sh:76px] 2xl:[--dx:11px] 2xl:[--dy:5px]"
              >
                {#each p.videos.slice(0, 3) as v, i (v)}
                  <img
                    class="absolute top-[calc(var(--i)*var(--dy))] left-[calc(var(--i)*var(--dx))] z-[calc(3-var(--i))] h-[var(--sh)] w-[var(--sw)] rounded-[3px] border border-border bg-muted object-cover transition-transform duration-200 group-hover:-translate-y-px"
                    style="--i:{i}"
                    src={publicFilePosterUrl(p.name, v)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                {/each}
                {#if p.videoCount > 3}
                  <span
                    class="absolute -right-0.5 -bottom-0.5 z-[5] rounded-[3px] border border-border bg-muted px-1 py-px text-[0.5625rem] font-bold text-muted-foreground"
                  >
                    +{p.videoCount - 3}
                  </span>
                {/if}
              </div>
            {:else}
              <div
                class="relative mr-1 h-[var(--sh)] w-[var(--sw)] shrink-0 rounded-[3px] border border-dashed border-border [--sw:40px] [--sh:46px] lg:[--sw:52px] lg:[--sh:60px] 2xl:[--sw:66px] 2xl:[--sh:76px]"
              ></div>
            {/if}

            <div class="flex min-w-0 flex-1 flex-col gap-1">
              <!-- Names are `yyyy-mm-dd-account-title`. The title leads; the date
							     it was created and the account are metadata on the row below. -->
              <div class="flex min-w-0 items-baseline gap-2">
                <span class="min-w-0 flex-1 leading-tight font-semibold break-words" title={p.name}>
                  {projectTitle(p.name)}
                </span>
                {#if parts.date}
                  <span class="flex-none font-mono text-xs text-muted-foreground/80 tabular-nums">{parts.date}</span>
                {/if}
              </div>

              <!-- One quiet line of facts, dot-separated; only a failure is coloured. -->
              <div class="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                <span class={p.status === 'failed' ? 'text-destructive' : ''}>
                  {p.published ? 'published' : p.status}
                </span>
                <span aria-hidden="true">·</span>
                <span title={p.origin === 'ai' ? 'Made by a ready-reel job or the AI chat' : 'Made by hand'}>
                  {originLabel(p)}
                </span>
                {#if parts.account}
                  <span aria-hidden="true">·</span>
                  <span>@{parts.account}</span>
                {/if}
                <span aria-hidden="true">·</span>
                <span>{p.videoCount} clip{p.videoCount === 1 ? '' : 's'}</span>
                {#if p.busy}<Spinner class="size-3.5 ml-1" />{/if}
              </div>
            </div>

            <ChevronRight size={18} class="shrink-0 text-muted-foreground/60" />
          </div>
        </a>
      {/each}
    </div>
  {/if}
</section>
