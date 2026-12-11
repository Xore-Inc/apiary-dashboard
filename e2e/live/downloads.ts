// Artifact downloads: the Ghidra report and the callgraph of one payload open
// for an administrator from the BFF's own download route, with the right type
// and a real body. A download the administrator asked for must answer, not be
// shed or refused (the download lane, and the backend's artifact reader). Run
// artifacts are admin only (APIARY#3976, dash#546): the viewer gets 403.
//
//   BETA_URL=… BETA_STORAGE_STATE=… [BETA_ADMIN_STORAGE_STATE=…] bun e2e/live/downloads.ts
import {
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  info,
  launch,
  signedIn,
} from './lib'

const SHA = 'ca076102fad87da50fd422d479fd2c8f0ed5ec8466b6d4282a36c99b236b7354'
const ARTIFACTS = [
  // The exact report URL the operator reported (the Ghidra report of this payload).
  {
    name: 'ghidra report',
    path: `/api/artifact/ghidra/${SHA}/${SHA}_ghidra_report.html`,
    type: 'text/html',
    marker: '<html',
  },
  // A second artifact of the same run: the callgraph SVG.
  {
    name: 'ghidra callgraph',
    path: `/api/artifact/ghidra/${SHA}/${SHA}_callgraph.svg`,
    type: 'image/svg+xml',
    marker: '<svg',
  },
]

const browser = await launch()
const roles: Array<{
  role: string
  context: Awaited<ReturnType<typeof signedIn>>
}> = []
if (adminStatePath)
  roles.push({ role: 'admin', context: await adminSignedIn(browser) })
else
  info(
    'downloads: admin pass SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE)',
  )
roles.push({ role: 'viewer', context: await signedIn(browser) })

for (const { role, context } of roles) {
  for (const artifact of ARTIFACTS) {
    const response = await context.request.get(`${base}${artifact.path}`, {
      timeout: 120_000,
    })
    const body = await response.text()
    if (role === 'viewer') {
      check(
        response.status() === 403,
        `viewer: the ${artifact.name} is refused 403`,
        `HTTP ${response.status()}`,
      )
      continue
    }
    const type = response.headers()['content-type'] ?? ''
    check(
      response.status() === 200,
      `${role}: the ${artifact.name} opens`,
      `HTTP ${response.status()}: ${body.slice(0, 120)}`,
    )
    check(
      type.startsWith(artifact.type),
      `${role}: the ${artifact.name} is ${artifact.type}`,
      type,
    )
    check(
      body.length > 1000 && body.toLowerCase().includes(artifact.marker),
      `${role}: the ${artifact.name} has its content`,
      `${body.length} bytes`,
    )
    info(
      `${role} ${artifact.name}: ${response.status()} ${type} ${body.length} bytes`,
    )
  }
}

await done(browser)
