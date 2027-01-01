<script lang="ts">
  import * as Dialog from '$lib/components/ui/dialog'
  import { Button } from '$lib/components/ui/button'
  import type { AveServer } from '$lib/servers.svelte'

  /** What a server says about itself, and a yes or no before acting on it. Shown while mounted. */
  interface Props {
    title: string
    /** A line on what confirming does, when the title does not say enough. */
    description?: string
    /** A listed server that never answered has only its address. */
    server: Pick<AveServer, 'url' | 'type' | 'app' | 'version' | 'ai'>
    confirmLabel: string
    destructive?: boolean
    onconfirm: () => void
    oncancel: () => void
  }

  let { title, description = '', server, confirmLabel, destructive = false, onconfirm, oncancel }: Props = $props()

  const details = $derived(
    [
      ['Address', server.url],
      ['App', server.app],
      ['Version', server.version],
      ['Type', server.type],
      ['AI features', server.ai === undefined ? null : server.ai ? 'On' : 'Off'],
    ].filter(([, value]) => value),
  )
</script>

<Dialog.Root
  open
  onOpenChange={(open) => {
    if (!open) oncancel()
  }}
>
  <Dialog.Content showCloseButton={false}>
    <Dialog.Header>
      <Dialog.Title class="text-base font-semibold">{title}</Dialog.Title>
      {#if description}<Dialog.Description>{description}</Dialog.Description>{/if}
    </Dialog.Header>
    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {#each details as [name, value] (name)}
        <dt class="text-muted-foreground">{name}</dt>
        <dd class="font-mono break-all">{value}</dd>
      {/each}
    </dl>
    <Dialog.Footer>
      <Button variant="outline" onclick={oncancel}>Cancel</Button>
      <Button variant={destructive ? 'destructive' : 'default'} onclick={onconfirm}>{confirmLabel}</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
