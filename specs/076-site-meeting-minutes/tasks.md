# Tasks

## SITE-MEETING-MINUTES-01 — active local planning

- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`.
- **Required source:** BA-E13 AC1–4, retrieved read-only from the owner-approved Notion backlog on 2026-10-27; `specs/076-site-meeting-minutes/spec.md`.
- **Ownership:** Site migration/repository/service/controller/routes/tests; Site OpenAPI/fixture changes; only then session-bound BFF/dashboard and tests; this record.
- **Constraints:** preserve all dirty work; TDD; Site owns only Site tables; no notification, legal-signature, payment, acceptance, or commercial semantics; do not alter the shared MySQL schema.
- **Checks:** focused MySQL RED/GREEN when an isolated database exists; PHPStan/Pint; Site schema/OpenAPI checks; BFF/web checks if reached; `git diff --check`.

### Selected slice rationale

The live task tracker leaves all P0/P1 work either already review-pending, dependent on an excluded unresolved decision, or blocked by the Grade C/D event mapping. BA-E13 is the next non-commercial, non-legal Site vertical with complete outcome requirements. Opaque reference recording deliberately avoids inventing signature validation.

### BA-E13 acceptance coverage status (local automated evidence; owner review remains pending)

| Criterion | Current contract evidence | Runtime/API/dashboard acceptance |
| --- | --- | --- |
| AC01 — issue minutes with meeting facts, owners, dates, required file/signature refs | Issue command/event/schema, immutable MySQL records, issuer and timestamps derived by API, receipt/audit/outbox in the transaction | Covered by focused MySQL feature test and BFF/dashboard issue form; full task still needs owner review |
| AC02 — action owner records evidence/time; remains open until recorded | Current assigned-account and grant check, exact action-owned FileVersion, append-only completion record, server time, scoped projection | Covered by focused MySQL allowed/denied/replay/read tests, dashboard evidence/complete flow, and independent-worker MySQL race test |
| AC03 — changed decision/action preserves original linked follow-up | Follow-up command/event, immutable prior minutes, explicit supersedes reference, new record read, scoped contract history collection | Source now includes `ListScopedSiteMeetingMinutes`, the authenticated history route/BFF, and the dashboard history panel; focused MySQL follow-up coverage is recorded below. Collection/history discovery is present but remains subject to the final bulk verification and broader Site acceptance. |
| AC04 — no contract access means read/change denied without state change | Current contract/handover/grant checks on read and mutations; concealed read and command errors | Covered by focused MySQL denial/revocation tests and private BFF routes; broader Site workflow acceptance remains pending |

### Checkpoint

- [x] Read live task record and BA-E13 source requirements read-only.
- [x] Record the boundary and no-go areas.
- [x] Add database-free issue, action-completion, and linked follow-up command/event schemas, an opaque-reference fixture, and focused Node validation using RED/GREEN.
- [x] Add a scoped read projection contract that keeps open and completed action states distinct and excludes private storage metadata.
- [x] Register the Site meeting read and mutation operations in the aggregate OpenAPI and verify exact phase-to-aggregate equivalence.
- [x] Map Site service/repository/BFF seams and implement the API against a dedicated isolated MySQL schema with failing-first tests.
- [x] Record current contract and database-independent verification; keep E-05/BA-E13 review pending.
- [x] Add session-bound meeting-minute BFF adapters, exact CSRF-protected routes, and a shell-integrated dashboard for issuing/read/follow-up/action-evidence/completion against verified API operations only.
- [x] Add session-bound meeting-minute BFF adapters, exact CSRF-protected routes, and a shell-integrated dashboard for issue/read/follow-up/action-evidence/completion using only verified API operations.
- [x] Independently verify the exact diff, current-grant and exact-version boundaries, isolated MySQL behavior, contract validators, and web build. Record the PHPUnit shared-schema configuration caveat; do not reset or edit the shared test schema.
- [ ] Keep BA-E13/E-05 review pending. A safe Contract-scoped history collection exists and concurrency is independently tested; no account-options directory was added. Broader Site acceptance and the earlier shared-schema PHPUnit invocation's exact before-state remain review concerns.

## SITE-MEETING-ACTION-EVIDENCE-DOWNLOAD-01 — active local brief (2026-10-27)

- **Task ID:** SITE-MEETING-ACTION-EVIDENCE-DOWNLOAD-01. **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree; preserve all prior modified and untracked work.
- **Owned files:** Site meeting evidence delivery controller/service/route and focused feature regression; Site OpenAPI/fixture validation only as required to document the exact read; session-bound Next BFF adapter/route, existing meeting panel, its focused route test; this record and verification evidence.
- **Required contracts:** BA-E13 AC2/AC4 and `specs/076-site-meeting-minutes/spec.md`: completion FileVersions remain opaque, immutable and available only through the current authorised meeting read. The download must recheck current actor/grant/Contract/handover scope, exact meeting/action membership and immutable `site-meeting-action` owner/version; stream through ControlledEvidence private delivery; conceal wrong Contract/action/version or stale/revoked scope; return no storage metadata or public URL; record delivery audit only when the established Site contract requires it.
- **TDD/checks:** start with allowed and denied focused tests using only `blueprint_authority_goal_20261027` through `--no-configuration` (never the default PHPUnit XML); then focused API/Pint/PHPStan, meeting BFF/Web routes, Next typecheck, Site fixture/OpenAPI checks, and `git diff --check`.
- **Next dependency:** owner review and broader Site acceptance remain pending. The follow-up adds no account-options directory, workflow/notification, legal-signature, payment, acceptance, or cross-module behavior.

### Concurrent action completion follow-up (2026-10-27)

- `SITE-MEETING-ACTION-CONCURRENCY-01` adds a real-MySQL independent-process race for two different completion commands targeting one assigned action. One completes; the other receives the standard already-completed outcome. The database contains one completion, receipt, audit and outbox record.
- Evidence is in `specs/077-site-meeting-action-concurrency/verification.md`. This closes only the concurrent competing-write test gap; owner review and BA-E13/E-05 acceptance remain open.

### Local implementation checkpoint (2026-10-27; owner review pending)

- Added one exact private read: `GET /api/v1/contracts/{contractId}/site/meeting-minutes/{meetingMinutesId}/actions/{actionId}/evidence/{fileVersionId}`. It invokes the existing scoped meeting read, requires the current active Site Contract and completed handover, rechecks action membership/completion, and confirms the immutable `site-meeting-action` FileVersion owner, version, project and Contract before opening the ControlledEvidence private stream. Wrong Contract/action/file and revoked scope are uniformly concealed; no list endpoint, object key, storage metadata, public URL, notification, workflow or cross-module write was added.
- The API records Site audit start/completion only after a real nonnegative stream byte count. The session-bound BFF validates the upstream private attachment headers and the dashboard renders download links only for opaque FileVersion IDs in the authorised completed-action projection.
- **Verification:** dedicated DBngin schema `blueprint_authority_goal_20261027` was selected by read-only `SELECT DATABASE()` before `./vendor/bin/phpunit --no-configuration tests/Feature/Site/MeetingMinutesWorkflowTest.php` (explicit isolated MySQL settings): passed `4 tests / 59 assertions`, including allowed stream/private headers/audits plus wrong-version and revoked-grant concealment. The regression was authored before implementation, but its first execution was blocked before application boot by the original DB account, so an executable RED capture is not claimed. Targeted Pint and PHPStan passed (`0` errors). Meeting Site contract test (`1/1`), Site contract suite (`32/32`), Site validator, and all-nine-document OpenAPI lint passed (five existing unrelated Foundation/Tender warnings only). Focused BFF test (`3/3`), Biome, Next typecheck, foundation suite (`101/101`), production build, and `git diff --check` passed.
- **Remaining:** BA-E13/E-05 owner review, account-options directory decision, aggregate phase-integration verification, and overall Site integration remain open. The phase-integration Node wrapper did not yield a final capture in that tool session; it was not treated as passed. Later sections record the meeting-history collection and competing-write test. No task/story is marked Done; no commit, push, merge, deployment, provider activation or production/shared-schema action occurred.

## SITE-PHPSTAN-TEST-TYPES-01 — active local brief (2026-10-27)

- **Task ID:** SITE-PHPSTAN-TEST-TYPES-01. **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree; preserve all prior modified and untracked work.
- **Owned files:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, `apps/api/tests/Feature/Site/MeetingMinutesWorkflowTest.php`, and this task/verification record only.
- **Required boundary:** resolve only the six independently reported PHPStan type findings with minimal test annotations or helper typing. Do not alter production behavior, test assertions, accepted pins, branches, schemas, or AGENTS files.
- **Checks:** capture the exact six PHPStan findings before edits; run `composer analyse`, Pint only on the two test files, and focused MySQL PHPUnit with `--no-configuration` and explicit DBngin root settings against only `blueprint_authority_goal_20261027`; verify the selected database before each PHPUnit run. Run `tests/Feature/Site` if time permits.
- **Next dependency:** any full-file Pint cleanup needs separate scope; keep BA-E13/E-05 and all Site stories review pending.

## SITE-MEETING-MINUTES-HISTORY-01 — active local brief (2026-10-27)

- **Task ID:** SITE-MEETING-MINUTES-HISTORY-01. **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree; preserve all prior changes and do not commit, push, merge, deploy, or change the shared schema.
- **Owned files:** Site meeting summary query/read service/controller/route and focused feature coverage; Site meeting schema/OpenAPI/fixture validator; session-bound history BFF adapter/route and existing meeting dashboard; this task/verification record. A task-local implementation plan is at `docs/superpowers/plans/2026-10-27-site-meeting-minutes-history.md`.
- **Required boundary:** one current-grant collection only for `GET /api/v1/contracts/{contractId}/site/meeting-minutes`. API derives the actor and fails closed for inactive/foreign Contract scope, current-handover, current grant, and current execution appointment. It returns only `ref`, `contractId`, `meetingType`, `meetingDate`, `issuedAt`, and an optional opaque predecessor reference. No account/participant/options endpoint, action/completion behavior, visibility role, evidence/storage metadata, notification, signature, payment, or acceptance behavior is added.

### Local implementation checkpoint (2026-10-27; owner review pending)

- TDD: the focused isolated MySQL history test first failed with the expected `404` because the collection route did not exist; it passed after the scoped Site repository/read/controller route was added. A second RED/GREEN cycle added the history OpenAPI/schema/BFF route, and a third added the persisted dashboard history/reopen link.
- The Site query runs only after exact current Contract, completed current handover, current `site.meeting.read` grant, and `AppointmentRequirement::Execution` checks. It is transaction-free, selects only Site summary columns, filters to the exact current Contract business version, and returns concealed `404` errors for unavailable scope. The BFF maps upstream items to an explicit six-field allowlist before returning private no-store JSON to the browser.
- The dashboard loads `/api/contracts/{contractId}/site-meeting-minutes/history` using the session-bound BFF and creates detail links only from returned opaque minute refs. It has no directory/options or evidence discovery behavior.
- **Remaining:** BA-E13/E-05 owner review and broader Site integration remain open. The repository-wide Biome lint remains red on unrelated current-worktree Tailwind-order diagnostics; targeted lint for the six touched web files passed. Later sections add the missing race test. No task or story is marked Done.
