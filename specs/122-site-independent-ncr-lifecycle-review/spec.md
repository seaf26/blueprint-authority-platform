# E-04 independent NCR, Contractor response, and Consultant closure

- **Task:** E-04 / BA-E09 and BA-E10 acceptance recheck for the independent manual Site NCR lifecycle.
- **Disposition:** Existing API, dashboard, contract, and regression-test source cover the supplied workflow behavior. Source review found one regression-coverage gap: manual and Grade D response/Consultant decision immutability is enforced by database triggers but not asserted by the lifecycle tests. This slice adds deferred update/delete assertions only; it makes no runtime change.
- **Done criterion:** “Deadline/severity/evidence are tracked; response and reasoned closure are separate; NCR closure alone never makes work payable.”
- **Starting revision:** `codex/site-grade-d-arabic` in the existing dirty checkout. The worktree already contains unrelated API, web, contract, seed, workflow, test, and spec edits; all are preserved.
- **Owned files:** `apps/api/tests/Feature/Site/SiteRfiTest.php`, `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, this spec, and `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md`. Runtime, OpenAPI, fixture, and dashboard files listed below are evidence sources, not edit targets.

## Acceptance mapping

| Criterion | Existing implementation evidence | Status for this slice |
| --- | --- | --- |
| Track deadline, severity, and evidence | Manual NCR input and persistence in `RaiseManualSiteNcr`; scoped projection exposes severity, deadline, and evidence; `SiteRfiTest::test_resident_engineer_can_raise_an_independent_manual_ncr_with_exact_evidence_and_idempotency` asserts the persisted UTC deadline, `major` severity, exact private FileVersion ownership, and evidence download. | Covered in code and regression source; re-run deferred. |
| Keep Contractor response separate from closure | `RespondToManualSiteNcr` appends a response record and emits a response ref; the test asserts the NCR stays `open` after response, checks exact response evidence ownership, and verifies late response tracking. The consultant can separately record `further-instructions`, which also leaves the NCR open. | Covered in code and regression source; re-run deferred. |
| Require reasoned Consultant closure as a separate decision | `ReviewManualSiteNcr` records the decision separately against the exact latest response; the test exercises the open/further-instructions path and a later `closed` decision with reason and decision evidence. The API result is asserted to contain `acceptedQuantityRef: null`. | Covered in code and regression source; re-run deferred. |
| Preserve immutable response/decision history | `2026_10_27_180000_create_site_manual_ncr_workflow.php` and `2026_10_27_190000_create_site_grade_d_ncr_response_tables.php` install update/delete rejection triggers for manual and Grade D response/decision rows. Both lifecycle sources now attempt those operations against persisted response and closure-decision rows. | Implementation existed; deferred regression sources added, not run. |
| NCR closure alone has no payable effect | The manual-close API test compares `SiteAcceptedQuantityForPaymentReader::listAcceptedQuantities(contract, 1)` before and after closure. The Grade D redo lifecycle source now does the same across closure while asserting the result references the already accepted Grade A redo quantity. OpenAPI `SiteNcrActionResult` documents `acceptedQuantityRef` as always null for a manual NCR decision; `contracts/fixtures/site.fixture.json` records `SITE-NCR-CLOSE` with forbidden effect `no payable quantity`; `contracts/scripts/validate-site.test.mjs` rejects a payable quantity on this transition. | Covered in implementation and deferred regression sources; no payment eligibility behavior changed. Re-run deferred. |

## Exact gaps and scope boundary

- No runtime or contract gap is demonstrated against the supplied Done criterion. The only gap addressed here is missing regression evidence for database-enforced immutability; do not add behavior merely to create a code diff.
- E-04 remains **Review**, not Done. Existing repository records leave aggregate Site acceptance and Owner review open.
- A fresh test run and authenticated browser walkthrough are not evidence in this slice. The task instruction explicitly defers tests, lint, typecheck, build, browser, contract validators, and diff checks to the bulk phase.
- `LocalSiteAcceptancePreviewSeeder` now adds three separate one-action grants, all scoped to the exact synthetic Contract: the Resident Engineer can raise, the awarded Contractor Site Manager can respond, and the Site Engineer can review. Existing preview grants are unchanged. The seed does not create an NCR or bypass the normal upload/response/decision commands; use the role-specific synthetic logins from the existing preview role map.
- No browser login was performed. API regression setup uses in-test synthetic users and `Passport::actingAs`, not reusable local credentials. No password or secret is recorded here.
- Critical-NCR threshold configuration, notifications, Grade D redo inspection closure, and unresolved Grade B closure policy are outside this supplied criterion and remain unchanged. No new Grade B policy is inferred.

## Synthetic records and identity path

- **API regression source:** `apps/api/tests/Feature/Site/SiteRfiTest.php`, method `test_resident_engineer_can_raise_an_independent_manual_ncr_with_exact_evidence_and_idempotency`.
- The test creates transient synthetic Consultant Resident Engineer, Contractor Site Manager, Owner Project Manager, and Consultant Site Engineer identities and grants; it generates fake image uploads and uses `Passport::actingAs`. The manual NCR ID is `81000000-0000-0000-0000-000000000010`; the Contractor response and Consultant decision use separate record IDs and FileVersion IDs within the test. Test setup is the source of these records; no persistent manual-NCR seed is used.
- **Contract fixture:** `contracts/fixtures/site.fixture.json`, transition `SITE-NCR-CLOSE`, synthetic IDs and evidence refs, with an explicit no-payable-quantity forbidden effect.
- **Local browser seed path:** `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php` (with contract prerequisites in `LocalSiteTeamPreviewContractSeeder`). The workflow roles map to `preview.resident-engineer@example.test` (`site.ncr.raise`), `preview.contractor@example.test` (`site.ncr.respond`), and `preview.consultant@example.test` (`site.ncr.close`). Password is supplied locally through `SITE_PREVIEW_PASSWORD` and must not be written to this spec.
- **Login path status:** no browser login or browser walkthrough was used in this slice. API regression setup uses in-test identities and `Passport::actingAs`.

## Relevant contracts and implementation

- API services: `apps/api/app/Modules/Site/Services/RaiseManualSiteNcr.php`, `RespondToManualSiteNcr.php`, and `ReviewManualSiteNcr.php`.
- Private evidence upload/download: `UploadSiteNcrEvidence.php`, `DownloadManualSiteNcrEvidence.php`, and the Site manual NCR evidence controllers/routes.
- Dashboard: `apps/web/src/app/(main)/dashboard/site/site-ncr-workflow.tsx` and the session-bound BFF routes under `apps/web/src/app/api/contracts/[contractId]/site-ncrs/`.
- Contract surface: `contracts/openapi/phases/site.yaml`, `contracts/fixtures/site.fixture.json`, and `contracts/scripts/validate-site.test.mjs`.
- Existing source checkpoint: `specs/008-site-contracts/verification.md`, “E-04 manual NCR payment-source regression” and “E-04 NCR lifecycle acceptance audit”.

## Dependencies

- None are required to preserve or implement the supplied criterion because the inspected lifecycle is already present.
- Fresh bulk verification and Owner review remain necessary before changing the existing E-04 Review disposition.
- The existing local Site preview Contract is deliberately locked and has no completed current handover. NCR commands require an Active/Available Contract with completed handover, so the three role grants prepare identity only; they do not make the current preview Contract eligible for E-04 mutations. Do not bypass this prerequisite or seed synthetic activation/signatures.

## Intended files and verification plan

- **Changed files in this follow-up:** `apps/api/tests/Feature/Site/SiteRfiTest.php`, `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, this spec, and `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md`.
- **Runtime/API/UI/contracts:** unchanged. The regression sources now assert manual and Grade D response/decision update/delete rejection and unchanged Payment-reader eligibility across Grade D closure. Manual closure already compares Payment-reader eligibility before and after; no OpenAPI, fixture, dashboard, locale, or preview-seeder file changed.
- **Checks deferred:** both API/MySQL regression sources and the broader Site acceptance checks remain for the coordinated bulk pass. No tests, lint, typecheck, build, browser, contract validation, or database checks were run in this follow-up. A spec-only `git diff --check` after the ownership metadata edits passed.
- Use synthetic records only in any later verification. Do not send email, create signatures, submit real payments, or perform production actions.
