<script lang="ts">
  import ClipThumb from '$lib/ClipThumb.svelte'
  import EmptyState from '$lib/EmptyState.svelte'
  import Inbox from '@lucide/svelte/icons/inbox'
  import CircleCheck from '@lucide/svelte/icons/circle-check'
  import { Button } from '$lib/components/ui/button'
  import * as Card from '$lib/components/ui/card'
  import { Spinner } from '$lib/components/ui/spinner'
  import Hourglass from '@lucide/svelte/icons/hourglass'
  import Import from '@lucide/svelte/icons/import'
  import RefreshCw from '@lucide/svelte/icons/refresh-cw'
  import RotateCw from '@lucide/svelte/icons/rotate-cw'
  import { onDestroy, onMount } from 'svelte'
  import { useConnection } from '$lib/connection.svelte'
  import {
    getIngestConfig,
    getInbox,
    getQuarantine,
    getRun,
    getRuns,
    retryQuarantine,
    startStage,
    type IngestConfig,
    type InboxPair,
    type QuarantineItem,
    type StageRun,
  } from '$lib/api'

  const connection = useConnection()

  // The ingestor is not a separate app: this is the same UI, reading the same
  // media root the stages write to. The /ingest page shows it.
  let config = $state<IngestConfig | null>(null)
  let pairs = $state<InboxPair[]>([])
  let failed = $state<QuarantineItem[]>([])
  let loaded = $state(false)
  let error = $state('')
  // Only a poll may clear a poll's error. An action error — a 409 while the file
  // is still landing, a 500 staging it — stays put until the operator acts on it,
  // instead of flashing for one poll interval and then vanishing.
  let pollError = false

  // sourceId -> the run currently being watched for it
  let runs = $state<Record<string, StageRun>>({})
  let poll: ReturnType<typeof setInterval> | null = null
  // Files land while you watch, so the inbox refreshes itself rather than making
  // you press Refresh at the right moment. Slow when nothing is moving, quick
  // while something is still being copied in.
  let inboxPoll: ReturnType<typeof setInterval> | null = null
  onDestroy(() => {
    if (poll) clearInterval(poll)
    if (inboxPoll) clearInterval(inboxPoll)
  })

  const anyCopying = $derived(pairs.some((p) => p.copying))

  function scheduleInboxPoll() {
    if (inboxPoll) clearInterval(inboxPoll)
    inboxPoll = setInterval(refresh, anyCopying ? 1500 : 5000)
  }

  // Re-arm whenever the cadence should change.
  $effect(() => {
    anyCopying
    scheduleInboxPoll()
  })

  const anyRunning = $derived(Object.values(runs).some((r) => r.state === 'running'))

  function mb(bytes: number) {
    if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
    return `${Math.round(bytes / 1e6)} MB`
  }

  function when(iso: string) {
    const d = new Date(iso)
    return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    })}`
  }

  async function refresh() {
    if (!connection.online) {
      loaded = true
      return
    }
    try {
      const [inbox, active] = await Promise.all([
        getInbox(),
        // Runs belong to the server, not to this page. Adopting them means
        // progress survives navigating away, a reload, or a second device.
        getRuns().catch(() => ({ runs: [] })),
      ])
      pairs = inbox.pairs
      // The failures are a separate, read-only tree; a failure to read it
      // must not blank the list that drives the actions.
      failed = await getQuarantine()
        .then((q) => q.items)
        .catch(() => [])

      const adopted: Record<string, StageRun> = {}
      // listRuns() is newest-first, so the first hit per source is the current one.
      for (const r of active.runs) if (!adopted[r.arg]) adopted[r.arg] = r
      runs = adopted
      if (Object.values(adopted).some((r) => r.state === 'running')) startRunPoll()

      if (pollError) {
        error = ''
        pollError = false
      }
    } catch (e: any) {
      error = e.message
      pollError = true
    } finally {
      loaded = true
    }
  }

  function watch(id: string, run: StageRun) {
    runs = { ...runs, [id]: run }
    startRunPoll()
  }

  function startRunPoll() {
    if (poll) return
    poll = setInterval(async () => {
      const active = Object.entries(runs).filter(([, r]) => r.state === 'running')
      if (!active.length) {
        if (poll) clearInterval(poll)
        poll = null
        return
      }
      for (const [sourceId, r] of active) {
        try {
          const next = await getRun(r.id)
          runs = { ...runs, [sourceId]: next }
          // A finished stage changes what is on disk, so re-read the list. A
          // finished ingest also moves the source into the clip pool, where it
          // stops being a pair waiting here at all.
          if (next.state !== 'running') await refresh()
        } catch {
          /* the run ages out of the server's map eventually; the list still refreshes */
        }
      }
    }, 1500)
  }

  async function run(stage: string, id: string, force = false) {
    error = ''
    try {
      const { run: r } = await startStage(stage, id, force)
      watch(id, r)
    } catch (e: any) {
      error = e.message
    }
  }

  // A failed ingest left its pair in quarantine. Retrying puts the pair back in
  // input/ and ingests it again, so the failure is one press away from a re-run.
  async function retryFailed(q: QuarantineItem) {
    error = ''
    try {
      const { run: r } = await retryQuarantine(q.id)
      watch(q.id, r)
      await refresh()
    } catch (e: any) {
      error = e.message
    }
  }

  onMount(async () => {
    if (connection.online) config = await getIngestConfig().catch(() => null)
    await refresh()
  })
</script>

<section>
  <div class="mt-4 mb-2 flex items-center justify-between gap-2">
    <h2 class="text-xs font-bold tracking-wider text-muted-foreground uppercase">Waiting to ingest</h2>
    <Button
      variant="ghost"
      size="xs"
      disabled={!connection.online}
      onclick={() => {
        pollError = false
        error = ''
        refresh()
      }}
    >
      <RefreshCw size={12} /> Refresh
    </Button>
  </div>

  {#if config && !config.available}
    <p class="text-xs text-destructive">
      Media root not found: <span class="font-mono">{config.mediaRoot}</span><br />
      Set <code class="rounded bg-muted px-1 py-0.5 font-mono text-[0.6875rem]">AVE_MEDIA</code> and restart the server.
    </p>
  {:else if config}
    <p class="mb-3 text-xs text-muted-foreground">
      Paste <code class="font-mono">.MP4</code> files — with their <code class="font-mono">.LRF</code> sidecar if there
      is one — into
      <span class="font-mono break-all text-foreground/80">{config.ingestionDir}</span>
      {#if !config.stagingIsInput}
        <br />Each pair is moved into the media root when you start its ingestion.
      {/if}
    </p>
  {/if}

  {#if error}
    <p class="text-xs text-destructive">{error}</p>
  {/if}

  {#if loaded && pairs.length === 0}
    <EmptyState
      icon={Inbox}
      title="Nothing waiting"
      description={
        connection.online
          ? 'Copy footage into the folder above, then refresh.'
          : 'Footage copied from a camera card to your server shows up here.'
      }
    >
      <Button
        variant="outline"
        disabled={!connection.online}
        onclick={() => {
          pollError = false
          error = ''
          refresh()
        }}
      >
        <RefreshCw size={14} /> Refresh
      </Button>
    </EmptyState>
  {:else}
    <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {#each pairs as p (p.id)}
        {@const r = runs[p.id]}
        <Card.Root size="sm">
          <Card.Content class="flex flex-col gap-2">
            <div class="flex items-center gap-3">
              <!-- The clip's own page plays it. -->
              <a
                href="/clip/{encodeURIComponent(p.id)}"
                class="group w-20 shrink-0"
                title="Watch {p.master}"
                aria-label="Watch {p.master}"
              >
                <ClipThumb
                  name={p.id}
                  duration={p.duration}
                  copying={p.copying}
                  class="border-border group-hover:border-primary/60"
                />
              </a>
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <div class="truncate font-semibold">{p.id}</div>
                <!-- The pair is the unit, but a lone master ingests too — just slower. -->
                <div class="flex flex-wrap items-center gap-x-2 font-mono text-xs text-muted-foreground">
                  <span>MP4 {mb(p.masterSize)}</span>
                  {#if p.sidecar}
                    <span>LRF {mb(p.sidecarSize)}</span>
                  {:else}
                    <span>no .LRF, proxy from master</span>
                  {/if}
                  {#if p.copying}<span>copying</span>{/if}
                  {#if p.location === 'staged'}<span>staged</span>{/if}
                  {#if p.alreadyIngested}<span>already ingested</span>{/if}
                </div>
              </div>
            </div>

            {#if r && r.state === 'running'}
              <div>
                <div class="flex items-center gap-2">
                  <span class="font-mono text-xs text-muted-foreground">{r.stage}</span>
                  <Spinner class="text-primary" />
                  <span class="font-mono text-xs text-muted-foreground">{Math.round(r.durationMs / 1000)}s</span>
                </div>
                {#if r.log.length}
                  <pre
                    class="mt-1 max-h-24 overflow-auto rounded-lg bg-background p-2 font-mono text-[0.6875rem] whitespace-pre-wrap text-muted-foreground"
                    >{r.log.slice(-4).join('\n')}</pre>
                {/if}
              </div>
            {:else if r && r.state === 'failed'}
              <!-- Normally a failure moves the pair to quarantine and it leaves this list.
							     This branch covers the window before that happens. -->
              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-mono text-xs text-destructive">ingest failed (exit {r.exitCode})</span>
                  <Button disabled={anyRunning} onclick={() => run('ingest', p.id)}>
                    <RotateCw size={14} /> Retry
                  </Button>
                </div>
                {#if r.log.length}
                  <pre
                    class="mt-1 max-h-24 overflow-auto rounded-lg bg-background p-2 font-mono text-[0.6875rem] whitespace-pre-wrap text-muted-foreground"
                    >{r.log.slice(-6).join('\n')}</pre>
                {/if}
              </div>
            {:else if p.copying}
              <!-- Still landing: ingesting now would cut a truncated master. -->
              <div>
                <div class="flex items-center gap-2">
                  <span class="font-mono text-xs text-muted-foreground">copying…</span>
                  <Spinner class="text-primary" />
                </div>
                <Button class="mt-2" disabled><Hourglass size={14} /> Waiting for the copy to finish</Button>
              </div>
            {:else}
              <Button disabled={anyRunning} onclick={() => run('ingest', p.id)}><Import size={14} /> Ingest</Button>
            {/if}
          </Card.Content>
        </Card.Root>
      {/each}
    </div>
  {/if}
</section>
<section>
  <div class="mt-6 mb-2 flex items-center justify-between gap-2">
    <h2 class="text-xs font-bold tracking-wider text-muted-foreground uppercase">Failed ingestion</h2>
    {#if failed.length}
      <span class="text-xs text-muted-foreground/80">{failed.length}</span>
    {/if}
  </div>

  {#if failed.length === 0}
    <EmptyState
      compact
      icon={CircleCheck}
      title="Nothing failed"
      description="A pair that will not ingest is set aside here with the reason, never deleted."
    />
  {:else}
    <div class="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {#each failed as q (q.id)}
        {@const r = runs[q.id]}
        <Card.Root size="sm">
          <Card.Content class="flex flex-col gap-2">
            <div class="flex items-center gap-3">
              <div class="flex min-w-0 flex-1 flex-col gap-1">
                <div class="truncate font-semibold">{q.originalName ?? q.id}</div>
                <div class="flex flex-wrap items-center gap-x-2 font-mono text-xs text-muted-foreground">
                  {#if q.master}<span>MP4 {mb(q.masterSize)}</span>{/if}
                  {#if q.sidecar}<span>LRF {mb(q.sidecarSize)}</span>{/if}
                  <span>{when(q.failedAt)}</span>
                </div>
              </div>
            </div>

            <!-- What the stage said, kept with the files so the failure is readable
						     months later, without a log to go looking for. -->
            {#if q.reason}
              <pre
                class="max-h-24 overflow-auto rounded-lg bg-background p-2 font-mono text-[0.6875rem] whitespace-pre-wrap text-destructive"
                >{q.reason}</pre>
            {/if}

            {#if r && r.state === 'running'}
              <div class="flex items-center gap-2">
                <span class="font-mono text-xs text-muted-foreground">{r.stage}</span>
                <Spinner class="text-primary" />
                <span class="font-mono text-xs text-muted-foreground">{Math.round(r.durationMs / 1000)}s</span>
              </div>
              {#if r.log.length}
                <pre
                  class="mt-1 max-h-24 overflow-auto rounded-lg bg-background p-2 font-mono text-[0.6875rem] whitespace-pre-wrap text-muted-foreground"
                  >{r.log.slice(-4).join('\n')}</pre>
              {/if}
            {:else if r && r.state === 'failed'}
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-mono text-xs text-destructive">failed again (exit {r.exitCode})</span>
                <Button disabled={anyRunning} onclick={() => retryFailed(q)}><RotateCw size={14} /> Retry</Button>
              </div>
              {#if r.log.length}
                <pre
                  class="mt-1 max-h-24 overflow-auto rounded-lg bg-background p-2 font-mono text-[0.6875rem] whitespace-pre-wrap text-muted-foreground"
                  >{r.log.slice(-6).join('\n')}</pre>
              {/if}
            {:else}
              <Button disabled={anyRunning} onclick={() => retryFailed(q)}><RotateCw size={14} /> Retry</Button>
            {/if}
          </Card.Content>
        </Card.Root>
      {/each}
    </div>
  {/if}
</section>
