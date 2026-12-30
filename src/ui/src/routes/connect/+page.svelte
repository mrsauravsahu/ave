<script lang="ts">
  import { goto } from '$app/navigation'
  import ConnectServer from '$lib/ConnectServer.svelte'
  import { useConnection } from '$lib/connection.svelte'

  const connection = useConnection()

  // Connecting reloads the page, so this is where a success lands: move on home.
  $effect(() => {
    if (connection.online) goto('/', { replaceState: true })
  })
</script>

<svelte:head>
  <title>Connect · ave</title>
</svelte:head>

<ConnectServer />
