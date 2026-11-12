# Payments IPC dashboard localization

## Task identity

- **ID:** PAY-IPC-DASHBOARD-I18N-01; contributes to Web acceptance and PAY-IPC-03B/03C/04 but does not close those tasks or the Payments module.
- **Status:** In progress; implementation is not verified or owner accepted.
- **Purpose:** Make the existing Contractor claim, QS quantity-review, and RE payment-clock-origin panels usable in English and Arabic.
- **Boundary:** Presentation only. Preserve API calls, authorization-derived queue contents, CSRF/origin/session protections, decimal semantics, idempotency, version forwarding, response handling, and existing payment boundaries.
- **Checkout:** `codex/site-grade-d-arabic`; the worktree contains extensive pre-existing edits. Preserve all unrelated paths and `tmp/`.
- **Verification policy:** Update or add regression source but do not run tests, lint, typecheck, build, browser walkthrough, diff checks, or validators in this coding phase. Run the relevant checks together in the later bulk pass.

## Current implementation and gap

At task start, `payments/page.tsx` resolved the `ba_locale` cookie and localized its header and Contract context, but passed no locale to the three client panels. The panels hard-coded their UI copy and the page metadata was fixed in English. The coding batch now passes the locale to Contractor/QS/RE panels, supplies EN/AR dictionaries and page metadata, and uses locale-aware QS/RE dates. Contractor submission now explicitly sends same-origin credentials, the CSRF token and its stable command ID as the idempotency header; the server BFF remains responsible for forwarding that command ID to the API. This implementation has not been run or independently reviewed.

## Exact acceptance criteria

1. Every interface-owned visible string in the page and three panels is supplied by `dashboardMessages` in English and Arabic: metadata, headings/descriptions, Contract and claim labels, work-item/unit/grade labels, Grade B condition helper text, form fields/placeholders, validation, loading/empty/denied/unavailable, conflict, retry, success, and busy labels.
2. The page and each panel establish the active locale and direction (`lang="en|ar"`, `dir="ltr|rtl"`) at their respective render boundaries. Metadata uses the locale cookie through `generateMetadata`.
3. QS submission and RE certification timestamps use explicit `en-GB`/`ar-EG` formatting. Quantity decimal strings, units, IDs, versions, and record references remain unchanged and bidi-safe; source-authored Grade B descriptions remain unchanged and use automatic direction.
4. Locale is passed from the page to all three panels. The Contractor, QS, and RE requests retain the exact route, HTTP method, request fields, credentials mode, CSRF and idempotency headers, version values, retry identity, and refresh/error semantics. No state or response enum is translated before sending it to the API.
5. Preserve the visible boundaries: no amount, rate, due date, paid state, Owner payment approval, bank evidence, provider action, or actual money movement is introduced. QS quantities remain quantity-only; RE certification only states the stored clock origin and explicitly says no due date is calculated.
6. Focused regression sources cover both locale dictionaries, language/direction, explicit timestamp locale, unchanged request/security shapes, and critical non-payment wording. Add/update them without executing in this coding phase.
7. No API, database, authorization, seeder, credential, or workflow change is made. Do not mark PAY-IPC-03B/03C/04 or W tasks Done from this localization slice.

## Dependencies, synthetic data, and local accounts

- **Approved behavior:** `specs/084-payment-claim-runtime/spec.md`, `specs/085-payment-claim-item-boundary/spec.md`, `specs/086-payment-qs-quantity-certification/spec.md`, `specs/088-payment-qs-certification-dashboard/spec.md`, and `specs/093-payment-re-certification-clock/spec.md`; Payments OpenAPI `contracts/openapi/phases/payments-closeout.yaml`.
- **Synthetic API data:** `apps/api/tests/Feature/Payments/SubmitIpcClaimTest.php`, `CertifyIpcQuantityTest.php`, and `SiteGradeAcceptedQuantityIpcJourneyTest.php` construct synthetic Contract, handover, Site accepted quantities, Grade B conditions, Contractor claim, QS decision, and RE clock-origin records. These tests do not populate a persistent browser database.
- **Browser credentials:** `apps/web/src/server/auth/preview-login.mjs` currently defines generic Owner, Consultant, Contractor, and Design preview identities; it does not define separate synthetic Contractor payment-submitter, QS, or RE preview identities/grants. The private local password source is ignored `apps/web/.env.local` (`LOCAL_PREVIEW_LOGIN_ENABLED`, `LOCAL_PREVIEW_LOGIN_PASSWORD`); never read or copy any password. Do not add identities or grants in this UI-only task. The authenticated role walkthrough is deferred until a separately scoped local payment preview fixture and role identities exist.

## Owned files

- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/page.tsx`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/contractor-ipc-claims.tsx`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/qs-ipc-certification-queue.tsx`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/re-ipc-certification-queue.tsx`
- `apps/web/scripts/payment-qs-certification.test.mjs`, `payment-re-certification.test.mjs`, and a focused Contractor dashboard localization regression.
- This spec/checklist and `specs/009-payments-closeout-contracts/verification.md` checkpoint.

## Deferred bulk verification

- [ ] Run the focused localization regression and existing Contractor/QS/RE dashboard regressions together.
- [ ] Run relevant Web foundation, lint, typecheck, and production build checks.
- [ ] Walk the Contract Payments page in English and Arabic with valid synthetic Contractor, QS, and RE scope; cover empty/loading/denied/unavailable and submission/certification results.
- [ ] Confirm exact API payloads, idempotency/CSRF behavior, Grade B condition visibility, localized timestamps, RTL identifiers, and the absence of monetary/payment effects.
- [ ] Keep payment workflow/gate and W tasks open pending full acceptance and Owner review.

## Coding refinement — closeout gate accuracy

The page already exposes Contractor quantity claims, QS certification, RE certification/history, and dispute views. The EN/AR closeout card now says those later-stage actions remain unavailable, and explicitly distinguishes them from the quantity-claim/review features available in this workspace. The remaining variation, advance/retention, completion/defect-liability, and final-account actions stay gated on Contract source, authority, and review-lifecycle definitions. Regression source was updated; verification remains deferred.
