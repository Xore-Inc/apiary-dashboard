// The limit of live pictures for one sign-in (#814), as an administrator.
// Queues nothing: it watches a run that is going on with live video.
//
//   BETA_URL=… BETA_ADMIN_STORAGE_STATE=… RUN_ID=run_… [ROUTE=linux-sandbox] \
//     bun e2e/live/live-viewers.ts
//
// 1. Two pages of the same sign-in both get the picture.
// 2. The third reads in plain words why it has none, and does not try again
//    and again.
// 3. The first page keeps its picture meanwhile.
import type { Page } from "playwright-core";
import { adminSignedIn, base, check, done, launch, shot } from "./lib";

const run = process.env.RUN_ID?.trim() ?? "";
const route = process.env.ROUTE?.trim() || "linux-sandbox";
const REFUSED = /already have \d+ live views open/;

const browser = await launch();
if (!/^run_[0-9a-f]{64}$/.test(run)) {
  check(false, "RUN_ID names a run with live video that is going on");
  await done(browser);
}
const context = await adminSignedIn(browser);

const state = (page: Page) =>
  page
    .locator("[data-vnc-state]")
    .first()
    .getAttribute("data-vnc-state", { timeout: 5000 })
    .catch(() => null);

/** Opens the live page and says how it ended: "connected", the reason it was
 * turned away, or the last state after a minute. */
async function watch(page: Page): Promise<string> {
  await page.goto(`${base}/live/${run}/${route}`, {
    waitUntil: "load",
    timeout: 60_000,
  });
  const refused = page.getByText(REFUSED).first();
  const deadline = Date.now() + 60_000;
  let last: string | null = null;
  while (Date.now() < deadline) {
    last = await state(page);
    if (last === "connected") return last;
    if (await refused.isVisible()) return (await refused.textContent()) ?? "";
    await page.waitForTimeout(1000);
  }
  return `no picture and no reason (${last ?? "no screen"})`;
}

const first = await context.newPage();
const one = await watch(first);
check(one === "connected", "the first page has the picture", one);
const two = await watch(await context.newPage());
check(two === "connected", "the second page has the picture", two);

const third = await context.newPage();
let sockets = 0;
third.on("websocket", (socket) => {
  if (socket.url().includes("/api/live-view")) sockets += 1;
});
const three = await watch(third);
check(REFUSED.test(three), "the third page reads why it has none", three);
await third.waitForTimeout(10_000);
check(sockets === 1, "the third page asks once", `${sockets} connections`);
await third.screenshot({ path: shot("live-viewers-third") });
check(
  (await state(first)) === "connected",
  "the first page keeps the picture with three pages open",
);
await done(browser);
