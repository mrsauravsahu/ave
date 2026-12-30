import { browser } from '$app/environment'
import { getAccountList, setAccountDescription, setAccountStyle, type ReelStyle } from '$lib/api'

/**
 * The accounts a project can belong to, and which one the app is scoped to.
 *
 * Nothing here is hardcoded: the list comes from `GET /api/accounts`, which the
 * server serves out of `.ave.json`. Until that first request lands the list is
 * empty, which reads as "all accounts" everywhere it is used.
 *
 * Scope applies to PROJECTS only. Clips, the library and ingest are global —
 * footage is not owned by a channel, the edit made from it is.
 */
const KEY = 'ave:account'

export const accounts = $state<{
  /** Every known account, as the server has them. */
  all: string[]
  /** What each account posts, by name; "" when nobody has said. */
  descriptions: Record<string, string>
  /** Each account's default ready-reel text style ({} when unset). */
  styles: Record<string, ReelStyle>
  /** The account in scope, or null for all of them. */
  current: string | null
  loaded: boolean
}>({
  all: [],
  descriptions: {},
  styles: {},
  current: browser ? localStorage.getItem(KEY) : null,
  loaded: false,
})

/** Scope to one account, or to all of them with null. Remembered per browser. */
export function setAccount(account: string | null) {
  accounts.current = account
  if (!browser) return
  if (account) localStorage.setItem(KEY, account)
  else localStorage.removeItem(KEY)
}

let pending: Promise<void> | null = null

/** Load the account list once per page load. Safe to call from every screen. */
export function loadAccounts(refresh = false): Promise<void> {
  if (pending && !refresh) return pending
  pending = getAccountList(refresh)
    .then((entries) => {
      const list = entries.map((e) => e.account)
      accounts.all = list
      accounts.descriptions = Object.fromEntries(entries.map((e) => [e.account, e.description]))
      accounts.styles = Object.fromEntries(entries.map((e) => [e.account, e.style ?? {}]))
      // A remembered account that no longer exists would silently hide every
      // project, so it falls back to the unscoped view.
      if (accounts.current && !list.includes(accounts.current)) setAccount(null)
    })
    .catch(() => {})
    .finally(() => {
      accounts.loaded = true
    })
  return pending
}

/** Save what an account posts. The edit and reel planners read it. */
export async function saveDescription(account: string, description: string): Promise<void> {
  const saved = await setAccountDescription(account, description)
  accounts.descriptions = { ...accounts.descriptions, [account]: saved.description }
}

/** Save how an account's ready reels look by default (fonts, sizes, shadows). */
export async function saveStyle(account: string, style: ReelStyle): Promise<void> {
  const saved = await setAccountStyle(account, style)
  accounts.styles = { ...accounts.styles, [account]: saved.style ?? {} }
}

const DISMISSED = 'ave:account-description-later:'

/** "Later" on the ask, remembered per account in this browser. */
export function descriptionAskDismissed(account: string): boolean {
  if (!browser) return true
  try {
    return localStorage.getItem(DISMISSED + account) === '1'
  } catch {
    return false
  }
}

export function dismissDescriptionAsk(account: string) {
  try {
    localStorage.setItem(DISMISSED + account, '1')
  } catch {
    /* private mode: the ask comes back next load, which is fine */
  }
}
