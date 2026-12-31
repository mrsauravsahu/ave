<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  /**
   * The finer pass over a tracked outline, running in the background: a small
   * bar while the server works, then the question of what to do with it. What is
   * pending is kept on this device, so a reload still asks.
   */
  import * as api from '$lib/api'

  export interface Finer {
    /** The quick cutout it started from, which the clip keeps meanwhile. */
    quick: string
    /** What the user selected, to fix the tracking from. */
    seeds: api.TrackSeed[]
    job: string
    progress: number
    /** The finer cutout, once there. */
    cutout?: string
    lost?: [number, number][]
    error?: string
  }

  interface Props {
    project: string
    /** True while one is running: only one is asked for at a time. */
    busy?: boolean
    onreview: (finer: Finer & { cutout: string }) => void
  }

  let { project, busy = $bindable(false), onreview }: Props = $props()

  // svelte-ignore state_referenced_locally
  const KEY = `ave:finer:${project}`
  function stored(): Finer | null {
    try {
      return JSON.parse(localStorage.getItem(KEY) ?? 'null')
    } catch {
      return null
    }
  }
  let finer = $state<Finer | null>(stored())

  function set(next: Finer | null) {
    finer = next
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  }

  const running = $derived(finer !== null && !finer.cutout && !finer.error)
  $effect(() => {
    busy = running
  })

  /** Start the finer pass over the quick cutout; one already waiting is dropped. */
  export async function start(quick: string, seeds: api.TrackSeed[]) {
    set({ quick, seeds, job: '', progress: 0 })
    try {
      const job = await api.refineTrack(project, quick)
      set({ quick, seeds, job: job.id, progress: 0 })
    } catch (e) {
      set({ quick, seeds, job: '', progress: 0, error: e instanceof Error ? e.message : String(e) })
    }
  }

  export function clear() {
    set(null)
  }

  function stop() {
    if (finer?.job) api.cancelTrack(project, finer.job)
    clear()
  }

  const id = $derived(running ? (finer?.job ?? '') : '')
  $effect(() => {
    if (!id) return
    let timer: ReturnType<typeof setTimeout>
    let done = false
    async function poll() {
      try {
        const job = await api.getTrack(project, id)
        if (done || finer?.job !== id) return
        if (job.state === 'done') return set({ ...finer, progress: 1, cutout: job.cutout, lost: job.lost })
        if (job.state === 'failed') return set({ ...finer, error: job.error || 'It failed' })
        set({ ...finer, progress: job.progress })
      } catch (e) {
        if (done || finer?.job !== id) return
        // Jobs live in the server's memory. Anything else may just be a dropped connection.
        if (e instanceof Error && e.message === 'Track not found')
          return set({ ...finer, error: 'The server restarted before it finished' })
      }
      timer = setTimeout(poll, 2000)
    }
    poll()
    return () => {
      done = true
      clearTimeout(timer)
    }
  })
</script>

{#if finer}
  <div
    class="fixed top-[calc(env(safe-area-inset-top)+3.5rem)] left-1/2 z-40 flex w-max max-w-[94vw] -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-popover py-1 pr-1.5 pl-3 text-xs text-popover-foreground shadow-lg"
    role="status"
    data-testid="finer-tracking"
  >
    {#if finer.cutout}
      <span>Finer edges are ready</span>
      <Button size="xs" onclick={() => finer?.cutout && onreview({ ...finer, cutout: finer.cutout })}>Review</Button>
      <Button size="xs" variant="ghost" onclick={clear}>Dismiss</Button>
    {:else if finer.error}
      <span class="min-w-0 truncate text-destructive" title={finer.error}>Finer edges failed: {finer.error}</span>
      <Button size="xs" variant="ghost" onclick={clear}>Dismiss</Button>
    {:else}
      <Spinner class="size-3.5" />
      <span>Finer edges {Math.round(finer.progress * 100)}%</span>
      <Button size="xs" variant="ghost" onclick={stop}>Stop</Button>
    {/if}
  </div>
{/if}
