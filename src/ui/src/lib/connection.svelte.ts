/**
 * Online or offline, held in one context. The layout provides it; the pages, their
 * buttons and the setup banner read it.
 */
import { createContext } from 'svelte'
import { activeServer } from '$lib/servers.svelte'

export interface Connection {
  /** There is a server to ask: one that answered, or has before and is being asked again. */
  readonly online: boolean
  /** A server that never answered is being asked for the first time. */
  readonly connecting: boolean
}

const [useConnection, setConnection] = createContext<Connection>()

/** For any component under the layout. Call it while the component initialises. */
export { useConnection }

/** Called once, by the layout. */
export function provideConnection(): Connection {
  const server = $derived(activeServer())
  const online = $derived(server?.status === 'ok' || (server?.status === null && !!server.app))
  const connecting = $derived(!!server && server.status === null && !server.app)
  const connection: Connection = {
    get online() {
      return online
    },
    get connecting() {
      return connecting
    },
  }
  setConnection(connection)
  return connection
}
