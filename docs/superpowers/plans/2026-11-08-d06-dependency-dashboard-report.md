# D-06 — dependency dashboard checkpoint report

**Task / revision:** D-06 — Design queues, coordination blockers, and evidence export; `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.

## Accepted-criteria map

| Criterion | Checkpoint disposition |
| --- | --- |
| Existing scoped dependency read is presented without extending authority or lifecycle | Existing dirty-worktree server loader, typed projection, BFF GET transport, read-only Design panel, and English/Arabic copy provide this slice. This checkpoint hardened its contract envelope validation only. |
| Returned records are localized and preserve technical values | Existing panel localizes the five discipline codes, formats server-recorded time by active locale, and keeps account IDs and dependency IDs LTR. |
| Loading, empty, inaccessible, unavailable, and unauthenticated outcomes are explicit | Existing panel maps those states; this checkpoint adds source assertions for direct 401 and 503 mapping. |
| No dependency workflow or readiness action is implied | Existing panel is read-only and states that it does not assign, close, escalate, export, or change Design readiness. |
| Preview, API contract, policies, and routes stay unchanged | No change in this checkpoint. |

## Exact change

- `apps/web/src/server/auth/dashboard-data.mjs`: the existing Design dependency decoder now requires the contract envelope metadata (`correlation_id`, `data_as_of`, positive `source_version`) before returning a ready projection. It continues to allowlist only the documented dependency fields.
- `apps/web/scripts/dashboard-data.test.mjs`: the existing synthetic dependency loader regression now supplies valid envelope metadata and covers direct `401`, `503`, and invalid metadata fail-closed outcomes.
- No API, OpenAPI, route, schema, fixture, policy, appointment, preview seed, or mutation changed.

## Tests and checks

Added/extended but **not run**:

- Design dependency loader source regression in `apps/web/scripts/dashboard-data.test.mjs`.

Executed hygiene only:

- `node --check apps/web/src/server/auth/dashboard-data.mjs`
- `node --check apps/web/scripts/dashboard-data.test.mjs`
- scoped `git diff --check`

All three checks passed. No test, database, seed, migration, lint, typecheck, build, browser walkthrough, or contract validation was run in this checkpoint.

## Unresolved gates

- D-06 remains incomplete and unverified. Dependency closure/resolution history, ageing/SLA/calendar/overdue state, digests/notifications, exact-history export, and any freeze or Tender effect are not approved or available.
- The deferred bulk pass still needs focused API access/discipline/revocation/no-mutation checks, the Web regression, lint/typecheck/build/contract validation, and authenticated English/Arabic synthetic-record walkthroughs.
- The existing route deliberately masks inaccessible and missing projects; this checkpoint preserves that boundary. Undecided fields remain unavailable rather than inferred.

## Closure implementation checkpoint — 2026-11-13

- Added the reasoned close command for an open dependency. It requires a current project-scoped `design.dependency.close` grant, an active Design appointment, and the Consultant Project Director role for both recorded disciplines.
- Closure retains the original issue fields and records the resolution, closing account, and server timestamp; it increments record/business versions and writes the command receipt, audit, and outbox event in the same transaction. Exact retries replay the original result, while changed command reuse and stale versions conflict.
- The project list now exposes an advisory `can_close` value from current authority. The EN/AR page shows closure history and exposes the resolution form only when that value is true. The BFF keeps CSRF/session handling server-side and validates the closed response shape.
- The independent review found that the API controller accepted unknown closure fields despite `additionalProperties: false`; the controller now rejects extra request keys and the API regression source covers that boundary.
- Added API and Web regression sources, OpenAPI/schema/permission/route-inventory updates, and spec 324. **No tests, migrations, lint, typecheck, build, browser walkthrough, or contract validation were run**; include them in the coordinated bulk pass.
- D-06 remains open. The existing record does not identify an authoritative upstream drawing/transmittal record, and this checkpoint does not implement the Project Director's creation form, ageing/SLA, or evidence export. It does not change Design freeze or Tender readiness.
