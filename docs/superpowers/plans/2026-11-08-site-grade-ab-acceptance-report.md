# E-02 Site Grade A/B acceptance checkpoint report

## Task and revision

- **Task:** E-02 — Evidence-based grading and Grade A/B acceptance. This is an implementation checkpoint, not task acceptance.
- **Branch:** `feature/blueprint-completion`
- **HEAD at inspection:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`
- **Worktree:** Extensive pre-existing tracked and untracked work, including `tmp/`; preserved without cleanup, reset, stash, or broad formatting.
- **Current criteria read:** Notion E-02, fetched 2026-11-05; Done criteria require immutable grade/reason/version, once-only claimable A/B accepted quantity, and visible Grade B conditions that do not block work or IPC. The local approved full-completion plan and `specs/163-site-grade-a-b-acceptance/spec.md` were also reviewed.

## Findings

The existing Site command and payment journey already bind Grade A/B decisions to claimed inspections and exact current Contract, handover, drawing, and evidence versions. The command uses a work-item lock, cumulative signed-quantity check, command fingerprint/replay, immutable Grade A/B and accepted-quantity rows, and transactional audit/outbox writes. The scoped Site detail exposes the open Grade B condition. The payment source reader and IPC path carry the condition as read-only data, while the existing QS/RE certification coverage documents that an open condition does not block certification.

The current dirty worktree already contained the untracked file `2026_11_07_000030_harden_site_grade_ab_decision_integrity.php` before this verification began; this checkpoint did not create or modify that migration. Its insert triggers enforce Grade A reason absence, nonblank identical Grade B reason/condition, accepted outcomes, and positive business versions. Existing tests cover API writes, immutability, quantity caps, retry replay, Site condition visibility, and IPC certification; they did not directly assert rejection by these database insert triggers. No additional implementation gap was found by source review, so this checkpoint adds regression coverage only.

## Exact paths

- **Added regression test:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — direct insert attempts for a Grade A reason, mismatched and blank Grade B reasons, zero decision version, and zero accepted-quantity version.
- **Inspected existing hardening (pre-existing untracked dirty worktree file; not created or changed in this checkpoint):** `apps/api/database/migrations/2026_11_07_000030_harden_site_grade_ab_decision_integrity.php`.
- **Inspected existing lifecycle regression (pre-existing dirty worktree file; not changed here):** `apps/api/tests/Feature/Payments/SiteGradeAcceptedQuantityIpcJourneyTest.php`.
- **Inspected existing Site detail projection:** `apps/api/app/Modules/Site/Services/ReadScopedSiteInspection.php`.
- **Inspected existing decision command:** `apps/api/app/Modules/Site/Services/RecordGradeABDecision.php`.
- **Inspected existing payment reader:** `apps/api/app/Modules/Site/Contracts/EloquentSiteAcceptedQuantityForPaymentReader.php`.
- **Inspected current acceptance spec:** `specs/163-site-grade-a-b-acceptance/spec.md`.
- **This checkpoint report:** `docs/superpowers/plans/2026-11-08-site-grade-ab-acceptance-report.md`.

## Checks and verification state

- `php -l apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed after the final test edit: “No syntax errors detected.”
- `git diff --check -- apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed with no whitespace diagnostics.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-site-grade-ab-acceptance-report.md` — produced no whitespace diagnostics; exit code 1 reflects that the new report differs from `/dev/null`.
- No runtime test was run: PHPUnit, migration execution, and all other tests were **not run**, per the verification scope. Lint beyond PHP syntax, static analysis, and browser walkthroughs were also not run.
- No Notion content or task status was changed. No commit, push, deployment, or live-data action was taken.

## Remaining gates

E-02 is not complete. E-01 and PL-06 dependencies, Owner acceptance, and the separately unresolved Grade B closure authority/evidence and notification policy remain open. Grade B closure behavior remains out of scope. No payment effect, NCR/Grade B closure-to-payment eligibility, or cross-module table write was added. The agreed bulk test pass must include the trigger regression and the existing A/B-to-IPC and non-blocking condition coverage before any acceptance claim.
