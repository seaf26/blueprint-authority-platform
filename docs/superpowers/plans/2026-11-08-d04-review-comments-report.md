# D-04 — Design review comments checkpoint report

**Task / revision:** D-04 — Major/Minor comment, consultant response, and Owner closure loop; `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.

## Acceptance map

| Accepted requirement | Checkpoint disposition |
| --- | --- |
| Every response retains its exact reviewed revision context | Existing API/comment projection remains unchanged; this checkpoint does not alter revisions, responses, or history. |
| Only the authorized Owner reviewer can close | Existing server-derived action gates and API policy remain unchanged. |
| Open, disputed, and carried-forward comments retain history | Existing comment/history projection remains unchanged. |
| Project-scoped comment inbox fails safely when its authoritative response is incomplete | Implemented: the BFF now requires contract metadata and reconciles `page.itemCount` with the allowlisted comment collection. |

## Concrete gap and exact change

The existing server-only comment-inbox parser allowlisted each comment but accepted a missing required `meta` envelope and a `page.itemCount` that contradicted the supplied comment list. That allowed a partial response to appear as a valid queue. The active comments page now also supplies its existing localized access description as metadata alongside the localized title; API, comment actions, permissions, and routes are unchanged. A deferred source regression was added and not run.

- `apps/web/src/server/auth/dashboard-data.mjs`: validates the existing public inbox envelope metadata (`correlation_id`, `data_as_of`, positive `source_version`), pagination count range, and the exact count of parsed allowlisted comments. Invalid data maps to the existing unavailable state.
- `apps/web/scripts/dashboard-data.test.mjs`: extends the synthetic inbox coverage with a valid populated envelope, a valid empty page, missing-metadata and contradictory-count cases, and direct 401/403/404/503 status mapping assertions.
- No API/OpenAPI/schema/fixture/route inventory update was required: the existing public contract already requires these fields. No mutation, permissions, appointments, revision identity, author attribution, or history behavior changed.

## Changed paths

- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/scripts/dashboard-data.test.mjs`
- `docs/superpowers/plans/2026-11-08-d04-review-comments-report.md`

## Tests and checks

Added/extended but **not run**:

- Synthetic Design comment inbox BFF regressions in `apps/web/scripts/dashboard-data.test.mjs`, including the successful empty state and unauthenticated, inaccessible, and unavailable mappings.

Executed hygiene only:

- `node --check apps/web/src/server/auth/dashboard-data.mjs`
- `node --check apps/web/scripts/dashboard-data.test.mjs`
- scoped `git diff --check`

All three checks passed. No tests, database commands, seeds, migrations, lint, typecheck, build, browser walkthrough, contract validation, or external action was run in this checkpoint.

## Decisions and unresolved gates

- D-04 remains in progress and unverified. Optional markup/meeting-reference evidence, notification recipients/channels/timing, and MySQL concurrency validation remain unresolved.
- The deferred bulk pass still needs focused API authorization/exact-revision/history checks, the Web regression, lint/typecheck/build/contract validation, and authenticated English/Arabic synthetic workflow walkthroughs.
- No D-01 appointment rule, CAD provider, approval/sign-off/freeze behavior, or product field was inferred. Unresolved rules remain unavailable.
