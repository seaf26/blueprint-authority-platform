# PL-03 workflow policy recovery verification

- **Task:** Fresh scoped verification of the Design dependency command-receipt recovery authorization fix.
- **Repository:** `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14`
- **Branch / revision:** `feature/blueprint-completion` at `5470a1d` (matches checkpoint revision `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`).
- **Scope reviewed:** `apps/api/app/Modules/Design/Services/DesignDependencyService.php`, `apps/api/tests/Feature/Design/DesignDependencyTest.php`, and `docs/superpowers/plans/2026-11-08-pl03-workflow-policy-report.md`.

## Findings

- The `QueryException` receipt-recovery branch calls `currentPolicyAllows` before `findCommandReceipt`. That check reloads and compares the current customer-account mapping, then rechecks `design.dependency.record`, the `consultant-project-director` role, active Design appointment, Design phase, both requested disciplines, and current workspace-read access for the responsible account.
- The normal transaction path retains the same full policy recheck before receipt lookup and writes. This closes the stale-authority gap in both the ordinary and exception-recovery paths.
- The added regression creates a stored command result, triggers the query-exception fallback while revoking the director grant, expects the project denial response, and asserts existing dependency, command receipt, audit, and outbox counts do not increase. Source review confirms the denied fallback returns before reading the stored receipt.
- Idempotent replay and changed-payload command-ID conflict handling remain in place in both paths. The transaction still checks authority before receipt lookup and persistence; the exception handler still rethrows the original query exception if current authority remains valid and no receipt exists. No race-handling defect was confirmed by source review.
- **Fixes made during verification:** none. No confirmed scoped defect required a change.

## Commands and results

- `git status --short --branch` — confirmed `feature/blueprint-completion`; the checkout contains extensive pre-existing dirty work. Target service and test were already modified and the implementation report was already untracked. All were preserved.
- `git rev-parse --short HEAD` — `5470a1d`.
- `php -l apps/api/app/Modules/Design/Services/DesignDependencyService.php` — passed: no syntax errors.
- `php -l apps/api/tests/Feature/Design/DesignDependencyTest.php` — passed: no syntax errors.
- `git diff --check -- apps/api/app/Modules/Design/Services/DesignDependencyService.php apps/api/tests/Feature/Design/DesignDependencyTest.php` — passed with no whitespace errors.

## Limits and deferred checks

- No PHPUnit or other tests were run, as directed. Therefore regression execution, MySQL behavior, and actual exception/race behavior remain unverified at runtime.
- No formatter, static analysis, contract validation, or bulk pass was run.
- This verifies only the three paths listed above and does not establish PL-03 completion. Broader workflow and web/API coverage, dependencies, and owner review remain as recorded in the implementation checkpoint.
- `tmp/` and unrelated dirty files were not read, changed, or cleaned.
