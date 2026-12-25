# AGENTS.md

Project-specific guidance for AI coding agents.

<!-- ASTRYX:START -->

Astryx v0.6.8 · 168 components
CLI: run every command as `bunx astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:

1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx template <Block>` for parts it lacks; `astryx component <Name>` to read props before using one.
   Changing an existing page? Keep it: skip step 2 and add blocks/components inside its sections.

RULES:

- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then Tailwind utilities backed by tokens. No raw hex/px.
- Palettes and custom colors go through the theme, never :root overrides. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any style={{…}}, raw <div>/<span>, imported .css/@apply, or hardcoded/arbitrary value (bg-[#fff], p-[13px]) with the component or a token-backed utility.

`astryx help` lists every command. Key ones beyond the workflow:
search "<query>" find any component / hook / doc / template
discover <words> integrations you could add
docs <topic> getting-started, principles, tokens, theme … (`astryx docs` lists all)
docs cli commands, API reference, integration authoring
upgrade --from <old version> --apply run after a dependency bump
<!-- ASTRYX:END -->

## Backend computes, the dashboard displays (HARD RULE)

Xore, 2026-12-11, no exceptions (dash#578). Every change is checked against it.

- **The backend computes everything.** The Rust `backend-service` in Xore-Inc/apiary-backend (and Elasticsearch behind it) does filtering, sorting, aggregation, joins, fan-out, decoding, derived fields, counts, search, pagination and value formatting: dates, durations, sizes and labels, in the user's timezone and locale from settings, with the raw values sent alongside for full-record views. Share-token signing and upload, base64 and image validation run there too; the signing keys live in the backend, not here.
- **The BFF only loads.** A server function calls ONE backend endpoint and returns its answer unchanged: no second call, no merge, no reshaping, no formatting. A request body copied field for field is not computation; a loop of writes or a read-then-write is.
- **The client only renders.** Every page renders its shell at once with an Astryx skeleton for each region that is still loading; data arrives per region through server functions + TanStack Query/Suspense. The page answers every input while it loads and hydrates: no dropped click, no long task over 100 ms.
- **Existing computation in the dashboard is a defect** to move into a backend endpoint (one with the dashboard's signed service identity and the actor assertion under `IDENTITY_MODE=strict`, APIARY `docs/BACKEND-TRUST-BOUNDARY.md`). The phase-1 audit on dash#578 lists them.
- **CI guard.** `src/test/computation-guard.test.ts` (`scripts/computation-guard.ts`) counts sort/filter/reduce/flatMap/groupBy calls in `src/data`, `src/server`, `src/routes` and `src/lib`. A file may not exceed its entry in `scripts/computation-allowlist.json`; the allowlist matches the code exactly and may only shrink (CI rejects a pull request that adds an entry or raises one). When you remove computation, lower the entry in the same change. Never raise it: add the backend endpoint instead.
- **One backend request per server function.** `src/test/request-count.test.ts` (`scripts/request-count-guard.ts`) runs every live query against a stub backend and counts its requests. A query may make at most one, unless `scripts/request-count-allowlist.json` names it; the allowlist matches the counts exactly and may only shrink (CI rejects a pull request that adds an entry or raises one). A page that needs several reads gets a composed backend endpoint, not a fan-out in the BFF. When you compose one, lower or remove its entry in the same change.

## Astryx lays out the app

- **No raw layout, no inline styles** (DESIGN.md, dash#690). An Astryx component or prop first; a token-backed Tailwind utility (`bg-muted`, `rounded-lg`, `max-h-80`, through Astryx's `tailwind-theme.css`) where no prop covers it; never `<div style={{…}}>` or `p-[13px]`.
- **CI guard.** `src/test/layout-guard.test.ts` (`scripts/layout-guard.ts`) counts raw wrappers, native controls, `style=` and arbitrary utilities in `src/components` and `src/routes`. A file may not exceed its entry in `scripts/layout-allowlist.json`, which matches the code exactly and may only shrink. The boxes other libraries draw into, measured nodes and document pages are named in `INTEGRATIONS` with their reason.

## Project conventions

- **Links vs. buttons.** A link that is an action (go to the full list, open the report, back to the list, a panel's or a page's action, a banner's follow-up) is `ActionLink` (`src/components/ActionLink.tsx`): an Astryx standalone `Link`, never a Button. Astryx reserves buttons for actions, so a Button changes something or starts a task. A link that is data (an address, a hash, a name or count in a table or a sentence, an entity via `EntityLink`) stays a `Link`.
