<script lang="ts">
  import * as Popover from '$lib/components/ui/popover'
  import { cn } from '$lib/utils'
  import ChevronDown from '@lucide/svelte/icons/chevron-down'
  import { Badge } from '$lib/components/ui/badge'
  import { Input } from '$lib/components/ui/input'
  import { Button, buttonVariants } from '$lib/components/ui/button'
  import { NativeSelect } from '$lib/components/ui/native-select'
  import { Progress } from '$lib/components/ui/progress'
  import { Spinner } from '$lib/components/ui/spinner'
  import Plus from '@lucide/svelte/icons/plus'
  import X from '@lucide/svelte/icons/x'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import { onMount } from 'svelte'
  import { goto } from '$app/navigation'
  import FontPicker from '$lib/FontPicker.svelte'
  import { page } from '$app/state'
  import type { TemplateEntry } from '$lib/api'
  import {
    getFonts,
    getTemplates,
    getProjects,
    createProject,
    uploadMultipleFiles,
    getSticky,
    addInputsFromSticky,
    addInputFromInbox,
    addInputFromIngestSource,
    addAccount,
  } from '$lib/api'
  import { accounts as accountStore, loadAccounts } from '$lib/accounts.svelte'

  let templates = $state<TemplateEntry[]>([])
  // The list is the server's (.ave.json), shared with the app bar's switcher.
  const accounts = $derived(accountStore.all)
  let account = $state('')
  // Set when the account dropdown is on "New account…", which swaps in a text field.
  let newAccount = $state(false)
  let name = $state('')
  let template = $state('youtube-16-9')
  // Null is the renderer's built-in font, as on the project's own settings.
  const BUILTIN_FONT = 'Bowlby One'
  let defaultFont = $state<string | null>(null)
  let fonts = $state<string[]>([])
  let error = $state('')
  let creating = $state(false)
  let movingVideos = $state(false)
  // Files picked here upload straight into the new project's own sources; they
  // never enter the shared clips pool.
  let files = $state<File[]>([])
  let uploadPct = $state<number[]>([])
  let uploadingFiles = $state(false)
  const fmtSize = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(b / 1e6))} MB`)

  function pickFiles(e: Event) {
    const input = e.currentTarget as HTMLInputElement
    const seen = new Set(files.map((f) => f.name))
    files = [...files, ...Array.from(input.files ?? []).filter((f) => !seen.has(f.name))]
    uploadPct = files.map(() => 0)
    input.value = ''
  }
  function dropFile(i: number) {
    files = files.filter((_, j) => j !== i)
    uploadPct = files.map(() => 0)
  }
  // The server makes the project folder in the background, so wait for it to
  // show up before the first upload asks for it.
  async function projectExists(name: string) {
    for (let i = 0; i < 60; i++) {
      if ((await getProjects()).some((p) => p.name === name)) return true
      await new Promise((r) => setTimeout(r, 500))
    }
    return false
  }

  const stickyName = $derived(page.url.searchParams.get('sticky'))
  // Clips promoted from the Clips tab. They are already chosen, so this screen only
  // asks for a name and a template, and both have defaults.
  const clips = $derived((page.url.searchParams.get('clips') ?? '').split(',').filter(Boolean).map(decodeURIComponent))

  // An ingested source promoted from the ingest screen. Its kept moments are
  // already chosen there, so this screen still only asks for a name.
  const ingestSource = $derived(page.url.searchParams.get('source'))
  // The original file name, carried from the ingest screen so the default
  // project name is the source's name rather than its uuid.
  const ingestName = $derived(page.url.searchParams.get('name'))
  const ingestSegments = $derived.by<'all' | number[]>(() => {
    const raw = page.url.searchParams.get('segments')
    if (!raw || raw === 'all') return 'all'
    const idx = raw.split(',').filter(Boolean).map(Number).filter(Number.isInteger)
    return idx.length ? idx : 'all'
  })
  const ingestSegmentCount = $derived(ingestSegments === 'all' ? null : (ingestSegments as number[]).length)

  const hasPicked = $derived(!stickyName && !clips.length && !ingestSource)

  function defaultName(clip: string) {
    return (
      clip
        .replace(/\.[^.]+$/, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'my-video'
    )
  }

  // The server date-prefixes the name; show the resulting path. Projects are
  // named `yyyy-mm-dd-<account>-<title>`; the account is picked here and
  // prepended to the title before the server adds the date.
  const today = new Date().toISOString().slice(0, 10)
  const slug = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  const accountSlug = $derived(slug(account))
  const projectSlug = $derived([accountSlug, slug(name) || 'my-video'].filter(Boolean).join('-'))
  const preview = $derived(`${today}-${projectSlug}`)
  const activeTemplate = $derived(templates.find((t) => t.name === template))

  onMount(async () => {
    templates = await getTemplates()
    getFonts()
      .then((list) => (fonts = list))
      .catch(() => {})
    await loadAccounts()
    // A new project defaults to the account the app is scoped to.
    account = accountStore.current ?? accounts[0] ?? ''
    // With none to pick from, the dropdown would hold only "New account", already
    // chosen and so impossible to choose: go straight to typing one.
    if (!accounts.length) newAccount = true
    if (!templates.some((t) => t.name === template) && templates.length) template = templates[0].name
    if (stickyName) {
      const sticky = await getSticky(stickyName)
      if (sticky.title) name = sticky.title
    } else if (clips.length) {
      name = defaultName(clips[0])
    } else if (ingestSource) {
      name = defaultName(ingestName ?? ingestSource)
    }
  })

  async function submit() {
    error = ''
    creating = true
    try {
      // A hand-typed account is remembered so it is offered next time, even
      // before this project exists on disk. Not worth failing creation over.
      if (newAccount && accountSlug) {
        try {
          accountStore.all = await addAccount(accountSlug)
        } catch {}
      }
      const data = await createProject(projectSlug, template, defaultFont)
      if (stickyName) {
        movingVideos = true
        await addInputsFromSticky(data.name, stickyName)
      } else if (clips.length) {
        movingVideos = true
        // Selection order is preserved as the initial input order.
        for (const clip of clips) await addInputFromInbox(data.name, clip)
      } else if (ingestSource) {
        movingVideos = true
        await addInputFromIngestSource(data.name, ingestSource, ingestSegments)
      } else if (files.length) {
        uploadingFiles = true
        if (!(await projectExists(data.name)))
          throw new Error('The project was not ready; open it and upload from there')
        const result = await uploadMultipleFiles(
          data.name,
          files,
          (i, pct) => (uploadPct[i] = pct),
          (i, ok) => (uploadPct[i] = ok ? 100 : 0),
        )
        if (result.failed.length) {
          // The project exists, so keep the user here to retry from its page.
          throw new Error(
            `Created, but ${result.failed.length} file(s) failed: ${result.failed.join(', ')}. Upload them from the project page.`,
          )
        }
      }
      goto(`/project/${data.name}`)
    } catch (e: any) {
      error = e.message
    } finally {
      creating = false
      movingVideos = false
      uploadingFiles = false
    }
  }

  let templateOpen = $state(false)
</script>

<div class="mx-auto max-w-lg">
  <h1 class="pb-3 text-xl font-semibold tracking-tight">New Project</h1>

  {#if stickyName}
    <Badge variant="info">Videos from this idea move into the project</Badge>
  {:else if clips.length}
    <Badge variant="info">{clips.length} clip{clips.length !== 1 ? 's' : ''} move into the project</Badge>
  {:else if ingestSource}
    <Badge variant="info">
      {ingestSegmentCount ?? 'All'} moment{ingestSegmentCount === 1 ? '' : 's'} from {ingestName ?? ingestSource} become
      clips
    </Badge>
    <p class="mt-1.5 text-xs text-muted-foreground">
      The master and its transcripts move out of the ingestion library into this project — projects are the long-term
      storage. Nothing is re-cut: each moment becomes an in/out point over the one file, so you can still nudge every
      boundary in the editor.
    </p>
  {/if}

  <fieldset class="mb-4 flex min-w-0 flex-col gap-1.5 mt-4">
    <legend class="mb-1.5 text-sm font-medium">Account</legend>
    {#if newAccount}
      <div class="flex gap-2">
        <Input class="h-9 flex-1" bind:value={account} type="text" placeholder="account-handle" />
        {#if accounts.length}
          <Button
            variant="ghost"
            onclick={() => {
              newAccount = false
              account = accounts[0] ?? ''
            }}
          >
            <X size={14} /> Cancel
          </Button>
        {/if}
      </div>
      {#if !accounts.length}
        <p class="text-xs text-muted-foreground">
          You have no accounts yet. Name the channel this is for; it is remembered for next time.
        </p>
      {/if}
    {:else}
      <NativeSelect
        class="w-full"
        value={account}
        onchange={(e) => {
          const v = (e.currentTarget as HTMLSelectElement).value
          if (v === '__new') {
            newAccount = true
            account = ''
          } else {
            account = v
          }
        }}
      >
        {#each accounts as a (a)}
          <option value={a}>{a}</option>
        {/each}
        <option value="__new">New account…</option>
      </NativeSelect>
    {/if}
  </fieldset>

  <fieldset class="mb-4 flex min-w-0 flex-col gap-1.5">
    <legend class="mb-1.5 text-sm font-medium">Project name</legend>
    <Input class="h-9 w-full" bind:value={name} type="text" placeholder="my-video" />
    <p class="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      Date and account are added automatically <ArrowRight size={12} />
      <span class="font-mono text-foreground">{preview}</span>
    </p>
  </fieldset>

  {#if hasPicked}
    <fieldset class="mb-4 flex min-w-0 flex-col gap-1.5">
      <legend class="mb-1.5 text-sm font-medium">Sources</legend>
      <Input class="h-9 w-full" type="file" accept="video/*" multiple onchange={pickFiles} disabled={creating} />
      {#each files as f, i (f.name)}
        <div class="flex items-center gap-2 text-xs">
          <span class="min-w-0 flex-1 truncate font-mono">{f.name}</span>
          <span class="text-muted-foreground">{fmtSize(f.size)}</span>
          {#if uploadingFiles}
            <Progress class="w-20" value={uploadPct[i] ?? 0} max={100} />
          {:else}
            <Button variant="ghost" size="xs" aria-label="Remove {f.name}" onclick={() => dropFile(i)}>
              <X size={12} />
            </Button>
          {/if}
        </div>
      {/each}
      <p class="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        Optional. These belong to this project only, not the shared clips. You can add more later.
      </p>
    </fieldset>
  {/if}

  <fieldset class="mb-4 flex min-w-0 flex-col gap-1.5">
    <legend class="mb-1.5 text-sm font-medium">Template</legend>
    <!-- A dropdown rather than a <select>, to match the font picker below it. -->
    <Popover.Root bind:open={templateOpen}>
      <Popover.Trigger
        class={cn(buttonVariants({ variant: 'outline' }), 'h-9 w-full justify-between text-base font-normal')}
      >
        <span class="truncate">{activeTemplate?.label ?? ''}</span>
        <ChevronDown class="size-4 text-muted-foreground" aria-hidden="true" />
      </Popover.Trigger>
      <Popover.Content align="start" portalProps={{ disabled: true }} class="w-(--bits-popover-anchor-width) p-1">
        <ul class="flex max-h-72 flex-col gap-0.5 overflow-y-auto">
          {#each templates as t}
            <li>
              <Button
                variant={template === t.name ? 'secondary' : 'ghost'}
                class="w-full justify-start text-base font-normal"
                onclick={() => {
                  template = t.name
                  templateOpen = false
                }}
              >
                <span class="truncate">{t.label}</span>
              </Button>
            </li>
          {/each}
        </ul>
      </Popover.Content>
    </Popover.Root>
  </fieldset>

  <fieldset class="mb-4 flex min-w-0 flex-col gap-1.5">
    <legend class="mb-1.5 text-sm font-medium">Default font</legend>
    <FontPicker
      value={defaultFont}
      {fonts}
      width="w-full"
      previewClass="text-base"
      inheritLabel={BUILTIN_FONT}
      inheritFont={BUILTIN_FONT}
      onchange={(font) => (defaultFont = font)}
    />
    <p class="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
      For subtitles, and text with no font of its own. You can change it later.
    </p>
  </fieldset>

  {#if error}
    <p class="mt-3 text-xs text-destructive">{error}</p>
  {/if}

  <div class="h-4"></div>
  <Button size="lg" class="w-full" onclick={submit} disabled={!name || creating}>
    {#if uploadingFiles}
      <Spinner /> Uploading sources…
    {:else if movingVideos}
      <Spinner /> Moving videos…
    {:else if creating}
      <Spinner /> Creating…
    {:else}
      <Plus size={16} /> Create Project
    {/if}
  </Button>
</div>
