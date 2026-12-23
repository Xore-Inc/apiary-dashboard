# Deployment runbook

Owner: deployment operator. This expands the system; it does not change canonical traffic.

## Preconditions

- [Release gates](../release-gates.md) are green except the operator-only soak and rollback rehearsal.
- The environment runbook is complete.
- The target is an immutable `ghcr.io/xore-inc/apiary-dashboard@sha256:…` digest with a verified GitHub attestation.
  Releases up to v0.1.5 were published as `ghcr.io/xore/apiary-dashboard` (before the repo moved to `Xore-Inc`, #267); rolling back to one of them means setting that image path as well as its digest.
- Canonical remains deployed and its route is unchanged.

## Deploy

1. Verify provenance: `gh attestation verify oci://ghcr.io/xore-inc/apiary-dashboard@sha256:<digest> --owner Xore-Inc`.
2. On the APIARY homeserver the dashboard is APIARY's Swarm stack `dashboard` since APIARY#3592 (group 6): re-pin the digest in APIARY's `swarm/stacks/dashboard/stack.yml` in a pull request there, and after the merge run `ops/swarm/stackctl.py deploy dashboard` (APIARY `docs/BACKEND-DEPLOY.md`, section "The dashboard"); then continue with step 4. The Arcane project below holds only the stopped rollback there. Elsewhere, pin the rewrite Arcane project to that digest. The project is [`arcane/home/apiary-dashboard/compose.yml`](../../arcane/home/apiary-dashboard/compose.yml), with its own Valkey; its host-local `.env` follows the [`.env.example`](../../arcane/home/apiary-dashboard/.env.example) beside it. Registration and the first sync are in the [cutover plan](../cutover-plan.md), section 2.
3. Pull and redeploy through the normal Arcane operation. Do not edit the canonical project.
4. Wait for the container health check, then run:

   ```bash
   curl -fsS https://next.dashboard.example.test/healthz
   test "$(curl -sS -o /dev/null -w '%{http_code}' https://next.dashboard.example.test/)" = 307
   test "$(curl -sS -o /dev/null -w '%{http_code}' https://next.dashboard.example.test/metrics)" = 401
   ```

5. Sign in as one viewer and one admin. Verify a live list, detail, mutation, download, report, and `/api/live` stream. Confirm viewer mutations are refused.
6. Record image digest, environment revision, Redis/Keycloak/backend health, the live-check result (`e2e/live/run.ts`), and timestamps in the change ticket.

## On another host

A dashboard on a host other than the backend's (APIARY#3577) runs the same `compose.yml` without Arcane and without `compose.honeynet.yml`. It reaches the backend only over its two mutual-TLS listeners. Releases before v0.1.156 cannot: they have no client certificate, so `/readyz` answers 503 `backend unreachable`.

1. In a directory of its own, place `compose.yml` from the release tag and a `.env` (mode 0600) built from the `.env.example` beside it. Set `COMPOSE_PROJECT_NAME`. If another deploy runs on the host, add a small override file in `COMPOSE_FILE` that gives both services their own `container_name`, because the base names are fixed.
2. Fill the secrets directory (`DASHBOARD_SECRETS_DIR`): the directory 0750, the files 0440, group `DEPLOY_RUNNER_GID`, outside Git. It holds:
   - `oidc-client-secret`;
   - a new `oidc-binding-secret`;
   - `actor-assertion.key`, the same key as the existing dashboard (the backend verifies one actor key);
   - a new `service-assertion.key`, registered on the backend under its own kid (APIARY `docs/BACKEND-TRUST-BOUNDARY.md`);
   - `backend-ca.crt`, `backend-client.crt` and `backend-client.key`, issued with APIARY `ops/backend-tls/backend-tls-ca.sh` (APIARY `docs/BACKEND-TLS.md`). Copy the client key to the host over stdin and delete it on the CA host.
3. In `.env`:
   - `BACKEND_URL` and `BACKEND_MOUNTED_URL` are the two `https://` TLS listeners;
   - `BACKEND_CA_FILE`, `BACKEND_CLIENT_CERT_FILE` and `BACKEND_CLIENT_KEY_FILE` name the files under `/run/dashboard-secrets`;
   - `EXTERNAL_URL` is this deploy's own address;
   - `HP_BIND` and `HP_PORT` are a free address and port;
   - `SERVICE_ASSERTION_KID` is the new kid;
   - `APIARY_LIVE_SOCKET_DIR` is an empty directory when the host has no live-view relay. The sandbox live view is then unavailable; everything else works.
     The Compose project brings its own session Valkey, so sessions are per deploy and never shared with another one.
4. On the backend host, add this host to the TLS peer list (APIARY `docs/BACKEND-TLS.md`). On the Keycloak client, register `EXTERNAL_URL/auth/callback` and the post-logout URL, or use a separate client. Export the client before and after the change.
5. Run `docker compose pull` and `docker compose up -d`. Then check, from that host:
   - `/healthz` answers 200;
   - `/readyz` answers 200, which proves the TLS path and the client certificate (with the service token in `x-service-token` it lists both listeners `ok`);
   - `/` answers 307;
   - `/metrics` answers 401 without the service token.
     Then run the live checks (`e2e/live/run.ts`) with `BETA_URL` set to this deploy.
6. To roll back, set the previous `APIARY_DASHBOARD_VERSION` and `APIARY_DASHBOARD_DIGEST` and run `docker compose up -d dashboard`. The session Valkey keeps running, so signed-in users stay signed in. The co-located deploy is not affected by anything on this host.

## Failed deployment

If health, sign-in, authorization, or live data verification fails, leave canonical traffic unchanged. Preserve the failed rewrite instance and logs for diagnosis, or redeploy the last known rewrite digest. No data migration or rollback is required because this deployment owns no canonical data.
