# Grade D NCR response and decision history

## Status and sources

- **Parent:** E-03 / BA-E07 AC4. This read-history slice does not complete E-03 or settle the broader Grade D business workflow.
- **Authority:** `specs/008-site-contracts/verification.md` identifies full Grade D history read as a gap; the existing Grade D response/decision contracts and immutable migrations are authoritative.
- **Current behavior:** the scoped Site inspection detail returns only `latestResponse` and `latestDecision` under `data.ncr`. The dashboard previews evidence only for the latest response. The database already retains immutable, versioned response and Consultant decision rows.
- **Current checkout:** `codex/site-grade-d-arabic`; preserve all unrelated dirty and untracked work.

## Goal

Extend the existing authorized inspection-detail projection with the complete append-only Grade D NCR response and decision histories, and render them on the inspection page in English and Arabic. Keep the current latest-response/latest-decision fields for existing form and action behavior.

## Data and acceptance identities

- **API source fixture:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, particularly `test_contractor_site_manager_can_append_an_exact_evidence_response_to_a_grade_d_ncr`. `seedClaimableSiteInspection()` builds the synthetic Active/Available Contract and completed handover. The test creates one Grade D NCR, two immutable Contractor response versions, and one immutable `further-instructions` Consultant decision linked to response v1. Its later close decision is linked to response v2 and the accepted Grade A redo.
- **History data:** read from `site_grade_d_ncr_responses` and `site_grade_d_ncr_decisions`, keyed by the exact Grade D NCR ID and ordered by business version ascending. Bind each decision to its exact response ID/version. Preserve action text, completion/submission and decision timestamps, decision reason/instructions, redo and accepted-quantity references where already recorded, and exact evidence FileVersion IDs.
- **Authorization:** reuse the existing `ReadScopedSiteInspection` gate, which admits the original awarded Contractor submitter, current claimant with grading authority, eligible Contractor Site Manager, or appointed Consultant reviewer with current scoped authority. Add no role, permission, scope, or route.
- **Local browser identity:** `preview.contractor@example.test` is the synthetic Contractor Site Manager and `preview.consultant@example.test` is the synthetic Consultant Site Engineer. Their private local password source is `SITE_PREVIEW_PASSWORD`; never write its value into repository files or tool output. The preview Contract remains locked, so the browser history walkthrough needs an already valid synthetic Active/Available Contract and must not bypass handover.

## Acceptance criteria

1. An authorized Grade D inspection detail returns `responseHistory` and `decisionHistory`, each ordered by `businessVersion` ascending and containing every immutable persisted row for the exact linked NCR.
2. Response entries contain exact `ncr-response` refs, `actionTaken`, `completedAt`, `submittedAt`, and evidence FileVersion IDs. Decision entries contain exact `ncr-decision` refs, exact linked response refs, decision, reason, instructions, `decidedAt`, and any persisted redo/accepted-quantity refs. No storage locators or unverified cross-record metadata are exposed.
3. Parent NCR, Contract, project, current Contract business version, response-to-NCR, and decision-to-response/version links are checked. Malformed or cross-NCR history fails closed for the detail projection.
4. The English and Arabic inspection page renders the full response/decision sequence with locale-aware timestamps and evidence previews bound to each individual response ID. Existing latest values still drive response/review forms and do not regress.
5. No history is returned to an actor who fails the existing inspection/NCR detail authorization; revocation or stale Contract scope remains concealed as inaccessible.
6. No command, mutation, notification policy, grade/NCR outcome, payment, quantity, SLA, schema migration, or public route is added. The OpenAPI response schema and BFF parser are updated for the expanded existing read response.

## Expected files

- `apps/api/app/Modules/Site/Repositories/Contracts/SiteGradeDNcrRepository.php`
- `apps/api/app/Modules/Site/Repositories/Eloquent/EloquentSiteGradeDNcrRepository.php`
- `apps/api/app/Modules/Site/Services/ReadScopedSiteInspection.php`
- `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`
- `contracts/openapi/phases/site.yaml`
- `apps/web/src/server/auth/dashboard-data.mjs` and `.d.mts`
- `apps/web/src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/dashboard-data.test.mjs` and a focused Site detail presentation regression
- This spec/checklist and the BA-E07 row in `specs/008-site-contracts/verification.md`

## Deferred bulk verification

- [ ] Run the Grade D response/decision history MySQL feature test and exact scope/revocation cases serially against isolated test MySQL.
- [ ] Verify ordered history, exact response-to-decision links, evidence preview owner tuple, and fail-closed malformed/cross-NCR rows.
- [ ] Validate the changed Site OpenAPI response against route inventory and contract fixtures.
- [ ] Run focused dashboard-data and EN/AR history presentation regressions, typecheck, targeted Biome, and changed-file PHP static checks.
- [ ] Walk the Contractor and Consultant detail page in English/Arabic on valid synthetic Active/Available Site data; the preview Contract is deliberately locked.
- [ ] Keep E-03/E-04 open pending the remaining acceptance, Owner review, and bulk evidence.

## Boundaries

Coding only in this batch. Do not run tests, static checks, build, browser, route or diff commands. Use synthetic records only. Keep SMTP, signatures, financial opening, real payments, and production operations disabled. Do not update Notion during this small implementation slice; consolidate evidence after the coherent batch, subject to the missing vault-contract gate.
