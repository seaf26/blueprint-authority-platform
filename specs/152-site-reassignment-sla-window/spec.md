# Site reassignment starts a fresh Consultant response window

## Status

Code added; bulk verification and Owner review remain open.

## Scope and current behavior

**Decision:** Seaf confirmed that reassigning to another currently appointed Site Engineer starts a fresh four-hour window for the replacement.

E-01 allows a current appointed execution Resident Engineer to reassign a claimed inspection to another active, currently appointed execution Site Engineer. `ReassignSiteInspection` updates the current claim projection and appends an immutable reassignment record; `ScanSiteNotificationDeadlines` derives the active escalation clock from that immutable assignment history.

For a claimed inspection, each permitted reassignment starts a fresh four-continuous-hour Consultant response window for the replacement. The effective response-window start is the later of the outage-adjusted inspection due time and the current assignment's start time. Therefore, an assignment made before the SLA due time does not shorten the four-hour post-deadline window. A reassignment made after the due time starts a new four-hour window at its recorded `occurred_at`. A new reassignment is accepted only through the exact current response-window deadline; after that boundary it conflicts whether or not the scheduled scanner has recorded a breach. Keep the original `due_at`, outage-adjusted due time, inspection status, and contract SLA unchanged. An already-recorded breach remains immutable; a historical command replay does not create a new assignment or window version.

An unclaimed submitted inspection retains the existing consultant response window beginning at its adjusted due time. The current assignment remains the exact claim or latest append-only reassignment row. The breach must identify the responsible current account when one exists, and continue to preserve the responsible company and active execution appointment. Do not add a second breach for an inspection, change email delivery, or add payment/penalty effects.

## Required data and local identities

