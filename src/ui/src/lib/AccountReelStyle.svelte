<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import { Spinner } from '$lib/components/ui/spinner'
  // An account's default look for its ready reels: title and subtitle fonts,
  // sizes, outlines, boxes and shadows. A reel run can still change any of them.
  import Check from '@lucide/svelte/icons/check'
  import ReelStyleFields from '$lib/ReelStyleFields.svelte'
  import { accounts, saveStyle } from '$lib/accounts.svelte'
  import type { ReelStyle } from '$lib/api'

  let { account }: { account: string } = $props()

  let open = $state(false)
  let draft = $state<ReelStyle>({})
  let dirty = $state(false)
  let saving = $state(false)
  let saved = $state(false)
  let error = $state('')

  $effect(() => {
    const stored = accounts.styles[account] ?? {}
    if (!dirty) draft = { ...stored }
  })

  const summary = $derived.by(() => {
    const s = accounts.styles[account] ?? {}
    const parts = [
      s.titleFont || s.subtitleFont ? [s.titleFont, s.subtitleFont].filter(Boolean).join(' / ') : null,
      s.titleSize || s.subtitleSize ? `${s.titleSize ?? 72}/${s.subtitleSize ?? 96}px` : null,
      s.titleOutline != null || s.subtitleOutline != null
        ? `outline ${s.titleOutline ?? 3}/${s.subtitleOutline ?? 2}px`
        : null,
      s.titleBox !== undefined || s.subtitleBox !== undefined ? 'box' : null,
      s.titleShadow || s.subtitleShadow ? 'shadow' : null,
    ].filter(Boolean)
    return parts.length ? parts.join(' · ') : 'defaults'
  })

  async function save() {
    saving = true
    error = ''
    try {
      await saveStyle(account, draft)
      dirty = false
      saved = true
      setTimeout(() => (saved = false), 2000)
    } catch (e: any) {
      error = e.message
    } finally {
      saving = false
    }
  }
</script>

<div class="mt-2 rounded-lg border border-border">
  <button
    type="button"
    class="flex w-full items-center justify-between px-3 py-2 text-xs"
    onclick={() => (open = !open)}
    aria-expanded={open}
  >
    <span class="font-semibold">Reel text defaults</span>
    <span class="truncate text-muted-foreground">{summary}</span>
  </button>
  {#if open}
    <div class="flex flex-col gap-3 border-t border-border px-3 py-3">
      <ReelStyleFields
        mode="account"
        value={draft}
        onchange={(v) => {
          draft = v
          dirty = true
        }}
      />
      <div class="flex items-center gap-2">
        <Button onclick={save} disabled={saving || !dirty}>
          {#if saving}<Spinner class="size-3.5" />{:else}<Check size={14} />{/if}
          Save
        </Button>
        {#if saved}<span class="text-xs text-success">Saved</span>{/if}
        {#if error}<span class="text-xs text-destructive">{error}</span>{/if}
      </div>
    </div>
  {/if}
</div>
