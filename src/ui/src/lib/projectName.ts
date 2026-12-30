import { accounts } from '$lib/accounts.svelte'

/**
 * Project directory names follow `yyyy-mm-dd-<account>-<title>`, e.g.
 * `2026-02-14-myhandle-subtitles-with-genai`.
 *
 * The account segment can't be detected structurally — nothing separates it
 * from the first word of the title (`2026-03-14-sarjapur-1` would read as
 * account "sarjapur"). So it is matched against the known accounts, which come
 * from the server (.ave.json) via the accounts store and are never hardcoded
 * here; anything else falls through as part of the title, which is also how
 * legacy folders that predate the convention render.
 *
 * Before the store has loaded the list is empty, so every name parses with no
 * account. Call sites read it inside `$derived`, so they re-parse once it does.
 */

export interface ParsedProjectName {
  /** `yyyy-mm-dd`, or '' when the name carries no date prefix. */
  date: string
  /** Known account handle, or '' when absent or unrecognised. */
  account: string
  /** Everything after date and account, dashes kept. Never ''. */
  title: string
  /** False when the name is missing a date or a known account. */
  conforms: boolean
}

const DATE = /^(\d{4}-\d{2}-\d{2})-(.*)$/

export function parseProjectName(name: string): ParsedProjectName {
  const m = DATE.exec(name)
  if (!m) return { date: '', account: '', title: name, conforms: false }

  const [, date, rest] = m
  // A leading dash is the empty-account form (`2025-11-16--riderx-event`).
  const account = accounts.all.find((a) => rest.toLowerCase().startsWith(a + '-')) ?? ''
  const title = (account ? rest.slice(account.length + 1) : rest).replace(/^-+/, '')

  return { date, account, title: title || rest || name, conforms: Boolean(account && title) }
}

/** Title with dashes turned into spaces, for headings. */
export function projectTitle(name: string): string {
  return parseProjectName(name).title.replace(/-/g, ' ')
}
