// Wire → page mapping for the tools slice (canarytokens, bait credentials).
// Pure functions over the shapes in ../contracts/tools; nothing here fetches.
import type { BaitCredential, CanaryToken } from '../types'
import type {
  CanarytokenRecordWire,
  CreatedCanarytokenWire,
  CredentialRecordWire,
} from '../contracts/tools'

export function canaryToken(
  wire: CreatedCanarytokenWire | CanarytokenRecordWire,
): CanaryToken {
  const hint = 'filename_hint' in wire ? wire.filename_hint : undefined
  return {
    id: wire.id,
    type: wire.token_type,
    memo: wire.memo,
    url: wire.token_url,
    hostname: wire.hostname,
    createdAt: wire.created_at,
    createdBy: wire.created_by,
    ...(hint ? { artifact: hint } : {}),
  }
}

/** POST /api/v1/canarytokens. */
export const createdCanarytoken = (wire: CreatedCanarytokenWire): CanaryToken =>
  canaryToken(wire)

/** A credential record, as GET /api/v1/credentials lists it and the
 * create, rotate and link-token POSTs return it. */
export function baitCredential(wire: CredentialRecordWire): BaitCredential {
  return {
    id: wire.id,
    path: wire.path,
    target: wire.target,
    username: wire.username,
    password: wire.password,
    memo: wire.memo,
    template: wire.content_template,
    createdAt: wire.created_at,
    createdBy: wire.created_by,
    ...(wire.linked_token_id ? { linkedTokenId: wire.linked_token_id } : {}),
    ...(wire.rotated_at ? { rotatedAt: wire.rotated_at } : {}),
    ...(wire.rotated_by ? { rotatedBy: wire.rotated_by } : {}),
  }
}

/** GET /api/v1/credentials. */
