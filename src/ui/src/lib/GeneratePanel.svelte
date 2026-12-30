<script lang="ts">
  import { Badge } from '$lib/components/ui/badge'
  import { Input } from '$lib/components/ui/input'
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import Send from '@lucide/svelte/icons/send'
  import { goto } from '$app/navigation'
  import { startChat } from '$lib/api'

  // One ask, which starts a chat: the agent asks for the account and the project
  // name if the ask did not give them, then builds the project out of the clip pool.
  let ask = $state('')
  let busy = $state(false)
  let error = $state('')

  async function generate(e: SubmitEvent) {
    e.preventDefault()
    const message = ask.trim()
    if (!message || busy) return
    busy = true
    error = ''
    try {
      const chat = await startChat(message)
      await goto(`/chats/${encodeURIComponent(chat.id)}`)
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    } finally {
      busy = false
    }
  }
</script>

<section class="mt-6">
  <div class="mb-2 flex items-center gap-2">
    <h2 class="text-xs font-bold tracking-wider text-muted-foreground uppercase">Generate a project</h2>
    <Badge variant="secondary" class="h-4 px-1.5 text-[0.625rem] text-muted-foreground">local model</Badge>
  </div>

  <form class="relative w-full" onsubmit={generate}>
    <Input
      class="h-9 w-full rounded-full pr-11 pl-4"
      placeholder="e.g. a 30 second montage of city nights, open on a wide shot"
      aria-label="Describe the video"
      bind:value={ask}
      disabled={busy}
    />
    <Button
      size="icon"
      class="rounded-full absolute top-1/2 right-1 z-[2] -translate-y-1/2"
      type="submit"
      aria-label="Send"
      disabled={busy || !ask.trim()}
    >
      {#if busy}<Spinner class="size-3.5" />{:else}<Send size={14} />{/if}
    </Button>
  </form>
  {#if error}<p class="mt-2 text-xs text-destructive">{error}</p>{/if}
</section>
