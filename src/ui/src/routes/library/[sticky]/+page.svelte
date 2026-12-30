<script lang="ts">
  import EmptyState from '$lib/EmptyState.svelte'
  import Film from '@lucide/svelte/icons/film'
  import { Alert, AlertDescription } from '$lib/components/ui/alert'
  import { Button } from '$lib/components/ui/button'
  import { Input } from '$lib/components/ui/input'
  import { Badge } from '$lib/components/ui/badge'
  import { Spinner } from '$lib/components/ui/spinner'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import Clock from '@lucide/svelte/icons/clock'
  import FolderPlus from '@lucide/svelte/icons/folder-plus'
  import Upload from '@lucide/svelte/icons/upload'
  import { page } from '$app/state'
  import { onMount } from 'svelte'
  import {
    getLibrarySticky,
    libraryStickyVideoUrl,
    renameSticky,
    uploadToSticky,
    applyVideoTimestamps,
    type LibrarySticky,
  } from '$lib/api'

  interface SelectedFile {
    file: File
    thumbUrl: string
    pct: number
    status: 'pending' | 'uploading' | 'done' | 'failed'
  }

  let sticky = $state<LibrarySticky | null>(null)
  let error = $state<string | null>(null)
  let editingTitle = $state(false)
  let editTitle = $state('')
  let selectedFiles = $state<SelectedFile[]>([])
  let uploading = $state(false)
  let uploadMsg = $state('')
  let applyingTimestamps = $state(false)
  let applyMsg = $state('')

  const stickyName = $derived(page.params.sticky ?? '')

  onMount(async () => {
    try {
      sticky = await getLibrarySticky(stickyName)
      editTitle = sticky.title ?? ''
    } catch (e: any) {
      error = e.message ?? 'Failed to load idea'
    }
  })

  function startEditing() {
    if (!sticky) return
    editTitle = sticky.title ?? ''
    editingTitle = true
  }

  async function saveTitle() {
    if (!sticky) return
    editingTitle = false
    const trimmed = editTitle.trim()
    if (trimmed === (sticky.title ?? '')) return
    await renameSticky(sticky.name, trimmed || 'unnamed idea')
    sticky = { ...sticky, title: trimmed || null }
  }

  function handleTitleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') saveTitle()
    if (e.key === 'Escape') editingTitle = false
  }

  function onFilesSelected(e: Event) {
    const input = e.target as HTMLInputElement
    if (!input.files?.length) return
    uploadMsg = ''
    selectedFiles.forEach((f) => URL.revokeObjectURL(f.thumbUrl))
    selectedFiles = Array.from(input.files).map((file) => ({
      file,
      thumbUrl: URL.createObjectURL(file),
      pct: 0,
      status: 'pending' as const,
    }))
  }

  async function doApplyTimestamps() {
    if (!sticky) return
    applyingTimestamps = true
    applyMsg = ''
    try {
      const result = await applyVideoTimestamps(sticky.name)
      applyMsg = `Applied to ${result.applied.length} file${result.applied.length !== 1 ? 's' : ''}`
    } catch (e: any) {
      applyMsg = e.message ?? 'Failed'
    } finally {
      applyingTimestamps = false
    }
  }

  async function doUpload() {
    if (!sticky || !selectedFiles.length) return
    uploading = true
    uploadMsg = ''
    const files = selectedFiles.map((sf) => sf.file)
    try {
      await uploadToSticky(sticky.name, files, (pct) => {
        for (const sf of selectedFiles) {
          if (sf.status === 'pending' || sf.status === 'uploading') {
            sf.status = 'uploading'
            sf.pct = pct
          }
        }
      })
      for (const sf of selectedFiles) sf.status = 'done'
      uploadMsg = `Uploaded ${files.length} file${files.length > 1 ? 's' : ''}`
      sticky = await getLibrarySticky(sticky.name)
      selectedFiles = []
    } catch (e: any) {
      for (const sf of selectedFiles) if (sf.status === 'uploading') sf.status = 'failed'
      uploadMsg = e.message ?? 'Upload failed'
    } finally {
      uploading = false
    }
  }
</script>

