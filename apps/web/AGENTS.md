# Web instructions

## Task brief and ownership

Read the root `AGENTS.md`, the relevant shared contract, and the short task brief before editing. Own routes, feature composition, navigation, and shared presentation only. Do not redefine API contracts in the browser. Record exact checks at checkpoints; Seaf reviews every exact result before Done.

## Design authority

The adopted `next-shadcn-admin-dashboard` shell is the visual authority: reuse its sidebar/header/layout, existing shared components, semantic tokens, preferences, and theme mechanism. Do not add a second theme system, hard-coded feature palettes, or a redesign. Pages stay thin; reuse the established loading, empty, error, denied, responsive, keyboard, and RTL patterns. Do not modify `src/components/ui/` except by an explicitly owned and tested shared-component change.

## Current foundation limits

There is no complete JWT/account/session implementation. Never present sample data, login/register screens, or fixtures as real accounts or live project data; samples must be labelled. The Next.js server boundary and typed API client will follow accepted identity/project contracts. Do not retain a handler that displays submitted credentials. Analytics and unauthorised tracking are excluded.

## Localization

- Dashboard features must support English (`en`) and Arabic (`ar`) at minimum. Keep user-facing copy in locale dictionaries; do not add new hard-coded English-only UI strings.
- Arabic layouts must set `lang="ar"` and `dir="rtl"`, use logical spacing/alignment, and keep identifiers, email addresses, and technical values readable in their natural direction.
- Format dates and numbers with the active locale. Preserve user-authored and tender-configured content as entered unless a translated value is explicitly available.
- Include a visible language switch and verify both locales, including mobile layout and keyboard-accessible controls, when implementing dashboard surfaces.

## Checks and delivery

Keep strict TypeScript and Biome conventions. Run lint, type check, and production build for relevant changes. No frontend screen completes a workflow without authenticated live API evidence; no deployment, remote publishing, or production configuration change is allowed here.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
