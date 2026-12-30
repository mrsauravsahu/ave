<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import X from '@lucide/svelte/icons/x'
  import AccountDescriptionForm from '$lib/AccountDescriptionForm.svelte'
  import { accounts, descriptionAskDismissed, dismissDescriptionAsk } from '$lib/accounts.svelte'

  // A small ask above the page, not a modal: shown while the account in scope
  // has no description, until it is filled in or put off with "Later".
  // Settings and the account switcher edit it any time after.
  let laterFor = $state<string | null>(null)

  const account = $derived(accounts.current)
  const show = $derived(
    accounts.loaded &&
      account != null &&
      !(accounts.descriptions[account] ?? '').trim() &&
      laterFor !== account &&
      !descriptionAskDismissed(account),
  )

  function later() {
    if (!account) return
    dismissDescriptionAsk(account)
    laterFor = account
  }
</script>

{#if show && account}
  <div class="mb-3 rounded-lg border border-primary/30 bg-primary/10 p-3">
    <div class="mb-1 flex items-start gap-2">
      <p class="flex-1 text-sm">
        What does <b>@{account}</b> post? Describing it turns on ready reels for new footage, and edits and reels for it
        pick moments that fit.
      </p>
      <Button variant="ghost" size="xs" onclick={later} aria-label="Ask later"><X size={14} /> Later</Button>
    </div>
    <AccountDescriptionForm {account} />
  </div>
{/if}
