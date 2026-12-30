<script lang="ts">
  import { Textarea } from '$lib/components/ui/textarea'
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  import Check from '@lucide/svelte/icons/check'
  import { accounts, saveDescription } from '$lib/accounts.svelte'

  // What an account posts, in the owner's words. The edit and reel planners read
  // it, so the moments they pick match what the account makes.
  let { account, onsaved }: { account: string; onsaved?: () => void } = $props()

  let text = $state('')
  let saving = $state(false)
  let error = $state('')
  let saved = $state(false)

  // Follow the account (and a description loaded after mount) until edited.
  let dirty = $state(false)
  $effect(() => {
    const stored = accounts.descriptions[account] ?? ''
    if (!dirty) text = stored
  })

  async function save(e: SubmitEvent) {
    e.preventDefault()
    saving = true
    error = ''
    try {
      await saveDescription(account, text.trim())
      dirty = false
      saved = true
      setTimeout(() => (saved = false), 2000)
      onsaved?.()
    } catch (err: any) {
      error = err.message
    } finally {
      saving = false
    }
  }
</script>

<form class="flex flex-col gap-2" onsubmit={save}>
  <Textarea
    class="w-full"
    rows={2}
    maxlength={500}
    placeholder="e.g. motorcycle ride vlogs from Bangalore, calm commentary, scenic highway stretches"
    bind:value={text}
    oninput={() => (dirty = true)}
  />
  <div class="flex items-center gap-2">
    <Button type="submit" disabled={saving || !dirty}>
      {#if saving}<Spinner class="size-3.5" />{:else}<Check size={14} />{/if}
      Save
    </Button>
    {#if saved}<span class="text-xs text-success">Saved</span>{/if}
    {#if error}<span class="text-xs text-destructive">{error}</span>{/if}
  </div>
</form>
