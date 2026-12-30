<script lang="ts">
  import { beforeNavigate } from '$app/navigation'
  import { page } from '$app/state'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import { Button } from '$lib/components/ui/button'
  import SrtEditor from '$lib/SrtEditor.svelte'

  const name = $derived(page.params.name ?? '')
  const video = $derived(decodeURIComponent(page.params.video ?? ''))
  let dirty = $state(false)
  beforeNavigate((nav) => {
    if (dirty && !confirm('Leave without saving the subtitles?')) nav.cancel()
  })
</script>

<div class="flex h-[calc(100dvh-6.5rem)] flex-col">
  <div class="flex shrink-0 items-center gap-2 pb-2">
    <Button variant="ghost" size="icon" href="/project/{name}" aria-label="Back"><ArrowLeft size={18} /></Button>
    <div class="min-w-0">
      <div class="truncate font-mono text-sm">{video}</div>
      <div class="text-[0.6875rem] text-muted-foreground">subtitle editor</div>
    </div>
  </div>
  <div class="min-h-0 flex-1 pb-2"><SrtEditor project={name} {video} bind:dirty /></div>
</div>
