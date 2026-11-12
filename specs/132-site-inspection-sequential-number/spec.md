# Server-issued Site inspection number

## Status and authority

- **Parent:** E-01 / BA-E01 AC1. This slice supplies the missing sequential IR number and visible server-issued record identity; it does not complete E-01 or Site acceptance.
- **Acceptance source:** `specs/008-site-contracts/verification.md`, BA-E01 AC1 says the current submission checks its sources but has no sequential IR number or server-issued submission record. The approved Site command and read contracts remain authoritative for scope, authorization, and immutable submission facts.
- **Current behavior:** `SubmitSiteInspection` locks the exact Site Contract row, checks current Contract/handover/work-item/drawing/evidence authority, creates an opaque UUID inspection request, and stores a command receipt containing the record ref and server timestamp. No human-readable sequence is persisted or returned.
- **Checkout:** `codex/site-grade-d-arabic`; the worktree is broadly dirty. Preserve unrelated changes and `tmp/`.

## Goal

Assign every newly submitted IR the next immutable integer number within its exact Contract. Return the same number on exact command replay and expose it in the authorized submission history/detail and open Consultant queue. Continue to use the opaque UUID `SiteRef` as the resource identity; the number is a display/business identifier, not an authorization token.

## Sequence rules

1. Numbering is scoped by exact `contract_id`, across business versions of that Contract. The first newly created IR is 1; each later IR created through Contractor submission or a Grade C correction command receives the next integer.
2. Grade C correction IRs and Grade D redo IRs consume the next number like any other newly created IR. Contractor resubmission of an existing Grade C correction retains its existing number.
3. A number is allocated only after source and authority validation, within the existing transaction and while the exact Contract row is locked. Rejected commands and rolled-back writes consume no number.
4. Exact idempotent replay returns the number stored in the original command result. A changed retry remains a conflict and cannot allocate another number.
5. Existing historical/test rows may have no number; do not fabricate numbers for them. New IR writes must always have a number.
6. Keep the canonical value numeric in API data. UI may render a localized label; do not add a prefix/formatting contract without an approved project convention.

## Synthetic data and acceptance identities

- **API lifecycle fixture:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`; `seedClaimableSiteInspection()` builds a synthetic Contract and Site prerequisites. Submission cases already create normal, correction, and NCR-linked follow-up IRs under that Contract.
- **Local preview seeder:** `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php`. The preview Contract is intentionally Locked; never bypass handover to enable browser acceptance.
- **Authenticated preview roles:** `preview.contractor@example.test` (Contractor Site Engineer/Manager) submits; `preview.consultant@example.test` (appointed Consultant Site Engineer) sees the open queue. Password source is the local `SITE_PREVIEW_PASSWORD` environment variable; do not read into tool output or save its value in files.
- **Source of record:** the existing locked Contract row in `SubmitSiteInspection`, `site_inspection_requests`, and `site_inspection_commands`; no external or real data.

## Acceptance criteria

1. A successful new submission receives the next integer for its exact Contract and persists it with the IR in the same transaction as the existing command receipt, audit, event and outbox.
2. Concurrent successful submissions for the same Contract receive distinct contiguous sequence values; submissions for different Contracts have independent sequences.
3. Rejected/source-changed/denied submissions do not consume a number. Transaction rollback does not leave a sequence gap.
4. Exact replay returns the original number and does not create a second IR; changed payload/key behavior remains unchanged.
5. Authorized Contractor history/detail and Consultant open-queue reads return the persisted number. Unscoped or unauthorized reads remain concealed, and the number alone grants no access.
6. Existing rows without a number remain readable as legacy records without invented values. New command writes fail closed if a number cannot be assigned.
7. Contract/OpenAPI and Web BFF parsing validate the numeric value wherever it is present. English and Arabic UI display a locale-formatted number without hard-coded English-only surrounding copy.
8. No numbering endpoint, mutation, permission, notification, SLA, grade/NCR, payment, signature, or handover rule changes.

## Expected files

- New Site migration for nullable legacy-compatible immutable `inspection_number`, unique per `contract_id`, and database immutability protection.
- `apps/api/app/Modules/Site/Services/SubmitSiteInspection.php`, `RecordGradeCCorrection.php`, and the Site inspection repository contract/Eloquent adapter.
- Site inspection detail/history and queue projections, preserving compatibility for legacy rows.
- `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` source regressions for sequence, exact replay, correction/redo numbering, scope isolation, rejection and rollback.
- `contracts/openapi/phases/site.yaml`.
- `apps/web/src/server/auth/dashboard-data.mjs` and `.d.mts`; affected Site list/detail/dashboard components and `apps/web/src/lib/i18n/dashboard-locale.ts`.
- `apps/web/src/app/(main)/dashboard/site/site-inspection-request-form.tsx`, `site-inspection-history.tsx`, `site-inspection-queue.tsx`, the inspection detail page, and `apps/web/scripts/site-inspection-number.test.mjs`.
- API regression sources in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`; update BA-E01 in `specs/008-site-contracts/verification.md` without closing the story.

## Deferred bulk verification

- [ ] Serial real-MySQL API coverage for first/next number, same-Contract concurrency, different-Contract isolation, replay, changed retry, denied/source-changed command, rollback and correction/redo submissions.
- [ ] Confirm legacy null-number rows remain visible and every new committed row has a positive number.
- [ ] Validate Site route/OpenAPI coverage and all changed contract schemas.
- [ ] Run focused dashboard parser/presentation regressions, typecheck, targeted formatter/lint and changed-file PHP static checks.
- [ ] Walk authorized Contractor and Consultant views in English and Arabic with valid synthetic Active/Available Site data; current preview Contract remains Locked.
- [ ] Keep E-01/W-05 open pending remaining criteria, aggregate checks and owner acceptance.

## Boundaries

Code and regression sources only in this batch. Do not run tests, lint, static checks, build, browser, route coverage, or diff checks until the implementation batch is complete. Do not update Notion during the coding batch; retain tracker status and consolidate local evidence after bulk verification, subject to the existing vault-contract access gate.
