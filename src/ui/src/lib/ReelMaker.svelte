<script lang="ts">
  import { Badge, type BadgeVariant } from '$lib/components/ui/badge'
  import { Spinner } from '$lib/components/ui/spinner'
  import { Button } from '$lib/components/ui/button'
  import { NativeSelect } from '$lib/components/ui/native-select'
  import Ban from '@lucide/svelte/icons/ban'
  import Clapperboard from '@lucide/svelte/icons/clapperboard'
  import Download from '@lucide/svelte/icons/download'
  import Film from '@lucide/svelte/icons/film'
  import ImageIcon from '@lucide/svelte/icons/image'
  import RefreshCw from '@lucide/svelte/icons/refresh-cw'
  import SquarePen from '@lucide/svelte/icons/square-pen'
  import X from '@lucide/svelte/icons/x'
  import { onDestroy, onMount } from 'svelte'
  import ReelLength from '$lib/ReelLength.svelte'
  import ReelStyleFields from '$lib/ReelStyleFields.svelte'
  import Play from '@lucide/svelte/icons/play'
  import type { ReelLengthMode, ReelStyle } from '$lib/api'
  import { accounts, loadAccounts } from '$lib/accounts.svelte'
  import {
    cancelReels,
    getReelJobs,
    renderOutputUrl,
    renderThumbnailUrl,
    rerenderReels,
    saveDownload,
    skipReels,
    startReels,
    type ReelJob,
  } from '$lib/api'

  // Ready reels for one ingested clip. After ingest the server makes them on its
  // own (background queue, one at a time, behind the owner's own work), so this
  // mostly shows them: state, the reels with their renders, and the controls to
  // cancel, skip, or make them again.
  let { clip }: { clip: string } = $props()

  // '' = GenAI picks the account from the footage.
  let account = $state('')
  let accountSet = false
  let count = $state(2)
  let length = $state<ReelLengthMode>('short')
  // This run's text look; anything unset is the account's default.
  let style = $state<ReelStyle>({})
  let showStyle = $state(false)
  // The finished reel playing inline, by edit id.
  let previewing = $state<string | null>(null)
  let seconds = $state(30)
  let quality = $state<'standard' | 'max'>('standard')
  let jobs = $state<ReelJob[]>([])
  let error = $state('')
  let busy = $state(false)
  let showForm = $state(false)
  let poll: ReturnType<typeof setInterval> | null = null

  const latest = $derived(jobs[0] ?? null)
  // The reels on screen: the newest run that finished. A regenerate running now
  // leaves the previous reels in place until it replaces them.
  const ready = $derived(jobs.find((j) => j.status === 'completed') ?? null)
  const pending = $derived(latest && (latest.status === 'queued' || latest.status === 'running') ? latest : null)

  $effect(() => {
    // Once, from the reels already made; '' (GenAI picks) is a real choice after.
    if (accountSet || !jobs.length) return
    accountSet = true
    account = ready?.account ?? ''
  })

  async function refresh() {
    try {
      jobs = (await getReelJobs(clip)).jobs
    } catch (e: any) {
      error = e.message
    }
    const live = jobs[0] && (jobs[0].status === 'queued' || jobs[0].status === 'running')
    if (live && !poll) poll = setInterval(refresh, 2500)
    if (!live && poll) {
      clearInterval(poll)
      poll = null
    }
  }

  async function act(fn: () => Promise<unknown>) {
    error = ''
    busy = true
    try {
      await fn()
      showForm = false
      await refresh()
    } catch (e: any) {
      error = e.message
    } finally {
      busy = false
    }
  }

  // Same cuts, new look: only the text style and quality change.
  const rerender = () => act(() => rerenderReels(clip, { style, quality }))
  // Render as saved: what the run planned, or what was changed in the editor since.
  const renderAsIs = (ids: string[]) => act(() => rerenderReels(clip, { quality, edits: ids, restyle: false }))
  const unrendered = $derived(ready?.edits.filter((e) => !(e.renderStatus === 'completed' && e.renderId)) ?? [])
  const make = () =>
    act(() =>
      startReels(clip, {
        account: account || undefined,
        count,
        length,
        seconds: length === 'precise' ? seconds : undefined,
        quality,
        style,
      }),
    )
  const cancel = () => pending && act(() => cancelReels(clip, pending.id))
  const skip = () => act(() => skipReels(clip))

  // A run ends with the reels saved; rendering is a separate job the owner starts.
  const STEPS = ['index', 'transcribe', 'project', 'plan', 'excerpts']
  // The account step runs only when GenAI picks the account.
  const stepsOf = (j: ReelJob) =>
    j.mode === 'rerender'
      ? j.restyle === false
        ? ['render']
        : ['restyle', 'render']
      : j.pickFrom?.length
        ? ['index', 'transcribe', 'account', ...STEPS.slice(2)]
        : STEPS
  const STEP_LABEL: Record<string, string> = {
    index: 'Reading the clip',
    transcribe: 'Transcribing what was said',
    account: 'Choosing the account',
    restyle: 'Applying the text style',
    project: 'Setting up the project',
    plan: 'Choosing moments',
    excerpts: 'Cutting the footage out',
    render: 'Rendering',
  }
  const STATE_LABEL: Record<string, string> = {
    queued: 'Queued',
    running: 'Making',
    completed: 'Ready',
    failed: 'Failed',
    cancelled: 'Cancelled',
    skipped: 'Skipped',
  }
  const STATE_BADGE: Record<string, BadgeVariant> = {
    queued: 'secondary',
    running: 'default',
    completed: 'success',
    failed: 'destructive',
    cancelled: 'warning',
    skipped: 'secondary',
  }
  const secs = (ms: number) => (ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)}s`)

  // The moments list starts a reel from picked moments and tells us to look again.
  const again = () => refresh()
  onMount(() => {
    loadAccounts()
    refresh()
    window.addEventListener('ave:reels-changed', again)
  })
  onDestroy(() => {
    if (poll) clearInterval(poll)
    window.removeEventListener('ave:reels-changed', again)
  })
</script>

<div id="reels" class="rounded-lg border border-border bg-muted p-3">
  <div class="mb-1 flex flex-wrap items-center gap-2">
    <h2 class="flex items-center gap-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase">
      <Clapperboard size={14} /> Ready reels
    </h2>
    {#if latest}
      <Badge variant={STATE_BADGE[latest.status]}>{STATE_LABEL[latest.status]}</Badge>
      {#if latest.trigger === 'auto'}<span class="text-[0.6875rem] text-muted-foreground">automatic</span>{/if}
    {/if}
  </div>

  {#if !latest}
    <p class="text-xs text-muted-foreground">
      No reels for this clip yet. New footage gets them on its own after ingest when its account has a description; this
      one can be made now.
    </p>
  {:else if latest.status === 'skipped'}
    <p class="text-xs text-muted-foreground">{latest.reason}</p>
    {#if latest.accountPick?.account}
      <p class="mt-1 text-xs text-muted-foreground">Not right? Pick the account below and make them.</p>
    {/if}
  {:else if pending}
    {#if pending.status === 'queued'}
      <p class="text-xs text-muted-foreground">
        Waiting{pending.position ? `, number ${pending.position} in the queue` : ''}{pending.deferred
          ? `: ${pending.deferred.reason}`
          : ''}.
      </p>
    {:else}
      {#if pending.deferred}
        <p class="text-xs text-warning">Paused for now: {pending.deferred.reason}.</p>
      {/if}
      <div class="mt-1 flex flex-col gap-1">
        {#each stepsOf(pending) as s}
          {@const done = pending.steps.find((x) => x.step === s)}
          <div class="flex items-baseline gap-2 text-xs">
            <Badge
              variant={done?.error ? 'destructive' : done ? 'success' : pending.step === s ? 'default' : 'secondary'}
              class="font-mono"
            >
              {s}
            </Badge>
            <span class="text-muted-foreground">{STEP_LABEL[s]}</span>
            {#if done}<span class="font-mono text-[0.6875rem] text-muted-foreground">{secs(done.ms)}</span>{/if}
            {#if pending.step === s && !pending.deferred}<Spinner class="size-3.5" />{/if}
          </div>
        {/each}
      </div>
    {/if}
    <div class="mt-2 flex flex-wrap gap-2">
      <Button variant="ghost" onclick={cancel} disabled={busy}><X size={14} /> Cancel</Button>
      <Button variant="ghost" onclick={skip} disabled={busy}><Ban size={14} /> Skip this clip</Button>
    </div>
  {:else if latest.status === 'failed' || latest.status === 'cancelled'}
    <p class="text-xs {latest.status === 'failed' ? 'text-destructive' : 'text-muted-foreground'}">{latest.error}</p>
  {/if}

  {#if ready?.project && ready.edits.length}
    {#if ready.accountPick?.account}
      <p class="mt-2 text-xs text-muted-foreground">
        For @{ready.accountPick.account}, picked by {ready.accountPick.picker === 'model' ? 'GenAI' : 'fallback'}:
        {ready.accountPick.reason}
      </p>
    {/if}
    {#if ready.described === false}
      <p class="mt-2 text-xs text-muted-foreground">
        Made without a description of @{ready.account}, so picked on the footage alone.
        <a class="text-primary underline-offset-4 hover:underline" href="/settings#accounts">Describing it</a> improves
        the next reels.
      </p>
    {/if}
    {#if ready.planner === 'fallback'}
      <p class="mt-2 text-xs text-warning">Picked by score, without the model ({ready.plannerReason}).</p>
    {/if}
    {#if unrendered.length > 1}
      <div class="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{unrendered.length} reels not rendered yet</span>
        <Button size="xs" onclick={() => renderAsIs(unrendered.map((e) => e.id))} disabled={busy || !!pending}>
          <Film size={12} /> Render all
        </Button>
      </div>
    {/if}
    <ul class="mt-2 flex flex-col gap-2">
      {#each ready.edits as e (e.id)}
        <li class="rounded-lg border border-border bg-card p-2">
          <div class="flex gap-2.5">
            <!-- The reel's thumbnail: its first frame, which is the title card. -->
            {#if e.renderStatus === 'completed' && e.renderId}
              <img
                class="aspect-[9/16] w-14 shrink-0 rounded bg-black object-cover"
                src={renderThumbnailUrl(ready.project, e.renderId)}
                alt="Thumbnail of {e.name}"
                loading="lazy"
              />
            {/if}
            <div class="min-w-0 flex-1">
              <div class="text-sm font-semibold">{e.name}</div>
              <div class="font-mono text-[0.6875rem] text-muted-foreground">
                @{ready.account} · {e.clips} cuts · {e.seconds}s{e.captions ? ' · captions' : ''}{#if e.output}
                  · {e.output.width}x{e.output.height}
                {/if}
              </div>
              <div class="mt-1 flex flex-wrap gap-2">
                {#if e.renderStatus === 'completed' && e.renderId}
                  <Button
                    size="xs"
                    onclick={() => (previewing = previewing === e.id ? null : e.id)}
                    aria-pressed={previewing === e.id}
                  >
                    <Play size={12} /> {previewing === e.id ? 'Hide preview' : 'Preview'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    href={renderOutputUrl(ready.project, e.renderId)}
                    download
                    onclick={(ev) => saveDownload(ev, renderOutputUrl(ready!.project!, e.renderId!), `${e.name}.mp4`)}
                  >
                    <Download size={12} /> Download mp4
                  </Button>
                  <Button
                    variant="ghost"
                    size="xs"
                    href={renderThumbnailUrl(ready.project, e.renderId, true)}
                    download
                    onclick={(ev) =>
                      saveDownload(
                        ev,
                        renderThumbnailUrl(ready!.project!, e.renderId!, true),
                        `${e.name}-thumbnail.jpg`,
                      )
                    }
                    title="The first frame, with the title, as a JPEG for the cover"
                  >
                    <ImageIcon size={12} /> Thumbnail
                  </Button>
                {:else}
                  <Button
                    size="xs"
                    onclick={() => renderAsIs([e.id])}
                    disabled={busy || !!pending}
                    title="Render this reel as it is saved (including any changes made in the editor)"
                  >
                    <Film size={12} /> Render
                  </Button>
                {/if}
                {#if e.renderStatus === 'completed' && e.renderId}
                  <Button
                    variant="ghost"
                    size="xs"
                    onclick={() => act(() => rerenderReels(clip, { style, quality, edits: [e.id] }))}
                    disabled={busy || !!pending}
                    title="Render just this reel again: same cuts, the text style and quality set below"
                  >
                    <RefreshCw size={12} /> Re-render
                  </Button>
                {/if}
                <Button
                  variant="ghost"
                  size="xs"
                  href="/project/{ready.project}/editor?edit_id={encodeURIComponent(`${e.id}.json`)}"
                >
                  <SquarePen size={12} /> Open in editor
                </Button>
              </div>
            </div>
          </div>
          {#if previewing === e.id && e.renderId}
            <!-- svelte-ignore a11y_media_has_caption -->
            <video
              class="mx-auto mt-2 block aspect-[9/16] max-h-[70vh] w-full max-w-xs rounded-lg bg-black"
              src={renderOutputUrl(ready.project, e.renderId)}
              poster={renderThumbnailUrl(ready.project, e.renderId)}
              controls
              autoplay
              playsinline
            ></video>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}

  {#if !pending}
    {#if showForm || !ready}
      <div class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label class="flex flex-col gap-1 col-span-2 sm:col-span-1">
          <span class="block mb-1 text-xs">For account</span>
          <NativeSelect class="w-full" bind:value={account}>
            <option value="">GenAI picks from the footage</option>
            {#each accounts.all as a (a)}<option value={a}>@{a}</option>{/each}
          </NativeSelect>
        </label>
        <label class="flex flex-col gap-1">
          <span class="block mb-1 text-xs">Reels</span>
          <NativeSelect class="w-full" bind:value={count}>
            {#each [1, 2, 3, 5, 10, 20, 50] as n}
              <option value={n}>{n === 50 ? 'as many as it finds (up to 50)' : n}</option>
            {/each}
          </NativeSelect>
        </label>
        <label class="flex flex-col gap-1 col-span-2 sm:col-span-1">
          <span class="block mb-1 text-xs">Quality</span>
          <NativeSelect class="w-full" bind:value={quality}>
            <option value="standard">Standard</option>
            <option value="max">Max</option>
          </NativeSelect>
        </label>
      </div>
      <div class="mt-3">
        <ReelLength
          name="reel-length-{clip}"
          {length}
          {seconds}
          onchange={(v) => {
            length = v.length
            seconds = v.seconds
          }}
        />
      </div>
      <div class="mt-3 rounded-lg border border-border">
        <button
          type="button"
          class="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold"
          onclick={() => (showStyle = !showStyle)}
          aria-expanded={showStyle}
        >
          <span>Text style</span>
          <span class="font-normal text-muted-foreground">
            {Object.keys(style).length
              ? `${Object.keys(style).length} changed`
              : account
                ? `@${account}'s defaults`
                : "the account's defaults"}
          </span>
        </button>
        {#if showStyle}
          <div class="border-t border-border px-3 py-3">
            <ReelStyleFields
              mode="run"
              value={style}
              inheritFrom={account ? (accounts.styles[account] ?? {}) : {}}
              onchange={(v) => (style = v)}
            />
          </div>
        {/if}
      </div>
      {#if account && !(accounts.descriptions[account] ?? '').trim()}
        <p class="mt-2 text-xs text-muted-foreground">
          @{account} has no description, so moments are picked on the footage alone.
          <a class="text-primary underline-offset-4 hover:underline" href="/settings#accounts">Describe it</a>
        </p>
      {/if}
      {#if ready}
        <Button size="lg" class="w-full mt-3" onclick={rerender} disabled={busy}>
          <RefreshCw size={16} /> Re-render (same cuts)
        </Button>
        <p class="mt-1 text-[0.6875rem] text-muted-foreground">
          Keeps these reels' cuts and applies the text style and quality above. Takes minutes.
        </p>
        <Button variant="ghost" class="w-full mt-2" onclick={make} disabled={busy}>
          <Clapperboard size={14} /> Regenerate (new cuts)
        </Button>
        <p class="mt-1 text-[0.6875rem] text-muted-foreground">
          Picks and cuts new moments (account, count and length apply); replaces these once ready.
        </p>
      {:else}
        <Button size="lg" class="w-full mt-3" onclick={make} disabled={busy}>
          <Clapperboard size={16} /> Make reels
        </Button>
      {/if}
    {:else}
      <Button variant="ghost" class="mt-2" onclick={() => (showForm = true)}>
        <RefreshCw size={14} /> Re-render or regenerate
      </Button>
    {/if}
    {#if latest?.status !== 'skipped' && !ready}
      <Button variant="ghost" size="xs" class="mt-2" onclick={skip} disabled={busy}>
        <Ban size={12} /> Skip this clip
      </Button>
    {/if}
  {/if}
  {#if error}<p class="mt-2 text-xs text-destructive">{error}</p>{/if}
</div>
