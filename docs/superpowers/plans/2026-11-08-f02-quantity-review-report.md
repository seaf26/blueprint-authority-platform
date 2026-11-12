# F-02 quantity review provenance checkpoint — 2026-11-08

## Live acceptance and boundary

- Task: `F-02 — QS quantity decision, Contractor dispute, then RE certification` (live Notion task `40036430-8dec-8143-ad11-fe671941160c`), currently marked unverified. Its done criteria require a reason for a QS reduction, exact-version RE certification, and an RE clock origin.
- Story: `BA-F02 — Validate claimed quantities` (live Notion story `40036430-8dec-8146-95c8-c5701d927588`). It requires a QS review of submitted claims against accepted IRs, no silent unsupported excess or duplicate reuse, and visible non-blocking Grade B warnings.
- Versioned sources reviewed: `specs/009-payments-closeout-contracts/spec.md`, `verification.md`, and `contracts/openapi/phases/payments-closeout.yaml`.

The current contracts leave BOQ detail, Site measurement, prior certified-line comparison, discrepancy tolerance, dispute authority, and any commercial calculation unselected or absent. This checkpoint therefore implements only immutable accepted-quantity provenance round-trip.

## Implemented safe slice

Both pending review projections now return every immutable claim line's stored:

- `acceptedQuantityRef` — exact accepted Site quantity ID and business version;
- `acceptedQuantity` — the accepted quantity snapshot; and
- existing submitted quantity, unit, and open Grade B condition snapshot.

The QS and RE review surfaces now show the full accepted Site quantity ID, its business version, and the accepted quantity using localized English/Arabic labels. Identifiers, version, and quantity are wrapped in left-to-right `<bdi>` elements so they remain readable in both directions. Focused source assertions cover both review surfaces and the bilingual labels.

The source fields are read only from Payments-owned immutable claim lines. They pass through the QS and RE queue BFF parsers only when the reference and canonical quantity are valid; malformed source provenance fails closed. Current scoped grant, appointment, contract/project/version filtering, actor separation, queue exclusion, idempotency, audit, and outbox behavior are unchanged. Contractor and QS actor identities remain deliberately omitted from queues under the existing contract; immutable actor/audit history remains server-owned and untouched.

## Contract and paths changed

- `contracts/openapi/phases/payments-closeout.yaml`
- `apps/api/app/Modules/Payments/Repositories/Contracts/IpcClaimRepository.php`
- `apps/api/app/Modules/Payments/Repositories/Eloquent/EloquentIpcClaimRepository.php`
- `apps/api/app/Modules/Payments/Services/ListPendingQsIpcClaims.php`
- `apps/api/app/Modules/Payments/Services/ListPendingReIpcClaims.php`
- `apps/api/tests/Feature/Payments/CertifyIpcQuantityTest.php`
- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/src/server/auth/dashboard-data.d.mts`
- `apps/web/scripts/dashboard-data.test.mjs`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/qs-ipc-certification-queue.tsx`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/re-ipc-certification-queue.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/payment-qs-certification.test.mjs`
- `apps/web/scripts/payment-re-certification.test.mjs`

## Regression coverage added, not run

- Synthetic API queue assertions cover exact accepted-quantity ID/version and accepted quantity in pending QS and RE projections.
- Synthetic BFF queue assertions cover round-tripping that provenance while stripping unneeded identity/storage fields.
- Tests and database commands were not run, as directed. TDD red/green execution is deferred by that explicit constraint.

## Explicitly excluded

- No money, BOQ prices/rates, gross/net calculation, retention, payment recommendation, bank data, transfer, payment eligibility, or external effect.
- No new certification authority, discrepancy tolerance, review default, dispute rule, or workflow transition.
- No migration, table write, controller mutation, or change to certification/review history.

## Hygiene

- `php -l` passed for the modified Payments repository interface, Eloquent repository, QS/RE queue services, and focused API regression file.
- `node --check` passed for the modified BFF module and both focused web regression files.
- Ruby YAML parsing passed for `contracts/openapi/phases/payments-closeout.yaml`.
- `git diff --check` passed for all scoped tracked files.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-f02-quantity-review-report.md` passed (the expected untracked-file exit code was handled).

## Remaining F-02 gates

F-02 is not complete. It still needs owner-reviewed acceptance evidence for the unresolved review inputs/authority and its full QS/dispute/RE sequence, including the required allowed and denied scope, exact-version, audit, and gate checks.