- API lifecycle records use the existing synthetic fixture builders in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` and its helpers for an active Site Contract, completed handover, inspection request, claim, consultant accounts, appointments, scoped grants, outage record, and reassignment history.
- The existing local Site preview identities are `preview.consultant@example.test` and `preview.contractor@example.test`, seeded through `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php` and `apps/api/app/Modules/IdentityAccess/Seeders/LocalSiteTeamPreviewGrantSeeder.php`.
- The private Site preview password source is the existing `SITE_PREVIEW_PASSWORD` environment variable. Do not copy its value into this repository, Notion, logs, or fixtures.
- Browser acceptance requires an already available synthetic active/available Contract with completed handover and a current execution appointment; the default local preview Contract may remain locked. Do not bypass that gate or seed around it during coding.

## Acceptance criteria

1. For an unclaimed submitted inspection, the response window starts at the outage-adjusted due time and its immutable breach is eligible only strictly after four continuous hours.
2. For an inspection claimed before its adjusted due time, the first assignee's response window starts at the adjusted due time; a later initial claim starts no earlier than its claim time.
3. A valid reassignment after the adjusted due time resets the claimed inspection's response window to the reassignment's persisted `occurred_at`; the previous assignee's pending breach is not recorded for that inspection. A later unresolved replacement assignment can produce exactly one immutable breach only after its own replacement deadline.
4. A valid reassignment before the adjusted due time does not move the response-window start earlier than the adjusted due time.
5. At escalation, the immutable breach records the exact current assignee account when the inspection is claimed, plus the exact active execution appointment/company, original due time, outage-adjusted due time, and assignment-specific escalation time. Unclaimed breaches have no individual assignee.
6. Reassignment continues to require the current exact Contract, a Resident Engineer's current execution appointment and exact `site.ir.claim` permission, a distinct eligible Site Engineer target in the same appointed Consultant company, current source versions, and a claimed inspection. A new command is accepted only through the current exact four-hour window deadline and fails closed when adjusted deadline inputs are unavailable. Its target cannot be the acting RE. It remains append-only, idempotent, and audited.
7. No API changes expose storage metadata or sealed financial data. No signature, email, payment, penalty, or production behavior is added.

## Dependencies and expected files

- Depends on E-01's verified outage clock, current scoped reassignment service, execution appointment/grant policy, and immutable Consultant breach record.
- Expected implementation changes: Site deadline scanner, breach schema migration and exact read projection, Site repository/service regressions in `ExecutionAppointmentLookupTest.php`, this spec, and the E-01 Site task/verification notes. The existing breach read projection now includes the nullable responsible account ID in OpenAPI.

## Deferred bulk verification

- Run serial MySQL cases for initial claimant timing, reassignment before due, reassignment during the four-hour window, exact-boundary behavior, current-assignee breach identity, stale appointment denial, and idempotent replay.
- Run Site API/contract/OpenAPI checks and relevant PHP lint/static checks in the agreed bulk phase.
- Walk the authenticated Site workflow in English and Arabic only when a valid synthetic active Site Contract is available.
- Keep E-01 and W-05 open pending their complete acceptance, broader dependencies, and Owner review.

## Coding checkpoint — 2026-11-07

- The deadline scanner now calculates the four-hour window from the latest current assignment, never before the outage-adjusted due time. Its locked transaction rechecks that the assignment did not change before recording a breach.
- Breach rows and the exact Owner history projection now preserve the responsible Consultant account when one exists. Unclaimed breaches retain a null account; company and appointment identity remain available.
- `ExecutionAppointmentLookupTest.php` contains regression coverage for reassignment during the original response window, the replacement's exact four-hour boundary, and the responsible account. These sources were not run.

## Independent source review correction — 2026-11-10

- Corrected the replacement-grant fixture lookup in the fresh-window API regression to use the grant ID actually created by the shared test setup; the previous ID had a mismatched UUID segment and would fail before reaching its behavior assertions.
- Tightened the BFF's strict queue projection to require `response_window_started_at >= adjusted_due_at` whenever an adjusted due time is present, matching the documented OpenAPI/server invariant. The server projection remains authoritative and unchanged.
- Extended the deferred source regression for both corrections. No tests, validators, lint, typecheck, build, or browser checks were run; verification remains queued for the bulk pass.

## Replay integrity checkpoint — 2026-11-10

- Reassignment replay now locks the immutable reassignment record and requires a matching workflow outbox event for the same command and inspection. It verifies the event's source/result versions, assignment reference, target account, actor/organization/role, project/Contract scope, causation, and transition before returning the stored result.
- Extended the existing lifecycle regression source to corrupt the matching event transition, confirm that replay conflicts without creating a second assignment, then restore the fixture event for the remaining scenario. This is regression source only; execution remains deferred to the bulk verification pass.

## Reassignment version lookup correction — 2026-11-13

Independent source discovery found that the response-window projection matched
the reassignment's inspection `result_record_version` against the claim
projection's separate `record_version`. Those sequences advance independently,
so a valid reassignment could be missed and the original claimant's timestamp
used for the replacement's four-hour window. The lookup now matches the
reassignment to the current inspection record version and still requires the
current claim assignee. The existing fresh-window lifecycle regression now
asserts those versions diverge in the fixture before checking the replacement's
start, end, exact boundary, and breach attribution. Tests remain deferred to
the coordinated bulk pass.

## Replacement breach identity checkpoint — 2026-11-16

- **Task ID:** E-01 / BA-E08 reassignment response-window breach identity.
- **Base revision:** `a70ae266642383ed49451c08702b5312862da5ec` on `dev`.
- **Owned files:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, this specification, and `specs/128-site-inspection-reassignment/tasks.md`.
- **Required contract:** the existing current-assignment response-window calculation, locked scanner recheck, immutable one-breach identity, current Contract business version/handover/outage-adjusted deadline, exact discipline/current appointment, RE authorization, and command idempotency all remain unchanged.
- **Change:** extended the existing real lifecycle source regression. It already proves reassignment at 13:00 suppresses the predecessor's 14:30 breach and records the replacement at 17:00; it now scans again at 17:00:02 and asserts that the same replacement remains responsible and exactly one breach exists.
- **Boundary:** no new API, OpenAPI, route, UI, localized copy, external notification, P-02 penalty, payment, legal, or production effect was added. The existing English/Arabic reassignment surface and typed BFF remain the authoritative presentation contract.
- **Verification:** by instruction, no tests, lint, typecheck, build, browser, contract, or database check ran. Run only `git diff --check` for this checkpoint; include the updated lifecycle source in the coordinated Site/API/MySQL and EN/AR Web bulk pass. E-01 remains open pending that verification, independent review, and Owner review.

## E-01 reassignment no-side-effects checkpoint — 2026-11-16

- **Task brief:** E-01 / BA-E08; base `c5fd5cf` on `dev`. Owned files: this spec and `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`.
- **Existing contract:** the current Contract route already rechecks the Resident Engineer's `site.ir.claim` authority, the replacement's active same-Contract execution appointment and Site Engineer grant, source versions, immutable assignment history, atomic audit/outbox/notice writes, and idempotent replay. The Site queue already exposes the role-authorized action and EN/AR copy. No route or schema change is needed.
- **Change:** the valid reassignment lifecycle regression now snapshots inspection state/evidence and grade A/B, C, D, accepted-quantity, and IPC claim/line rows before reassignment and asserts they remain unchanged. Existing focused sources cover the fresh four-hour window, stale Resident Engineer authority, ineligible/foreign targets, and replay.
- **Checks:** per instruction, no tests, lint, typecheck, build, database, browser, or contract validation ran. Run only `git diff --check`; include this regression in the coordinated Site/API/MySQL bulk pass.
- **Next dependency:** bulk verification, independent review, and Owner review. E-01 remains open; `tmp/` is out of scope and untouched.

## Reassignment expiry enforcement checkpoint — 2026-11-16

- **Task brief:** enforce the current E-01 instruction that a new RE reassignment occurs within the current four-hour window.
- **Rule:** new transfers are allowed through the exact current window deadline, rejected after expiry even before the scheduled scan writes a breach, and rejected after an immutable breach. A verified idempotent replay may return the original result without creating a new assignment or resetting the clock. Missing adjusted deadline inputs fail closed.
- **Changes:** API service now gates new assignment writes using the existing outage-adjusted deadline and current assignment window. Deferred regression sources cover exact-boundary acceptance, before-scan expiry, immutable breach, current appointed target, self-target denial, audit/history/outbox immutability, and unchanged grade/quantity/payment state. Public 409 semantics are documented in Site OpenAPI; the web continues to render the localized generic stale/unavailable state.
- **Checks:** per instruction, no tests, lint, typecheck, build, database, browser, or contract validation ran. `tmp/` and unrelated edits remain untouched.
- **State:** E-01 remains open for the coordinated verification and independent review.
