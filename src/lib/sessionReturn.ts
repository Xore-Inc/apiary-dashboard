// A tab that comes back shows what it loaded for whoever was signed in then
// (dash#720). When it is looked at again, or a page is restored from history,
// the session is asked once: signed out goes to sign-in, and another account
// or other roles start the page over, which drops everything cached and any
// answer still on its way. Nothing is asked while the tab is just in use.
import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { sessionUserQuery } from '#/data/resources'
import type { SessionUser } from '#/data/types'
import { beginReauth } from '#/lib/reauth'

/** A return counts as one however many events announce it. */
const ASK_AGAIN_MS = 2000

const contextOf = (user: SessionUser) =>
  JSON.stringify([user.account, user.roles])

/** What the returned tab has to do, given who it was drawn for and who is
 * signed in now. */
export const returnAction = (
  drawnFor: SessionUser,
  now: SessionUser | null,
): 'stay' | 'sign-in' | 'start-over' =>
  !now
    ? 'sign-in'
    : contextOf(now) === contextOf(drawnFor)
      ? 'stay'
      : 'start-over'

export function useSessionOnReturn(user: SessionUser): void {
  const queryClient = useQueryClient()
  useEffect(() => {
    let asked = 0
    const ask = async () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - asked < ASK_AGAIN_MS) return
      asked = Date.now()
      let now: SessionUser | null
      try {
        now = await queryClient.fetchQuery({
          ...sessionUserQuery(),
          staleTime: 0,
        })
      } catch {
        // No answer is not a change: the next read will say.
        return
      }
      const action = returnAction(user, now)
      if (action === 'sign-in') beginReauth()
      else if (action === 'start-over') window.location.reload()
    }
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) void ask()
    }
    document.addEventListener('visibilitychange', ask)
    window.addEventListener('focus', ask)
    window.addEventListener('pageshow', restored)
    return () => {
      document.removeEventListener('visibilitychange', ask)
      window.removeEventListener('focus', ask)
      window.removeEventListener('pageshow', restored)
    }
  }, [queryClient, user])
}
