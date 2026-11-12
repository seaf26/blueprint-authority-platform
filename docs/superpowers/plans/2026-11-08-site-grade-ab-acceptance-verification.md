# E-02 Site Grade A/B persistence-boundary verification

## Scope and state

- **Repository:** `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14`
- **Branch:** `feature/blueprint-completion`
- **HEAD observed:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`
- **Reviewed:** the added `test_grade_ab_insert_triggers_reject_invalid_reason_and_zero_business_versions` hunk in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, `apps/api/database/migrations/2026_11_07_000030_harden_site_grade_ab_decision_integrity.php`, and the E-02 acceptance checkpoint report.
- **Worktree:** heavily dirty before this verification; preserved. `tmp/` was left untouched.
- The migration was already an untracked worktree file when verification began. It was not created or edited in this task.

## Findings and fix

The new test prepares a valid Grade B decision and accepted-quantity row via the API, then copies their existing FK-backed facts for direct insert attempts. Each invalid decision uses a distinct cloned inspection request with a distinct ID; the cloned requests retain `inspection_number = NULL`, so the contract/inspection-number unique key does not collide. The decision cases change only fields checked by the Grade A/B insert trigger: a Grade A reason, a mismatched Grade B reason/condition, blank Grade B reason/condition, and zero decision business version. The accepted-quantity case points at a separately inserted valid decision and cloned inspection while keeping the original valid contract, project, work item, and accepting-account references; it changes the business version to zero.

The initial assertions caught any `QueryException`, which could also hide an unrelated FK or uniqueness failure. Fixed the added hunk to assert the exact trigger `SIGNAL` text for every rejected decision insert and for the zero-version accepted-quantity insert. This makes unrelated database errors fail the regression assertion.

Static inspection shows the rows meet the unrelated schema constraints and each rejected row violates its corresponding insert trigger condition. **The trigger was not executed in this verification**, so runtime firing is not claimed.

The acceptance checkpoint report now states explicitly that the migration pre-existed as an untracked file and that no runtime test was run.

## Exact checks and results

Commands were run from the repository root:

- `php -l apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — exit 0; `No syntax errors detected in apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`.
- `git diff --check -- apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — exit 0; no whitespace diagnostics. This check was path-scoped to the requested test file; the file's unrelated pre-existing diff was not reviewed or reformatted.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-site-grade-ab-acceptance-report.md` — exit 1 because the untracked report differs from `/dev/null`; no whitespace diagnostics were emitted.

## Tests left unrun

No runtime test was run. PHPUnit, migration execution, and all other tests remain unrun. No test result here establishes that the database trigger is active in a test database. E-02 is not complete.
