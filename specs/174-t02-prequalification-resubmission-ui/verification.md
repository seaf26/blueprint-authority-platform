# Verification checkpoint

- Contractor resubmission gating and bilingual guidance are implemented in the existing workspace.
- Reviewer decision choices now use EN/AR labels while retaining `Pass` and `Fail` in the submitted command payload.
- Independent source review caught and corrected a locale namespace mismatch: the summary accessible name and Pass/Fail labels now live under `prequalificationReview`, the dictionary actually consumed by both screens. The source regressions check the entries inside that namespace.
- Regressions are added to the existing `tender-prequalification-resubmission.test.mjs` source test, already registered in `test:foundation`.
- No tests, lint, typecheck, build, or browser checks were run in this coding batch.
- T-02 remains open pending independent review, focused tests, coordinated bulk verification, and bilingual browser acceptance.
- Fresh independent source review passed for the localization wiring: both components read the `prequalificationReview` namespace and preserve submitted enum values. No checks were run.

## T-02 expiry configuration reconciliation — 2026-11-09

- Reconciled the published per-category expiry configuration, upload and
  submission services, Tender OpenAPI/schema, Contractor workspace, and
  English/Arabic expiry guidance. The current runtime already implements the
  approved rule without changing the rubric, authority, attempt limit, or
  resubmission policy.
- Added a real upload-boundary regression assertion that an optional
  `projectHistory` upload with no expiry is committed with `expires_at` null.
  The existing same test covers missing required dates and explicit past dates
  on both required and optional categories; submission coverage independently
  repeats the expiry gates.
- No test, validator, lint, typecheck, build, migration, seeder, or browser
  check ran. T-02 remains open for coordinated bulk verification and Owner
  review.

## Server-time deadline display — 2026-11-11

- Replaced the browser wall-clock deadline comparison with an API-provided server-time anchor advanced by monotonic `performance.now()` elapsed time. The strict parser requires the anchor and OpenAPI documents it. The API command remains authoritative and rejects submissions at or after the exact configured deadline.
- Added deferred API and Web regression sources in [spec 244](../244-tender-prequalification-server-clock/spec.md). No checks or browser walkthrough were run; T-02/W-05 remain open.
