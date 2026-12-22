// The RevDeck tab as a chat transcript, with its automatic next steps (APIARY#4173).
//
// 12013662… has a Rev·Deck run recorded with a transcript: its recommended
// steps ran as follow-up turns and the verdict was rewritten from them. The
// tab must show the verdict as Markdown (headings and lists, never raw `###` or
// `**`), the follow-up summary with what ran and why it stopped, and the
// conversation: the request, each model turn, every tool call collapsed with
// its arguments and result, a divider per follow-up, and the verdict turn.
// Model-written links are inert (no anchor leaves the page from the chat).
// As the administrator, a cut tool output loads whole from the transcript
// artifact. a01dd85e… holds a run recorded before transcripts existed and must
// still render its answer.
//
// Steering (APIARY#4338 part C): ca076102… (WannaCry) has its Rev·Deck run inside
// its Ghidra analysis, not as a standalone record; the tab renders it with the
// analysis profile it was given. Only the administrator gets the "Steer this
// run" panel (mode, budget, approve/skip, question composer).
//
// Read-only by default. REVDECK_STEER_ASK=1 makes the administrator pass send
// one question to the WannaCry run (a real GPU turn) and expect it queued.
// Viewer pass always; administrator pass with BETA_ADMIN_STORAGE_STATE.
//
//   BETA_URL=… BETA_STORAGE_STATE=… [BETA_ADMIN_STORAGE_STATE=…] [REVDECK_STEER_ASK=1] bun e2e/live/revdeck-chat.ts
import {
  ERROR_TITLES,
  adminSignedIn,
  adminStatePath,
  base,
  check,
  done,
  info,
  launch,
  requireSession,
  settle,
  shot,
  signedIn,
} from './lib'

const WITH_FOLLOWUPS =
  process.env.REVDECK_SAMPLE?.trim() ||
  '12013662c71da69de977c04cd7021f13a70cf7bed4ca6c82acbc100464d4b0ef'
const LEGACY =
  process.env.REVDECK_LEGACY_SAMPLE?.trim() ||
  'a01dd85eb566e3389cc31404253baebabfd79a294caeafb1bdba24756a623e1e'
const EMBEDDED =
  process.env.REVDECK_EMBEDDED_SAMPLE?.trim() ||
  'ca076102fad87da50fd422d479fd2c8f0ed5ec8466b6d4282a36c99b236b7354'
const STEER_ASK = process.env.REVDECK_STEER_ASK === '1'

const browser = await launch()
const roles: Array<{
  role: string
  context: Awaited<ReturnType<typeof signedIn>>
}> = [{ role: 'viewer', context: await signedIn(browser) }]
if (adminStatePath)
  roles.push({ role: 'admin', context: await adminSignedIn(browser) })
else
  info(
    'revdeck-chat: admin pass SKIPPED, no administrator session (set BETA_ADMIN_STORAGE_STATE)',
  )

