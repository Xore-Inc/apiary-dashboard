// The frame of the pages outside the shell: sign-in, its failures, and
// sign-out. There is no session yet, so no navigation either; one card in
// the middle of the page, under the product's mark.
import type { ReactNode } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Card } from '@astryxdesign/core/Card'
import { Icon } from '@astryxdesign/core/Icon'
import { NavIcon } from '@astryxdesign/core/NavIcon'
import { HStack, VStack } from '@astryxdesign/core/Stack'
import { Heading, Text } from '@astryxdesign/core/Text'
import { ShieldCheckIcon } from '@heroicons/react/24/outline'

export function AuthFrame({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <VStack
      hAlign="center"
      vAlign="center"
      as="main"
      minHeight="calc(100dvh / var(--ui-zoom, 1))"
      padding={4}
      className="bg-body"
    >
      <VStack gap={4} width="100%" maxWidth={440}>
        <HStack gap={2} vAlign="center" hAlign="center">
          <NavIcon icon={<Icon icon={ShieldCheckIcon} size="sm" />} />
          <Text type="label">APIARY</Text>
        </HStack>
        <Card padding={6}>
          <VStack gap={4}>
            <Heading level={1}>{title}</Heading>
            {children}
          </VStack>
        </Card>
      </VStack>
    </VStack>
  )
}

/** A sign-in that failed: what happened, and a way to start again. */
export function AuthProblem({
  heading,
  detail,
  retryHref,
}: {
  heading: string
  detail: string
  retryHref?: string
}) {
  return (
    <AuthFrame title={heading}>
      <Text>{detail}</Text>
      {retryHref && (
        <HStack>
          <Button
            label="Try signing in again"
            variant="primary"
            href={retryHref}
          />
        </HStack>
      )}
    </AuthFrame>
  )
}

/** A sign-in by an account that holds no dashboard role: no session was made.
 * Signing out ends what is left at the identity provider, so another account
 * can sign in. */
export function NoAccess() {
  return (
    <AuthFrame title="No access to the dashboard">
      <Text>
        This account has no access to the dashboard. Ask an administrator for
        access, or sign out and use another account.
      </Text>
      <HStack>
        <Button label="Sign out" variant="primary" href="/auth/logout" />
      </HStack>
    </AuthFrame>
  )
}
