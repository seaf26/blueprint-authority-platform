# T-05 — Tender opening readiness boundary

**Task:** Make the existing Tender opening page accurately identify itself as a committee-readiness and attendance workspace, not an official financial-envelope opening or minutes workflow.

**Authority:** [Tender opening attendance foundation](../068-tender-opening-attendance/brief.md), [Tender opening workspace localization](../135-tender-opening-workspace-localization/spec.md), [Tender Review and Award](../111-tender-review-award/spec.md), Tender OpenAPI opening workspace/configuration/attendance operations, and BA-T11/BA-T12 coverage in [Tender contract verification](../006-tender-contracts/verification.md).

## Current behavior and demonstrated gap

The current API supports only append-only per-Tender committee configuration, authenticated self check-in after the scheduled time, and a read-only readiness projection. It validates current Tender scope/role authority on each action and always returns `can_open: false` with the `financial-envelope-protection-unvalidated` blocker. The dashboard exposes committee configuration, attendee check-in, and the blocker; it has no route or control for decryption, financial-file viewing, official opening, minutes issuance, attendee signature, recommendation, award, or LOA.

The attendance regression source now also gives a non-appointed account the active Tender-scoped committee-member attendance grant and verifies that missing membership in the current configuration still denies check-in without an attendance, audit, or outbox write. This source remains deferred to the coordinated verification pass.

Despite that boundary, the page and metadata title call the page “Tender opening.” This can imply an official opening is available before a user reads the detail card, conflicting with the protected state and the explicit T-05 no-go. Renaming this presentation surface to “Tender opening readiness” accurately identifies the available workflow without changing any operation or authority.

## Acceptance for this implementation checkpoint

1. English and Arabic visible/metadata titles identify the page as Tender opening readiness, preserving the existing localized description that bid files and amounts remain hidden.
2. The page remains a localized, authenticated configuration/readiness/check-in view. The opening protection blocker and explicit notice that official opening/minutes remain unavailable are retained. Missing or malformed CSRF cookie encoding in configuration and check-in actions resolves to the existing localized recovery message rather than throwing.
3. No financial envelope, bid amount, decrypted content, official-open command, minutes document, signature, recommendation, ranking, award, LOA, email, authority, attendance, API, database, contract, or seed behavior is introduced or changed.
4. Existing source regression continues to assert explicit locale/RTL formatting, secure configuration/check-in requests, and the absence of financial material; it additionally protects the readiness-only title in both locales.
5. The existing synthetic committee sign-in shortcut opens the Tender opening-readiness queue, so the committee preview lands in its scoped workflow instead of the technical-review queue.
6. Committee and schedule edits are protected by the shared unsaved-navigation guard. A confirmed save clears the draft marker; controls lock while saving, and failed/conflicted requests retain the entered values.
7. An appointed attendee who has not checked in sees a localized status explaining that check-in becomes available at the scheduled time; the status uses the existing readiness time fact and grants no additional action.
8. The route loading state uses the account locale as an immediate fallback because Next.js loading components do not receive route parameters; after the scoped Tender resolves, the page applies its project locale. Both states use correct text direction, the loading state marks content busy for assistive technology, and it does not suggest that bid files or amounts are being opened.

## Dependencies, synthetic data, and preview roles

- Runtime dependencies: `ReadTenderOpeningWorkspace`, `ConfigureTenderOpening`, `CheckInTenderOpening`, `TenderOpeningRepository`, existing Tender opening API routes, and the server-session BFF.
- Existing transient synthetic test data: `apps/api/tests/Feature/Tender/TenderOpeningConfigurationTest.php` creates a published Tender, synthetic Owner Procurement Manager, Chair/member roles, scope grants, a scheduled opening, and check-ins. It is test-only and carries no reusable real data.
- Offline fixture: `contracts/fixtures/tender.fixture.json` contains contract-model opening/minutes facts only. Its supplied financial/minutes facts do not authorize runtime financial disclosure, opening, or signature actions.
- Preview roles: the guarded local sign-in map includes a synthetic Tender committee role. `apps/api/database/seeders/LocalTenderModulePreviewSeeder.php` already provisions its synthetic account, scoped grants, committee memberships, and readiness configuration. This route change reuses that fixture and adds no identity, permission, or database records.

Owned files:

- `specs/171-t05-opening-readiness-boundary/spec.md`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/opening/page.tsx`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/opening/loading.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/tender-opening-localization.test.mjs`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/opening/tender-opening-configuration.tsx`

## Unresolved decisions and boundaries

- Financial-envelope at-rest protection/key management, official opening authority and decryption custody, signature method/legal effect, official minutes shape/corrections, attendance-to-signature linkage, and any recommendation/award/LOA chain require separately approved security and legal contracts.
- Do not infer a quorum, opening result, financial amount, rank, signer, delivery, or contract/site effect from existing attendance records.

## Deferred bulk verification

Per the active batch instruction, do **not** run tests, lint, typecheck, build, browser walkthroughs, seed commands, API checks, OpenAPI validation, contract validation, or diff checks now. The later bulk pass must run:

1. Tender opening source, API lifecycle, authorization, and MySQL append-only/idempotency checks for configuration and self check-in.
2. Route/OpenAPI checks that official-opening, financial-envelope, minutes, signature, recommendation, award, LOA, and handoff commands remain absent.
3. Web lint, typecheck, build, and the opening-localization source regression.
4. Authenticated English/Arabic browser checks using a separately prepared synthetic committee fixture: configured, empty, denied, early check-in, checked-in, conflict, and unavailable states; verify all financial contents remain sealed and no minutes/signature control appears.

T-05 remains open pending the missing financial-protection/signature decisions, deferred bulk verification, and Owner review.
