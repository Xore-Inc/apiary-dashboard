// /auth/callback: where the identity provider sends the browser back. A
// completed sign-in goes on to where the operator was; a failed one renders
// what went wrong, in the ways production tells apart:
// - the provider refused the attempt (`?error=`, 400),
// - the attempt expired or was already used (400),
// - the token exchange failed (502),
// - the account holds no dashboard role (no session is made).
// The server handler completes the flow with Keycloak and sends a failure
// here as `?code=expired|failed|mismatch|no-access`. Answers 200: the router renders only 200,
// 404 and 500.
import { createFileRoute } from '@tanstack/react-router'
import { AuthProblem, NoAccess } from '#/components/auth/AuthFrame'

type CallbackSearch = {
  code?: string
  error?: string
  error_description?: string
}

const text = (value: unknown) =>
  typeof value === 'string' && value !== '' ? value : undefined

export const Route = createFileRoute('/auth/callback')({
  validateSearch: (search: Record<string, unknown>): CallbackSearch => ({
    code: text(search.code),
    error: text(search.error),
    error_description: text(search.error_description),
  }),
  server: {
    handlers: {
      GET: async ({ request, next }) => {
        const [
          { oidcConfigured },
          { recordNamedEvent },
          { safeLogText, providerReason },
        ] = await Promise.all([
          import('#/server/policy'),
          import('#/server/obs'),
          import('#/server/logText'),
        ])
        const params = new URL(request.url).searchParams
        // Without Keycloak nothing signs in: only the failure pages render.
        if (!oidcConfigured()) return next()
        // The provider's own text is untrusted: escaped and capped before it
        // reaches the log, and reduced to a bounded label for the counter.
        if (params.has('error')) {
          console.warn(
            `[auth] the identity provider refused a sign-in: ${safeLogText(params.get('error'))}`,
            safeLogText(params.get('error_description') ?? ''),
          )
          recordNamedEvent('auth_callback_failed', {
            reason: `provider_${providerReason(params.get('error') ?? '')}`,
          })
        }
        // No state: one of the failure pages below, rendered by the router.
        if (!params.has('state')) return next()
        const [
          { completeLogin },
          { sessionCookie, clearSessionCookie },
          { clearBindingCookie },
          { returnAfterSignIn: serverReturnAfterSignIn },
        ] = await Promise.all([
          import('#/server/oidc.server'),
          import('#/server/session'),
          import('#/server/loginBinding'),
          import('#/lib/returnTo'),
        ])
        // The binding cookie is spent with the state, whatever the outcome.
        const respond = (location: string, cookies: string[] = []) => {
          const headers = new Headers({ location })
          for (const cookie of [...cookies, clearBindingCookie()])
            headers.append('set-cookie', cookie)
          return new Response(null, { status: 303, headers })
        }
        const fail = (reason: string) => {
          recordNamedEvent('auth_callback_failed', { reason })
          return respond(`/auth/callback?code=${reason}`)
        }
        try {
          const outcome = await completeLogin(request)
          if (outcome.kind === 'expired') return fail('expired')
          if (outcome.kind === 'mismatch') {
            // The code came back to a browser that did not start this sign-in.
            recordNamedEvent('auth_callback_failed', {
              reason: 'binding_mismatch',
            })
            return respond('/auth/callback?code=mismatch')
          }
          if (outcome.kind === 'no-access') {
            recordNamedEvent('auth_callback_failed', {
              reason: 'no_dashboard_role',
            })
            // A session this browser held before goes with it.
            return respond('/auth/callback?code=no-access', [
              clearSessionCookie(),
            ])
          }
          recordNamedEvent('auth_callback_completed', {})
          return respond(serverReturnAfterSignIn(outcome.returnTo), [
            sessionCookie(outcome.sid),
          ])
        } catch (error) {
          console.warn(
            '[auth] sign-in could not be completed:',
            safeLogText(error),
          )
          return fail('failed')
        }
      },
    },
  },
  head: () => ({ meta: [{ title: 'Sign in · APIARY' }] }),
  component: Callback,
})

function Callback() {
  const { code, error } = Route.useSearch()
  if (error) {
    return (
      <AuthProblem
        heading="Sign-in was not completed"
        detail={`The identity provider refused this sign-in attempt (${error}). This usually means the attempt expired or was already used.`}
        retryHref="/auth/login"
      />
    )
  }
  if (code === 'no-access') {
    return <NoAccess />
  }
  if (code === 'mismatch') {
    return (
      <AuthProblem
        heading="Sign-in was refused"
        detail="This sign-in did not start in this browser, so it was not completed. Start the sign-in again from this browser."
        retryHref="/auth/login"
      />
    )
  }
  if (code === 'failed') {
    return (
      <AuthProblem
        heading="Sign-in could not be completed"
        detail="The identity provider did not accept the token exchange. If this keeps happening, the Keycloak tier may be degraded."
        retryHref="/auth/login"
      />
    )
  }
  return (
    <AuthProblem
      heading="Login attempt expired"
      detail="This sign-in took too long or was already completed. Start again to continue."
      retryHref="/auth/login"
    />
  )
}
