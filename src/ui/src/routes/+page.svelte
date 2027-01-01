<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import SearchX from '@lucide/svelte/icons/search-x'
  import Scissors from '@lucide/svelte/icons/scissors'
  import Import from '@lucide/svelte/icons/import'
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import { Progress } from '$lib/components/ui/progress'
  import { Input } from '$lib/components/ui/input'
  import * as Card from '$lib/components/ui/card'
  import * as Dialog from '$lib/components/ui/dialog'
  import { NativeSelect } from '$lib/components/ui/native-select'
  import { formatBytes } from '$lib/utils'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import Captions from '@lucide/svelte/icons/captions'
  import ChevronDown from '@lucide/svelte/icons/chevron-down'
  import Folder from '@lucide/svelte/icons/folder'
  import Lightbulb from '@lucide/svelte/icons/lightbulb'
  import Plus from '@lucide/svelte/icons/plus'
  import SquareCheck from '@lucide/svelte/icons/square-check'
  import Upload from '@lucide/svelte/icons/upload'
  import X from '@lucide/svelte/icons/x'
  import Check from '@lucide/svelte/icons/check'
  import Smartphone from '@lucide/svelte/icons/smartphone'
  import Film from '@lucide/svelte/icons/film'
  import { onMount } from 'svelte'
  import { goto } from '$app/navigation'
  import ClipThumb from '$lib/ClipThumb.svelte'
  import GeneratePanel from '$lib/GeneratePanel.svelte'
  import { header } from '$lib/header.svelte'
  import { activeServer, aiEnabled } from '$lib/servers.svelte'
  import { useConnection } from '$lib/connection.svelte'
  import {
    getClips,
    uploadClips,
    deleteDeviceClip,
    getProjects,
    getLibraryStickies,
    libraryStickyPosterUrl,
    createStickyFromInbox,
    addToStickyFromInbox,
    renameSticky,
    addInputFromInbox,
    getLibrarySettings,
    saveLibrarySettings,
    backfillClipSubtitles,
    type LibrarySettings,
    type Clip,
    type ProjectSummary,
    getDeviceInfo,
    getDeviceClips,
    deviceClipPosterUrl,
    deviceClipContentUrl,
    readDeviceClip,
    deviceOrigin,
    type DeviceClip,
    type ClipSort,
    type DeviceInfo,
    type LibrarySticky,
  } from '$lib/api'

  const connection = useConnection()

  // The landing surface: generate a project, then the clip pool below it.
  // Footage comes in on /ingest. No project is needed to get here or to do anything.
  // 'device' is the phone's own gallery, and only exists when the server runs on
  // this phone. Its tiles are not clips yet: they become clips when imported.
  type Filter = 'all' | 'edited' | 'ideas' | 'device'

  let clips = $state<Clip[]>([])
  let total = $state(0)
  let loading = $state(false)
  let loaded = $state(false)
  let filter = $state<Filter>('all')
  let search = $state('')
  let sort = $state<ClipSort>('date-desc')
  let searchTimer: ReturnType<typeof setTimeout> | undefined

  let uploading = $state(false)
  let uploadPct = $state(0)
  let uploadError = $state('')
  let fileInput = $state<HTMLInputElement>()

  let selecting = $state(false)
  let selected = $state<string[]>([])

  // The on-device gallery. `device` stays null until the probe answers, so the
  // tab never flickers in on a PC.
  let device = $state<DeviceInfo | null>(null)
  let deviceClips = $state<DeviceClip[]>([])
  let deviceTotal = $state(0)
  let deviceLoading = $state(false)
  let importing = $state('')
  let importError = $state('')
  // Gallery clips whose copy on the ave server was verified, waiting for the
  // user to decide whether to free the space on the phone.
  let copied = $state<DeviceClip[]>([])
  let removing = $state(false)

  async function removeCopied() {
    if (!copied.length || removing) return
    if (
      !confirm(
        `Remove ${copied.length} clip${copied.length !== 1 ? 's' : ''} from this list? The files stay on the phone (hidden here, not deleted) and the server copies are kept.`,
      )
    )
      return
    removing = true
    importError = ''
    const left: DeviceClip[] = []
    for (const c of copied) {
      try {
        await deleteDeviceClip(c.id)
      } catch (err) {
        left.push(c)
        importError = err instanceof Error ? err.message : 'Could not delete from the phone'
      }
    }
    copied = left
    removing = false
    deviceClips = []
    await loadDeviceClips(true)
  }
  // Posters come from ffmpeg on the device server. If it is not installed there
  // is no frame to show, and a broken <img> is worse than an honest icon.
  let posterFailed = $state<string[]>([])

  let stickies = $state<LibrarySticky[]>([])
  let editingSticky = $state<string | null>(null)
  let editTitle = $state('')

  // Destination sheet — where a selection of clips goes.
  let destOpen = $state(false)
  let destQuery = $state('')
  let destBusy = $state('')
  let destError = $state('')
  let projects = $state<ProjectSummary[]>([])

  const PAGE = 50

  function timeAgo(iso: string) {
    const diff = Date.now() - new Date(iso).getTime()
    const mins = Math.floor(diff / 60000)
    if (mins < 1) return 'just now'
    if (mins < 60) return `${mins}m ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24) return `${hrs}h ago`
    return `${Math.floor(hrs / 24)}d ago`
  }

  function ideaLabel(s: LibrarySticky) {
    return s.title ?? 'unnamed idea'
  }

  const q = $derived(destQuery.trim().toLowerCase())
  const matchingIdeas = $derived(
    stickies.filter((s) => !q || ideaLabel(s).toLowerCase().includes(q) || s.name.toLowerCase().includes(q)),
  )
  const matchingProjects = $derived(projects.filter((p) => !q || p.name.toLowerCase().includes(q)))

  async function loadClips(reset = false) {
    if (!connection.online) {
      loaded = true
      return
    }
    if (loading) return
    loading = true
    const sorted = sort
    try {
      const offset = reset ? 0 : clips.length
      const f = filter === 'edited' ? 'edited' : undefined
      const data = await getClips(offset, PAGE, f, search, sorted)
      clips = reset ? data.files : [...clips, ...data.files]
      total = data.total
    } finally {
      loading = false
      loaded = true
    }
    // The order was changed while this page was on its way, so it is in the old one.
    if (sorted !== sort) await loadClips(true)
  }

  async function loadDeviceClips(reset = false) {
    if (deviceLoading) return
    deviceLoading = true
    importError = ''
    const sorted = sort
    try {
      const offset = reset ? 0 : deviceClips.length
      const data = await getDeviceClips(offset, PAGE, search, sorted)
      deviceClips = reset ? data.files : [...deviceClips, ...data.files]
      deviceTotal = data.total
    } catch (err) {
      importError = err instanceof Error ? err.message : 'Could not read the gallery'
    } finally {
      deviceLoading = false
    }
    if (sorted !== sort) await loadDeviceClips(true)
  }

  async function setFilter(f: Filter) {
    if (filter === f) return
    filter = f
    selecting = false
    selected = []
    if (f === 'ideas') {
      stickies = connection.online ? await getLibraryStickies() : []
    } else if (f === 'device') {
      deviceClips = []
      await loadDeviceClips(true)
    } else {
      clips = []
      await loadClips(true)
    }
  }

  // Debounced so typing does not fire a request per keystroke.
  function onSearchInput() {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(async () => {
      selecting = false
      selected = []
      if (filter === 'device') {
        deviceClips = []
        await loadDeviceClips(true)
        return
      }
      clips = []
      await loadClips(true)
    }, 200)
  }

  async function onSortChange(next: ClipSort) {
    sort = next
    selecting = false
    selected = []
    if (filter === 'device') await loadDeviceClips(true)
    else await loadClips(true)
  }

  function clearSearch() {
    search = ''
    onSearchInput()
  }

  async function handleUpload(e: Event) {
    const input = e.target as HTMLInputElement
    const files = input.files
    if (!files?.length) return
    uploading = true
    uploadPct = 0
    uploadError = ''
    try {
      await uploadClips(Array.from(files), (pct) => (uploadPct = pct))
      if (filter === 'ideas') filter = 'all'
      await loadClips(true)
    } catch (err: any) {
      uploadError = err.message ?? 'Upload failed'
    } finally {
      uploading = false
      input.value = ''
    }
  }

  function toggleSelect(name: string) {
    selected = selected.includes(name) ? selected.filter((n) => n !== name) : [...selected, name]
  }

  function onClipClick(clip: Clip) {
    if (selecting) {
      // A dropped file is not in the pool yet, so there is nothing to add anywhere.
      if (!clip.dropped) toggleSelect(clip.name)
    } else goto(`/clip/${encodeURIComponent(clip.name)}`)
  }

  /**
   * Gallery file -> pool clip. The bytes are read off the phone's own server and
   * uploaded to the ave server that owns the pool, so the phone never stores,
   * transcribes or renders anything — it is a file source. This is the ordinary
   * upload path, which is why nothing downstream knows about the gallery.
   */
  async function copyFromDevice(clip: DeviceClip, signal?: AbortSignal): Promise<string> {
    const file = await readDeviceClip(clip, signal)
    const r = await uploadClips([file], (pct) => (uploadPct = pct), signal)
    const id = r.clips[0]?.name
    if (!id) throw new Error(`Upload rejected ${clip.name}`)
    // "Copied correctly" = the server stored as many bytes as the phone holds.
    // Only a verified copy is offered for removal from the phone.
    if (r.clips[0].size === clip.size && !copied.some((c) => c.id === clip.id)) copied = [...copied, clip]
    return id
  }

  // Tapping a gallery tile just plays it, straight off the phone's server. Nothing
  // is copied until the clip is actually sent somewhere (see importSelection).
  let previewClip = $state<DeviceClip | null>(null)

  // The phone only reads. A gallery clip can be copied only when the active ave
  // server is a different, reachable one (the Mac): never the phone's own server,
  // and never the static host the PWA is served from (that was the 405).
  function sameHost(a: string, b: string): boolean {
    const norm = (u: string) =>
      u.replace(/\/$/, '').replace('//127.0.0.1', '//localhost').replace('//[::1]', '//localhost')
    return norm(a) === norm(b)
  }
  const copyTarget = $derived.by(() => {
    const s = activeServer()
    return s && s.status === 'ok' && !sameHost(s.url, deviceOrigin()) ? s : null
  })

  function onDeviceClipClick(clip: DeviceClip) {
    if (selecting) toggleSelect(clip.id)
    else previewClip = clip
  }

  // "Add to…" from the player: the one clip becomes the selection, and the
  // destination sheet does the copy once a destination is picked.
  function addPreviewTo() {
    if (!previewClip || !copyTarget) return
    selected = [previewClip.id]
    previewClip = null
    openDest()
  }

  /**
   * Gallery ids are not pool ids, and every destination (project, idea, new
   * project) speaks pool ids. So the selected gallery clips are copied phone ->
   * ave server here, and only here: once a destination has been picked. Each
   * copied id replaces its gallery id in the selection, so a retry after a failed
   * filing does not copy the same clip twice.
   */
  let copyAbort: AbortController | null = null

  function cancelCopy() {
    copyAbort?.abort()
  }

  async function importSelection(): Promise<string[]> {
    copyAbort = new AbortController()
    const { signal } = copyAbort
    for (let i = 0; i < selected.length; i++) {
      const clip = deviceClips.find((c) => c.id === selected[i])
      if (!clip) continue
      importing = clip.id
      uploadPct = 0
      try {
        selected[i] = await copyFromDevice(clip, signal)
      } catch (err) {
        if (signal.aborted) throw new Error('Copy cancelled')
        throw err
      } finally {
        importing = ''
      }
    }
    copyAbort = null
    return [...selected]
  }

  // One sheet for every destination, so the choice is made in one place rather
  // than split across competing buttons.
  async function openDest() {
    destQuery = ''
    destError = ''
    destBusy = ''
    destOpen = true
    ;[projects, stickies] = await Promise.all([getProjects(), getLibraryStickies()])
  }

  async function toNewProject() {
    destBusy = '__project__'
    destError = ''
    try {
      const ids = await importSelection()
      // Selection order becomes the initial clip order; the editor can reorder later.
      goto(`/create?clips=${ids.map(encodeURIComponent).join(',')}`)
    } catch (e: any) {
      destError = e.message
      destBusy = ''
    }
  }

  async function toNewIdea() {
    destBusy = '__idea__'
    destError = ''
    try {
      await createStickyFromInbox(await importSelection())
      await afterFiled()
    } catch (e: any) {
      destError = e.message
      destBusy = ''
    }
  }

  async function toIdea(sticky: LibrarySticky) {
    destBusy = sticky.name
    destError = ''
    try {
      await addToStickyFromInbox(sticky.name, await importSelection())
      await afterFiled()
    } catch (e: any) {
      destError = e.message
      destBusy = ''
    }
  }

  async function toProject(name: string) {
    destBusy = name
    destError = ''
    try {
      for (const clip of await importSelection()) await addInputFromInbox(name, clip)
      goto(`/project/${name}`)
    } catch (e: any) {
      destError = e.message
      destBusy = ''
    }
  }

  // Filing moves clips out of the pool, so refresh rather than trusting local state.
  async function afterFiled() {
    destOpen = false
    destBusy = ''
    selecting = false
    selected = []
    await loadClips(true)
  }

  function startEditing(sticky: LibrarySticky) {
    editingSticky = sticky.name
    editTitle = sticky.title ?? ''
  }

  async function saveTitle(sticky: LibrarySticky) {
    const trimmed = editTitle.trim()
    if (trimmed && trimmed !== (sticky.title ?? '')) {
      await renameSticky(sticky.name, trimmed)
      sticky.title = trimmed
    }
    editingSticky = null
  }

  // --- Subtitles ---------------------------------------------------------
  // Transcription runs behind the upload, so the grid has to find out when a
  // clip finishes. Polled only while something is actually in flight; an idle
  // pool makes no requests.
  let settings = $state<LibrarySettings | null>(null)
  let backfilling = $state(false)
  let backfillMsg = $state('')

  const transcribing = $derived(clips.some((c) => c.subtitles === 'queued' || c.subtitles === 'running'))

  async function toggleAutoSubtitles() {
    if (!settings) return
    const next = !settings.autoSubtitleClips
    settings = { ...settings, autoSubtitleClips: next }
    try {
      settings = await saveLibrarySettings({ autoSubtitleClips: next })
    } catch {
      settings = { ...settings, autoSubtitleClips: !next }
    }
  }

  async function runBackfill() {
    backfilling = true
    backfillMsg = ''
    try {
      const r = await backfillClipSubtitles()
      backfillMsg = r.count ? `Transcribing ${r.count} clip${r.count === 1 ? '' : 's'}…` : 'Nothing left to transcribe.'
      await loadClips(true)
    } catch (err) {
      backfillMsg = err instanceof Error ? err.message : 'Could not start'
    }
    backfilling = false
  }

  onMount(() => {
    loadClips(true)
    getLibrarySettings()
      .then((s) => (settings = s))
      .catch(() => {})
    // A server that is not on the phone answers onDevice: false, and a server
    // too old to know the route 404s. Both mean "no gallery here".
    getDeviceInfo()
      .then((d) => (device = d))
      .catch(() => {})

    const poll = setInterval(() => {
      if (transcribing && !document.hidden) loadClips(true)
    }, 5000)
    return () => clearInterval(poll)
  })

  // Upload sits in the app bar on a wide screen, for as long as this page is up.
  $effect(() => {
    header.action = uploadAction
    return () => {
      header.action = null
    }
  })
</script>

<svelte:head>
  <title>ave</title>
</svelte:head>

<input bind:this={fileInput} type="file" accept="video/*" multiple class="hidden" onchange={handleUpload} />

{#snippet uploadAction()}
  <Button onclick={() => fileInput?.click()} disabled={uploading || !connection.online}>
    {#if uploading}
      <Spinner class="size-3.5" /> Uploading… {uploadPct}%
    {:else}
      <Upload size={14} /> Upload clips
    {/if}
  </Button>
{/snippet}

<!-- Skip straight to a cut: the whole pool is candidate footage for a new project. -->
{#if aiEnabled()}<GeneratePanel />{/if}

<!-- Copy/upload progress, pinned to the top of the screen and above the
     destination sheet, so it is visible wherever the page is scrolled to. -->
{#if uploading || importing}
  <div
    class="fixed inset-x-0 top-0 z-[1100] border-b bg-card px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 shadow"
  >
    <div class="flex items-center gap-2 text-xs">
      <span class="min-w-0 flex-1 truncate">
        {#if importing}
          Copying {deviceClips.find((c) => c.id === importing)?.name ?? 'from phone'}… {uploadPct}%
        {:else}
          Uploading… {uploadPct}%
        {/if}
      </span>
      {#if importing}
        <Button variant="ghost" size="xs" onclick={cancelCopy}><X size={12} /> Cancel</Button>
      {/if}
    </div>
    <Progress class="mt-1 w-full" value={uploadPct} max={100} />
  </div>
{/if}

<!-- pb clears the phone FAB so it never sits over the last row of clips. -->
<section class="pb-20 md:pb-0">
  <h2 class="mt-4 text-xs font-bold tracking-wider text-muted-foreground uppercase">Clips</h2>
  {#if copied.length && !importing}
    <div class="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
      <span class="min-w-0 flex-1">
        Copied {copied.length} clip{copied.length !== 1 ? 's' : ''} to the server (size verified).
      </span>
      <Button variant="ghost" size="xs" onclick={removeCopied} disabled={removing}>
        {#if removing}<Spinner class="size-3.5" />{/if}
        Remove from phone
      </Button>
      <Button variant="ghost" size="xs" onclick={() => (copied = [])} disabled={removing}>Keep</Button>
    </div>
  {/if}
  {#if uploadError}
    <p class="mt-1 text-xs text-destructive">{uploadError}</p>
  {/if}
  <div class="mt-4 mb-3 flex flex-wrap items-center gap-2">
    <div class="inline-flex w-fit items-center gap-0.5 rounded-lg bg-muted/50 p-0.5">
      <Button variant={filter === 'all' ? 'secondary' : 'ghost'} size="sm" onclick={() => setFilter('all')}>All</Button>
      <Button variant={filter === 'edited' ? 'secondary' : 'ghost'} size="sm" onclick={() => setFilter('edited')}>
        Edited
      </Button>
      <Button variant={filter === 'ideas' ? 'secondary' : 'ghost'} size="sm" onclick={() => setFilter('ideas')}>
        Ideas
      </Button>
      <!-- Only on the phone's own server: a PC has no camera roll to offer. -->
      {#if device?.onDevice}
        <Button variant={filter === 'device' ? 'secondary' : 'ghost'} size="sm" onclick={() => setFilter('device')}>
          <Smartphone size={13} class="mr-1" /> On device
        </Button>
      {/if}
    </div>
    <span class="flex-1"></span>
    {#if filter !== 'ideas' && (filter === 'device' ? deviceClips.length : clips.length)}
      <NativeSelect
        size="sm"
        class="w-36"
        aria-label="Sort clips"
        value={sort}
        onchange={(e) => onSortChange(e.currentTarget.value as ClipSort)}
        disabled={!!importing}
      >
        <option value="date-desc">Newest first</option>
        <option value="date-asc">Oldest first</option>
        <option value="size-desc">Largest first</option>
        <option value="size-asc">Smallest first</option>
      </NativeSelect>
    {/if}
    {#if filter === 'device' ? copyTarget && deviceClips.length : filter !== 'ideas' && clips.length}
      <Button
        variant={selecting ? 'default' : 'ghost'}
        onclick={() => {
          selecting = !selecting
          selected = []
        }}
      >
        {#if selecting}<X size={14} />{:else}<SquareCheck size={14} />{/if} {selecting ? 'Cancel' : 'Select'}
      </Button>
    {/if}
  </div>

  {#if filter !== 'ideas' && (search || (filter === 'device' ? deviceClips.length : clips.length))}
    <div class="mb-3 flex items-center gap-2">
      <Input
        class="h-9 w-full"
        type="search"
        placeholder="Search clips by file name"
        bind:value={search}
        oninput={onSearchInput}
      />
      {#if search}
        <Button variant="ghost" onclick={clearSearch}><X size={14} /> Clear</Button>
      {/if}
    </div>
  {/if}

  {#if filter === 'ideas'}
    <!-- An idea is just clips grouped together; it is not a project until you
		     promote it, so it lives behind a filter rather than its own tab. -->
    {#if stickies.length === 0}
      <EmptyState
        icon={Lightbulb}
        title="No ideas yet"
        description="An idea is a loose group of clips you are not ready to edit. Select some clips, then add them to a new idea."
      >
        <Button variant="outline" onclick={() => setFilter('all')}><Film size={14} /> Go to clips</Button>
      </EmptyState>
    {:else}
      <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {#each stickies as sticky (sticky.name)}
          <Card.Root size="sm" class="border-l-2 border-l-warning bg-muted">
            <Card.Content class="flex flex-col gap-2">
              <div class="flex items-center justify-between gap-2">
                {#if editingSticky === sticky.name}
                  <Input
                    class="min-w-0 flex-1"
                    type="text"
                    bind:value={editTitle}
                    onkeydown={(e) => {
                      if (e.key === 'Enter') saveTitle(sticky)
                      if (e.key === 'Escape') editingSticky = null
                    }}
                    onblur={() => saveTitle(sticky)}
                  />
                {:else}
                  <Button
                    variant="ghost"
                    size="lg"
                    class="h-auto min-h-0 min-w-0 flex-1 justify-start truncate px-0 text-sm font-semibold"
                    onclick={() => startEditing(sticky)}
                  >
                    {ideaLabel(sticky)}
                  </Button>
                {/if}
                <span class="shrink-0 font-mono text-[0.625rem] text-muted-foreground/80">
                  {timeAgo(sticky.createdAt)}
                </span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                {#each sticky.videos as vid}
                  <img
                    class="aspect-video w-16 rounded-lg border border-border object-cover"
                    src={libraryStickyPosterUrl(sticky.name, vid)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                {/each}
              </div>
              <!-- The only way into the idea, where it can be promoted to a project. -->
              <a
                class="text-primary underline-offset-4 hover:underline inline-flex items-center gap-1 text-xs"
                href="/library/{sticky.name}"
              >
                Open idea <ArrowRight size={12} />
              </a>
            </Card.Content>
          </Card.Root>
        {/each}
      </div>
    {/if}
  {:else if filter === 'device'}
    <!-- The gallery, read straight off the device. Nothing here is a clip yet,
		     and nothing here can be deleted: ave only ever copies out of it. -->
    <p class="mb-2 text-xs text-muted-foreground">
      Straight from this phone's gallery ({deviceTotal}). Tap to play; nothing is copied.
      {#if copyTarget}
        "Add to…" copies a clip to {copyTarget.url}; after a verified copy you can choose to remove it from the phone.
      {:else}
        Add another ave server in Settings to copy clips to it.
      {/if}
    </p>
    {#if importError}
      <p class="mb-2 text-xs text-destructive">{importError}</p>
    {/if}
    {#if deviceClips.length && posterFailed.length === deviceClips.length}
      <p class="mb-2 text-xs text-warning">
        No thumbnails: the server on this device cannot decode a frame. Install ffmpeg there (<span class="font-mono">
          pkg install ffmpeg
        </span>) and reload. Copying clips works either way.
      </p>
    {/if}
    {#if !deviceLoading && deviceClips.length === 0}
      <EmptyState
        icon={search.trim() ? SearchX : Smartphone}
        title={search.trim() ? `No gallery clips match “${search.trim()}”` : 'No camera clips on this phone'}
        description={
          search.trim() ? 'Search looks at file names.' : 'Clips show up here once the camera folder has videos in it.'
        }
      >
        {#if search.trim()}
          <Button variant="outline" onclick={clearSearch}><X size={14} /> Clear search</Button>
        {/if}
      </EmptyState>
    {:else}
      <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        {#each deviceClips as clip (clip.id)}
          <button class="group text-left" onclick={() => onDeviceClipClick(clip)} disabled={!!importing}>
            <div
              class="relative aspect-[3/4] overflow-hidden rounded-lg border bg-muted {selected.includes(clip.id)
                ? 'border-primary ring-2 ring-primary'
                : 'border-border group-hover:border-primary/60'}"
            >
              {#if posterFailed.includes(clip.id)}
                <span class="absolute inset-0 grid place-items-center text-muted-foreground/80">
                  <Film size={24} />
                </span>
              {:else}
                <img
                  class="h-full w-full object-cover"
                  src={deviceClipPosterUrl(clip.id)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onerror={() => (posterFailed = [...posterFailed, clip.id])}
                />
              {/if}
              {#if selecting}
                <span
                  class="absolute top-1.5 right-1.5 z-2 grid size-5 place-items-center rounded-full border text-xs font-bold {selected.includes(
                    clip.id,
                  )
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-white/70 bg-black/45 text-transparent'}"
                >
                  <Check size={12} strokeWidth={3} />
                </span>
              {/if}
              <span class="absolute top-1 left-1 z-2 flex gap-1">
                <span class="rounded-sm bg-black/70 px-1 py-px font-mono text-[0.5625rem] font-bold text-info">
                  ON DEVICE
                </span>
              </span>
              {#if importing === clip.id}
                <span
                  class="absolute inset-0 z-2 grid place-items-center gap-1 bg-black/50 text-[0.625rem] font-mono text-white"
                >
                  <Spinner class="size-5 text-primary" />
                  {uploadPct}%
                </span>
              {/if}
            </div>
            <div class="mt-1 line-clamp-2 text-[0.6875rem] leading-snug break-all" title={clip.name}>
              {clip.name}
            </div>
            <div class="truncate font-mono text-[0.5625rem] text-muted-foreground/80">{clip.folder}</div>
            <div class="mt-0.5 font-mono text-[0.5625rem] text-muted-foreground/80">
              {timeAgo(clip.modifiedAt)}{sort.startsWith('size') ? ` · ${formatBytes(clip.size)}` : ''}
            </div>
          </button>
        {/each}
      </div>
      {#if deviceClips.length < deviceTotal}
        <div class="mt-3 text-center">
          <Button variant="ghost" onclick={() => loadDeviceClips()} disabled={deviceLoading}>
            {#if deviceLoading}<Spinner class="size-3.5" />{:else}<ChevronDown size={14} />{/if}
            Load more ({deviceTotal - deviceClips.length} left)
          </Button>
        </div>
      {/if}
    {/if}
  {:else if loaded && clips.length === 0 && search.trim()}
    <EmptyState icon={SearchX} title="No clips match “{search.trim()}”" description="Search looks at file names.">
      <Button variant="outline" onclick={clearSearch}><X size={14} /> Clear search</Button>
    </EmptyState>
  {:else if loaded && clips.length === 0 && filter === 'edited'}
    <EmptyState
      icon={Scissors}
      title="No edited clips yet"
      description="Open a clip and centre, crop or trim it. The result is saved here as a new clip; the original stays."
    >
      <Button variant="outline" onclick={() => setFilter('all')}><Film size={14} /> Go to clips</Button>
    </EmptyState>
  {:else if loaded && clips.length === 0 && !uploading}
    <!-- Empty state names the one next action, and never mentions projects. -->
    <EmptyState
      icon={Film}
      title="Upload a clip to get started"
      description="Centre the audio, crop it, trim it. No project needed."
    >
      <Button onclick={() => fileInput?.click()} disabled={!connection.online}>
        <Upload size={14} /> Upload clips
      </Button>
      <Button variant="outline" href="/ingest"><Import size={14} /> Ingest from a card</Button>
    </EmptyState>
  {:else}
    <!-- Subtitles. On by default, so this row mostly reports rather than asks;
		     the backfill is for the clips that predate the setting. -->
    <div class="mb-2 flex flex-wrap items-center gap-2">
      {#if settings}
        <Button
          variant={settings.autoSubtitleClips ? 'default' : 'ghost'}
          size="xs"
          onclick={toggleAutoSubtitles}
          title="Transcribe every clip as it is uploaded"
        >
          <Captions size={12} /> Auto subtitles {settings.autoSubtitleClips ? 'on' : 'off'}
        </Button>
      {/if}
      <Button variant="ghost" size="xs" onclick={runBackfill} disabled={backfilling}>
        {#if backfilling}<Spinner class="size-3.5" />{:else}<Captions size={12} />{/if}
        Transcribe missing
      </Button>
      {#if transcribing}
        <span class="text-xs text-muted-foreground">Transcribing…</span>
      {:else if backfillMsg}
        <span class="text-xs text-muted-foreground">{backfillMsg}</span>
      {/if}
    </div>

    <div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
      {#each clips as clip (clip.name)}
        <button
          class="group text-left disabled:opacity-50"
          onclick={() => onClipClick(clip)}
          disabled={selecting && clip.dropped}
          title={selecting && clip.dropped ? 'Ingest this clip first' : undefined}
        >
          <ClipThumb
            name={clip.name}
            duration={clip.duration}
            audio={clip.audio}
            copying={clip.copying}
            class={
              selected.includes(clip.name)
                ? 'border-primary ring-2 ring-primary'
                : 'border-border group-hover:border-primary/60'
            }
          >
            {#if selecting && !clip.dropped}
              <span
                class="absolute top-1.5 right-1.5 z-2 grid size-5 place-items-center rounded-full border text-xs font-bold {selected.includes(
                  clip.name,
                )
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-white/70 bg-black/45 text-transparent'}"
              >
                <Check size={12} strokeWidth={3} />
              </span>
            {/if}
            <span class="absolute top-1 left-1 z-2 flex gap-1">
              {#if clip.dropped}
                <span class="rounded-xs bg-black/70 px-1 py-px font-mono text-[0.5625rem] font-bold text-warning">
                  {clip.copying ? 'COPYING' : 'PROCESSING PENDING'}
                </span>
              {/if}
              {#if clip.edited}
                <span class="rounded-xs bg-black/70 px-1 py-px font-mono text-[0.5625rem] font-bold text-primary">
                  EDITED
                </span>
              {/if}
              {#if clip.sidecarExt}
                <span class="rounded-sm bg-black/70 px-1 font-mono text-[0.5625rem] font-bold text-white">
                  {clip.sidecarExt}
                </span>
              {/if}
              <!-- Transcript state. 'silent' and 'none' stay quiet: a chip on
							     every untranscribed clip would be noise on a fresh pool. -->
              {#if clip.subtitles === 'queued' || clip.subtitles === 'running'}
                <span class="rounded-sm bg-black/70 px-1 font-mono text-[0.625rem] font-bold text-warning">
                  {clip.subtitles === 'running' ? 'CC…' : 'CC'}
                </span>
              {/if}
            </span>
          </ClipThumb>
          <div class="mt-1 line-clamp-2 text-[0.6875rem] leading-snug break-all" title={clip.originalName ?? clip.name}>
            {clip.originalName ?? clip.name}
          </div>
          <!-- The id is the identity: it is what a URL, a project input and a
					     share link carry, so it is shown rather than left to be found. -->
          <div class="truncate font-mono text-[0.5625rem] text-muted-foreground/80" title={clip.name}>{clip.name}</div>
          <div class="mt-0.5 font-mono text-[0.5625rem] text-muted-foreground/80">
            {timeAgo(clip.modifiedAt)}{sort.startsWith('size') ? ` · ${formatBytes(clip.size)}` : ''}
          </div>
        </button>
      {/each}
    </div>

    {#if clips.length < total}
      <div class="mt-3 text-center">
        <Button variant="ghost" onclick={() => loadClips()} disabled={loading}>
          {#if loading}<Spinner class="size-3.5" />{:else}<ChevronDown size={14} />{/if}
          Load more ({total - clips.length} left)
        </Button>
      </div>
    {/if}
  {/if}

  <!-- Pinned while selecting: the selection's one action. Upload lives in the
	     app bar (wide screens) and the FAB (phones). -->
  {#if selecting && selected.length}
    <div
      class="sticky bottom-0 z-10 mt-2.5 bg-gradient-to-t from-background via-background/90 to-transparent pt-3.5 pb-1.5"
    >
      <Button size="lg" class="w-full" onclick={openDest} disabled={!!importing}>
        {#if importing}
          <Spinner /> Copying from gallery…
        {:else}
          <Plus size={16} /> Add {selected.length} clip{selected.length !== 1 ? 's' : ''} to…
        {/if}
      </Button>
    </div>
  {/if}
</section>

<!-- Phone: upload as a FAB, just above the tab bar where a thumb reaches it.
     Hidden while selecting so it never covers the selection's own action. -->
{#if !selecting}
  <Button
    size="lg"
    class="absolute right-4 bottom-4 z-20 gap-2 rounded-full px-5 shadow-lg md:hidden"
    onclick={() => fileInput?.click()}
    disabled={uploading || !connection.online}
    title="Upload clips"
  >
    {#if uploading}
      <Spinner class="size-5" /> {uploadPct}%
    {:else}
      <Upload size={20} /> Upload
    {/if}
  </Button>
{/if}

<!-- Destination sheet: new project, new idea, or anything that already exists -->
{#if destOpen}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) {
        if (!destBusy) destOpen = false
      }
    }}
  >
    <Dialog.Content drawer showCloseButton={false} class="block max-h-[90dvh] overflow-y-auto sm:max-w-md">
      <Dialog.Title class="text-base font-semibold">
        Add {selected.length} clip{selected.length !== 1 ? 's' : ''} to
      </Dialog.Title>

      <Input
        class="h-9 mt-3 w-full"
        placeholder="Search projects and ideas"
        bind:value={destQuery}
        disabled={!!destBusy}
      />

      <div class="mt-3 flex flex-col gap-1">
        <Button
          variant="ghost"
          size="lg"
          class="h-auto w-full justify-start gap-3 py-2.5"
          onclick={toNewProject}
          disabled={!!destBusy}
        >
          <span class="grid size-6 shrink-0 place-items-center rounded-lg bg-muted"><Plus size={14} /></span>
          <span class="flex flex-col items-start text-left">
            <span class="text-sm font-semibold">New project</span>
            <span class="text-xs font-normal text-muted-foreground">
              {destBusy === '__project__' ? 'Copying…' : 'Start editing these clips'}
            </span>
          </span>
        </Button>
        <Button
          variant="ghost"
          size="lg"
          class="h-auto w-full justify-start gap-3 px-2 py-2.5"
          onclick={toNewIdea}
          disabled={!!destBusy}
        >
          <span class="grid size-6 shrink-0 place-items-center rounded-lg bg-muted"><Plus size={14} /></span>
          <span class="flex flex-col items-start text-left">
            <span class="text-sm font-semibold">New idea</span>
            <span class="text-xs font-normal text-muted-foreground">
              {destBusy === '__idea__' ? 'Creating…' : 'Just group them for later'}
            </span>
          </span>
        </Button>

        {#if matchingIdeas.length}
          <h3 class="mt-3.5 mb-1.5 px-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">Ideas</h3>
          {#each matchingIdeas as s (s.name)}
            <Button
              variant="ghost"
              size="lg"
              class="h-auto w-full justify-start gap-3 px-2 py-2.5"
              onclick={() => toIdea(s)}
              disabled={!!destBusy}
            >
              <span class="flex flex-col items-start text-left">
                <span class="text-sm font-semibold">{ideaLabel(s)}</span>
                <span class="text-xs font-normal text-muted-foreground">
                  {s.videos.length} clip{s.videos.length !== 1 ? 's' : ''} · {timeAgo(s.createdAt)}
                </span>
              </span>
              {#if destBusy === s.name}<Spinner class="size-3.5" />{:else}<Lightbulb size={16} />{/if}
            </Button>
          {/each}
        {/if}

        {#if matchingProjects.length}
          <h3 class="mt-3.5 mb-1.5 px-2 text-xs font-bold tracking-wider text-muted-foreground uppercase">Projects</h3>
          {#each matchingProjects as p (p.name)}
            <Button
              variant="ghost"
              size="lg"
              class="h-auto w-full justify-start gap-3 px-2 py-2.5"
              onclick={() => toProject(p.name)}
              disabled={!!destBusy}
            >
              <span class="flex flex-col items-start text-left">
                <span class="text-sm font-semibold">{p.name}</span>
                <span class="text-xs font-normal text-muted-foreground">
                  {p.status}{p.videoCount ? ` · ${p.videoCount} clip${p.videoCount !== 1 ? 's' : ''}` : ''}
                </span>
              </span>
              {#if destBusy === p.name}<Spinner class="size-3.5" />{:else}<Folder size={16} />{/if}
            </Button>
          {/each}
        {/if}

        {#if q && !matchingIdeas.length && !matchingProjects.length}
          <p class="py-4 text-center text-xs text-muted-foreground">Nothing matches “{destQuery}”.</p>
        {/if}
      </div>

      {#if destError}
        <p class="mt-2 text-xs text-destructive">{destError}</p>
      {/if}

      <div class="mt-4 flex justify-end gap-2">
        <Button variant="secondary" size="lg" onclick={() => (destOpen = false)} disabled={!!destBusy}>
          <X size={16} /> Close
        </Button>
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}

<!-- Gallery player: streams the file from the phone's own server (byte ranges,
     so it seeks). Watching copies nothing; "Add to…" is the only way in. -->
{#if previewClip}
  <Dialog.Root
    open
    onOpenChange={(open) => {
      if (!open) {
        previewClip = null
      }
    }}
  >
    <Dialog.Content drawer showCloseButton={false} class="block max-h-[90dvh] overflow-y-auto p-3 sm:max-w-2xl">
      <!-- svelte-ignore a11y_media_has_caption -->
      <video
        class="max-h-[70vh] w-full rounded-lg bg-black"
        src={deviceClipContentUrl(previewClip.id)}
        controls
        autoplay
        playsinline
      ></video>
      <Dialog.Title class="mt-2 truncate text-sm font-semibold" title={previewClip.name}>
        {previewClip.name}
      </Dialog.Title>
      <div class="font-mono text-[0.625rem] text-muted-foreground">
        {previewClip.folder} · {timeAgo(previewClip.modifiedAt)} · on phone, not copied
      </div>
      <div class="mt-4 flex justify-end gap-2 mt-3">
        <Button variant="secondary" size="lg" onclick={() => (previewClip = null)}><X size={16} /> Close</Button>
        {#if copyTarget}
          <Button size="lg" onclick={addPreviewTo}><Plus size={16} /> Add to…</Button>
        {/if}
      </div>
    </Dialog.Content>
  </Dialog.Root>
{/if}
