<script lang="ts">
  import { onMount } from 'svelte'
  import { Button } from '$lib/components/ui/button'
  import X from '@lucide/svelte/icons/x'

  /**
   * Suggests adding ave to the home screen, so it opens like any other app. For
   * a phone or tablet in a browser tab, until dismissed. Chrome hands over an
   * install dialog to open; iOS has no such call, so there it says where to tap.
   * Stays mounted while hidden: Chrome offers the dialog once, early.
   */
  let { show }: { show: boolean } = $props()

  const DISMISSED = 'ave.installDismissed'
  // Chrome's event, which TypeScript's DOM types leave out.
  type InstallEvent = Event & { prompt(): Promise<unknown> }

  let ios = $state(false)
  let offer = $state<InstallEvent | null>(null)

  onMount(() => {
    // Only iOS browsers have navigator.standalone; true means already installed.
    const { standalone } = navigator as Navigator & { standalone?: boolean }
    const installed = standalone || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
    if (installed || localStorage.getItem(DISMISSED) || !matchMedia('(pointer: coarse)').matches) return

    ios = standalone === false
    const keep = (event: Event) => {
      event.preventDefault()
      offer = event as InstallEvent
    }
    const done = () => (offer = null)
    window.addEventListener('beforeinstallprompt', keep)
    window.addEventListener('appinstalled', done)
    return () => {
      window.removeEventListener('beforeinstallprompt', keep)
      window.removeEventListener('appinstalled', done)
    }
  })

  async function install() {
    // The event opens its dialog once.
    const event = offer
    offer = null
    await event?.prompt()
  }

  function dismiss() {
    localStorage.setItem(DISMISSED, '1')
    ios = false
    offer = null
  }
</script>

{#if show && (ios || offer)}
  <div class="flex shrink-0 items-center gap-3 border-b border-border bg-muted px-4 py-2 text-sm">
    <span class="min-w-0 flex-1">
      {#if ios}
        To use ave like an app, tap Share, then <b>Add to Home Screen</b>.
      {:else}
        Add ave to your home screen to use it like an app.
      {/if}
    </span>
    {#if offer}
      <Button size="sm" onclick={install}>Install</Button>
    {/if}
    <Button variant="ghost" size="icon" onclick={dismiss} aria-label="Dismiss"><X size={16} /></Button>
  </div>
{/if}
