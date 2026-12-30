<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import { onMount } from 'svelte'
  import Maximize from '@lucide/svelte/icons/maximize'
  import Minimize from '@lucide/svelte/icons/minimize'

  /**
   * Hides the browser's own bars, for a phone running the dev server in a plain
   * tab (an installed app already has none). Not shown where the browser cannot
   * do it or the page is already an installed app.
   */
  let { class: cls = '' }: { class?: string } = $props()

  let supported = $state(false)
  let on = $state(false)

  onMount(() => {
    const installed = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
    supported = document.fullscreenEnabled && !installed
    const sync = () => (on = Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  })

  async function toggle() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    } catch {
      // The browser said no (no user gesture, or a policy); nothing to show.
    }
  }
</script>

{#if supported}
  <Button
    variant="ghost"
    size="icon"
    class={cls}
    onclick={toggle}
    aria-label={on ? 'Exit full screen' : 'Full screen'}
    title={on ? 'Exit full screen' : 'Full screen'}
  >
    {#if on}<Minimize size={18} />{:else}<Maximize size={18} />{/if}
  </Button>
{/if}
