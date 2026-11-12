# D-02 account-mapping regression verification

## Review result

The added upload regression is scoped to the intended inter-check authorization change.

- Setup creates the synthetic active consultant account, its login mapping, an active project, the current project-scoped Design grant, an effective Design appointment for the consultant company and role, and an active Architectural assignment. It authenticates that same user, then successfully registers the drawing and reserves its revision before installing the mutation seam.
- The fake private object store writes the uploaded bytes under the generated private object version ID, then changes the authenticated customer's `company_id` and preserves otherwise-current action authority by moving the synthetic scoped grant and effective Design appointment to that company. It leaves the project, user-to-account login mapping, and discipline assignment untouched. The seam runs after the service's initial authorization and before Controlled Evidence's transactional authorization recheck.
- On recheck, `CurrentCustomerAuthority` resolves the account's new company and still finds the current project action, appointment, discipline scope, and assignment. `DesignDrawingRevisionService` nevertheless rejects the changed original account/company identity pair. Controlled Evidence discards the staged object and writes neither FileVersion metadata nor an upload receipt.
- The test asserts the mutation occurred, both metadata tables remain empty, and the private originals store is empty. The fixed test clock is set in `setUp`; grant and appointment effective windows remain valid during the request, so expiry is not the denial cause.

The current `DesignDrawingRevisionService::uploadEvidenceFile` callback re-resolves current authority and active assignment; `UploadScopedEvidenceFileVersion::handle` invokes it again inside the persistence transaction. The callback now also compares the original company ID, closing the previously missing identity-pair check. The behavior review is source-based because the regression could not connect to the configured local MySQL test database.

## Checks

- Independent source review: passed after the company-ID callback check was added; no additional defect found.
- PHP syntax, scoped Pint, scoped PHPStan, and scoped `git diff --check`: passed for `DesignDrawingRegistrationService`, `DesignDrawingRevisionService`, and `DesignDrawingRegistrationTest`.
- The focused four-test feature run was blocked before setup: MySQL at `127.0.0.1:3306` refused the configured `blueprint_authority_platform_test` connection.
- The global format and PHPStan runs remain red on unrelated concurrent Design, Contracts, Controlled Evidence, Identity Access, Projects, and Site paths. No build, browser, or contract checks were run for this narrow API-only change.

D-02 remains open. This note verifies only the account-mapping upload regression and does not claim task acceptance.
