# Disable deferred Tender recommendation runtime

## Goal and authority

Bring the implementation into line with the later PL-14 scope amendment in `specs/111-tender-review-award/spec.md` and `docs/superpowers/plans/2026-10-29-tender-review-award.md`: Tender recommendation, award, LOA, and Tender-to-Contracts handoff remain deferred and non-operational until a separately approved financial-opening and price-review design exists.

The older implementation checkpoint, technical-recommendation schema, and UI do not supersede that later scope amendment. Preserve technical-only assessments and the approved clarification and addendum workflows.

## Current implementation and gap

- Laravel currently exposes GET/POST `/api/v1/tenders/{tenderId}/technical-recommendations` and POST `/api/v1/tenders/{tenderId}/technical-recommendations/{recommendationId}/decision` through `TenderTechnicalRecommendationWorkflow` and three controllers.
- The route inventory and public OpenAPI advertise those operations and typed recommendation/decision payloads.
- Next.js BFF readers/writers, API routes, an evaluation link, and a recommendation workspace make the workflow operable from the dashboard.
- The technical workspace offers a link to the recommendation page after individual technical assessments.
- Existing recommendation tables/migrations and historical test records may exist. They are not to be destructively rolled back or deleted as part of this code-only scope correction.

## Scope

1. Remove the Tender recommendation read/create/decision HTTP endpoints and their Next.js BFF command handlers so no public or same-origin command can read or mutate Tender recommendations.
2. Remove the active dashboard recommendation controls and technical-review link. A directly opened legacy dashboard URL may show only a localized, non-interactive “not available in this phase” explanation and must not call an API or reveal persisted recommendation data.
3. Remove recommendation operations from public OpenAPI and the API route inventory. Keep the offline legacy Tender lifecycle fixture isolated from runtime routes; it contains no bid rates or monetary values. A fixture-model rewrite that would disturb broader legacy acceptance scenarios is not part of this runtime-removal slice.
4. Preserve existing migrations and stored rows; do not delete data or rewrite migration history. No route should expose those rows. Do not add any price, scoring, ranking, award, LOA, activation, signature, payment, email, or Tender-to-Contracts behavior.
5. Update existing source regressions and this task’s deferred verification checklist, but do not execute them until the bulk verification phase.

## Synthetic data and acceptance identities

- Runtime source and current tests: Tender technical recommendation feature tests, `apps/api/app/Modules/Tender/Services/TenderTechnicalRecommendationWorkflow.php`, the three recommendation controllers, and the Tender route/OpenAPI/fixture sources identified during implementation.
- No new records, users, credentials, seeders, grants, or persistent database changes are needed. If browser review is later included in the bulk phase, use the existing local **Sign in as Owner** preview action; the disabled page must not require a recommendation-specific grant or reveal recommendation state. Never copy local passwords into specs or tool output.
- API regression actors use existing feature-test factories and `Passport::actingAs`; no reusable email/password is applicable.

## Acceptance criteria

1. Laravel has no registered Tender recommendation read, create, or decision route; same-origin BFF endpoints for those commands/reads are absent.
2. No Tender dashboard page submits or retrieves a recommendation, and the technical-review workspace does not offer a recommendation command link. A legacy direct UI URL renders only localized explanatory content with no recommendation data/actions.
3. Public API OpenAPI and route inventory no longer advertise recommendation routes. Remaining public technical evaluation schemas contain no price, financial score, ranking, award, LOA, or handoff fields; offline fixtures are not reachable as runtime commands.
4. Existing technical assessment, sealed-envelope confidentiality, clarification, addenda, and bid/team reads remain in their existing workflows and contracts.
5. Existing recommendation tables, migration history, and rows are retained but unreachable through the removed API/BFF/dashboard actions. No destructive database migration is introduced.
6. No SMTP, signing, price opening, financial review, payment, production action, or task-status change occurs.
7. Source regression cases are updated/added and are run only in the bulk verification phase.

## Dependencies and decisions

- Governing approved decision: PL-14 amendment recorded in `specs/111-tender-review-award/spec.md` and the 2026-10-29 plan's 2026-10-30 scope update.
- This corrects a mismatch between current runtime and approved scope; it does not resolve the future secure financial-opening design.
- Preserve the existing database shape to avoid destructive history/data changes. A future reactivation requires a new reviewed scope and contract decision.

## Files to change

- API routes/controllers/service/repository and recommendation-specific route tests under `apps/api`.
- Tender OpenAPI `contracts/openapi/v1.yaml`, `contracts/openapi/phases/tender.yaml`, API route inventory fixture, and Tender fixture only where they encode an operational recommendation shape.
- Next.js recommendation page/workspace, technical-review link/copy, same-origin recommendation API routes, BFF and data adapter.
- Focused API/Web/contract source regression files and this spec/checklist. Keep unrelated worktree edits untouched.

## Deferred verification checklist

- [ ] Focused API regression proves recommendation read/create/decision routes are absent and no state/audit/outbox row changes through public APIs.
- [ ] Web source regression proves no recommendation request/link/control remains and the legacy direct page exposes only localized disabled copy.
- [ ] Route inventory and OpenAPI validators pass; inspect the resulting phase and aggregate contracts for accidental financial or award exposure.
- [ ] Run relevant Tender API/Web checks, PHP style/static checks, web lint/typecheck/build, and `git diff --check` in the bulk phase.
- [ ] Owner reviews the exact result. Tender parent work remains open; no task is Done based on this scope correction alone.

## Task ledger

- [x] Reconcile the active recommendation runtime against the later PL-14 scope amendment.
- [x] Record scope, current routes/UI, synthetic identity source, data-preservation rule, acceptance and deferred checks before editing.
- [x] Disable public and same-origin recommendation reads/writes and remove active recommendation UI.
- [x] Remove public OpenAPI/route-inventory entries while preserving migrations and offline fixture data.
- [ ] Bulk verification and Owner review (deferred; no tests/checks run during coding).

## Implementation checkpoint — coding phase

- Removed the Laravel read/create/decision routes and controllers/workflow service, the same-origin command routes/BFF adapters, and the interactive recommendation workspace. The legacy direct page now renders localized, non-interactive deferred-scope copy; the technical review screen no longer links to it.
- Removed the public OpenAPI operations and route inventory entries. Added API, Web source, and contract-source regression cases; none have been executed.
- The additive recommendation table migrations and offline lifecycle fixture remain unchanged. No database records or local credentials were created or deleted.
- **Still unverified:** active route inventory at runtime, API assertions, contract bundle validation, Web lint/typecheck/build, and browser rendering. No task status changed.
