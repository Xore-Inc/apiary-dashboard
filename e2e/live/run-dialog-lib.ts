// Helpers shared by the run editor checks (APIARY #4102 addenda 3 to 6).
import type { Locator, Page } from 'playwright-core'

/** The run editor, a page of the shell (#676). It is gone once the run is
 * queued: the answer takes its place (`queuedOf`). */
export const editorOf = (page: Page): Locator =>
  page.getByRole('main').filter({ has: page.locator('#run-editor-panel') })

/** What the submitted run led to. */
export const queuedOf = (page: Page): Locator =>
  page.locator('[data-run-queued]')

/** Opens the editor from the New analysis page, with nothing prefilled. */
export async function openFromEntry(
  page: Page,
  base: string,
): Promise<Locator> {
  await page.goto(`${base}/analysis/new`, {
    waitUntil: 'load',
    timeout: 90_000,
  })
  await page
    .waitForLoadState('networkidle', { timeout: 30_000 })
    .catch(() => undefined)
  const dialog = editorOf(page)
  // A click before the page has hydrated does nothing: click again until the editor opens.
  for (let attempt = 0; attempt < 4; attempt += 1) {
    await page
      .getByRole('button', { name: 'Choose a captured sample' })
      .click({ timeout: 30_000 })
    if (
      await dialog.waitFor({ timeout: 5000 }).then(
        () => true,
        () => false,
      )
    )
      return dialog
  }
  await dialog.waitFor({ timeout: 10_000 })
  return dialog
}

/** Picks a captured sample by a hash prefix and waits until its analyzers are read. */
export async function pickSample(
  page: Page,
  dialog: Locator,
  hash: string,
): Promise<void> {
  await dialog
    .locator('button', { hasText: /Pick a captured sample|…/ })
    .first()
    .click({ timeout: 15_000 })
  await page
    .getByPlaceholder('Hash prefix, kind, platform, MIME type, source…')
    .first()
    .fill(hash.slice(0, 20))
  const popover = page.locator('[role="dialog"][aria-label^="Captured sample"]')
  await popover.getByText('1 found').waitFor({ timeout: 20_000 })
  await popover.getByRole('checkbox').first().click({ timeout: 15_000 })
  await dialog
    .getByText('New analysis')
    .first()
    .click({ position: { x: 4, y: 4 } })
    .catch(() => undefined)
  await page.waitForFunction(
    () =>
      !/Reading the analyzers|Reading the sample/.test(
        document.querySelector('[role="main"]')?.textContent ?? '',
      ),
    null,
    { timeout: 45_000 },
  )
}

export async function toPro(dialog: Locator): Promise<void> {
  await dialog.getByText('Pro', { exact: true }).first().click()
  await dialog
    .getByRole('heading', { name: 'Analyzers' })
    .waitFor({ timeout: 15_000 })
}

export async function toSimple(dialog: Locator): Promise<void> {
  await dialog.getByText('Simple', { exact: true }).first().click()
  await dialog
    .getByRole('heading', { name: /Type a URL or drop a file/ })
    .waitFor({ timeout: 15_000 })
}

/** The analyzer checkbox rows by their visible name, with whether each is ticked and enabled. */
export async function analyzerStates(
  dialog: Locator,
): Promise<Partial<Record<string, { checked: boolean; disabled: boolean }>>> {
  const names = [
    'Static analysis',
    'Static tools',
    'Ghidra',
    'Rev·Deck',
    'Linux sandbox',
    'Windows sandbox',
    'CAPE',
    'GitHub analysis',
    'Local-LLM report',
  ]
  const out: Partial<Record<string, { checked: boolean; disabled: boolean }>> =
    {}
  for (const name of names) {
    const box = dialog
      .getByRole('checkbox', { name: new RegExp(`^${name}`) })
      .first()
    if ((await box.count()) === 0) continue
    out[name] = {
      checked: await box.isChecked(),
      disabled:
        (await box.isDisabled()) ||
        (await box.getAttribute('aria-disabled')) === 'true',
    }
  }
  return out
}

export const ticked = (
  states: Partial<Record<string, { checked: boolean }>>,
): string[] =>
  Object.entries(states)
    .filter(([, s]) => s?.checked)
    .map(([name]) => name)
