# Tasks

## M-05 attachment-completeness source checkpoint — 2026-11-12

- [x] Require current exact Contract/project/handover-version evidence before sign-off readiness and guard the Site-activation write path.
- [x] Preserve draft creation and post-create exact-version uploads; expose server-derived readiness with EN/AR copy.
- [x] Add API regression sources for missing, valid, wrong-scope/version evidence and append-only history.
- [ ] Run coordinated Contracts/Web bulk checks and independent review; keep M-05 open until acceptance evidence is complete.

## BA-M11 AC01 implementation checkpoint — 2026-10-26

- Brief: Add an active-contract Resident-Engineer handover creation flow without changing signing, activation, payment, or legal-signature behavior.
- Owned files: IdentityAccess signer-directory interface, Contracts read endpoint/OpenAPI, session-bound dashboard BFF/form, focused tests, and this task evidence.
- Required contracts: `contracts/openapi/phases/contracts-phase.yaml`, `contracts/openapi/v1.yaml`; IdentityAccess owns grant/account reads and Contracts does not query IdentityAccess tables.
- Current revision: `feature/dashboard-login-action-gates` at the existing local workcopy, with unrelated user/team modifications preserved.
- Required checks: focused and full API/web tests, Pint, PHPStan, web Biome/typecheck/build, OpenAPI validation, and `git diff --check`.
- Next dependency: accepted-LOA activation and an approved Egyptian electronic-signature method remain outside this dashboard scope.
- Verification checkpoint — 2026-10-26: clean MySQL test-database `migrate:fresh --env=testing --force` completed migrations in timestamp order; sequential `php artisan test` passed 272/272 tests with 1,810 assertions, and focused `ContractSiteHandoverTest` passed 6/6 with 112 assertions. Pint and PHPStan passed; web foundation tests passed 73/73; web typecheck and production build passed; targeted Biome passed on 12 handover files; `git diff --check` passed. OpenAPI lint passed with four pre-existing Tender warnings and one pre-existing Contracts example warning. The broader contracts suite ran 365 tests with 362 passing and three unrelated failures: one Contracts-phase example missing `record_version`, plus two PL-01 stale evidence-pin failures. Broader Biome still reports unrelated dirty-workcopy formatting/import diagnostics in shared files. No handover-slice defect was reproduced.

- [x] Add a current, exact-contract Resident-Engineer-scoped lookup of eligible Owner PM and Contractor Site Manager signers through an IdentityAccess-owned interface.
- [x] Add authorized API/OpenAPI coverage with safe output and wrong-scope/expired/revoked/inactive denial tests.
- [x] Connect an accessible handover creation form to the existing idempotent Contracts command through the server-side BFF.
- [x] Preserve exact contract record/business versions, same-origin/CSRF/session checks, and private evidence attachment flow.
- [x] Run required focused and full API/web/contract checks and record exact evidence. API/web gates pass; the broader contract suite and repository-wide Biome still report unrelated existing failures recorded above.
- [ ] Keep contract activation and BA-M11 completion open; owner review is deferred to the requested end review.
