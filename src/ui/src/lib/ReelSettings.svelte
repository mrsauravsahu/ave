<script lang="ts">
  import * as Card from '$lib/components/ui/card'
  import { Switch } from '$lib/components/ui/switch'
  import { NativeSelect } from '$lib/components/ui/native-select'
  import { Button } from '$lib/components/ui/button'
  import { Badge } from '$lib/components/ui/badge'
  import Clapperboard from '@lucide/svelte/icons/clapperboard'
  import Pause from '@lucide/svelte/icons/pause'
  import Play from '@lucide/svelte/icons/play'
  import X from '@lucide/svelte/icons/x'
  import { onDestroy, onMount } from 'svelte'
  import ReelLength from '$lib/ReelLength.svelte'
  import { accounts } from '$lib/accounts.svelte'
  import { cancelReels, getReelQueue, saveLibrarySettings, type LibrarySettings, type ReelQueue } from '$lib/api'

  // Ready reels after ingest: the switch, the pause, the queue. Bound to the
  // settings the page loaded, so the per-account switches beside each
  // description read the same object.
  let { settings = $bindable() }: { settings: LibrarySettings } = $props()

  let queue = $state<ReelQueue | null>(null)
  let error = $state('')
  let poll: ReturnType<typeof setInterval> | null = null

  async function refresh() {
    try {
      queue = await getReelQueue()
    } catch (e: any) {
      error = e.message
    }
  }

  async function save(patch: Parameters<typeof saveLibrarySettings>[0]) {
    error = ''
    try {
      settings = await saveLibrarySettings(patch)
      await refresh()
    } catch (e: any) {
      error = e.message
    }
  }

  async function cancel(clip: string, id: string) {
    try {
      await cancelReels(clip, id)
    } catch (e: any) {
      error = e.message
    }
    await refresh()
  }

  onMount(() => {
    refresh()
    poll = setInterval(refresh, 3000)
  })
  onDestroy(() => {
    if (poll) clearInterval(poll)
  })
</script>

<Card.Root class="mt-3" id="reels">
  <Card.Content class="flex flex-col gap-4">
    <div>
      <h3 class="flex items-center gap-1.5 text-sm font-semibold"><Clapperboard size={14} /> Ready reels</h3>
      <p class="mt-1 text-xs text-muted-foreground">
        After ingest, ave cuts 9:16 reels from new footage in the background, one clip at a time, and waits whenever you
        render, ingest or run GenAI yourself. Accounts with a description get them unless switched off under Accounts
        above. Which account a clip is for, GenAI decides from the footage and the descriptions, unless you pin one
        below.
      </p>
    </div>

    <label class="flex items-center justify-between gap-3">
      <span class="text-sm">Make reels automatically after ingest</span>
      <Switch checked={settings.autoReels} onCheckedChange={(v) => save({ autoReels: v })} />
    </label>

    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <label class="flex flex-col gap-1 col-span-2 sm:col-span-1">
        <span class="block mb-1 text-xs">New footage is for</span>
        <NativeSelect
          class="w-full"
          value={settings.reelsAccount ?? ''}
          onchange={(e) => save({ reelsAccount: (e.currentTarget as HTMLSelectElement).value || null })}
        >
          <option value="">
            {!accounts.all.length
              ? 'No accounts yet'
              : accounts.all.length === 1
                ? `@${accounts.all[0]} (the only account)`
                : 'GenAI picks from the footage'}
          </option>
          {#each accounts.all as a (a)}<option value={a}>@{a}</option>{/each}
        </NativeSelect>
      </label>
      <label class="flex flex-col gap-1">
        <span class="block mb-1 text-xs">Reels per clip</span>
        <NativeSelect
          class="w-full"
          value={settings.reelCount}
          onchange={(e) => save({ reelCount: Number((e.currentTarget as HTMLSelectElement).value) })}
        >
          {#each [1, 2, 3, 5, 10, 20, 50] as n}
            <option value={n}>{n === 50 ? 'as many as it finds (up to 50)' : n}</option>
          {/each}
        </NativeSelect>
      </label>
    </div>
    <ReelLength
      name="reel-length-default"
      length={settings.reelLength ?? 'short'}
      seconds={settings.reelSeconds}
      onchange={(v) => save({ reelLength: v.length, reelSeconds: v.seconds })}
    />

    <div class="rounded-lg border border-border bg-muted px-3 py-2">
      <div class="flex items-center gap-2">
        <span class="flex-1 text-xs font-semibold">Queue{queue?.paused ? ' (paused)' : ''}</span>
        <Button
          variant={settings.reelsPaused ? 'default' : 'ghost'}
          onclick={() => save({ reelsPaused: !settings.reelsPaused })}
        >
          {#if settings.reelsPaused}<Play size={14} /> Resume{:else}<Pause size={14} /> Pause all{/if}
        </Button>
      </div>
      {#if queue && !queue.active && !queue.queued.length}
        <p class="mt-1 text-xs text-muted-foreground">Nothing waiting.</p>
      {/if}
      {#each [queue?.active, ...(queue?.queued ?? [])].filter((j) => j != null) as j (j.id)}
        <div class="mt-2 flex items-start gap-2 text-xs">
          <a class="min-w-0 flex-1" href="/ingest/{encodeURIComponent(j.clip)}#reels">
            <Badge variant={j.status === 'running' ? 'default' : 'secondary'}>
              {j.status === 'running' ? `making: ${j.step ?? ''}` : `queued #${j.position}`}
            </Badge>
            <span class="font-mono text-[0.6875rem] break-all">{j.clip}</span>
            <span class="text-muted-foreground">
              {j.account ? `@${j.account}` : 'account: GenAI picks'}, {j.trigger}
            </span>
            {#if j.deferred}<span class="block text-warning">waiting: {j.deferred.reason}</span>{/if}
          </a>
          <Button variant="ghost" size="xs" onclick={() => cancel(j.clip, j.id)} aria-label="Cancel">
            <X size={12} />
          </Button>
        </div>
      {/each}
    </div>
    {#if error}<p class="text-xs text-destructive">{error}</p>{/if}
  </Card.Content>
</Card.Root>
