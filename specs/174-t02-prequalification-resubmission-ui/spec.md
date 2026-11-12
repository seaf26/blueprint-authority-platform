# T-02 — configured prequalification resubmission visibility

- **Task:** T-02 — make the Contractor prequalification workspace accurately reflect the existing package-specific resubmission rule.
- **Status:** implementation checkpoint only; T-02 remains open pending bulk verification and Owner review.
- **Current revision:** existing dirty worktree; unrelated tracked and untracked work is preserved.

## Authority and boundary

- `contracts/openapi/phases/tender.yaml` defines `resubmission_rule` as either `not_allowed` or `after_fail_until_deadline` in the authenticated Contractor prequalification workspace.
- `ReadTenderPrequalification` already returns that exact configured value. `SubmitTenderPrequalification` already rejects a second attempt unless the rule is `after_fail_until_deadline` and the first recorded decision is `Fail`.
- This is a localized web presentation correction only. It does not change qualification evidence categories, formats, expiry policy, roles, authority, deadlines, pass/fail decisions, weights, APIs, database state, seeders, files, financial envelopes, opening, pricing, ranking, approvals, signatures, email, award, or LOA behavior.

## Exact acceptance

1. A first qualification attempt remains available under the existing UI behavior.
2. After one recorded Fail, the workspace offers another upload/submit attempt only when the API-supplied `resubmissionRule` is `after_fail_until_deadline`.
3. When the supplied rule is `not_allowed`, the workspace does not offer the second attempt; the API remains the authority for timing, current scope, evidence, and any stale/replayed request.
4. The user-facing English and Arabic note explicitly states that the Tender must allow resubmission as well as record a Fail and retain an open configured window.
5. A source regression protects the rule binding and locale text; no browser state becomes an authorization source.
6. The reviewer decision selector shows localized English/Arabic Pass/Fail labels while submitting the unchanged `Pass`/`Fail` API values.

## Current behavior and demonstrated gap

The dashboard data adapter validates and maps `resubmission_rule`, and the API rejects a second submission for a `not_allowed` package. The Contractor workspace ignored the mapped value: after one Fail it set `canMakeAttempt` true regardless of the rule, then showed upload and submit controls that the API must reject.

This produced a misleading second-attempt path for packages where the Owner explicitly forbade resubmission. The fix consumes the existing server-provided rule only; it does not define or change the rule.

## Expiry-configuration reconciliation — 2026-11-09

The approved expiry rule is already present across the current Tender runtime:
the published package freezes one boolean per evidence category; a `true`
category rejects a missing date and any explicit past date; a `false` category
accepts an absent date but still rejects an explicitly past date. The API
remains authoritative at upload and submission, preserving the existing rubric,
authority, attempt limit, and resubmission rule.

The Contractor workspace receives the frozen per-category fact, labels
expiry-required categories in English and Arabic, requires an upload date only
for those categories, keeps an optional no-date version selectable, and marks
an explicitly expired version unavailable. No client condition grants an
upload, submission, resubmission, or evaluation authority.

This checkpoint adds an explicit persistence assertion to the real evidence
upload regression: a successfully uploaded optional `projectHistory` category
retains `expires_at: null`. Existing focused API regressions already cover the
missing-required-date and explicit-expired-date denials for both required and
optional categories.

## Dependencies, fixtures, preview roles, and owned files

- Existing runtime dependencies: `ReadTenderPrequalification`, `SubmitTenderPrequalification`, `dashboard-data.mjs`, and the authenticated Contractor workspace.
- Existing synthetic API fixture: `apps/api/tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` contains a `not_allowed` Tender configuration and asserts the API denial. Existing web adapter fixtures validate both allowed resubmission-rule values.
- Existing local preview roles are unchanged. A Contractor preview account must continue to use its existing scoped Tender registration and grant. No account, credential, or new persistent preview data is created by this slice.
- Owned files: this spec, the Contractor prequalification workspace, dashboard locale dictionary, one source regression, and the existing web source-test manifest.

## Deferred bulk verification

No executable checks are run during this coding batch. Defer:

- focused source regression and dashboard-data adapter tests;
- focused Tender prequalification API lifecycle/authorization tests, MySQL suite, and contract/OpenAPI checks;
- web lint, typecheck, production build, and English/Arabic Contractor browser walkthrough for both rule values;
- full batch verification and exact Owner review.

## Unresolved decisions and completion gate

The Owner supplies the evidence requirements, formats, deadlines, and resubmission rule per Tender; this slice does not choose any of them. Expiry-policy detail beyond explicitly expired evidence, notification/email delivery, financial opening, commercial scoring, signatures, award/LOA, provider activation, and deployment remain outside scope. T-02 remains open until the deferred checks pass and the Owner reviews the exact result.
