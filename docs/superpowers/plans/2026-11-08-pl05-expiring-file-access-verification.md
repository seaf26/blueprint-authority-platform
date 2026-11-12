# PL-05 expiring file access independent verification

- **Scope:** Independent review of only the new expiry regression hunk in `apps/api/tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php` and `docs/superpowers/plans/2026-11-08-pl05-expiring-file-access-report.md`.
- **Repository:** `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14`, branch `feature/blueprint-completion`, revision `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`. Existing dirty work and `tmp/` were preserved.

## Review result

The new test begins at a fixed clock time, authenticates the Company A actor through its customer-account identity, creates an active Company A contract grant scoped to Project A with `effective_from` in the past and `effective_until` one minute ahead, and creates a FileVersion matching Project A, Company A, Contract A, the owning record, and business version 1. It first asserts that resolving this exact FileVersion returns metadata. It then sets the clock exactly to `effective_until`, refreshes the grant, and asserts resolution returns `null`. The fixture and assertions therefore establish valid current authority before expiry and denial at the half-open expiry boundary without asserting or exposing private metadata after expiry.

The reviewed report describes the existing PL-04 contract as an authenticated request-time stream that reauthorizes each request. This regression adds no bearer URL, capability, or delivery path and does not change that PL-04 contract. The report now explicitly states that independent temporary-capability expiry remains gated on an approved delivery design. PL-05 is not complete.

## Findings and fixes

- The regression hunk is internally consistent with the requested expiry-boundary check; no test-hunk fix was needed.
- The report already described the capability gap as contract-dependent. Added an explicit sentence that independent temporary-capability expiry awaits an approved delivery design.

## Checks

- `php -l apps/api/tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php` — passed; no syntax errors.
- `git diff --check -- apps/api/tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php docs/superpowers/plans/2026-11-08-pl05-expiring-file-access-report.md` — passed; no output.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-pl05-expiring-file-access-report.md` — no whitespace diagnostics; exit status 1 is the expected “files differ” status for this untracked report.
- Feature tests, database activity, and broader verification — not run, as instructed.
