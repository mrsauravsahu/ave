<script lang="ts">
  import { goto } from '$app/navigation'
  import { Button, buttonVariants } from '$lib/components/ui/button'
  import * as DropdownMenu from '$lib/components/ui/dropdown-menu'
  import AtSign from '@lucide/svelte/icons/at-sign'
  import Check from '@lucide/svelte/icons/check'
  import Pencil from '@lucide/svelte/icons/pencil'
  import { accounts, setAccount } from '$lib/accounts.svelte'
  import { useConnection } from '$lib/connection.svelte'

  const connection = useConnection()

  // Scoping is a projects-only idea: footage is global, the edits made from it
  // belong to a channel. The label says so, so the gap is not read as a bug.
  function pick(a: string | null) {
    setAccount(a)
  }
</script>

{#if accounts.all.length}
  <DropdownMenu.Root>
    <DropdownMenu.Trigger class={buttonVariants({ variant: 'ghost' })} title="Scope projects to one account">
      <AtSign size={14} />
      <span class="max-w-28 truncate font-normal">{accounts.current ?? 'All accounts'}</span>
    </DropdownMenu.Trigger>
    <DropdownMenu.Content align="end" class="w-56">
      <DropdownMenu.Label>Projects shown</DropdownMenu.Label>
      <DropdownMenu.Item onSelect={() => pick(null)}>
        <span class="flex-1">All accounts</span>
        {#if accounts.current === null}<Check />{/if}
      </DropdownMenu.Item>
      {#each accounts.all as a (a)}
        <DropdownMenu.Item onSelect={() => pick(a)}>
          <span class="flex-1 truncate">{a}</span>
          {#if accounts.current === a}<Check />{/if}
        </DropdownMenu.Item>
      {/each}
      <p class="px-1.5 py-1 text-[0.6875rem] leading-snug text-muted-foreground">
        Clips, library and ingest stay global.
      </p>
      {#if accounts.current}
        <!-- What the account posts: the planners read it. Edited in Settings,
				     where a textarea has room; the menu only shows it. -->
        <DropdownMenu.Separator />
        <DropdownMenu.Label>@{accounts.current} posts</DropdownMenu.Label>
        <p class="px-1.5 pb-1 text-xs leading-snug text-muted-foreground">
          {accounts.descriptions[accounts.current] || 'Not described yet.'}
        </p>
        <DropdownMenu.Item onSelect={() => goto('/settings#accounts')}>
          <Pencil />
          {accounts.descriptions[accounts.current] ? 'Edit description' : 'Describe it'}
        </DropdownMenu.Item>
      {/if}
    </DropdownMenu.Content>
  </DropdownMenu.Root>
{:else if accounts.loaded}
  <Button variant="ghost" class="font-normal" href="/settings#accounts" disabled={!connection.online}>
    <AtSign size={14} /> Add account
  </Button>
{/if}
