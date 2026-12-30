<script lang="ts">
  import { Spinner } from '$lib/components/ui/spinner'
  import { Button } from '$lib/components/ui/button'
  import { Input } from '$lib/components/ui/input'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  import Send from '@lucide/svelte/icons/send'
  import { onDestroy, tick } from 'svelte'
  import { page } from '$app/state'
  import { getChat, sendChatMessage, type Chat } from '$lib/api'

  const id = $derived(page.params.id ?? '')

  let chat = $state<Chat | null>(null)
  let input = $state('')
  let sending = $state(false)
  let error = $state('')
  let end = $state<HTMLDivElement | null>(null)
  let timer: ReturnType<typeof setTimeout> | null = null
  onDestroy(() => {
    if (timer) clearTimeout(timer)
  })

  const busy = $derived(!!chat?.busy || sending)
  // Offered answers only stand while they are the question on the table.
  const options = $derived(busy ? [] : (chat?.messages.at(-1)?.options ?? []))
  const messageCount = $derived(chat?.messages.length ?? 0)

  $effect(() => {
    messageCount
    tick().then(() => end?.scrollIntoView({ block: 'end' }))
  })

  async function load() {
    if (timer) clearTimeout(timer)
    try {
      chat = await getChat(id)
      error = ''
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    }
    // The agent answers in the background. A failed poll keeps trying: the
    // server may only be restarting.
    if (!chat || chat.busy) timer = setTimeout(load, 1500)
  }

  $effect(() => {
    if (id) load()
  })

  async function send(text: string) {
    const message = text.trim()
    if (!message || busy) return
    sending = true
    error = ''
    try {
      chat = await sendChatMessage(id, message)
      input = ''
      load()
    } catch (e) {
      error = e instanceof Error ? e.message : String(e)
    } finally {
      sending = false
    }
  }

  function submit(e: SubmitEvent) {
    e.preventDefault()
    send(input)
  }
</script>

<svelte:head>
  <title>Chat · ave</title>
</svelte:head>

<div class="flex min-h-[calc(100dvh-7rem)] flex-col">
  <div class="flex-1">
    {#if !chat && !error}
      <div class="py-10 flex justify-center"><Spinner class="size-5" /></div>
    {/if}
    {#each chat?.messages ?? [] as m, i (i)}
      <div class="flex py-1 {m.role === 'user' ? 'justify-end' : 'justify-start'}">
        <div
          class="max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap {m.role === 'user'
            ? 'rounded-br-sm bg-primary text-primary-foreground'
            : 'rounded-bl-sm bg-muted'}"
        >
          {m.text}{#if m.project}
            <a
              class="text-primary underline-offset-4 hover:underline mt-1 flex items-center gap-1 text-xs"
              href="/project/{encodeURIComponent(m.project)}"
            >
              Open project <ArrowRight size={12} />
            </a>
          {/if}
        </div>
      </div>
    {/each}
    {#if busy}
      <div class="flex justify-start py-1">
        <div class="rounded-2xl rounded-bl-sm bg-muted px-3 py-2"><Spinner aria-label="Working" /></div>
      </div>
    {/if}
    {#if options.length}
      <div class="mt-2 flex flex-wrap gap-2">
        {#each options as option (option)}
          <Button variant="secondary" onclick={() => send(option)}>{option}</Button>
        {/each}
      </div>
    {/if}
    <div bind:this={end}></div>
  </div>

  {#if error}<p class="mt-2 text-xs text-destructive">{error}</p>{/if}
  <form class="sticky bottom-0 mt-3 flex flex-col items-center gap-2 bg-background pb-1" onsubmit={submit}>
    <Input class="h-9 w-full" placeholder="Reply" aria-label="Reply" bind:value={input} disabled={busy} />
    <Button type="submit" disabled={busy || !input.trim()}><Send size={14} /> Send</Button>
  </form>
</div>