for (const { role, context } of roles) {
  const page = await context.newPage()
  await page.goto(`${base}/payloads/${WITH_FOLLOWUPS}/revdeck`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(page, 30_000)
  await requireSession(page, browser)
  let text = await page.evaluate(() => document.body.innerText)
  const section = async (sample: string, name: string) => {
    await page.goto(`${base}/payloads/${sample}/revdeck?section=${name}`, {
      waitUntil: 'load',
      timeout: 90_000,
    })
    await settle(page, 30_000)
    return page.evaluate(() => document.body.innerText)
  }
  const error = ERROR_TITLES.find((title) => text.includes(title))
  check(
    !error && !text.includes('RevDeck has not analyzed this sample'),
    `${role}: the RevDeck tab renders the run`,
    error ?? '',
  )

  // The verdict is Markdown: real headings or list items, and no raw markers.
  const verdict = await page.evaluate(() => {
    const panel = [...document.querySelectorAll('section, div')].find((el) =>
      el.firstElementChild?.textContent.trim().startsWith('Workflow verdict'),
    )
    const root = panel ?? document.body
    return {
      structure: root.querySelectorAll('h3, h4, h5, h6, li, pre, code').length,
      raw: /(^|\n)#{2,6} |\*\*[^*\n]+\*\*/.test(
        (root as HTMLElement).innerText,
      ),
    }
  })
  check(
    text.includes('Workflow verdict') && verdict.structure > 0 && !verdict.raw,
    `${role}: the verdict renders as Markdown, no raw ### or **`,
    JSON.stringify(verdict),
  )

  check(
    text.includes('Consolidated after'),
    `${role}: the verdict says it was consolidated from the follow-ups`,
  )

  text = await section(WITH_FOLLOWUPS, 'steps')
  check(text.includes('Next steps'), `${role}: the follow-up summary is shown`)
  const ran = (text.match(/\bRan\b/g) ?? []).length
  check(
    ran >= 1,
    `${role}: at least one recommended step ran automatically`,
    `${ran} ran`,
  )
  check(
    /Turns\s*\n?\s*\d+ of \d+/.test(text) && /Estimated tokens/.test(text),
    `${role}: the budget used is shown`,
  )

  // The conversation: request, follow-up dividers, tool calls, the verdict turn.
  text = await section(WITH_FOLLOWUPS, 'conversation')
  check(
    text.includes('Conversation') && /Automatic follow-up 1 · /.test(text),
    `${role}: the transcript shows follow-up turn 1`,
  )
  check(
    /consolidated verdict/.test(text),
    `${role}: the transcript ends with the verdict turn`,
  )
  check(
    /System prompt · /.test(text),
    `${role}: the system prompt is on record, collapsed`,
  )
  const toolRows = await page
    .getByRole('button', {
      name: /get_security_summary|list_security_functions|decompile_function|list_functions|get_program_summary/,
    })
    .count()
  check(toolRows >= 3, `${role}: tool calls are listed`, `${toolRows} rows`)

  // Open one tool call: its arguments and result appear as code. A turn with
  // several calls groups them, so the first click may open the group; keep
  // opening rows until a call's detail shows.
  const rows = page.getByRole('button', { name: /decompile_function/ })
  let detail = false
  for (let i = 0; i < Math.min(await rows.count(), 6) && !detail; i++) {
    await rows
      .nth(i)
      .click()
      .catch(() => {})
    await page.waitForTimeout(500)
    detail = await page.evaluate(
      () =>
        /\barguments\b/i.test(document.body.innerText) &&
        /\bresult\b/i.test(document.body.innerText),
    )
  }
  check(detail, `${role}: an opened tool call shows its arguments and result`)

  // Model links are inert: nothing in the chat navigates away.
  const externalAnchors = await page.evaluate(
    () =>
      [...document.querySelectorAll('main a[href^="http"]')].filter(
        (a) => !(a as HTMLAnchorElement).href.startsWith(location.origin),
      ).length,
  )
  check(
    externalAnchors === 0,
    `${role}: no model-written link is clickable`,
    `${externalAnchors} external anchors`,
  )
  const injected = await page.evaluate(
    () =>
      document.querySelectorAll(
        'main script, main iframe, main img[src^="http"]',
      ).length,
  )
  check(
    injected === 0,
    `${role}: model output renders no script, frame or remote image`,
  )

  // A cut output loads whole for the administrator; a viewer is told it is admin-only.
  const showAll = page.getByRole('button', { name: /^Show all / }).first()
  if (role === 'admin') {
    // Open every tool-call row until one offers the whole output.
    const toolButtons = page.getByRole('button', {
      name: /get_|list_|decompile_|query_/,
    })
    for (
      let i = 0;
      i < Math.min(await toolButtons.count(), 30) &&
      (await showAll.count()) === 0;
      i++
    ) {
      await toolButtons
        .nth(i)
        .click()
        .catch(() => {})
      await page.waitForTimeout(200)
    }
    if ((await showAll.count()) > 0) {
      const before = await page.evaluate(() => document.body.innerText.length)
      await showAll.click()
      await page.waitForTimeout(4000)
      const after = await page.evaluate(() => document.body.innerText.length)
      check(
        after > before,
        `${role}: a cut tool output loads whole from the transcript artifact`,
        `${before} -> ${after} chars`,
      )
    } else {
      info(`${role}: no tool output was long enough to be cut on this run`)
    }
  }
  await page.screenshot({ path: shot(`${role}-revdeck-chat`), fullPage: true })

  // A run recorded before transcripts still renders its answer.
  await page.goto(`${base}/payloads/${LEGACY}/revdeck`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(page, 30_000)
  const legacy = await page.evaluate(() => document.body.innerText)
  const legacyError = ERROR_TITLES.find((title) => legacy.includes(title))
  check(
    !legacyError && legacy.includes('Workflow verdict'),
    `${role}: a run without a transcript still renders`,
    legacyError ?? '',
  )
  await page.screenshot({
    path: shot(`${role}-revdeck-legacy`),
    fullPage: true,
  })

  // The Rev·Deck part of a Ghidra analysis, with its profile; steering for the administrator only.
  await page.goto(`${base}/payloads/${EMBEDDED}/revdeck`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await settle(page, 30_000)
  const embedded = await page.evaluate(() => document.body.innerText)
  const embeddedError = ERROR_TITLES.find((title) => embedded.includes(title))
  check(
    !embeddedError && embedded.includes('Workflow verdict'),
    `${role}: the run inside the Ghidra analysis renders`,
    embeddedError ?? '',
  )
  check(/Profile: /.test(embedded), `${role}: the analysis profile is shown`)
  const steer = (await section(EMBEDDED, 'steps')).includes('Steer this run')
  check(
    role === 'admin' ? steer : !steer,
    `${role}: ${role === 'admin' ? 'gets' : 'does not get'} the steering panel`,
  )
  if (role === 'admin' && steer) {
    check(
      (await page
        .getByRole('radiogroup', { name: 'Follow-up mode' })
        .or(page.getByLabel('Follow-up mode'))
        .count()) > 0,
      'admin: the follow-up mode control is there',
    )
    const composer = page.getByRole('textbox').last()
    check((await composer.count()) > 0, 'admin: the question composer is there')
    if (STEER_ASK) {
      await composer.click()
      await page.keyboard.type(
        'Which domain does the kill switch query, and which function checks it? Cite the address.',
      )
      await page.keyboard.press('Enter')
      await page
        .getByText('Question queued for Rev·Deck')
        .waitFor({ timeout: 30_000 })
        .then(
          () => true,
          () => false,
        )
        .then((ok) =>
          check(ok, 'admin: a question is queued for the WannaCry run'),
        )
    } else {
      info('admin: REVDECK_STEER_ASK unset, no question sent')
    }
  }
  await page.screenshot({
    path: shot(`${role}-revdeck-embedded`),
    fullPage: true,
  })
  await page.close()
}

await done(browser)