<div class="flex h-[calc(100dvh-6.5rem)] flex-col">
  <!-- Header bar -->
  <div class="flex shrink-0 items-center gap-3 border-b border-border bg-muted px-4 py-2">
    <Button variant="ghost" href="/"><ArrowLeft size={14} /> Ideas</Button>
    {#if sticky}
      <span class="text-sm font-medium truncate flex-1">{sticky.title ?? 'unnamed idea'}</span>
    {/if}
  </div>

  <!-- Scrollable content -->
  <div class="flex-1 overflow-auto">
    <div class="max-w-3xl mx-auto py-6 px-4">
      {#if error}
        <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>
      {:else if !sticky}
        <div class="text-muted-foreground/80 text-sm">Loading...</div>
      {:else}
        <!-- Title -->
        <div class="mb-6">
          {#if editingTitle}
            <Input
              class="h-9 text-2xl font-bold bg-muted rounded px-2 py-1 outline-none border border-primary w-full"
              type="text"
              style="font-size: 16px;"
              bind:value={editTitle}
              onkeydown={handleTitleKeydown}
              onblur={saveTitle}
              autofocus
            />
          {:else}
            <button
              class="text-2xl font-bold hover:underline decoration-foreground/20 text-left"
              onclick={startEditing}
            >
              {sticky.title ?? 'unnamed idea'}
            </button>
          {/if}
          <div class="text-xs text-muted-foreground/80 mt-1">{sticky.name}</div>
        </div>

        <!-- Upload -->
        <div class="mb-6 space-y-2">
          {#each selectedFiles as sf, i (i)}
            <div
              class="flex items-center gap-2 text-xs bg-background rounded px-2 py-1 min-w-0 border-l-2 border-primary/40"
            >
              <video
                src={sf.thumbUrl + '#t=0.1'}
                class="w-10 h-7 object-cover rounded shrink-0"
                muted
                preload="metadata"
              ></video>
              <span class="truncate flex-1">{sf.file.name}</span>
              {#if sf.status === 'uploading'}
                <span class="text-primary font-mono w-10 text-right">{sf.pct}%</span>
              {:else if sf.status === 'done'}
                <Badge variant="success" class="h-4 px-1.5 text-[0.625rem]">done</Badge>
              {:else if sf.status === 'failed'}
                <Badge variant="destructive" class="h-4 px-1.5 text-[0.625rem]">failed</Badge>
              {:else}
                <Badge variant="info" class="h-4 px-1.5 text-[0.625rem]">new</Badge>
              {/if}
            </div>
          {/each}

          <Input
            class="h-9 file-input-sm w-full"
            type="file"
            accept="video/*"
            multiple
            onchange={onFilesSelected}
            disabled={uploading}
          />

          {#if selectedFiles.length}
            <Button class="w-full" onclick={doUpload} disabled={uploading}>
              {#if uploading}<Spinner class="size-3.5" /> Uploading{:else}<Upload size={14} /> Upload{/if}
            </Button>
          {/if}

          {#if uploadMsg}
            <Alert class="py-1 text-success">
              <AlertDescription class="text-xs text-success">{uploadMsg}</AlertDescription>
            </Alert>
          {/if}
        </div>

        <!-- Videos -->
        {#if sticky.videos.length === 0}
          <EmptyState
            icon={Film}
            title="No videos in this idea"
            description="Select clips on the Clips page and add them to this idea."
          />
        {:else}
          <div class="flex flex-col gap-6">
            {#each sticky.videos as vid}
              <div>
                <div class="flex items-baseline gap-2 mb-1">
                  <span class="text-xs text-muted-foreground truncate flex-1">{vid}</span>
                  {#if sticky.videoTimestamps[vid]}
                    <span class="text-[0.625rem] text-muted-foreground/80 shrink-0" title="Original file date">
                      {new Date(sticky.videoTimestamps[vid]).toLocaleString()}
                    </span>
                  {/if}
                </div>
                <video
                  class="w-full rounded-lg shadow bg-black"
                  src={libraryStickyVideoUrl(sticky.name, vid)}
                  controls
                  preload="metadata"
                ></video>
              </div>
            {/each}
          </div>
        {/if}

        <!-- Actions -->
        <div class="mt-8 flex flex-wrap gap-3 items-center">
          <Button href="/create?sticky={sticky.name}"><FolderPlus size={14} /> Create project from this idea</Button>
          {#if Object.keys(sticky.videoTimestamps).length}
            <Button variant="outline" onclick={doApplyTimestamps} disabled={applyingTimestamps}>
              {#if applyingTimestamps}<Spinner class="size-3.5" />{:else}<Clock size={14} />{/if}
              Apply original timestamps to files
            </Button>
            {#if applyMsg}
              <span class="text-xs text-muted-foreground">{applyMsg}</span>
            {/if}
          {/if}
        </div>
      {/if}
    </div>
  </div>
</div>
