// What an operator leaves in this browser (pins, recent targets, last
// filters, list positions) belongs to their account: on a shared browser the
// next one to sign in must not see it (#706). Keys carry an opaque id the
// server derives from the account, never the account's name or address.
// Entries from before this have no owner, so nobody is given them.
let account: string | undefined

/** Names the account whose entries this page reads and writes. False when
 * the page already belongs to another one: it holds that account's answers
 * and lists in memory, so the caller reloads it. */
export function bindAccount(id = ''): boolean {
  if (typeof window === 'undefined') return true
  account ??= id
  return account === id
}

export const accountKey = (key: string) => `${key}@${account ?? ''}`
