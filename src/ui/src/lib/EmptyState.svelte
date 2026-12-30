<script lang="ts">
  import type { Component, Snippet } from 'svelte'
  import * as Empty from '$lib/components/ui/empty'

  /**
   * What a list shows before it has anything in it: what is missing, why it
   * matters, and the one next action (as children). `compact` is for panels and
   * dialogs, where the full-height version would push everything else away.
   */
  let {
    icon: Icon,
    title,
    description,
    compact = false,
    children,
  }: {
    icon: Component<{ size?: number | string }>
    title: string
    description?: string | Snippet
    compact?: boolean
    children?: Snippet
  } = $props()
</script>

<Empty.Root class="border border-dashed border-input {compact ? 'gap-3 px-4 py-5' : 'px-6 py-12'}">
  <Empty.Header>
    <Empty.Media variant="icon"><Icon /></Empty.Media>
    <Empty.Title>{title}</Empty.Title>
    {#if description}
      <Empty.Description class={compact ? 'text-xs/relaxed' : ''}>
        {#if typeof description === 'string'}{description}{:else}{@render description()}{/if}
      </Empty.Description>
    {/if}
  </Empty.Header>
  {#if children}
    <Empty.Content>
      <div class="flex flex-wrap justify-center gap-2">{@render children()}</div>
    </Empty.Content>
  {/if}
</Empty.Root>
