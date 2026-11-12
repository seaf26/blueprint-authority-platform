# D-02 drawing authorization checkpoint report

## Acceptance map

| Checkpoint acceptance | Current boundary | Evidence in this checkpoint |
| --- | --- | --- |
| Register only with current scoped grant, Design appointment, and active discipline assignment | `DesignDrawingRegistrationService::register` re-resolves the account, action policy, and assignment at the start of its transaction | Existing source regression covers grant revocation between checks. |
| Reserve and attach only with the same current authority | `DesignDrawingRevisionService::reserve` and `::attachEvidence` call `currentWriteAuthorizationFailure` before receipt reads or writes | Existing source regressions cover grant revocation between checks. |
| Exact private upload remains current at its write boundary | `DesignDrawingRevisionService::uploadEvidenceFile` supplies Controlled Evidence with a `stillAuthorized` callback; Controlled Evidence invokes it before staging and again inside its persistence transaction. The callback now requires the original account ID and company ID pair. | Added account-remapping regression below. |
| A changed account mapping, narrowed/revoked grant, ended appointment, or removed assignment writes no receipt, record, audit, or outbox | The existing current-policy functions re-resolve the mapped account and apply the existing scoped grant/appointment/assignment policy | New test exercises the previously uncovered account-mapping case after byte staging and before file metadata/receipt persistence. |
| Current identical retries retain their existing replay behavior | No replay or command-fingerprint logic changed | No contract or behavior change. |

## Exact gap and minimal change

The runtime already revalidated upload authority after private bytes were staged, but its callback compared only the customer-account ID. A remapped account could retain equivalent current grant, appointment, project/discipline scope, and assignment under another company while the original evidence command retained the old uploader company. That violates the required identity-pair continuity boundary.

`test_upload_denies_a_changed_customer_account_company_mapping_before_committing_exact_file_metadata` changes the authenticated account's company mapping from the existing private-object-store seam, which is after the initial upload authorization callback and before the transactional callback. It also preserves otherwise-current grant and appointment facts for the new company, so the denial proves the original account/company identity pair is retained rather than relying on a stale-grant denial. The callback now explicitly denies when the current company differs. The test asserts that no controlled FileVersion, upload receipt, or private object remains. It does not add appointment, grant, or governance behavior to production.

## Paths changed

- `apps/api/app/Modules/Design/Services/DesignDrawingRevisionService.php`
- `apps/api/tests/Feature/Design/DesignDrawingRegistrationTest.php`
- `docs/superpowers/plans/2026-11-08-d02-drawing-authorization-report.md`

No OpenAPI, fixture, BFF, or UI contract change was needed: the HTTP interface, result shapes, and localized denied-state presentation are unchanged.

## Tests and checks

- Added one API feature-test source for current account/company identity-pair revalidation after evidence bytes are staged.
- Added matching reservation and evidence-attachment recovery regressions: after a synthetic persistence conflict, an inactive discipline assignment returns the existing forbidden outcome before any receipt or duplicate read.
- Scoped PHP syntax, Pint, PHPStan, and diff hygiene passed.
- The focused MySQL feature tests could not start because `127.0.0.1:3306` refused the configured `blueprint_authority_platform_test` connection. The global format/static runs have unrelated concurrent failures; no build, browser, or contract validation was run for this narrow API-only change.

## Follow-up checkpoint — 2026-11-09

This follow-up added only regression sources and did not run tests, lint, static analysis, type checks, builds, database commands, browser checks, or contract validation. D-02 remains open pending the deferred verification gates.

## D-01 gates and boundaries

- The regression uses the existing synthetic Design appointment and active Architectural assignment only; it does not create D-01 appointment, role, or discipline-assignment setup behavior.
- No approval, signature, freeze, provider, CAD, file-access, deletion, replacement, or history behavior was introduced.
- Immutable revision/FileVersion history and the existing write-time revalidation callback remain in place.

D-02 remains open and is not claimed complete. Deferred MySQL/API/Web verification, the drawing-number-prefix decision, broader D-02 acceptance, and Owner review remain required.
