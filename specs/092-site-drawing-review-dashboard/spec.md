# SITE-DRAWING-DASHBOARD-01 — task brief and lean specification

## Task brief — 2026-10-28

- **Task:** SITE-DRAWING-DASHBOARD-01.
- **Baseline:** `02b53e242c5410e35054615f726f0c28aac9774c`, isolated worktree `/Users/seafgamel/Documents/Codex/2026-10-28/site-drawing-review-dashboard-implementation/work/site-drawing-decisions-01-dashboard`, branch `feature/site-drawing-decisions-01-dashboard`.
- **Owned files:** the scoped Site drawing-options read across Site service/repository/controller, Site OpenAPI and contract test, API feature test, the Site drawing BFF route/client boundary, the two existing Site drawing client views, their typed declaration, this spec, the implementation plan, and focused behavior tests. No Identity permission vocabulary, Penalties, Payments, shared-UI primitive, theme, deployment, merge, or evidence-pin change.
- **Required contracts:** root and `apps/web` `AGENTS.md`; `specs/091-site-drawing-review-history/spec.md`; `specs/072-site-contractor-drawing-dashboard/spec.md`; `contracts/openapi/phases/site.yaml`; existing BFF CSRF/session conventions.
- **Required checks:** red/green focused API and web behavior tests, Site contract validation, PHP format/static checks, web lint/typecheck/build under Node 22, and `git diff --check`.
- **Next dependency:** authenticated API runtime evidence remains required for a browser end-to-end flow; no full browser flow is claimed by this slice.

## Intent

Extend the existing Site drawing screens so an authorized Consultant can choose any API-supported decision — `approved-for-field`, `rejected`, or `revise-and-resubmit` — with a mandatory reason. Let a Contractor include the exact immutable parent review reference when submitting a revision. Keep all HTTP calls at the existing same-origin Next.js BFF and typed server client boundary.

## Goals

- Preserve the current approval path while forwarding the selected decision unchanged to `/api/v1/site/contractor-drawings/{drawingId}/commands:review`.
- Require a reason and retain a decision-specific retry command ID per drawing in the review UI.
- Return Contractor-company-owned rejected/revise review choices only through the existing current drawing-options read, under the already-required `site.drawing.submit` scope and matching discipline.
- Allow a Contractor to select a returned exact parent review reference, serializing only the API contract's `parentReviewRef` object.
- Show success, conflict, access-denied, and unavailable states without claiming a decision or submission was confirmed when the BFF fails.
- Prove endpoint/payload wiring and visible-state copy through focused behavior tests.

## Non-goals

- No browser-based end-to-end assertion, no provider or file-storage behavior, no API/contract expansion, and no penalty/payment behavior.
- No client-side authorization inference: the API remains the sole parent-series and current-authority validator.
- No unscoped drawing history, manual opaque-ID entry, new grant vocabulary, or API endpoint. The existing options read is extended with a scoped resubmission-options field.

## Approach

Reuse the existing `approve` BFF route name and component layout. Add the declared decision field to the exact JSON allowlist, then carry it through `dashboard-data` and `bff.ts` to the existing review endpoint. Extend the existing options service and its response with negative reviews belonging to the exact awarded Contractor company and Contract; filter every returned row through the existing `site.drawing.submit` scope for its discipline. The submission card selects that opaque ref rather than accepting a manually entered identifier. This avoids a redesign and prevents browser-only contract redefinition.

## Acceptance

1. Selecting a decision sends `decision`, the exact current business version, and a trimmed reason through the BFF to the existing review endpoint.
2. The BFF rejects unknown decision values, missing/invalid parent refs, excess keys, absent CSRF, or missing session before invoking a server client.
3. A Contractor can select only a server-scoped rejected/revise review for its matching discipline; a revision request sends that exact `{ recordType: "site-contractor-drawing-review", recordId, businessVersion }` parent ref.
4. The visible UI distinguishes committed decision/submission from access loss, stale conflict, or unconfirmed failures; retries retain their command identity.
5. Focused tests cover all three review decisions, server-scoped parent options, parent-ref submission, BFF denials, and user-visible outcomes.

## Implementation checkpoint — 2026-10-28

- **Implemented:** The existing Contractor drawing-options read now returns only unconsumed `rejected`/`revise-and-resubmit` parents from the current awarded Contractor company, Contract version, and allowed discipline. The same existing `site.drawing.submit` policy filters each result. The dashboard selects that opaque ref rather than accepting an ID from the browser.
- **Decision flow:** The existing review BFF carries the declared decision enum unchanged to the Site review endpoint. The review card requires a reason, keeps an idempotency key only for the same drawing/decision retry, and clears it when the decision changes. Success, stale, access-loss, and unconfirmed states use distinct status text.
- **RED evidence:** `apps/web`: `/opt/homebrew/opt/node@22/bin/node --test scripts/site-contractor-drawing.test.mjs` initially failed for the missing decision validation, parent-ref BFF body, and visible controls. `contracts`: `/opt/homebrew/opt/node@22/bin/node --test --test-name-pattern='Contractor drawing OpenAPI' scripts/validate-site.test.mjs` initially failed because `resubmissionOptions` was absent. The first API test attempt was not qualifying because the fresh worktree lacked a Passport key; temporary ignored local keys were generated rather than copied.
- **Green evidence:** a dedicated MySQL 8.0.33 schema `blueprint_site_dash_092_100001` ran `php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='contractor_submits_and_an_appointed_consultant_approves|consultant_rejection_records|contractor_revision_requires' --no-coverage`: 3 tests / 65 assertions passed; the schema was dropped. `composer run format:check` and `composer run analyse` passed. Web focused behavior tests passed 5/5; Node 22 typecheck and production build passed. The full Site contract test command passed 33/33, the Site validator passed, and OpenAPI lint passed for nine documents (one pre-existing public-health 4XX warning).
- **Independent verification:** a fresh read-only verifier initially found and the implementation corrected: optional-payload allowlist ordering, a too-permissive parent business version, non-approval response mapping, and the decision-select label target. Its final Node 22 recheck passed focused web tests 5/5, typecheck, production build, and `git diff --check`; no browser or files were used by that verifier.
- **Remaining gap:** no shared-browser or authenticated browser end-to-end flow was run or claimed. No merge, deploy, provider, Penalties, Payments, or accepted-evidence-pin change occurred.

## Delivery checkpoint — 2026-10-28

- **Code commit:** `d6032a13742a53e27c1aa924a8aed393fadfdd0d` (`feat(site): wire drawing reviews and exact resubmissions`).
- **Branch:** `feature/site-drawing-decisions-01-dashboard`, pushed to `https://github.com/seaf26/blueprint-authority-platform`.
- **Remote confirmation:** `git ls-remote` returned the same commit hash for the feature branch.
- **GitHub Actions:** run [40604326712](https://github.com/seaf26/blueprint-authority-platform/actions/runs/40604326712) was in progress at the time this record was written. Local focused checks passed; hosted CI is still required before considering the delivery gate clear.
- **Checkout safety:** the original checkout remains at `8402cc02ab062f918c1b70b954886dc7f7934ea8` on `feature/pl-01-scoped-project-access`, clean and untouched.
