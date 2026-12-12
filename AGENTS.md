# AGENTS.md

Project-specific guidance for AI coding agents.

<!-- ASTRYX:START -->

Astryx v0.6.2 · 164 components
CLI: run every command as `bunx astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in your app entry e.g. main.tsx) — without these, components render unstyled:
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";

WORKFLOW — discover, don't guess. Before writing UI:

1. `astryx build "<idea>"` — START HERE: returns a kit (closest [page] + [block]s + [component]s). No args = full playbook.
2. `astryx template <name> [--skeleton]` — scaffold the [page]/[block]s it named, or study their layout. Templates are reference code.
3. `astryx component <Name>` — props + examples for every component you use.

RULES:

- No <div> — components do all layout/spacing, page frame included.
- Frame first: read `astryx docs layout` before writing any page or screen — page frame, region widths, breakpoint behavior.
- Dense data = rows (Table, List/Item), never Card-wrapped list items; Card is for standalone widgets. Status = StatusDot/Token; Badge = counts only.
- Custom styling: component props first; else Tailwind utilities backed by tokens (bg-surface, text-primary, rounded-lg) via tailwind-theme.css. No raw hex/px.
- Tokens for every value (`astryx docs tokens`). Brand/accent belongs in the theme (`astryx theme list` / `theme add <slug>`, or `astryx theme template` for a custom one) — never override --color-* in :root.
- SELF-CHECK before you finish: re-read the file and replace any style={{…}}, raw <div>/<span> layout, imported .css/@apply, or hardcoded/arbitrary value (e.g. bg-[#fff], p-[13px]) with the component or a token-backed utility. If unsure a component/prop exists, run `astryx component <Name>` / `astryx search "<thing>"`; don't hand-roll CSS.

MORE CLI:
search "<query>" find any component / hook / doc / template / block
component --list 164 components by category
template --list page + block recipes
docs <topic> browser-support, cli-integrations, color, elevation, getting-started, icons, illustrations, internationalization, layout, migration, motion, principles, shape, spacing, styling-libraries, styling, theme, tokens, typography, working-with-ai
swizzle <Name> eject component source for deep customization
upgrade --apply run after any Astryx or integration dependency bump
<!-- ASTRYX:END -->

## Backend computes, the dashboard displays (HARD RULE)

Xore, 2026-12-11, no exceptions (dash#578). Every change is checked against it.

- **The backend computes everything.** The Rust `backend-service` in Xore-Inc/APIARY (and Elasticsearch behind it) does filtering, sorting, aggregation, joins, fan-out, decoding, derived fields, counts, search, pagination and value formatting: dates, durations, sizes and labels, in the user's timezone and locale from settings, with the raw values sent alongside for full-record views. Share-token signing and upload, base64 and image validation run there too; the signing keys live in the backend, not here.
- **The BFF only loads.** A server function calls ONE backend endpoint and returns its answer unchanged: no second call, no merge, no reshaping, no formatting. A request body copied field for field is not computation; a loop of writes or a read-then-write is.
- **The client only renders.** Every page renders its shell at once with an Astryx skeleton for each region that is still loading; data arrives per region through server functions + TanStack Query/Suspense. The page answers every input while it loads and hydrates: no dropped click, no long task over 100 ms.
- **Existing computation in the dashboard is a defect** to move into a backend endpoint (one with the dashboard's signed service identity and the actor assertion under `IDENTITY_MODE=strict`, APIARY `docs/BACKEND-TRUST-BOUNDARY.md`). The phase-1 audit on dash#578 lists them.
- **CI guard.** `src/test/computation-guard.test.ts` (`scripts/computation-guard.ts`) counts sort/filter/reduce/flatMap/groupBy calls in `src/data`, `src/server`, `src/routes` and `src/lib`. A file may not exceed its entry in `scripts/computation-allowlist.json`; the allowlist matches the code exactly and may only shrink (CI rejects a pull request that adds an entry or raises one). When you remove computation, lower the entry in the same change. Never raise it: add the backend endpoint instead.
- **One backend request per server function.** `src/test/request-count.test.ts` (`scripts/request-count-guard.ts`) runs every live query against a stub backend and counts its requests. A query may make at most one, unless `scripts/request-count-allowlist.json` names it; the allowlist matches the counts exactly and may only shrink (CI rejects a pull request that adds an entry or raises one). A page that needs several reads gets a composed backend endpoint, not a fan-out in the BFF. When you compose one, lower or remove its entry in the same change.

## Project conventions

- **Links vs. buttons.** A link that is an action (go to the full list, open the report, back to the list, a panel's or a page's action, a banner's follow-up) is `ActionLink` (`src/components/ActionLink.tsx`): an Astryx standalone `Link`, never a Button. Astryx reserves buttons for actions, so a Button changes something or starts a task. A link that is data (an address, a hash, a name or count in a table or a sentence, an entity via `EntityLink`) stays a `Link`.
