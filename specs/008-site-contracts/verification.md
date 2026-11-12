# Site fresh verification and integration handoff

## 2026-11-09 manual NCR deadline revision path (coding checkpoint; unverified)

- Added a dedicated contract-scoped deadline-change command for open manual NCRs. A current `site.ncr.deadline.change` grant is required for Owner administrator/CEO/Project Manager or appointed Resident Engineer; the permission is not seeded by default.
- Each change appends an immutable revision with previous/new deadline, actor, role, reason, and time; advances the NCR version; and records audit/outbox history. The original `site_manual_ncrs.deadline_at` remains unchanged. Contractor responses are compared with the latest deadline at submission, and candidate history resolves the deadline effective at each response time.
- The Site UI shows original/current deadlines and revision reasons, and exposes the change form only when the API reports the capability. Penalty calculations and financial effects remain unavailable.
- Source regressions were added for authorized/denied change, stale-version rejection, original-deadline immutability, audit/outbox creation, response-time history, BFF/CSRF path, and EN/AR presentation. Tests, OpenAPI validation, static analysis, typecheck, build, and browser walkthrough have not been run; include this slice in the coordinated bulk verification.

## 2026-11-09 Site inbox system-title localization and authored-title safety (coding checkpoint; unverified)

- Fixed API-generated notices now persist an allow-listed `systemNoticeCode`, which the active Site command-center maps to English/Arabic display copy. The code is accepted only with its canonical fixed producer title and is carried through the Site inbox API, BFF, and stream payload.
- Authored inspection, RFI, drawing, NCR, and meeting titles persist with a null code and remain unchanged inside `bdi` with automatic direction, including when an authored title exactly equals a system title. Notification targets, source binding, inbox scope, and mutation behavior are unchanged.
- Focused source regressions cover code projection, the complete fixed-title map, both locale dictionaries, and exact-title collision fallback. No tests, checks, browser review, or delivery action was run in this checkpoint.

## 2026-11-09 reassignment notification state and appointment binding (coding checkpoint; unverified)

- Reassignment notices authorize `site.ir.claim` against the live `claimed` state, rather than the generic submitted-state mapping.
- The recipient's active execution appointment must equal both the reassignment and current claim appointment IDs; replacement appointments suppress the stale notice.
- Focused regression covers submitted-only denial, claimed-only allowance, and appointment replacement suppression. No automated verification was run in this checkpoint.

## 2026-11-09 manual NCR response notice source binding (coding checkpoint; unverified)

- The existing direct notice to the exact Resident Engineer who raised a manual NCR is now bound to the immutable Contractor response (`site.manual-ncr-response`, response ID and business version). Inbox reads re-resolve the response, its current manual NCR, exact Contract/project/version, original issuer, Resident Engineer role, execution appointment, discipline grant, and current open lifecycle state.
- A stale source version, a response superseded by a later response, or a response already consumed by a Consultant decision is concealed rather than displayed. The notification stores only the existing static title and safe target; response text, evidence, deadline and payment facts remain out.
- `SiteRfiTest` now has source regressions for the exact tuple, visible current notice, source-version suppression, and suppression after `further-instructions`. No tests, checks, validators, build, browser review, or delivery relay were run; bulk verification and owner review remain pending.

## SITE-EVIDENCE-AND-DRAWING-HISTORY-01 — evidence previews and Contractor drawing history (2026-11-02; local)

- Extended SiteEvidencePreview to RFI question/answer attachments, daily-report photos, and completed meeting-action evidence using existing protected BFF routes only. No new file-download route was created.
- Added a read-only Contractor drawing-series history for exact prior rejected/revise-and-resubmit decisions, including consumed parents, scoped server-side to the current Contractor, active Site-ready Contract, completed handover, and current discipline authority. No mutation or legal/signature meaning was added.
- apps/api: php artisan test --filter=test_contractor_drawing_history_lists_consumed_negative_reviews_with_exact_versions_and_never_mutates — 1 test / 14 assertions passed.
- apps/web: node --test scripts/site-contractor-drawing.test.mjs scripts/site-evidence-history-previews.test.mjs scripts/site-evidence-preview.test.mjs scripts/site-meeting-minutes-routes.test.mjs scripts/site-period-report.test.mjs — 18/18 passed; npm run typecheck and npm run build passed.
- contracts: node --test scripts/validate-site.test.mjs scripts/lint-openapi.test.mjs — 41/41 passed; node scripts/validate-site.mjs and npm run lint:openapi passed.
- Changed-file Biome (13 Web files), changed-file Pint, focused PHPStan (0 errors), and git diff --check passed. Fresh independent review passed and fixed two presentation issues; affected checks passed after the fixes.
- contracts npm run validate remains failed on four PL-01 evidence coverage references (stale accepted revision and three stale/fabricated API operation references); these PL-01 files are unchanged from base. No authenticated browser walkthrough was performed. Seaf review and aggregate Site acceptance remain pending.

## SITE-EVIDENCE-PREVIEW-01 — protected Site evidence previews (2026-11-01; local, owner review pending)

- Added client-side previews to authorized Site inspection and NCR surfaces, reusing existing session-bound protected evidence routes. The viewer accepts only signature-verified PDF/JPEG/PNG/WebP, requires same-origin responses with `application/octet-stream`, `nosniff` and `no-store`, limits streamed bytes to 20 MiB, and revokes object URLs on close and unmount. Unsupported and oversized files keep an open/download fallback.
- English and Arabic strings use the dashboard locale dictionaries. No API contract, authorization rule, or protected route changed.
- `node --test scripts/site-evidence-preview.test.mjs` — 4 passed. Changed-file Biome, `npm run typecheck`, `npm run build`, and `git diff --check` passed.
- A fresh independent verification worker reviewed the diff and focused checks; PASS with no confirmed issues or fixes. No authenticated runtime/browser walkthrough was performed.
- Seaf review and aggregate Site acceptance remain open. Existing Grade C/D decision evidence remains ID-only because this slice found no protected download route for those decision-photo pins. No story is marked Done.

## 2026-10-28 Site records coverage refresh (local; owner review pending)

- Re-ran the current MySQL Site suites on DBngin: `SiteRfiTest.php`, `MeetingMinutesWorkflowTest.php`, and `DailyProgressReportTest.php` — **33 tests / 284 assertions passed**. A focused `ExecutionAppointmentLookupTest.php` daily-report subset passed **9 tests / 78 assertions**.
- Re-ran the current web Site adapter checks: `node --test scripts/dashboard-data.test.mjs scripts/site-dashboard-routes.test.mjs scripts/site-daily-report-routes.test.mjs scripts/site-meeting-minutes-routes.test.mjs` — **133/133 passed**.
- Site fixture/OpenAPI checks: `node --test scripts/validate-site.test.mjs scripts/validate-site-meeting-minutes.test.mjs scripts/validate-site-rfi-openapi.test.mjs` — **37/37 passed**; `node scripts/validate-site.mjs` passed; OpenAPI lint passed for all nine documents with the existing health `4XX` warning and local Node 20 deprecation notice.
- Corrected the Contractor drawing aggregate OpenAPI test to check the registered `/api/v1`-prefixed aggregate path. The API route was already registered; no product route or contract behavior changed.
- Current-state correction: BA-E11 RFI, BA-E12 Daily Reports, and BA-E13 Meeting Minutes have substantial persisted API/dashboard implementations and focused evidence; the older matrix's `G` entries were stale. Their status remains **Partial** pending end-to-end browser and owner acceptance. RFI notification delivery remains unresolved; meeting-minute signature fields have no legal-signature effect; daily-report Contractor history is limited by its current read scope. No story is marked Done.


## 2026-10-28 Consultant queue deadline facts (local implementation; owner review pending)

- The Consultant inspection queue now shows the server-persisted submission timestamp and exact stored deadline. When `due_at` is null it states “Deadline not configured”; the screen does not derive SLA hours, remaining time, or breach status.
- The API already returns these source facts and keeps the queue restricted to active Consultant appointment/grant scope. No API, database, role, or deadline policy changed. Existing repository order remains oldest submission first.
- RED: the new dashboard route test failed because the queue did not render `submitted_at` or `due_at`.
- GREEN: `node --test scripts/site-dashboard-routes.test.mjs scripts/dashboard-data.test.mjs` — passed, `124/124`; focused Biome and `npm run typecheck` passed.
- The UI can display a persisted deadline, but current submission writes `due_at = null`; runtime SLA configuration, remaining-time priority, owner-verified outage records, escalation, and notification delivery remain open. No story marked Done; owner review pending.


## 2026-10-27 Grade A/B signed-quantity enforcement (local evidence; review pending)

- Signed Contract work items now expose an immutable nullable `contracted_quantity` decimal. A/B runtime decisions fail closed without it. Each decision locks the exact current work-item row and compares the new quantity plus all previously accepted quantities for that contract/version/item inside the same MySQL transaction; excess returns `QUANTITY_LIMIT_EXCEEDED` with no grade, quantity, audit, or outbox write. DB guards reject nonpositive signed/accepted quantities and impossible individual accepted quantities.
- Grade A and B share the existing grade route and enforce their distinct scoped grants. Both create an immutable grade decision and payable accepted-quantity record, mark the IR accepted, and write the idempotency receipt, audit, and transactional outbox event. Grade B additionally records an open condition assigned to the awarded Contractor and returns the visible warning; it does not create an NCR. Grade C/D behavior remains unchanged.
- The scoped Consultant read exposes the exact signed quantity cap and accepted-to-date amount, while authorized inspection readers receive Grade A/B outcome and Grade B condition facts. The Next.js form accepts the quantity and explains that the server checks the remaining amount; it does not calculate or authorize the cap in the browser.
- MySQL: `DB_CONNECTION=mysql DB_DATABASE=blueprint_authority_platform_test php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='grade_[ab]_'` — passed, `4 tests / 37 assertions`. It covers over-limit A, within-limit A, missing signed quantity, Grade B accepted/payable state, visible open condition, accepted quantity and scoped quantity-limit projection. Before the slice, the excess-quantity regression failed with `400` because Grade A had no runtime implementation instead of the required `409 QUANTITY_LIMIT_EXCEEDED`.
- Web: `node --test scripts/dashboard-data.test.mjs scripts/site-dashboard-routes.test.mjs` — passed, `114/114`; `npm run typecheck` completed with no diagnostics. Contracts: `npm run lint:openapi -- --file openapi/phases/site.yaml` passed, and `node scripts/validate-phase-integration.mjs` passed. The broader `npm test` result was `400/403`; three failures were the existing aggregate operation-count mismatch and stale/fabricated Tender pins. Its Site bundle failure came from duplicate projection schemas introduced during this slice; those duplicates were removed, then Site OpenAPI lint and the phase integration validator passed. The focused phase-integration test rerun remains in progress.
- **Not accepted/done:** no full API suite rerun after this slice, no Contract work-item authoring/amendment/signature flow, no Grade B condition closure authority, and no full Site or payment acceptance. Owner review remains pending. No story is marked Done; no push, merge, deployment, provider activation, or real payment occurred.

## 2026-10-27 Contractor drawing dashboard partial source read (review pending)

- The serial focused MySQL drawing-options/upload regressions passed (`2 tests / 7 assertions`); the options test had the expected missing-route RED. Targeted Pint and PHPStan (`0 errors`) passed; `git diff --check` passed. Review, dashboard, OpenAPI and end-to-end selectability verification remain open. No story is Done.

## 2026-10-27 Contractor inspection-request history (local evidence; review pending)

- `GET /api/v1/contracts/{contractId}/site/my-inspection-requests` keeps the candidate query to the current active awarded Contractor account and exact Contract/project. Every candidate then uses `ReadScopedSiteInspection`; revocation, record-state restrictions, inactive account/company, unavailable Contract, changed Contract version, incomplete handover, and out-of-scope data are concealed rather than projected.
- The endpoint returns the stored `submittedAt` and stored nullable `dueAt`; it does not calculate a deadline. The session-bound dashboard BFF exposes only the server projection, and the history card links the existing scoped detail route. The signed-Contract work-item and exact current Consultant-approved Contractor-drawing/Design-revision source boundaries are unchanged.
- From `apps/api/`: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_contractor_history_lists_only_own_currently_authorized_requests_and_stored_deadlines'` — passed, `1 test / 13 assertions`. It covers own-actor selection, persisted submission/deadline projection, the null-deadline case, and revoked grant concealment. The complete serial `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` passed (`52 tests / 670 assertions`); no parallel MySQL feature run was used.
- Targeted API static checks passed: `./vendor/bin/pint --test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`; `./vendor/bin/phpstan analyse app/Modules/Site/Services/ListMySiteInspectionRequests.php app/Modules/Site/Repositories/Contracts/SiteInspectionRepository.php app/Modules/Site/Repositories/Eloquent/EloquentSiteInspectionRepository.php --no-progress --memory-limit=1G` — `0 errors`.
- From `apps/web/`: `node --test scripts/dashboard-data.test.mjs scripts/site-dashboard-routes.test.mjs` — passed, `104/104`; focused `npx biome check` passed; `npm run typecheck` passed. Two old scoped-detail fixtures initially failed because their mocked `InspectionRequestRead` objects lacked the required persisted `submittedAt`/`dueAt` fields; the fixtures were corrected, with no runtime scope or authority change.
- Fresh independent verification reran the focused MySQL history test (`1 test / 13 assertions`), the full dashboard data and Site route tests (`104/104`), focused Biome, Next typecheck, and `git diff --check`; all passed. The verifier fixed one formatting-only Biome issue in the timestamp parser and reran the checks. No PHPUnit/Artisan test process remained.
- From `contracts/`: `node --test scripts/validate-site.test.mjs` — passed, `31/31`; `node scripts/validate-site.mjs` — passed; `npm run lint:openapi` — passed for all nine public documents with the five existing unrelated Foundation/Tender warnings. These Node checks ran under the available Node `v20.20.2`; the repository's Node 22 runtime remains the required CI/runtime baseline.
- Owner review remains pending; no story is marked Done. No commit, push, merge, deployment, provider activation, real payment, accepted-evidence-pin edit, or deadline/SLA policy change occurred.

## 2026-10-27 Grade C correction evidence download (local evidence; not owner-accepted)

- Added `GET /api/v1/contracts/{contractId}/site/inspections/{inspectionId}/correction-follow-ups/{correctionId}/evidence/{fileVersionId}` plus aggregate OpenAPI registration and an authenticated session-bound Next.js download route linked from the Site inspection detail page.
- The API checks the active Site-available Contract and completed current handover, confirms the correction is the parent’s projected follow-up, reuses scoped inspection-read authorization, checks exact FileVersion membership and correction business-version ownership, verifies the private object checksum, and records start/completion audit rows. Foreign and inaccessible evidence remains a concealed 404.
- Independent review found that `fpassthru()` may return `false`, which PHP could coerce to `0` and log as a successful download. RED tests reproduced that audit on the original, Grade C, Grade D response, manual NCR and Site RFI download paths. All five service callbacks now accept completion only for a real nonnegative integer byte count. Focused real-MySQL original/correction downloads and failed-stream regressions passed (`4 tests / 41 assertions`).
- The focused original/correction download and false-stream regression set passed (`4 tests / 41 assertions`); the final full serial MySQL `ExecutionAppointmentLookupTest.php` passed (`51 tests / 657 assertions`). Dashboard data and Site route tests passed (`104/104`), Next typecheck and Biome passed, PHPStan passed (`0 errors`), Pint passed, OpenAPI lint passed for all nine documents, Site fixture and phase-integration tests passed (`39/39`), and `git diff --check` passed.
- This is a local review checkpoint. Owner review, other Site behaviors, quantity/allocation policy, linked Grade D redo/closure, full integration and overall acceptance remain open. No story is marked Done; no commit, push, merge, deployment, provider activation, or real payment occurred.

This file records **contract-fixture coverage only**. C means the named rule is derived by `validateSiteContracts` and tested with at least one corrupt/denied variant; P means a relevant fact/ref is modeled but the full AC behavior is not; G means there is no executable assertion. None of these marks a persisted service, a completed story, a delivered notification, an IPC certification, or owner acceptance.

## SITE-GRADE-D-NCR-01 local runtime evidence (2026-10-27; not owner-accepted)

- Focused MySQL RED received `400` where Grade D expected `201` before the new branch existed. GREEN: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_(appointed_consultant_records_grade_d_with_one_linked_ncr_and_exact_consultant_evidence|grade_d_replays_only_the_exact_command_and_keeps_decision_and_ncr_immutable)'` passed, `2 tests / 30 assertions`.
- Serial `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --no-output` and `./vendor/bin/phpunit --no-output` passed, each verified by a marker written only after zero exit. The first serial Site run exposed the obsolete Grade C table-absence assertion after this slice introduced `site_ncrs`; it was updated to prove Grade C writes zero rows, retaining correction-only semantics. No PHPUnit process remained.
- Pint, PHPStan (0 errors), Node 22.23.2 Site tests (31/31), Site fixture validation, Site OpenAPI lint, and `git diff --check` passed. Grade D atomically creates one immutable linked NCR with exact source/evidence links and no quantity. Severity, corrective action, deadline/SLA, payment/hold, penalties, response/closure, delivery/UI, aggregate registration, accepted evidence pins, and owner acceptance remain unimplemented.

## SITE-GRADE-A-B-QUANTITY-01 blocker (2026-10-27)

`2026_10_27_085000_create_contract_work_items_table.php`, `ContractWorkItemSnapshot`, and `EloquentSiteContractSourceReader` expose no quantity, remaining allocation, cumulative accepted amount, or reservation field; only an optional unit accompanies the exact Contract item source. The approved Site spec/fixture also names canonical quantity/correction-chain identity and reservations as unresolved. The required A/B accepted-quantity transaction therefore cannot safely enforce the requested exact current remaining allowable amount. No implementation or contract mutation was made; an owner decision must select an authoritative signed quantity source and allocation/concurrency semantics, or explicitly permit non-cumulative quantity recording.

## SITE-DASHBOARD-WORKFLOW-01 initial partial backend checkpoint (2026-10-27; historical, superseded)

At this earlier checkpoint, `GET /site/inspection-requests/{inspectionRequestId}?projectId=&contractId=` supplied the scoped IR projection, exact drawing/version ref, opaque evidence FileVersion IDs, assigned claim, decision/NCR, and Grade C follow-up. The service establishes active Contract/project scope, current account/home company, Contractor submitter or Consultant assignee, and current appointment/grant before emitting that projection; out-of-scope access is a safe 404. Grade C/D accept only opaque `inspectionPhotoFileVersionIds`; a claimed-IR multipart photo upload derives actor, company, project/contract scope, `inspection-evidence` owner, and exact claimed business version server-side before returning an opaque FileVersion ID. Its C/D resolver verifies the exact server-owned binding. The BFF and dashboard were pending then; later checkpoints below record the completed local detail, queue/claim, and Contractor-submit dashboard connections. No browser authority fields, A/B quantity UI, storage keys, or accepted-pin change was added.

## SITE-DASHBOARD-WORKFLOW-01 local dashboard completion verification (2026-10-27; not owner-accepted)

- The Site detail BFF validates all route UUIDs, returns 404 for concealed/inaccessible scope, and exposes only a parsed allowlist of the API projection. It rejects malformed external data instead of passing it to the server component. The Grade BFF requires same-origin double-submit CSRF, one exact allowlisted payload shape, positive integer versions, nonblank bounded reason, one or more unique opaque UUID photo IDs, and maps denied/inaccessible outcomes to 403/404. It accepts no company, role, grant, actor, evidence-owner, owner-version, storage-key, or uploader input.
- `POST /api/contracts/{contractId}/site-inspections/{inspectionId}/photos` requires CSRF, an opaque session, valid route/idempotency UUIDs, multipart content, and exactly one `file` entry. It calls the existing server-bound upload API and returns only `{ status: "uploaded", fileVersionId }`. The browser form follows upload-before-grade, preserves command IDs for ambiguous retries, and refreshes the detail after a committed Grade C or D result.
- From `apps/web/` with `/opt/homebrew/opt/node@22/bin` first on `PATH` (`node --version` = `v22.23.2`): `node --test scripts/site-dashboard-routes.test.mjs scripts/dashboard-data.test.mjs` — passed, `69/69`; `npm run typecheck` — passed; focused `npx biome lint` on all changed Site dashboard files — passed with no diagnostics.
- From `contracts/` under Node 22.23.2: `node --test scripts/validate-site.test.mjs` — passed, `31/31`; `node scripts/validate-site.mjs` — passed; `npm run lint:openapi -- --file openapi/phases/site.yaml` — exit 0. The aggregate lint walk retained five existing Foundation/Tender warnings; Site validated without warnings.
- From `apps/web/` under Node 22.23.2: `npm run lint` — exit 0, but reported `13` warnings and `610` informational Tailwind-order diagnostics across unrelated existing files. The changed-file lint above was clean. `git diff --check` — passed.
- From `apps/api/`, focused serial MySQL: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed, `31 tests / 388 assertions`; followed by `./vendor/bin/phpunit tests/Feature/Contracts/ContractSiteHandoverTest.php` — passed, `6 tests / 112 assertions`. The subsequent process check found no PHPUnit process. No database reset, source/pin edit, or acceptance-state change was performed.
- Remaining gap: Contractor correction resubmission has a safe backend command but no Contractor-scoped evidence-upload path, so the dashboard exposes no unsafe resubmit control. A/B acceptance quantity remains deliberately absent pending signed Contract quantity/allocation and reservation rules. Owner review remains open; no story is Done.

## SITE-CORRECTION-EVIDENCE-UPLOAD-01 active local verification (2026-10-27; not owner-accepted)

- Added the API route/controller/service and Site OpenAPI surface for one Contractor correction-evidence file against the existing Grade C follow-up. The browser/API caller can supply only multipart `file` bytes and an idempotency key. The service derives all authority, scope, owner, and the next business version from the locked follow-up; Controlled Evidence persists its append-only original FileVersion before the existing resubmission command later references it.
- `php -l` passed for the new service, controller, and route file. Under Node 22.23.2, Site OpenAPI lint completed successfully; the aggregate walk emitted the existing five Foundation/Tender warnings, with no Site warning.
- From `apps/api/`, focused real-MySQL: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_(contractor_uploads_correction_evidence_for_the_exact_next_follow_up_version|correction_evidence_upload_denies_foreign_revoked_and_stale_follow_ups)'` — passed, `2 tests / 19 assertions`. It covers the exact Contractor-owned next-version FileVersion, foreign/revoked/stale denial, same-command replay, and database immutability.
- From `apps/api/`, complete serial Site feature file: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed, `33 tests / 407 assertions` in `84.791` seconds; the subsequent process check found no PHPUnit process.
- Targeted `./vendor/bin/pint --test` and `./vendor/bin/phpstan analyse --no-progress --memory-limit=1G` passed with `0` PHPStan errors. Under Node 22.23.2, the Site fixture validator passed. `git diff --check` passed and the final process check found no PHPUnit process. Owner review remains open; no story is Done.
- From `apps/web/` under Node 22.23.2 (`v22.23.2`): `node --test scripts/site-correction-evidence-route.test.mjs` — passed, `2/2`; `npm run typecheck` — passed; focused `npx biome lint` checked the new route, adapter, BFF, and regression file with no diagnostics; `git diff --check` — passed. The authenticated browser boundary requires trusted origin/CSRF, session, UUID route and idempotency context, multipart with exactly one `file`, and returns only an opaque FileVersion ID. The existing OpenAPI contract declares generic binary content without an approved MIME or size threshold, so this boundary intentionally does not invent either restriction.
- The authenticated correction-resubmission BFF accepts only `{ commandId, businessVersion, evidenceFileVersionIds }`; it constructs the OpenAPI-required target/Contract envelope server-side and sets the API-required Idempotency-Key and exact If-Match version. Under Node 22.23.2, `node --test scripts/dashboard-data.test.mjs scripts/site-correction-resubmission-route.test.mjs` passed `70/70`; `npm run test:foundation` passed `80/80`; `npm run typecheck`, focused `npx biome lint`, and `git diff --check` passed. No UI or acceptance-state change was made.
- The scoped inspection projection now emits the linked follow-up reference and a server-derived `canResubmit` capability only after the existing original-Contractor authority check. The client form uses that capability to gate upload → opaque FileVersion ID → resubmission, refreshes on success, and shows safe errors for stale, revoked, invalid, or unconfirmed outcomes. Under Node 22.23.2, focused UI/data/route tests passed `72/72`, typecheck and focused Biome lint passed, and `git diff --check` passed. No acceptance-state change was made.

## Exact acceptance-criterion matrix

| Story | Individual AC → assertion or gap | Task / gate |
| --- | --- | --- |
| BA-E01 | AC1 **P** `SITE-IR-SUBMIT` checks contract, work item, grid, activity, discipline, submitter, handover, field drawing and event. A nullable immutable integer sequence per exact Contract is now allocated under the Contract lock for new submissions and Grade C correction IRs; exact replay retains the stored number. API/Web regression sources are added but deferred to bulk verification. AC2 **C** required fields and exact drawing contract/revision/evidence corruption tests deny. AC3 **P** scoped Contractor inspection history links to detail, exposes persisted numbers, and projects the authorized correction chain with exact decision, quantity and evidence references; API/Web source coverage exists, with runtime verification deferred. AC4 **P** Contractor form returns the server-issued number and an eligible Consultant queue shows it; stored deadline remains visible or “Deadline not configured,” while broader E-01 acceptance remains open. | E-01; G3 |
| BA-E02 | AC1 **P** a scoped `site.ir.claim` checks open submitted state, active Consultant execution grant, appointment, discipline and predecessor release; submission now stores one in-app `assigned` notification for each eligible appointed Site Engineer, linking the exact inspection and rechecking current authority on inbox reads. Regression sources cover discipline filtering, exact scope, idempotent replay, revoked-grant visibility and rollback cleanup; no checks have been run in this coding batch. AC2 **C** `checkSla` counts continuous hours, including overnight, and only Owner-verified pinned outage time; corrupt verifier/duration/deadline tests deny. AC3 **P** Consultant open-task queue preserves FIFO server order by default and now offers a per-session “Soonest deadline” view, using adjusted deadline then submitted time/ID; missing deadlines sort last. This is a local display choice only and does not implement a Contract-configured priority policy. AC4 **C** wrong grant, company, appointment, discipline, existing claim or unreleased predecessor denies claim/grade. | E-01; G3 |
| BA-E03 | AC1 **C** `GradeDecision` binds IR, inspector, inspection time, exact drawing, linked Consultant-owned inspection photo and missing-location warning. AC2 **C** A permits no reason; B/C/D require one. AC3 **C** distinct immutable grade ref and same-target completed-command denial; no grade-edit command. AC4 **P** the submitting Contractor receives the existing exact-decision notice; the currently designated Owner Project Manager receives a generic in-app outcome notice for Grade A/B/C only when the current handover and exact-Contract `site.ncr.read` grant remain valid. Owner inbox reads revalidate the exact decision, resulting IR state, Contract, handover designation and current grant. Grade D already uses its designated-party notification path. Runtime and bilingual UI checks are deferred; external delivery remains absent. | E-02 |
| BA-E04 | AC1 **P** `SITE-GRADE-A` publishes accepted decision, guarded IR state change and verified-quantity refs; it records a source-bound internal in-app notice for the exact submitting Contractor account and a generic outcome notice for the current designated Owner Project Manager when current Contract-scoped `site.ncr.read` authority exists. Inbox reads recheck the exact accepted IR, decision, Contract, handover designation, recipient and current grant. Other recipients and external delivery are not enabled. AC2 **P** exact operative and quantity refs are exposed for IPC consumption; IPC selection is outside this slice. AC3 **G** consumed balance and duplicate claim rejection are not modeled. AC4 **C** grade result has no payment/certification effect or field; external transfer remains separate. | E-02; G4, F-01 consumer |
| BA-E05 | AC1 **P** `SITE-GRADE-B` has accepted-with-conditions outcome, reason, open condition and responsible company; linked later closure evidence is absent. AC2 **P** warning is retained; actual follow-on work action is absent. AC3 **P** result exposes accepted quantity and warning; IPC/QS logged warning and certification path are absent. AC4 **G** B-condition closure authority and command are unresolved. | E-02; G4 |
| BA-E06 | AC1 **C** `SITE-GRADE-C` records failed decision and guarded state change, original reason and `correctionIrRef` whose predecessor is the original IR; no quantity. AC2 **P** the existing `test_grade_c_follow_up_requires_its_own_accepted_grade_before_it_can_supply_payment_quantity` source covers C → distinct linked correction IR → Contractor evidence/resubmission → separate Grade A and accepted quantity; runtime result is deferred. AC3 **C** C cannot link or emit an automatic NCR. AC4 **P** the same source covers the linked follow-up and separate accepted grade; no runtime result claimed. | E-03; G4 |
| BA-E07 | AC1 **P** D decision and origin-matched NCR are persisted atomically with severity/redo facts; runtime lifecycle evidence remains incomplete. AC2 **P** a Grade D transition writes source-bound internal in-app intents for the exact signed-handover RE, Contractor and Owner designees only when each retains its exact `site.ncr.read` authority; the grading Site Engineer remains decision attribution. Materialization/read rechecks the full source, scope, role and appointment chain. External delivery and full acceptance remain incomplete; D is excluded from accepted quantity. AC3 **P** `test_contractor_site_manager_can_append_an_exact_evidence_response_to_a_grade_d_ncr` covers a new IR explicitly linked to the Grade D NCR, denial of closure while the redo is merely submitted, a separate exact Grade A decision, and closure linked to its accepted quantity; implementation and test source exist, but execution remains deferred to the bulk pass. AC4 **P** immutable D decision/evidence and one retry are retained; the authorized inspection detail projects all ordered Contractor responses and Consultant decisions with exact response links and versioned evidence IDs. API/Web regression sources are present; execution remains deferred to the bulk pass. | E-03; G4 |
| BA-E08 | AC1 **P** `inspectionClocks` derive original/adjusted due and overdue state; the scheduled scanner materializes current-grant-scoped overdue notices for open inspection and NCR owners, but runtime/scheduler evidence remains deferred. AC2 **P** the four continuous-hour RE response window is derived; `site.ir.reassign` transfers a claimed IR to another currently appointed Engineer and starts that replacement's fresh four-hour response window while retaining the inspection's original due facts; runtime checks are deferred. AC3 **P** one immutable consultant-attributed `breachRef` follows window expiry and now creates a source-bound in-app notice for the current responsible RE, or current eligible RE claim candidates when the IR remains unclaimed; inbox reads recheck the exact breach, current appointment, assignment and grant. The stable notice code is included in the Site OpenAPI enum and strict web inbox parser, with EN/AR display copy. Regression sources were added but not run. AC4 **P** the Owner exact-Contract read history keeps each immutable breach visible after a later exact-IR A/B/C/D grade, with decision time; API/Web regressions and bilingual browser review remain queued for bulk verification. | E-01; P-02 |
| BA-E09 | AC1 **P** the independent manual NCR command persists location, description, severity, corrective action, deadline and exact pinned evidence; runtime checks remain deferred. AC2 **P** authorized Contract-scoped NCR list/detail projects current state and age facts; runtime checks remain deferred. AC3 **P** a Project-scoped immutable configuration now stores exact manual-NCR severity labels and an alert count threshold together; both remain unset by default, and the dashboard emits the linked alert only after an Owner configures both. Regression sources exist but have not run. AC4 **P** the independent NCR and Contractor response use separate immutable refs; an appointed RE raise command is implemented in `RaiseManualSiteNcr` and covered by the unrun `test_resident_engineer_can_raise_an_independent_manual_ncr_with_exact_evidence_and_idempotency` source. A manual-NCR follow-up inspection/correction sequence remains absent and depends on the unresolved rule identifying which corrective actions require reinspection. | E-04 |
| BA-E10 | AC1 **P** `NcrResponse` binds the Contractor Site Manager, action, completion/submission times, exact evidence and late flag; response remains separate from decision. AC2 **P** Consultant `further-instructions` leaves the NCR open; reasoned closure is a separate decision against the latest exact response. Regression now denies closure against an older response after a newer Contractor response, with the NCR still open and no decision added. AC3 **P** manual and Grade D NCR closure cannot publish accepted quantity; the manual-NCR source compares payment-eligible quantities before/after closure and confirms closure alone does not change payment eligibility. Grade D closure references an already accepted Grade A redo quantity and creates no quantity/payment record. AC4 **P** Grade D response → linked redo IR → Grade A → explicit closure is implemented; API regression source covers denial before acceptance and closure after it. Runtime checks remain deferred. | E-04 |
| BA-E11 | AC1–AC4 **P** immutable Contractor question, scoped Document Controller routing, appointed Design answer against the exact approved revision, private exact-version attachments/history, and explicit answer-linked new IR are implemented. `SiteRfiTest::test_exact_appointed_design_consultant_issues_an_immutable_answer_against_current_revision` checks answer update/delete rejection; `ExecutionAppointmentLookupTest::test_rfi_reinspection_follow_up_requires_its_exact_answer_and_generic_inspections_remain_unrelated` checks missing/wrong answer-version denial, exact linked IR creation, and that an unrelated IR does not satisfy the RFI follow-up. Notification delivery, live browser acceptance, and Owner acceptance remain open. No RFI result grants inspection or payment acceptance. | E-05 |
| BA-E12 | AC1–AC4 **P** server-authored complete reports, retained incomplete drafts, exact photo pins, scoped Owner/Consultant reads, and linked immutable corrections are implemented and regression-tested. `ExecutionAppointmentLookupTest::test_daily_report_correction_creates_a_linked_immutable_issued_version` checks the next business version, source linkage, correction reason, and rejection of mutation to the original issued report. A local Contractor read slice now scopes issued list/detail/photo reads to the awarded company and exact current grant; its new MySQL regression sources are not run yet. Live browser/Owner acceptance remains open. Reports do not grant inspection or payment acceptance. | E-05 |
| BA-E13 | AC1–AC4 **P** immutable issued minutes and linked follow-ups, scoped history, assigned action completion with exact evidence, and MySQL concurrency control are implemented and regression-tested. `MeetingMinutesWorkflowTest::test_resident_engineer_issues_immutable_minutes_with_open_action_audit_and_outbox` checks issued-record mutation denial; `MeetingMinutesWorkflowTest::test_changed_decision_creates_a_linked_follow_up_without_changing_the_original` checks the immutable source remains unchanged and the replacement points to its exact source version. Live browser/Owner acceptance remains open. Stored signature facts have no legal-signature effect. | E-05 |
| BA-E14 | AC1 **C** immutable `GradeDispute` receipt binds original C/D decision, reason, exact evidence, submitting Contractor Site Manager, and submission time; current intake and receipt regressions cover C/D. AC2 **P** appointed RE can append a reasoned uphold/overturn decision against the exact original decision and pinned evidence; a source-bound in-app notice is recorded. AC3 **P** Contractor escalation is required after RE uphold; Owner CEO appends a reasoned final decision linked to that exact escalation and now records a generic in-app notice for the submitting Contractor. AC4 **P** original C/D grade remains unchanged; an overturn is a new operative dispute-action reference and creates no accepted quantity. The authorized history read now projects both the original and current operative decision reference; the EN/AR timeline displays the exact operative reference. API lifecycle source and EN/AR action/history UI exist. Regression sources cover Grade D RE adjudication, exact Owner-final notice visibility, retention of the original reference after an upheld RE review, exact Owner-overturn operative reference, and suppression after source-version corruption or Contractor grant revocation; they are unrun. Full current-source bulk verification and browser acceptance remain pending. | E-06 |
| BA-E15 | AC1 **P** immutable Contractor-proposed inclusive windows now feed a cross-Contract overlap projection requiring current Active/Site-available Contracts, exact completed handovers, open IR states, same exact location, distinct awarded Contractor companies, intersecting windows, and current RE appointments on both Contracts. AC2 **P** the Owner CEO release record remains immutable and pinned to the exact dependent child; a distinct append-only RE sequence/joint-inspection/release-condition record now binds both exact overlap references and separate Contractor instructions. AC3 **P** the project RE workspace lists only coordination facts and never projects another Contractor's evidence or bid content; Contractor history returns only the addressed company's own instruction. AC4 **P** the existing exact-child release gate still blocks correction evidence, resubmission, claim, reassignment and grading until release; once released, guarded successors of that exact child may proceed. Matcher and private-projection regression sources are added, but no runtime verification or bilingual browser walkthrough has run. The coordination record itself does not release the child, change assignment/grade/SLA, or affect payment. | E-06 |
| BA-E17 | AC1 **C** C decision requires the not-ready reason and has failed/nonpayable outcome. AC2 **C** correction IR links original and C alone creates no NCR. AC3 **P** `PrematureIrHistory` links exact C decision/reason without a deduction field; performance calculation absent. AC4 **P** the existing correction-lineage source covers later resubmission and Grade A acceptance on the linked follow-up IR; runtime result is deferred. | E-03 |
| G3 | **C** active exact contract revision, separate Owner/Contractor/Consultant companies, current appointment, same-version three-party completed handover, eligible field drawing and grant permit submission with programme baseline `pending`; missing/wrong variants deny. | M-05 → E-01 |
| G4 | **P** A/B have separate verified-quantity and operative-decision refs, B condition stays visible, C/D have no quantity; consumed-balance duplicate prevention remains F-01. | E-02/E-03 → F-01 |

BA-E16 dashboards are outside this PL-01 Site slice. `provenance.sourceCriteria` and transition `sourceRefs` are source pointers, never coverage evidence by themselves. The matrix above maps each individual AC to the exact modeled assertion or gap.

## Source, wire and integration IDs

- Schema IDs: `https://blueprint-authority.local/contracts/site-contracts/v1` and `https://blueprint-authority.local/contracts/site-fixture/v1`; synthetic fixture `FX-SITE-001`. Shared exact refs: `workflow-common/v1`, `event-envelope/v2`, `identity/v1`, `project/v1`, `scope-grant/v2`.
- Internal events: producer `site-contract` version `1.0.0`, `workflow.transition.committed`, schema version 2. Submission uses the new IR revision as `payload.result`; grades use immutable `inspection-grade` refs; closure uses the new NCR revision. `stateChanges` derive the guarded next state and independent business/concurrency increments. Full source/evidence pins remain internal and exact. No new shared event type or payload field was added.
- Public standalone API: `contracts/openapi/phases/site.yaml`. Bodies carry exact application FileVersion IDs and source selectors; current actor/grant, fingerprint, If-Match concurrency version and full storage pin are resolved server-side. Public selectors reject `objectVersionId`, checksum, bucket/URL/token, actor/company/grant and input fingerprint. OpenAPI examples are schema-validated in the Site test.
- Contracts supplies active contract revision, same-version handover, field-eligible shop-drawing revision and source FileVersion. Identity/Project supplies canonical user home company, project Owner, Contractor company, execution appointment and current contract grant. A/B results expose exact `operativeDecisionRef` and `acceptedQuantityRef` for Payments; quantity balance/reservations are **not** decided here. `inspectionClocks` and `breaches` are immutable fixture facts for Penalties; a closed cross-module event/DTO for automatic breach delivery still needs serial integration design.
- `ScopeRef.companyId` in this Site fixture is the IR-owning Contractor; `scope-grant/v2.companyId` is the actor's home company. The former never authorizes the latter. The drawing FileVersion keeps its Contractor source scope while each grade's photo FileVersion keeps its original Consultant source scope, including in the internal command, decision and event. Event `attribution.organisationId` is only checked as a proposed output attribution; the shared accepted schema has no membership binding. Distinct Owner, Contractor and appointed Consultant companies are exercised by the fixture.
- Integrator imports `validateSiteContracts({ overrideFixture?: object })` from `contracts/scripts/validate-site.mjs`; CLI `node contracts/scripts/validate-site.mjs`. The inherited `npm run validate`, `npm test` and aggregate `openapi/v1.yaml` do not register Site; only the serial integration owner may edit those shared entrypoints.

## Genuine unresolved decisions and implementation gaps

The user resolved the source and dispatch rules: Contract work items come from the signed itemized Contract; the Site drawing is the current Consultant-approved Contractor drawing linked to the exact Design revision; an eligible Consultant `execution-site-engineer` claims the open visit, with one winning claim. Local Site drawing, inspection-request submission, Consultant queue, and claim paths are implemented and connected to dashboard forms. The Contract lifecycle still has no work-item writer, so runtime tests seed prerequisite source records directly. Other runtime gaps include superseded-source handling between submission and grade, Grade A/B quantity acceptance, operative RE disputed-grade result, B-condition closure authority, canonical quantity/correction-chain identity and IPC reservations. SLA hours are explicit supplied values only for synthetic cases; no runtime default is inferred. A Grade D NCR still needs a linked accepted redo IR before closure, and no fixture may infer payment from NCR closure.

The shared v2 notification payload has no recipient/audience field and requires actor attribution; a system-generated overdue notice needs an agreed producer/attribution and downstream scoped-routing contract. This phase does not invent one or treat a `notifiedRoles` clock fact as delivered notification. Connected persistence, transaction/outbox, actual server-generated IR numbering, response/routing APIs, IPC balance and cross-contractor reads remain integration/runtime work. All work is local candidate work pending Seaf review.

## Node 22 commands and results

Run from `contracts/` with `/opt/homebrew/Cellar/node@22/22.23.2_1/bin` first on `PATH`:

- `node scripts/validate-site.mjs`: passed.
- `node --test scripts/validate-site.test.mjs`: 31/31 passed, including wrong IR/photo pin and original Consultant source-scope corruption.
- `node --test scripts/*.test.mjs`: 108/108 passed.
- `npm test`: inherited 64/64 passed.
- `npm run validate`: inherited foundation, Identity/Project, API and workflow validation passed; this inherited entrypoint does not register Site.
- `node ./node_modules/@redocly/cli/bin/cli.js lint openapi/phases/site.yaml`: passed without warning.
- `node ./node_modules/@redocly/cli/bin/cli.js bundle openapi/phases/site.yaml --output /tmp/pl01-site-final-bundle.yaml`: passed.
- `node ./node_modules/@redocly/cli/bin/cli.js lint openapi/v1.yaml`: passed with one inherited warning for the health GET lacking a 4xx response; no shared OpenAPI entrypoint changed.
- `git diff --check`: passed.

The earlier implementer ran Node 20 and reported nine Site tests; that report is superseded by this independent Node 22 run.
# Site persisted queue and first-claim checkpoint (2026-10-27)

This is local implementation evidence only. It is not Seaf's acceptance of the Site stories or runtime.

## Implemented

- Added MySQL source and workflow tables in `apps/api/database/migrations/2026_10_27_090000_create_site_source_and_inspection_tables.php`.
- Added an open inspection queue and an idempotent first-claim command. A claim uses `SELECT ... FOR UPDATE` on the Site inspection request, checks current execution appointment and exact contract-scoped grant, validates the active Contract and current signed three-party handover, verifies the Contract work item against the active Contract version and terms FileVersion, verifies the Consultant-approved latest Design revision and its exact immutable original FileVersion, and verifies the Contractor drawing's exact immutable original FileVersion/source revision. The claim, state change, audit and transactional outbox event commit together.
- The pending programme baseline remains non-blocking after the Contract's site activation is Available.
- Added API routes to `apps/api/routes/api.php` and documented the queue and claim response shapes in `contracts/openapi/phases/site.yaml`.

## Verification

- `apps/api/vendor/bin/phpunit` — 275 tests / 1,843 assertions passed against MySQL at the broad integration checkpoint.
- After the final outbox and superseded-Design-source assertions were added, `apps/api/vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — 7 tests / 36 assertions passed against MySQL, including queue visibility, successful claim, second-claim conflict, grant denial, exact source pins, superseded Design revision denial, handover signatures and PendingApproval programme behavior.
- `apps/api/vendor/bin/phpstan analyse --no-progress --memory-limit=512M` — passed, 0 errors. The default 128 MB run exceeded its configured memory limit; the larger run completed successfully.
- `apps/api/vendor/bin/pint` on touched PHP files — passed.
- Redocly lint for `contracts/openapi/phases/site.yaml` — passed using Node 20.20.2; this is local evidence, not hosted CI.
- `git diff --check` — passed at the focused checkpoint.

## Open at this checkpoint (later implementation checkpoints below supersede some items)

- The signed Contract lifecycle does not yet populate `contract_work_items`; the signature method and activation flow remain unresolved.
- At this checkpoint there was no Contractor drawing submission/review API, IR submission API, or Site dashboard UI. Later checkpoints below record those local additions. The Contract source rows still come from integration-test setup rather than a Contract lifecycle writer.
- Concurrent parallel claim testing, configured SLA due-time calculation, predecessor release, grade outcomes, quantity/NCR records, and notification delivery are not covered by this checkpoint.
- The full Site implementation and story acceptance remain pending Seaf's end review.

# Contractor inspection request dashboard checkpoint (2026-10-27; local, not owner-accepted)

## Delivered

- Added `GET /api/v1/contracts/{contractId}/site/inspection-options`. It requires the current awarded Contractor account and a current contract/discipline `site.ir.submit` grant, an Active/Available Contract and complete current three-party handover. It reads only work items pinned to the exact current signed Contract file/version, then includes only same-discipline Site drawings that remain approved-for-field, link to the exact current CEO-approved Design revision, and resolve to an immutable original Controlled Evidence FileVersion. It exposes application IDs and display fields only.
- Added `POST /api/v1/contracts/{contractId}/site/inspection-requests/{inspectionRequestId}/evidence`. Before upload and again through the Controlled Evidence authorization callback, it verifies the exact item/drawing selector through the scoped options service. It pins the uploaded image to the proposed IR UUID at business version 1, derives actor/company/project/Contract/evidence ownership on the server, and returns only an opaque FileVersion ID. The upload is idempotent; changed bytes under the same key conflict.
- Added the session-authenticated BFF, strict multipart and JSON shapes, trusted-origin/CSRF guards for mutations, no-store source-list response, and Contractor dashboard form. The form selects only returned current work/drawing options, records location/activity/standard-or-complex type, uploads one JPEG/PNG/WebP photo, and submits the existing idempotent Site IR command. The same IR and command IDs survive retry in the mounted form. The Consultant queue remains an open task list; the eligible first Consultant engineer to claim wins. Wrong-role panels are concealed.
- The upload-before-submit flow can leave private immutable orphan evidence if the Contractor abandons the form. No evidence cleanup lifecycle was added because none is approved.

## Verification evidence

- RED: focused MySQL test for current inspection options returned `404` before the route existed; focused upload test returned `404` before the upload route existed.
- GREEN focused MySQL tests: `ExecutionAppointmentLookupTest.php --filter 'test_contractor_(sees_only_current_signed_work_items_and_approved_field_drawings_for_inspection|uploads_inspection_evidence_only_for_a_current_permitted_submission_source)'` passed `2 tests / 21 assertions`. The entire Site integration file passed `35 tests / 428 assertions` against MySQL.
- `vendor/bin/pint --test` passed for the touched API PHP files. `vendor/bin/phpstan analyse --no-progress --memory-limit=1G` passed with 0 errors.
- Node 22 focused dashboard data and route tests passed `78/78`; web TypeScript check passed; focused Biome check passed on the new/changed UI, route and test files, and Biome lint passed for the touched BFF/data adapter modules.
- Next.js production build completed successfully. Site OpenAPI lint and `scripts/validate-site.mjs` passed. `git diff --check` passed.
- No accepted coverage pin was modified. No story is marked Done; end review is still required.
- Additional concurrency check: two independent MySQL workers submitting distinct commands for the same IR target produce one `submitted` and one `target-exists`; the focused regression passed `1 test / 17 assertions` and confirmed exactly one request, receipt, audit and outbox row.

# Initial Site IR submission checkpoint (2026-10-27; historical, superseded by later source and dashboard checkpoints)

This is local implementation evidence only. It does not mark `SITE-SOURCE-BOUNDARIES-01` done or accepted.

## Implemented bounded behavior

- `POST /api/v1/site/inspection-requests` validates an exact body shape, `Idempotency-Key`, and a quoted `If-Match` business version. It resolves current actor/company/grant state on the server and rejects client-supplied authority or storage-pin fields by shape.
- The command requires an Active/Available Contract, the exact completed three-party handover, current exact-version Contract work item, approved-for-field Contractor drawing, current CEO-approved Design revision, and exact original Controlled Evidence FileVersions in Contractor/project/Contract/IR scope. `PendingApproval` programme status remains non-blocking; no SLA due time is inferred.
- One MySQL transaction writes only Site tables: submitted IR (including exact evidence pins), Site command receipt, Site audit, and Foundation outbox event. The result is replayed only for the identical idempotency fingerprint; a changed fingerprint conflicts. Queue projection deliberately renders persisted `submitted` work as public `open`, then the existing Consultant-only, appointment-scoped claim path atomically changes it to `claimed`.

## Fresh checks and results

- RED: `apps/api/vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_contractor_submits_a_current_inspection_request_with_pinned_evidence_and_it_enters_the_consultant_queue'` failed before implementation: expected `201`, received `404`.
- GREEN focused MySQL: `apps/api/vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed, `12 tests / 73 assertions`.
- Full MySQL API: `apps/api/vendor/bin/phpunit` — passed, `281 tests / 1,886 assertions`.
- Static/style: `apps/api/vendor/bin/pint --test` — passed; `apps/api/vendor/bin/phpstan analyse --no-progress --memory-limit=1G` — passed, `0 errors`.
- Node 22 Site contracts (from `contracts/`): `node --test scripts/validate-site.test.mjs` — passed, `31/31`; `node scripts/validate-site.mjs` — passed; `node ./node_modules/@redocly/cli/bin/cli.js lint openapi/phases/site.yaml` — passed.
- Node 22 web foundation checks (from `apps/web/`): `npm run test:foundation` — passed, `75/75`.
- Aggregate `node scripts/validate-contracts.mjs` (from `contracts/`) remains failing without modification: aggregate OpenAPI does not include the existing Site queue/claim paths (expected `120`, found `118`), and accepted `EV-TENDER`, `EV-CONTRACTS`, and `EV-SITE` coverage pins are stale. Those pins were intentionally left unchanged.

## Remaining gaps

- At this checkpoint, no Contract lifecycle writer created itemized work items, and no Site drawing submission/review route yet produced the source consumed by IR submission. Later local SITE-DRAWING-COMMANDS and Contractor dashboard checkpoints added the Site drawing commands and connected dashboard flow; the Contract lifecycle work-item writer remains an upstream gap.
- The aggregate OpenAPI integration owner must register the Site paths and reconcile accepted evidence through the proper review process. This slice must not rewrite accepted pins to silence that gate.
- SLA configuration, concurrent claim stress coverage, grades, NCRs, quantity/payment integration, notifications, and owner acceptance remain open.

## Independent submission-slice verification (2026-10-27)

- Re-read the active Contracts, Design and ControlledEvidence interfaces and Site command/queue/claim implementations. The submit path requires an Active/Available Contract, the current exact three-party handover, a current Contract-version item, the exact approved-for-field Contractor drawing linked to the current CEO-approved Design revision, and original FileVersions scoped to the exact owner/project/Contract/record version. Pending programme remains non-blocking; the contractor grant is contract-scoped and discipline-matched, with no Consultant appointment requirement. The claim path still requires current Consultant appointment/grant and locks the IR before the first claim.
- Confirmed one OpenAPI omission: submission can return the generic safe 404 for a missing/inaccessible Contract, but the operation omitted that response. Added `404: SafeNotFound`; no accepted evidence pins were changed.
- Added a wrong-`recordType` handover-reference regression. It failed before the fix (submission incorrectly returned 201), then passed after Contracts required the `site-handover` discriminator in `required_handover_ref`.
- Focused MySQL API test: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — 13 tests / 76 assertions passed. Full MySQL API suite: `./vendor/bin/phpunit` — 282 tests / 1,889 assertions passed. Pint and PHPStan (1G) passed, with zero PHPStan errors.
- Node 22.23.2: Site contract tests passed 31/31; Site fixture validator passed; Site OpenAPI lint passed. Web foundation tests passed 75/75. `git diff --check` passed.
- Aggregate `node scripts/validate-contracts.mjs` remains red: aggregate OpenAPI omits the existing Site queue and claim operations (118 found vs 120 expected), and accepted PL-01 `EV-TENDER`, `EV-CONTRACTS`, and `EV-SITE` evidence pins are stale/differ from current artifacts. Pins and aggregate integration entrypoints were left unchanged.
- Remaining verification gaps: no concurrent-claim stress test, no controlled race test for simultaneous submission using the same command/target identifiers, and no fault-injection test proving rollback when audit/outbox persistence fails. The fixture validator covers revoked-grant denial; MySQL tests cover stale handover, work-item, Design revision and foreign evidence, idempotency replay/conflict, the successful atomic write set, and no mutation on denied source/grant cases. Contract item creation and Contractor drawing submission/review are still upstream gaps; owner review remains required.

# Site contractor-drawing source checkpoint (2026-10-27)

This is local implementation evidence only. It does not mark `SITE-DRAWING-COMMANDS-01` or any Site story accepted.

## Implemented bounded behavior

- Added Site-owned Contractor drawing submit and Consultant approval commands. Submission resolves the current CEO-approved Design revision by its public revision selector and resolves one original Contractor FileVersion pin in exact project/company/Contract/shop-drawing scope. It requires only an Active/Available Contract with its complete current three-party handover and the current Contractor Site Engineer contract/discipline grant; `PendingApproval` programme state remains non-blocking.
- Consultant review supports the single source-producing decision `approved-for-field`. It checks the active Contract, matching discipline, a current Execution appointment, and a current contract-scoped `execution-site-engineer` grant before changing the Site drawing state. The audit metadata retains the current appointment ID; no foreign-module table is written.
- Submit and review each write Site state, immutable command receipt, Site audit and transactional outbox event in the same MySQL transaction. The review increments the drawing business version but leaves the original Controlled Evidence pin untouched.
- Corrected the existing IR submit and claim validators to resolve the immutable FileVersion owner version from the stored evidence ref. An approved drawing can therefore move from submission version 1 to approval version 2 without inventing, accepting, or rewriting a new evidence pin.

## Checks and results

- From `apps/api/`, RED: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_contractor_submits_and_an_appointed_consultant_approves_the_exact_drawing_consumed_by_inspection_submission'` failed before the source command implementation with expected `201`, received `404`.
- From `apps/api/`, focused MySQL: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed, `16 tests / 103 assertions`. It covers the source-producing submit/review/IR chain, separate current appointment and grant denials without review-side audit/outbox mutation, source pins, handover and pending-programme availability.
- From `apps/api/`, full MySQL: `./vendor/bin/phpunit --no-output` — passed, `285 tests / 1,916 assertions`.
- From `apps/api/`, static/style: `composer run format:check` — passed; `composer run analyse` — passed, `0 errors`.
- From `contracts/`, Site contracts: `node --test scripts/validate-site.test.mjs` — passed, `31/31`; `node scripts/validate-site.mjs` — passed.
- From `contracts/`, OpenAPI: `node scripts/lint-openapi.mjs openapi/phases/site.yaml` — exit 0 and Site document validated. The aggregate lint command still reports pre-existing warnings in foundation/Tender documents; no accepted coverage pin or aggregate integration entrypoint was changed.
- `git diff --check` — passed.

## Remaining gaps

- Contract activation/signature and itemized-work-item creation remain upstream. This slice consumes only the already Active/Available Contract and completed handover.
- This drawing-command increment had no rejection/resubmission decision or drawing-specific dashboard UI, configured SLA/deadline rule, concurrent submit/review stress test, or audit/outbox fault-injection test.
- Grades, NCRs, quantities/payments, notification delivery, aggregate OpenAPI registration and accepted-evidence reconciliation remain outside this slice. Owner review is still required; no story is Done.

## Independent verification: contractor drawing submission and review (2026-10-27)

- Verified repository/branch identity before checks: `feature/dashboard-login-action-gates` in the shared local `blueprint-authority-platform-workcopy` checkout. The checkout already contained extensive dirty and untracked work across other phases; it was preserved. No commit, push, merge, deploy, provider/payment action, or acceptance-state change was made.
- Re-read root/API instructions, this Site task/spec, and the affected Site implementation. Contractor drawing submission requires an Active Contract with Site `Available`, the exact current three-party handover, the awarded Contractor home company, and a current contract-scoped Execution/discipline `contractor-site-engineer` grant. It resolves the exact current CEO-approved Design revision and original Contractor FileVersion server-side. Consultant review requires the current Execution appointment and matching contract/discipline `execution-site-engineer` grant. Requests use strict public field allowlists, target `If-Match` versions, and idempotency fingerprints; actor/company/grant/storage/evidence pins are never accepted from the client.
- Site commands persist only Site-owned drawing/receipt/audit rows plus the shared transactional outbox row. State, receipt, audit and outbox writes execute inside a MySQL transaction. Existing tests exercise replay, changed-payload idempotency conflict, denied authorization, and one audit/outbox per successful command. The drawing review advances workflow business version 1→2 while preserving its original evidence ref and FileVersion owner business version 1; the source-chain test then successfully submits an IR against approved drawing version 2 using that original FileVersion pin.
- Focused MySQL: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed, 16 tests / 103 assertions.
- Full MySQL API suite: `./vendor/bin/phpunit --no-output` — passed, 285 tests / 1,916 assertions.
- Formatting/static analysis: `composer run format:check` — passed; `composer run analyse` — passed, 0 errors.
- Site fixture checks: `node --test scripts/validate-site.test.mjs` and `node scripts/validate-site.mjs` — passed. `node scripts/lint-openapi.mjs openapi/phases/site.yaml` — passed; this repository script also validated all nine public contract documents and reported existing warnings in unrelated foundation/Tender documents. The host used Node 20.20.2 despite the contract package's Node >=22 engine declaration; checks passed but Node 22-specific coverage was not established in this run.
- `git diff --check` — passed.
- Limitations: tests do not inject audit/outbox persistence failures to demonstrate rollback after a preceding Site write, nor do they run parallel same-key commands or independent concurrent claims. Transactions and row locks are present, and the ordinary sequential replay/conflict/second-claim paths are covered, but these specific race/fault cases remain unproven. The aggregate contract gate remains a known integration/reconciliation task; accepted evidence pins were not rewritten. No story is marked Done; Seaf's exact-result acceptance remains open.

## Independent Grade C verification recheck (2026-10-27)

- Rechecked the Grade C controller/service/repository, source readers, MySQL migration and triggers, feature tests, Site schema/fixture validator and Site OpenAPI against the approved Grade C scope. The route accepts only Grade C and the strict public selector body; server-side checks bind the claimed IR and actual claimant to the current Execution appointment and contract/discipline grant, Active/Available Contract, exact current three-party handover, work item, current approved Design/Contractor drawing source, and original Consultant-owned image FileVersion photos. The service writes the immutable decision, original IR transition, linked correction-required follow-up, command receipt, audit and outbox in one MySQL transaction. It emits no quantity, NCR, notification, SLA, payment effect, or new A/B/D behavior.
- Confirmed denied/stale source behavior, exact replay versus changed-payload conflict, audit/outbox rollback and database update/delete guards for the grade decision. No runtime defect found in the reviewed Grade C path.
- Found and fixed a public contract omission: the Grade C operation's OpenAPI responses lacked the safe `404` that the controller returns for a missing/inaccessible claimed IR. Added a regression assertion first; it failed before the OpenAPI fix and passed afterwards. No accepted evidence pin was changed.
- Exact checks: focused MySQL Grade C tests — 5 tests / 64 assertions passed; full Site API feature file — 23 tests / 291 assertions passed; Pint passed; PHPStan passed with 0 errors; Node 22.23.2 Site tests passed 31/31; Site fixture validator passed; Site OpenAPI lint passed (five existing warnings in Foundation/Tender documents, none in Site); `git diff --check` passed. No test process remained.
- Checkout was `eacc924` on `feature/dashboard-login-action-gates` with extensive pre-existing dirty/untracked work; it was preserved. No commit, push, merge, deploy, pin change or story-state change was made. Remaining limitations listed above still apply, and owner review remains open.

## SITE-COMMAND-RELIABILITY-01 verification (2026-10-27; local evidence, not owner-accepted)

- Scope: close the previously unproven Site command cases only. The three command services remain Site-only: IR submission, Contractor drawing submission, and appointed Consultant drawing review. No source module table, accepted source/version pin, current grant/appointment check, duty-separation rule, or API/contract surface changed.
- Real-MySQL concurrency regression: `ExecutionAppointmentLookupTest` now uses disposable migrations for its source fixture. Each race forks two PHP workers. Each child discards its inherited PDO connection and reconnects; both signal readiness, are released together while a third MySQL connection holds the relevant Contract or drawing row, and then execute the real service. This is separate-process and separate-connection contention, not a sequential retry test. For each service, the test proves identical `Idempotency-Key`/fingerprint pairs return one committed result plus one replay, while one changed fingerprint with the same key returns one committed result plus one `retry-conflict`; every case retains exactly one Site record and exactly one command receipt. The focused command was `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_(parallel_site_commands_replay_identical_keys_and_conflict_changed_fingerprints_without_duplicate_writes|site_commands_rollback_state_and_receipts_when_audit_or_outbox_persistence_fails)'` — passed, `2 tests / 124 assertions`.
- Real-MySQL rollback regression: narrow temporary `BEFORE INSERT` triggers fail the target `site_audits` or `outbox_messages` write. They exercise the real controller, service, repository and database transaction for all three commands. On each injected audit or outbox failure, the HTTP command returns 500 and the test proves no new submitted IR/drawing, receipt, audit or outbox survives; a failed review retains the pre-existing drawing as `submitted` at business version 1. No test double replaces repository persistence.
- The initial new regressions were already green against the existing transactional services. This reliability slice therefore adds missing executable evidence rather than an unnecessary production refactor; it did not have a red baseline comparable to the earlier missing-route work. Production services already wrap source checks, Site state, receipt, audit and outbox writes in one bounded MySQL transaction.

### Exact checks

- `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed, `18 tests / 227 assertions`.
- `./vendor/bin/phpunit --no-output` — passed, `287 tests / 2,040 assertions`.
- `composer run format:check` — passed after Pint aligned the new test PHPDoc; `composer run analyse` — passed, `0 errors`.
- From `contracts/` with `/opt/homebrew/Cellar/node@22/22.23.2_1/bin` first on `PATH`: `node --test scripts/validate-site.test.mjs` — passed, `31/31`; `node scripts/validate-site.mjs` — passed; `node scripts/lint-openapi.mjs openapi/phases/site.yaml` — exited 0 and validated Site. Its aggregate document walk emitted five pre-existing Foundation/Tender warnings, not Site errors. The same three checks also passed earlier under Node 20.20.2.
- `git diff --check` — passed. No worker/test process remains.

### Independent review recheck (2026-10-27)

- Re-ran the two reliability regressions after strengthening their failure-path cleanup: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_(parallel_site_commands_replay_identical_keys_and_conflict_changed_fingerprints_without_duplicate_writes|site_commands_rollback_state_and_receipts_when_audit_or_outbox_persistence_fails)'` — passed, 2 tests / 124 assertions.
- Re-ran `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed, 18 tests / 227 assertions. `./vendor/bin/pint --test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` and `git diff --check` passed.
- Review found the harness reaped children on its success path but could leave forked workers alive if a readiness/result assertion failed. The test now closes sockets, terminates and reaps any unreaped child in `finally`; reruns left no PHPUnit or Site race worker process. No production code was changed in this review.
- The full API suite and Node 22 contract checks above are recorded from the original checkpoint and were not rerun in this independent review.

### Limitations and open work

- The broad aggregate contract validation and accepted evidence-pin reconciliation remain outside this slice; accepted pins were not changed. Contract lifecycle writing, SLA, unimplemented grade/NCR flows and their UI, aggregate Site registration, and owner review remain open. No task or story is marked Done.

## SITE-GRADE-C-CORRECTION-01 verification (2026-10-27; local evidence, not owner-accepted)

- MySQL RED: the two new Grade C route tests first failed with the expected `404` because no Grade C runtime route existed. A later focused RED test showed that an otherwise scoped Consultant PDF was incorrectly accepted as a photo (`201` instead of `409`); Grade C now requires an immutable original image FileVersion. The Grade C decision update regression also failed before the migration guards; MySQL now rejects later updates and deletes. GREEN: the real command records one immutable Site decision with its required reason, Site drawing reference and exact Consultant-owned inspection-photo pins; it advances the claimed original IR to `correction-required` and creates a separate correction-required follow-up. The result/event contains no accepted-quantity or NCR reference.
- The command locks the original claimed Site IR and revalidates current Active/Available Contract, exact current completed handover, Contract work-item version, current approved Design revision/Contractor drawing/evidence pin, claimant identity, current Execution appointment and current contract/discipline-scoped `site.ir.grade-c` grant. A revoked/missing grant returns `403`; a changed Design source returns `409`; exact command replay returns its original result, while a changed payload on the same key returns `409`.
- Real-MySQL `BEFORE INSERT` triggers independently fail the Grade C audit and outbox writes. In each case the HTTP command returns `500`; no decision, receipt, correction follow-up, IR transition, Grade C audit, or Grade C outbox event remains. This also confirms the slice creates neither a quantity nor an NCR table/row/field/event reference.

### Exact checks

- From `apps/api/`: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_(appointed_consultant_records_an_atomic_grade_c_correction_without_quantity_or_ncr|grade_c_denies_stale_sources_and_replays_only_the_exact_command|grade_c_rejects_a_consultant_owned_evidence_pin_that_is_not_an_inspection_photo|grade_c_rolls_back_the_decision_and_correction_when_audit_or_outbox_persistence_fails|grade_c_decision_is_database_immutable_after_commit)'` — passed, `5 tests / 64 assertions`.
- From `apps/api/`: `./vendor/bin/phpunit --no-output` — passed, `292 tests / 2,104 assertions`.
- From `apps/api/`: `./vendor/bin/pint --test` — passed; `./vendor/bin/phpstan analyse --no-progress --memory-limit=1G` — passed, `0 errors`.
- From `contracts/` under `/opt/homebrew/opt/node@22/bin/node` (v22.23.2): `node --test scripts/validate-site.test.mjs` — passed, `31/31`; `node scripts/validate-site.mjs` — passed; `node scripts/lint-openapi.mjs openapi/phases/site.yaml` — passed. The lint runner reported five existing Foundation/Tender warnings; the Site document had no error or warning.
- `git diff --check` is required after this documentation checkpoint. No test process remains.

### Remaining limitations

- The correction follow-up exists only as a `correction-required` Site record at this checkpoint. Later checkpoints added Contractor evidence upload, resubmission, and a scoped correction form; these remain pending owner review and do not implement the follow-up reinspection grade. Grade A/B quantities, Grade D NCR handling, SLA/time-window semantics, delivery, remaining workflow UI, aggregate Site integration, accepted-pin updates and owner review remain open. No story is marked Done.

## SITE-GRADE-C-CORRECTION-RESUBMISSION-01 verification (2026-10-27; local evidence, not owner-accepted)

- MySQL RED: `test_contractor_resubmits_the_grade_c_follow_up_with_exact_pins_then_a_fresh_consultant_claims_it` initially expected `201` and received `404`, proving the correction-resubmission route did not exist before implementation.
- GREEN: only the existing Grade C-created follow-up can be resubmitted. The Contractor must be from the awarded home company and retain a current contract/discipline `contractor-site-engineer` `site.ir.submit` grant. The service locks that follow-up, confirms its immutable Grade C link and predecessor, rechecks Active/Available Contract, current complete handover, exact Contract item, current approved Contractor drawing and exact current Design revision. It resolves new original Contractor FileVersions only at the follow-up's next business version and retains their resolved exact evidence refs in Site-owned rows.
- The command changes that follow-up only to `submitted` at business version 2. It keeps the original IR at `correction-required` and the Grade C decision immutable. Site evidence pins, command receipt, audit and `site.ir.correction-resubmit` outbox message commit in one MySQL transaction. The normal Consultant queue calls the resulting submitted record `open`, and the normal scoped Consultant claim path handles the next inspection without a policy bypass.
- The focused real-MySQL tests cover allowed Grade C → correction resubmission → open queue → fresh claim; a wrong-company actor who is deliberately given the relevant role/grant; stale Contract-item source; resolved scope/owner/version FileVersion pins; exact replay versus changed-command conflict; and injected audit/outbox persistence failures that leave no submitted state, receipt or pins.

### Exact checks

- From `apps/api/`: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_(contractor_resubmits_the_grade_c_follow_up_with_exact_pins_then_a_fresh_consultant_claims_it|grade_c_follow_up_resubmission_denies_wrong_company_or_stale_sources_and_replays_only_the_exact_command|grade_c_follow_up_resubmission_rolls_back_state_receipt_and_evidence_when_audit_or_outbox_fails)'` — passed, `3 tests / 49 assertions`.
- From `apps/api/`: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed, `26 tests / 340 assertions`; `./vendor/bin/phpunit --no-output` — passed, `295 tests / 2,153 assertions`.
- From `apps/api/`: `./vendor/bin/pint --test` — passed; `./vendor/bin/phpstan analyse --no-progress --memory-limit=1G` — passed, `0 errors`.
- From `contracts/` under `/opt/homebrew/opt/node@22/bin/node` (v22.23.2): `node --test scripts/validate-site.test.mjs` — passed, `31/31`; `node scripts/validate-site.mjs` — passed; `node scripts/lint-openapi.mjs openapi/phases/site.yaml` — passed. The linter emitted five existing Foundation/Tender warnings, none in Site.
- `git diff --check` — passed. No PHPUnit or Site test worker remains.

### Independent verification follow-up

- A fresh verifier found that the persisted correction-evidence pins were mutable at the database layer. The initial update-immutability regression failed as expected; MySQL append-only `UPDATE` and `DELETE` triggers now guard correction evidence and correction command receipts, and corresponding update/delete immutability regressions are present.
- The verifier's serial checks passed: Node 22.23.2 Site checks `31/31`, Site fixture validator, Site OpenAPI lint (five pre-existing Foundation/Tender warnings only), targeted Pint, PHPStan (`0` errors), and `git diff --check`. No PHPUnit process remained.
- The required focused MySQL resubmission trio was not freshly rerun by that verifier because concurrent PHPUnit runs left the shared `blueprint_authority_platform_test` schema mid-migration, causing missing/already-existing-table migration errors. No database reset was performed. This is a verification-environment gap, not acceptance evidence; the original local test results above remain recorded, and owner review remains open.

## 2026-10-27 concurrent first-claim regression

- Added a race test with two independent PHP worker processes competing for the same submitted Site inspection. Exactly one claim succeeds; the other sees `already-claimed`. One claim row, one `site.ir.claim` audit, and one transactional outbox event remain.
- Focused MySQL race test passed (`1 test / 17 assertions`). Full `ExecutionAppointmentLookupTest.php` passed (`37 tests / 462 assertions`). The complete MySQL API suite passed (`308 tests / 2,290 assertions`). `composer run format:check`, `composer run analyse` (0 errors), and `git diff --check` passed.
- No notification delivery behavior was added: recipient and channel choices remain unapproved. The CI/design integration work remains local; no push, merge, deploy, or story acceptance was made.

### Remaining limitations

- No Grade A/B decision, quantity, additional NCR workflow, SLA/default, notification delivery, remaining workflow UI, aggregate accepted-evidence-pin update, commit/push/merge/deploy or owner acceptance is included. The exact local result remains open for owner review; no task or story is marked Done.

## 2026-10-27 Contractor inspection submit and Consultant claim-queue recheck

- Re-read the API source rules and current Site implementation. The Contractor flow is already connected end-to-end: scoped eligible item/drawing options, exact-source private photo upload, authenticated BFFs, dashboard submit form, MySQL command transaction, then an open Consultant queue item. The focused MySQL source/options, upload, and submit-to-queue chain passed against the configured MySQL test database (`DB_CONNECTION=mysql`): `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_contractor_(submits_a_current_inspection_request_with_pinned_evidence_and_it_enters_the_consultant_queue|sees_only_current_signed_work_items_and_approved_field_drawings_for_inspection|uploads_inspection_evidence_only_for_a_current_permitted_submission_source)'` — 3 tests / 35 assertions.
- A review found the Consultant dashboard ignored the claim response and network errors, then silently reloaded. Added a regression first; it failed against the old component because no claim result or message state existed. The queue now reports denied, already-claimed/unavailable, generic, and network/ambiguous outcomes; it refreshes the scoped queue after each result. Queue-read network errors are caught and shown through the existing unavailable state.
- From `apps/web/`: `node --test scripts/site-dashboard-routes.test.mjs` — 7/7 passed; `npx biome check 'src/app/(main)/dashboard/site/site-inspection-queue.tsx' scripts/site-dashboard-routes.test.mjs` — passed; `npm run typecheck` — passed (`next typegen` and `tsc --noEmit`).
- `git diff --check` — passed. No API, accepted source pins, claim policy, or authentication gate changed. No commit, push, merge, deployment, or story completion occurred.
- Remaining limits: no real signed-in browser walkthrough was run; source-producing Contract-item and Site-drawing workflows remain upstream dependencies, and abandoning the upload-before-submit form may leave private orphan evidence. The aggregate accepted coverage gate and Seaf's review remain open; no story is Done.

## SITE-QUEUE-CURRENT-SOURCE-01 verification (2026-10-27; local evidence, not owner-accepted)

- RED: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter test_site_queue_hides_an_open_request_after_its_design_revision_is_superseded` failed as intended: the response contained one open item (`assertJsonCount(0)` observed size 1).
- GREEN: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_site_queue_hides_an_open_request_after_its_design_revision_is_superseded|test_distinct_eligible_site_engineers_compete_for_one_claim_and_exactly_one_wins'` passed (`2 tests / 21 assertions`).
- Full affected MySQL feature file: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` passed (`46 tests / 540 assertions`). The focused pair was rerun after formatting and passed again (`2 tests / 21 assertions`). The MySQL schema was available and these commands completed without migration errors; no parallel PHPUnit process remained.
- API static checks: targeted Pint passed after formatting; `./vendor/bin/phpstan analyse --no-progress --memory-limit=1G` passed with `0 errors`.
- Web checks under Node 22.23.2: `node --test scripts/site-dashboard-routes.test.mjs` passed (`10/10`); `npm run typecheck` passed.
- `git diff --check` passed for the owned API files.
- The queue rechecks the exact current Contract/handover versions, Contract item, Contractor drawing approval, current exact approved Design revision, and immutable original drawing evidence before it labels a submitted request open. A stale request remains persisted as `submitted` and is omitted from the claimable queue. No cancellation, reassignment or automatic replacement behavior was added. No story is marked Done; owner review and aggregate Site acceptance remain open.

### Fresh independent verification (2026-10-27)

- The separate verifier reviewed the final queue service, integration tests, task record, and verification record. It found no reproducible defect and made no code edits.
- Before each MySQL invocation, it confirmed no competing PHPUnit/Artisan test runner was active. The two focused MySQL regressions passed (`2 tests / 21 assertions`); the complete affected MySQL feature file passed (`46 tests / 540 assertions`).
- Site dashboard tests passed (`10/10`), and `npm run typecheck` passed under bundled Node 24. Targeted Biome, Pint, PHPStan (`0 errors`), and `git diff --check` passed.
- No story or phase is accepted by these checks. No commit, push, merge, or deployment occurred.

## 2026-10-27 manual NCR workflow checkpoint (local evidence; not owner-accepted)

- Added a persisted manual NCR path separate from the Grade D `site_ncrs` table. A current Resident Engineer can raise against an Active/Available Contract with completed current handover; the service pins exact private observation evidence and commits the command, audit and outbox together. A current Contractor Site Manager can append a reasoned response with exact evidence and server-calculated lateness; the NCR remains open. The current appointed Site Engineer can append a reasoned decision with exact evidence, either leaving it open with further instructions or closing it. Neither response nor closure creates an accepted quantity.
- Added scoped summaries and session/CSRF-protected dashboard actions for raise, response, further instructions, and closure. The dashboard rejects empty reasons, missing closure evidence, and missing further instructions before sending a command. The response handler passes the client’s exact response version through for service validation; this was found by the first focused test run and corrected.
- `apps/api/.env.testing` and `phpunit.xml` configure `DB_CONNECTION=mysql`. `./vendor/bin/phpunit tests/Feature/Site/SiteRfiTest.php --filter=manual_ncr` passed (`2 tests / 42 assertions`); full `./vendor/bin/phpunit tests/Feature/Site/SiteRfiTest.php` passed (`23 tests / 146 assertions`).
- From `apps/web/`: `node --test scripts/site-dashboard-routes.test.mjs` passed (`14/14`); `npm run typecheck` passed. Biome check on the four touched dashboard files passed with no errors; it reports three nested-ternary warnings. Site contract checks passed (`31/31`), `node scripts/validate-site.mjs` passed, and Redocly lint passed for `openapi/phases/site.yaml` (Node 20 emitted an end-of-life notice only).
- Targeted PHPStan on `app/Modules/Site` passed with 0 errors; Pint passed on the touched PHP files; `git diff --check` passed. These are local checks, not hosted CI or independent verifier acceptance.
- **Still open:** BA-E09 now has a Project-scoped configurable critical-NCR alert rule with both severity labels and threshold unset by default; its behavior remains unverified in the coordinated bulk pass. BA-E10 linked follow-up inspection policy and Grade D redo-IR-A closeability remain open in this manual-NCR flow; exact-version evidence is counted in the earlier dashboard slice but its full source/preview acceptance remains open. Full BA-E09/E10 story acceptance, owner review, and aggregate Site acceptance remain open. No story/task was marked Done. No commit, push, merge, deploy, provider action, or real payment occurred.

## 2026-10-27 manual NCR private evidence delivery checkpoint (local evidence; not owner-accepted)

- Added a private download path for exact FileVersion IDs attached to the original manual NCR, Contractor response, or Consultant decision business version. The service rechecks Active/Available Contract, completed current three-party handover, current contract-scoped `site.ncr.read`, permitted role and any required Consultant Execution appointment, source-record membership, and original FileVersion owner/scope. Unattached or inaccessible versions are concealed as 404. No storage location, object version, checksum, or provider metadata is returned to the browser.
- Download streams through the private evidence object store, sets private/no-store and content-sniffing protection headers, and writes started/completed Site audit entries. The scoped NCR list projects only evidence kind and exact FileVersion ID. The dashboard presents session-bound BFF links for original, response, and decision evidence.
- MySQL focused test: `./vendor/bin/phpunit tests/Feature/Site/SiteRfiTest.php --filter=manual_ncr` passed (`3 tests / 65 assertions`). Full affected MySQL feature file: `./vendor/bin/phpunit tests/Feature/Site/SiteRfiTest.php` passed (`24 tests / 169 assertions`). The test verifies correct original streaming and private headers, audit entries, concealment for another user and unattached file, and Consultant access to decision evidence after closure.
- Web from `apps/web/`: `node --test scripts/site-dashboard-routes.test.mjs` passed (`15/15`); `npm run typecheck` passed. Site contract tests passed (`31/31`); `node scripts/validate-site.mjs` passed; Redocly lint of `openapi/phases/site.yaml` passed. Targeted Site PHPStan passed (`0 errors`); Pint passed after formatting; repository-root `git diff --check` passed.
- **Still open:** BA-E09 alert threshold needs an approved project configuration source. BA-E10 requires an owner-defined rule for which corrections need a new inspection; Grade D redo-IR-A closeability also remains outside this manual-NCR slice. Full story acceptance, owner review, and aggregate Site acceptance remain open. No task/story is marked Done; no commit, push, merge, deploy, provider activation, or real payment occurred.

## 2026-10-27 Grade D NCR Contractor response checkpoint (local evidence; not owner-accepted)

- Added a separate immutable Grade D response record and command receipt. A current Contractor Site Manager scoped to the active awarded Contract and current three-party handover can append one response with an exact original private photo FileVersion. The response, receipt, Site audit, and workflow outbox event commit together. Exact command replay returns its historical result; changed retries conflict; database triggers reject response updates/deletes.
- The scoped inspection detail read exposes `canRespond` only to the authorized Contractor Site Manager and returns the exact response ref after submission. The dashboard now offers the response form on that inspection detail, with same-origin CSRF, session-bound BFF uploads/commands, and stable upload/response IDs through retries. It keeps the submitted action and evidence fixed while retrying. The NCR remains open; this slice creates no Consultant decision, payable quantity, deadline, or inferred late state.
- MySQL `tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` passed (`47 tests / 579 assertions`), including the new response test for insufficient-role denial, exact evidence ownership, rollback on outbox failure, replay/conflict, one-response rule, and immutable storage. The focused new regression passed (`1 test / 39 assertions`).
- From `apps/web/`, Site dashboard route and data tests passed (`99/99`); Biome passed for all changed Web files; `npm run typecheck` passed.
- Site contract fixture tests and validator passed. Redocly lint passed for Site OpenAPI and the aggregate API description, with five existing warnings in unrelated Foundation health and Tender schema rules. Targeted Site PHPStan passed (`0 errors`), Pint formatted the response service, and `git diff --check` passed.
- The response has no dashboard evidence-download link yet, and Consultant review/closure is still separate. Grade D linked redo-IR Grade A closeability depends on the still-unanswered quantity rule. Owner review and aggregate Site acceptance remain open; no story/task is marked Done. No commit, push, merge, deployment, provider activation, or real payment occurred.

## 2026-10-27 Grade D NCR Consultant instruction cycle checkpoint (local evidence; not owner-accepted)

- Added an append-only Consultant decision for the safe `further-instructions` branch. A current Execution-appointed `execution-site-engineer` with contract/discipline-scoped `site.ncr.close` can review the latest Contractor response, record a reason and required instructions, and leave the original Grade D NCR open. The decision, command receipt, audit, and outbox event commit in one MySQL transaction. Unauthorized Site Managers cannot review; stale response refs and changed retries conflict; exact retries return the stored result.
- Extended Grade D responses to append a new `ncr-response` business version only after the latest Consultant decision points to that response and asks for further instructions. Evidence upload pins the exact response business version. The scoped inspection read determines `canRespond`, `canReview`, latest decision and next response version from persisted records. The dashboard shows the corresponding Contractor/Consultant form; retry inputs stay stable.
- Closure is intentionally not offered by this endpoint. It rejects `closed` and leaves the NCR open; the linked redo-IR Grade A closeability/quantity rule still needs the pending product decision. No accepted quantity or automatic closure is created.
- Focused MySQL Grade D response/review loop passed (`1 test / 63 assertions`). Full `ExecutionAppointmentLookupTest.php` passed (`47 tests / 603 assertions`). The test covers denied reviewer role, review outbox rollback, committed further instructions, replay/conflict, closed-action rejection, second exact-version response, and append-only response storage.
- Web Site dashboard route/data tests passed (`99/99`); Biome passed on changed files; Next typecheck passed. Site fixture tests and validator passed. Redocly lint passed for Site OpenAPI and aggregate OpenAPI, with five existing warnings in unrelated Foundation/Tender schemas. Targeted Site PHPStan passed (`0 errors`), Pint passed, and `git diff --check` passed.
- Still open: Grade D linked redo-IR A/closure eligibility, exact-version download of Grade D response evidence from the detail page, remaining Site workflows, aggregate Site acceptance, and owner review. No story/task is marked Done. No commit, push, merge, deployment, provider activation, or real payment occurred.

## 2026-10-27 Grade D response evidence download checkpoint (local evidence; not owner-accepted)

- Added a dedicated authenticated API stream bound to the exact Grade D response ID and FileVersion ID. The service rechecks active Contract and handover, company/appointment, current role/permission, exact response evidence membership, and controlled-file owner/version metadata. Foreign IDs return concealed 404; start/completion download audits are recorded. The dashboard BFF streams through the current session with `private, no-store`, `nosniff`, and no storage metadata.
- The scoped inspection projection now returns the latest response's opaque FileVersion IDs only to authorized viewers. The detail page renders links for those exact versions.
- Focused MySQL Grade D response/download test: `1 test / 76 assertions` passed, including denied Consultant access, private headers, streamed bytes, exact evidence ownership, concealed unrelated FileVersion and completed audit. Site dashboard route tests `16/16`; dashboard-data suite `98/98`; typecheck and Next production build passed. `Pint` passed after import ordering. OpenAPI lint passed for all nine public contract documents.
- Limitations: full `ExecutionAppointmentLookupTest.php` produced three shared-schema MySQL `failed_jobs already exists` migration failures; the focused target passed. Contract npm suite had three unrelated failures: aggregate coverage already omits three Site RFI routes and accepted `EV-TENDER` test/fixture/operation pins differ from the accepted artifact revision. The accepted pins were left unchanged. There is no commit or push, and no merge, deployment, provider activation, real payment, or story completion.

## Serial MySQL recheck (2026-10-27)

- With no competing PHP test runner active, re-ran `php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` on the configured MySQL test database. Result: `47 tests / 616 assertions` passed. This replaces the earlier collision attempt as current evidence for this file; no database reset was performed.
- The contract suite is not a full acceptance gate: aggregate Site path registration was fixed and phase integration now passes `8/8`, but accepted EV-TENDER/EV-SITE evidence-pin mismatches remain visible and unchanged. Cross-module/full API tests and owner review remain open.

## 2026-10-27 original inspection evidence download (local evidence; not owner-accepted)

- Added `GET /api/v1/contracts/{contractId}/site/inspections/{inspectionId}/evidence/{fileVersionId}` and the session-bound Next.js BFF route linked from the scoped inspection detail page. The API rechecks active Contract, current complete handover, the existing authorized detail projection, exact evidence membership, original inspection owner/business version and private-store checksum. It conceals foreign evidence and out-of-scope access as 404, uses private/no-store and nosniff headers, and records start/completion audits with byte count. No storage path/version/checksum is returned to the browser.
- RED: the focused MySQL test returned concealed 404 before the API route existed. GREEN: `test_original_inspection_request_evidence_download_requires_current_scoped_read_access` passed (`1 test / 15 assertions`) after implementation, including exact streamed bytes, a claimed Consultant with current grade permission, revoked-grant denial, and foreign FileVersion concealment.
- Dashboard data and Site route tests passed (`101/101`); Next typecheck passed; Biome passed on changed Web source/tests; Site and aggregate OpenAPI lint passed for all nine contracts; phase integration and Site validator tests passed (`39/39`); PHPStan passed with `0` errors; Pint passed after format-only corrections; `git diff --check` passed. The full serial MySQL `ExecutionAppointmentLookupTest.php` passed (`48 tests / 631 assertions`), including the new exact-version download path.
- The task is not complete: original Contractor submitter read state restrictions, A/B quantity allocation, Grade D redo acceptance/closure, other Site workflows, full integration, and owner review remain open. No story is marked Done. No accepted evidence pins were edited, and no commit, push, merge, deploy, provider activation, or real payment occurred.

## 2026-10-27 SITE-MANUAL-NCR-EVIDENCE-DOWNLOAD-01 exact-scope hardening checkpoint (pending owner end review)

- Rechecked the shared dirty workcopy on `feature/dashboard-login-action-gates` from `eacc924a9a18b895b1e87480dfb3854ac8e0a690`. The pre-existing manual-NCR private delivery path already revalidated current account/grant, Contract/handover, record membership, original FileVersion metadata, and private-object checksum before streaming. This increment found and tightened one remaining scope boundary: `DownloadManualSiteNcrEvidence` now requires `findOriginalVersionForExactOwnerScope`, not the broader lookup that permits a null Contract scope.
- Added the focused allowed/denied MySQL regression fixture for a FileVersion that has the same project, company, exact owner/version and valid private object checksum but lacks `scope_contract_id`; the requested manual-NCR stream must return the same concealed 404 as a foreign or unattached version. The existing test retains the allowed exact original stream and confirms private/no-store/nosniff plus Site started/completed audits. The delivery path still exposes no storage/object/checksum metadata to the browser.
- Required DBngin preflight was attempted without exposing credentials: `APP_KEY=<synthetic> DB_CONNECTION=mysql DB_DATABASE=blueprint_authority_goal_20261027 php -r '<PDO SELECT DATABASE() and table presence>'`. It was blocked before the query by MySQL `1044 Access denied for user 'blueprint_authority_app'@'127.0.0.1' to database 'blueprint_authority_goal_20261027'`. Therefore the database identity and schema could not be verified, and the `DatabaseMigrations`-using PHPUnit feature test was deliberately not run: running it could alter a schema contrary to this task's no-migrate/no-reset constraint. No SQLite or alternative database was used.
- Non-mutating checks passed: PHP syntax for the scoped service/test; `./vendor/bin/pint --test app/Modules/Site/Services/DownloadManualSiteNcrEvidence.php tests/Feature/Site/SiteRfiTest.php`; `./vendor/bin/phpstan analyse app/Modules/Site/Services/DownloadManualSiteNcrEvidence.php tests/Feature/Site/SiteRfiTest.php --no-progress --memory-limit=1G` (0 errors); Web BFF/route tests `node --test scripts/site-dashboard-routes.test.mjs scripts/dashboard-data.test.mjs` (108/108); `npm run typecheck`; `npm run build`; `node --test scripts/validate-site.test.mjs` (32/32); `node scripts/validate-site.mjs`; and Redocly lint of `openapi/phases/site.yaml`.
- Limits: the broad changed-file Web Biome invocation stopped on a pre-existing formatting difference in dirty `apps/web/src/server/auth/dashboard-data.mjs` (outside this task's hardening change); it was not rewritten. A mistaken `npx biome` invocation from `contracts/` failed to write its local npm cache (`EIO`) and did not alter dependencies. The MySQL regression remains unexecuted until the exact DBngin database grant is available. No task/story is marked Done; no commit, push, merge, deploy, provider activation, payment action, or owner acceptance occurred.

## 2026-10-27 SITE-MANUAL-NCR-EVIDENCE-DOWNLOAD-01 independent projection-scope review (pending owner end review)

- Reviewed only the manual NCR original/response/decision private-download chain in the preserved dirty `feature/dashboard-login-action-gates` workcopy at `eacc924a9a18b895b1e87480dfb3854ac8e0a690`. Delivery already fails closed on current active account/company, Contract `Active` plus Site `Available`, current completed handover, current contract/discipline/state-scoped `site.ncr.read` role/grant with the required Consultant appointment, exact stored owner/version/company/Contract-scope FileVersion, and checksum-verified private stream. It returns a concealed `404` for inaccessible/foreign/unpaired records, has no storage/public URL field, and only records completion for a nonnegative integer streamed-byte count.
- Found and fixed one scoped disclosure defect in the authorised NCR list projection: it previously rendered every UUID in persisted evidence JSON, including a malformed/unscoped reference that the download route correctly conceals. `ListScopedSiteNcrs` now verifies the evidence JSON owner tuple and the same exact original owner/company/Contract-scope FileVersion lookup before returning an opaque link ID for a manual NCR, response, or decision. A focused Site feature regression asserts that an unscoped FileVersion is absent from the list as well as unavailable from the stream. The public OpenAPI path parameter was also corrected from the misleading `recordId` to `fileVersionId`, matching the API/BFF route.
- Non-DB verification passed: PHP syntax checks; `./vendor/bin/pint --test app/Modules/Site/Services/ListScopedSiteNcrs.php tests/Feature/Site/SiteRfiTest.php`; `./vendor/bin/phpstan analyse app/Modules/Site/Services/ListScopedSiteNcrs.php tests/Feature/Site/SiteRfiTest.php --no-progress --memory-limit=1G` (`0 errors`); `node --test scripts/site-dashboard-routes.test.mjs scripts/dashboard-data.test.mjs`; focused Web Biome; `npm run typecheck`; `npm run build`; `node --test scripts/validate-site.test.mjs`; `node scripts/validate-site.mjs`; `npm run lint:openapi`; and `git diff --check` (all exit 0). The MySQL feature regression was not executed: DBngin access to the exact `blueprint_authority_goal_20261027` schema remains the previously observed `1044 Access denied` condition, so database identity/usability was not re-probed and no SQLite, alternate schema, credentials, migrations, reset, or configuration-loaded PHPUnit command was used.
- This remains a verification checkpoint, not story acceptance. BA-E09, BA-E10, the broader Site stories, the unresolved Grade A/Grade D policy inputs, and owner end review remain pending. No NCR semantics or access surface expanded; no commit, push, merge, deployment, grant, secret, provider, payment, or accepted-evidence pin change occurred.

## 2026-10-27 Grade A/B acceptance and signed-quantity cap checkpoint (local evidence; not owner-accepted)

- Implemented immutable Grade A/B inspection decisions, accepted-quantity rows, and command receipts. Grade A accepts verified quantity; Grade B accepts verified quantity with an open Contractor correction condition and warning. Grades C and D retain their correction/reinspection and NCR paths. Missing exact signed Contract quantity fails closed. Accepted A/B quantities are cumulative and cannot exceed the current signed quantity for that exact Contract work item; the transactional service locks that source while checking and recording. Excess returns `QUANTITY_LIMIT_EXCEEDED` without changing the decision, audit, or outbox. A/B decision requires current scoped Consultant authority, a claimed inspection, current handover and Contract source, current approved field drawing bound to its exact Design revision, and exact private photo FileVersion evidence.
- The scoped Consultant inspection read includes the accepted quantity, signed cap, unit, and Grade B condition. The dashboard offers A/B/C/D, asks for a positive quantity for A/B and a reason/condition for B, and only displays the cap when the scoped API projection provides it. The BFF forwards opaque IDs and user-entered values through the authenticated session/CSRF path.
- Full MySQL API suite passed: `DB_CONNECTION=mysql DB_DATABASE=blueprint_authority_platform_test php artisan test --compact` — **388 tests / 2,985 assertions**. Focused A/B MySQL coverage also passed earlier: **4 tests / 37 assertions**.
- Dashboard route/data tests passed: `node --test scripts/dashboard-data.test.mjs scripts/site-dashboard-routes.test.mjs` — **115/115**. `npm run typecheck` passed.
- Site and integration contract checks passed: `node --test scripts/validate-phase-integration.test.mjs scripts/validate-site.test.mjs` — **42/42**; `node scripts/validate-phase-integration.mjs` passed. OpenAPI lint passed for all **9** public contract documents, including Site, with the existing Foundation health-endpoint 4XX warning.
- Targeted Pint passed; targeted PHPStan passed with **0 errors** using `--memory-limit=512M`; `git diff --check` passed. No new commit was made; branch remains `feature/dashboard-login-action-gates` at `eacc924` with the pre-existing dirty work preserved.
- **Still open:** exact Grade D redo-IR Grade A/NCR closeability chain, payment linkage and reuse rules, notifications, remaining Site workflows, aggregate Site acceptance, and owner review. The broader contracts package still has the previously observed stale `EV-TENDER` evidence-pin mismatches; approved pins were not rewritten. This checkpoint does not mark any story or task Done and includes no push, merge, deployment, provider activation, or real payment.

## 2026-10-27 Grade A/B cap and explicit Grade D NCR closure (pending owner end review)

- Confirmed and implemented the cumulative signed-quantity cap for A/B: accepted quantity cannot exceed the exact signed Contract work-item total; an approved Contract change must supply a new current source.
- Grade D close is a reasoned, explicit Consultant action bound to the same open Grade D NCR's exact linked redo inspection after that inspection is accepted Grade A. The API checks current Contract/work-item/discipline source, inspection version, accepted quantity and latest NCR response. A pending/ungraded, Grade B, Grade C or Grade D follow-up returns a conflict and leaves the NCR open. The close decision is append-only and commits with its receipt, audit and outbox; it references the already-created accepted quantity and exact Grade A evidence without creating quantity or payment.
- The scoped read and dashboard preserve the closed state and show the reinspection/quantity references only to an authorized Consultant. The close action appears only when the server confirms the exact linked Grade A evidence.
- Verification: focused MySQL API test `test_contractor_site_manager_can_append_an_exact_evidence_response_to_a_grade_d_ncr` passed (1/101); full API suite earlier in the cycle passed (390/3,030), before only the final added evidence-reference field; Web dashboard route/data tests (115/115), typecheck, production build, Site/integration Node checks (42/42), both validators, all-nine OpenAPI lint, targeted Pint, PHPStan (0 errors), and `git diff --check` passed. The focused test covers the final event evidence refs.
- Additional quantity-cap regression: with a signed 100-unit Contract work item and two already accepted inspections of 30 and 40 units, a third Grade A decision for 31 units is rejected with `QUANTITY_LIMIT_EXCEEDED`; no third accepted quantity is recorded. Focused MySQL test passed (1 test / 10 assertions); the full `ExecutionAppointmentLookupTest.php` passed (65 tests / 815 assertions).
- This does not verify IPC consumption, Site dispute/overlap rules, every BA-E04 acceptance criterion, aggregate module acceptance, or owner review. BA-E04 is still Unverified. No story marked Done; no commit, push, merge, deployment, provider activation, or payment was performed.

## Site accepted-quantity remaining-balance projection — 2026-10-27

- **RED:** the MySQL `test_grade_a_blocks_quantity_that_would_push_cumulative_acceptance_over_the_signed_contract_total` regression failed because the detail projection lacked `quantityLimit.remainingQuantity` after 30 + 40 metres were accepted against a signed 100-metre item.
- **GREEN:** Site detail now calculates remaining quantity with MySQL `DECIMAL(30, 9)` arithmetic over accepted quantities scoped to the current Contract business version and work item. The detail API exposes it; OpenAPI requires it; the Next.js BFF validates and allowlists it; the grading form shows total/accepted/remaining and hides Grade A/B at zero. No browser-side numeric subtraction was added. The command still checks the cap in its transaction.
- Configured MySQL Site feature suite: `33 tests / 277 assertions` passed. Focused Grade A/B balance tests: `3 tests / 41 assertions` passed. Web dashboard-data/route tests: `116/116`; Next typecheck and production build passed; Site contract tests and fixture validator passed; all-nine OpenAPI lint passed (one existing health-route 4XX warning, plus a Node 20 deprecation notice); targeted Pint passed; Site PHPStan passed with `0 errors`.
- User-confirmed example: signed total 100, accepted 30 and 40, remaining 30; block above total until an approved Contract change supplies a new current signed source. Grade B remains accepted with a warning within the same cap.
- The full Site story and end-to-end browser path remain open. BA-E04 IPC consumption/duplicate-balance and its other acceptance criteria are not proven by this slice. No story or release gate is marked Done. No accepted evidence pins were changed; no commit, push, merge, deployment, provider activation or payment occurred.

## Shared design-system control alignment — 2026-10-27

- The Site grade form now uses the existing theme-managed `Input`, `Label`, `Select`, and `Textarea` components. This keeps the accepted quantity workflow on the shared dashboard system and avoids another set of native input styles.
- `node --test scripts/site-dashboard-routes.test.mjs`: passed `19/19`. The focused Site inspection projection test passed; changed-file Biome, `npm run typecheck`, and `npm run build` passed. `git diff --check` passed.
- No API authorization or quantity rule changed in this UI-only follow-up. Site browser walkthrough and story-level acceptance remain open.

## E-02 serial Grade A/B and IPC verification — 2026-11-04 (Review; no status change)

- **Task brief:** E-02, immutable Grade A/B decisions and accepted quantities, cumulative signed-work-item caps, and open Grade B visibility through IPC. Current revision: `cc28827` on `feature/site-rfi-localized-copy-test`. Relevant sources: the Site grading/accepted-quantity API and the existing Payments IPC source/queue contracts. E-02 remains dependent on E-01 and PL-06; Grade B closure policy and Owner acceptance remain open.
- **Grade A/B decision and cap checks:** `herd php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='test_grade_a_accepts_quantity_within_the_signed_contract_work_item_total|test_grade_a_blocks_quantity_that_would_push_cumulative_acceptance_over_the_signed_contract_total|test_grade_b_is_accepted_with_an_open_contractor_condition_and_payable_quantity|test_grade_b_cannot_push_cumulative_accepted_quantity_over_the_signed_contract_total' --no-ansi` — passed, **4 tests / 57 assertions**.
- **IPC source and retry checks:** `herd php artisan test tests/Feature/Payments/SubmitIpcClaimTest.php --filter='test_authorized_contractor_submits_exact_a_and_b_sources_and_replay_is_idempotent|test_site_payment_source_reader_returns_only_current_linked_grade_b_facts' --no-ansi` — passed, **2 tests / 59 assertions**.
- **QS/RE queue visibility and certification:** `herd php artisan test tests/Feature/Payments/CertifyIpcQuantityTest.php --filter=test_qs_and_re_queues_preserve_an_open_grade_b_condition_without_blocking_certification --no-ansi` — passed, **1 test / 10 assertions**.
- Tests ran serially through Herd using the MySQL database configured by `apps/api/phpunit.xml`. The checks cover decision/quantity immutability, signed quantity limits, exact IPC retry replay, Grade B source binding, visible open conditions, and certification remaining allowed. The IPC submission and persisted source-reader checks are separate component tests; they do not assert one end-to-end persisted grade-to-IPC chain.
- No runtime code or task status changed. E-02 remains Review pending its dependencies and Owner acceptance; Grade B condition closure authority/evidence and notification policy remain unresolved. No payment or production action was performed.

## E-04 manual NCR payment-source regression — 2026-11-04 (Review)

- Added a test-only assertion after the Consultant closes a manual NCR: the published `SiteAcceptedQuantityForPaymentReader` returns no claimable accepted quantities for the Contract.
- Focused MySQL check through Herd: `herd php artisan test tests/Feature/Site/SiteRfiTest.php --filter=test_resident_engineer_can_raise_an_independent_manual_ncr_with_exact_evidence_and_idempotency --no-ansi` — **1 test / 49 assertions passed**. Targeted Pint and PHPStan passed; a separate verifier reran the exact test and confirmed the boundary assertion.
- This establishes that the manual-NCR closure path itself does not create a Site accepted quantity. It is not a complete payment-claim API end-to-end test. E-04 remains Review; broader notification/inspection policy and Owner acceptance remain open. No payment behavior or task status changed.
## SITE-IR-HISTORY-CHAIN-01 — exact inspection correction history (2026-11-01; local verification, pending owner review)

- Added an authorization-scoped, read-only history projection for the exact linked inspection chain. It includes immutable request/decision/quantity refs, current business versions, Grade C reasons and evidence IDs, supported Grade A/B outcomes, and linked Grade D state/results. The client does not choose chain membership; missing, cyclic, malformed, stale, cross-Contract, or inconsistent predecessor/follow-up links fail closed.
- The inspection detail renders the ordered chain in English and Arabic and links only to records in the returned authorized chain. No workflow, authority, grade, dispute, quantity, payment, email, or deployment behavior changed.
- **Focused API:** `php artisan test --filter='test_scoped_inspection_read_'` — passed, 3 tests / 42 assertions.
- **Web:** `node --test scripts/dashboard-data.test.mjs` — 121 passed; `node --test scripts/site-dashboard-routes.test.mjs` — 20 passed; focused Biome, `npm run typecheck`, and `npm run build` passed.
- **Contracts/API quality:** `node scripts/lint-openapi.mjs` — all 9 documents validated (existing warnings: health 4xx, unused Tender component, Node 20 deprecation); focused Site fixture tests — 40/40; Pint passed; focused PHPStan reported 0 errors; `git diff --check` passed.
- **Independent review:** PASS against base `88e97dedfd47c690b7c8ae530af19cd8b587fc32`. The reviewer added regressions and fixed two confirmed issues: history now includes later Grade A/B and Grade D outcomes, and a correction predecessor must still have `correction-required` state. Final focused API result includes those fixes.
- **Limits:** no full API/contract suite or signed-in browser walkthrough was run in this slice. Existing unrelated OpenAPI warnings remain. Seaf review and aggregate Site acceptance remain open; no story is marked Done.

## PL-02 revocation, PL-03 reviewer independence, and E-04 NCR boundary recheck — 4 Nov 2026

- Current checkout: `feature/site-rfi-localized-copy-test` at `a0abfec` with uncommitted Site changes. All evidence below is local and uses synthetic MySQL fixtures.
- **PL-02 revocation:** revoked Contractor handover-signature grant returns forbidden without a signature, command, audit, outbox, Contract record-version, or activation change (1 test / 9 assertions). Revoked Contractor drawing-submit grant returns forbidden without command/audit/outbox state (1 / 6). A separate verifier reran both cases serially.
- **PL-03 duty separation:** the Design signoff actor and approved CEO decision actor are denied review of their exact dependent Site shop drawing even when each has a Site reviewer grant; an unrelated authorized reviewer succeeds. The denials leave no review row and no command/audit/outbox effects. Exact focused MySQL test: 1 / 25 assertions; independent verifier reran the final test.
- **E-04 payment boundary:** the manual NCR response-and-closure path was verified to leave `SiteAcceptedQuantityForPaymentReader` empty (1 / 49 assertions), with independent review. This does not verify an end-to-end payment claim.
- Targeted PHP Pint and PHPStan (0 errors), Site dashboard route/RFI navigation tests (23/23 on Node 22), TypeScript, targeted Biome, and `git diff --check` passed. The broader API suite is being run serially separately; no production build is claimed here.
- These are focused regressions only. PL-02, PL-03, E-04 and W-05 remain open for their broader criteria and Owner acceptance; no task status changed and no signature, payment or Site activation was created.

## E-04 Owner NCR read and Grade D redo verification — 2026-11-05 (Review; no status change)

- Current checkout: `codex/site-grade-d-arabic` at `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`; synthetic MySQL test database `blueprint_authority_platform_test` (MySQL 8.0.33).
- Added exact Owner-project-manager read assertions to the manual NCR lifecycle test. With `site.ncr.read` scoped to the exact Contract, the Owner sees exactly one NCR with its record reference, open state, severity, age, deadline, and responsible Contractor company. The regression keeps the Contractor actor for the subsequent response path.
- `php artisan test tests/Feature/Site/SiteRfiTest.php --filter=test_resident_engineer_can_raise_an_independent_manual_ncr_with_exact_evidence_and_idempotency` — **1 test / 57 assertions passed**.
- `php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter=test_contractor_site_manager_can_append_an_exact_evidence_response_to_a_grade_d_ncr` — **1 test / 129 assertions passed**. It covers exact Grade D response evidence, further instructions, a second Contractor response, linked redo inspection, Grade A, and closure; the NCR cannot close before the linked inspection is accepted.
- A fresh independent verifier reran both commands serially on the same MySQL test database and passed. It added an exact one-item assertion to ensure an unexpected extra NCR cannot pass the Owner read check. `git diff --check` passed for both test files.
- **Still open:** BA-E09 now has a persisted Project-scoped configurable severity/count rule that remains unset until an Owner configures it; its full lifecycle and verification remain open. BA-E10 manual-NCR follow-up inspection policy and full Grade D redo closeability remain open. E-04 remains Review pending its E-03/PL-06 dependencies, full acceptance, and Owner review. No product authorization, payment rule, payment source, or task status changed.

## E-05 current-checkout bilingual Web verification — 2026-11-05 (Review; no status change)

- Current checkout: `codex/site-grade-d-arabic` at `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`. The E-05 Notion record already contains a fresh independent serial MySQL result for six focused API tests / 78 assertions on this revision.
- Under Herd Node.js `v22.23.4`, `node --test scripts/site-period-report.test.mjs scripts/site-rfi-answer-navigation.test.mjs` passed **7/7**, including English/Arabic RFI-history dates and links to matching items, report-period coverage, source-unavailable states, stale-request protection, and the localized print view.
- `npm run typecheck` passed. `npm run lint` exited successfully on 527 files with no errors; it reported 9 warnings and 606 informational diagnostics, including Tailwind class-order suggestions.
- No production build was run: only 585 MiB was free on the workspace volume. No authenticated browser walkthrough was run because the Mac remained locked. E-05 stays Review pending M-01/PL-05/PL-06 and Owner acceptance; full browser acceptance remains open. No workflow, authority, payment, or task status changed.

## E-02 Grade A/B current-worktree retest — 2026-11-05 (Review)

- Current checkout: `codex/site-grade-d-arabic`; tests ran serially against the isolated `blueprint_authority_platform_test` MySQL database.
- `SiteGradeAcceptedQuantityIpcJourneyTest.php` passed **1 test / 99 assertions**; the direct Grade A and Grade B acceptance/immutability checks in `ExecutionAppointmentLookupTest.php` passed **2 / 35**; the QS/RE open-condition visibility and non-blocking certification check passed **1 / 10**. Total: **4 tests / 144 assertions**.
- With Herd Node.js 22, three targeted dashboard-data checks passed for Contractor inspection detail, IPC claim options, and QS queue/certification projections. Grade B’s accepted condition remains visible in the exact records and does not block IPC inclusion or QS/RE certification.
- E-02 remains Review: E-01 is Unverified, PL-06 is In progress, and Owner acceptance is pending. Grade B condition-closure authority/evidence and notification policy remain separate unresolved decisions. This was a verification-only checkpoint; no Site workflow or task status changed.

## E-02 Grade A accepted-quantity replay source — 2026-11-12

- Extended `ExecutionAppointmentLookupTest::test_grade_a_accepts_quantity_within_the_signed_contract_work_item_total` to retry the same Grade A command under current authority, then retry with a changed quantity under the same idempotency key. The source asserts exact replay is historical, changed-payload replay conflicts, and exactly one grade command, immutable decision, and accepted-quantity row remain.
- This source regression was not run. No acceptance calculation, IPC rule, payment rule, or persisted payment state changed.

## E-01 verified outage clock regression verification — 2026-11-05 (local evidence; Owner review pending)

- Current checkout: `codex/site-grade-d-arabic`, shared dirty worktree; tests used synthetic fixtures and the existing MySQL integration environment. No task status changed.
- Expanded the existing `ExecutionAppointmentLookupTest` coverage for non-Owner denial, Owner grants scoped to another Contract, wrong permission, exact replay, changed-payload retry conflict, audit/outbox/receipt persistence, immutable outage rows, unchanged inspection `due_at`, and outbox-failure rollback. The overlap case unions 60 and 30 minute windows into 75 minutes; it verifies no overdue notification at 11:44 and one after the adjusted 11:45 deadline.
- Serial Herd MySQL checks: `herd php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter=test_site_outage_verification_denies_non_owner_and_owner_with_wrong_contract_grant` — **1 test / 7 assertions passed**; `herd php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter=test_owner_verified_overlapping_outages_extend_only_the_adjusted_inspection_clock` — **1 / 18 passed**; `herd php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter=test_site_outage_verification_rolls_back_when_outbox_persistence_fails` — **1 / 5 passed**.
- `node --test scripts/validate-api-route-openapi-coverage.test.mjs` — **7/7 passed**. `npm run lint:openapi` — all 9 documents validated with existing warnings. The Laravel route list resolves the authenticated outage POST route.
- `npm run validate` continues to fail on pre-existing PL-01 accepted-artifact pin mismatches (EV-TENDER, EV-CONTRACTS and EV-SITE); route/OpenAPI coverage reports no E-01 gap after the aggregate pointer was added. No accepted PL-01 pin files were changed in this pass.
- Web regression: `npm run typecheck` passed; `node --test scripts/dashboard-data.test.mjs scripts/site-command-center.test.mjs` — **127/127 passed**. `git diff --check` passed.
- `herd php artisan pint --test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` is not a defined Artisan command. `herd php vendor/bin/pint --test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` reports `fully_qualified_strict_types` and `ordered_imports`; no broad formatting was applied to this shared, already-dirty file. Targeted PHPStan initially found one strict null comparison in the E-01 clock helper, which was corrected to an `isset` guard. The final targeted PHPStan run reports four remaining diagnostics in pre-existing test code (nullsafe access, misplaced PHPDoc, always-true assertion, and untyped helper array); it reports none in the E-01 services.
- **Limit at this 2026-11-05 checkpoint:** there was no Owner UI secure upload flow for an original `system-outage` FileVersion. The verify API accepts only the server-resolved exact FileVersion pin. A later local implementation adds the Owner upload/verify form; current project-timezone handling is tracked in [spec 217](../217-site-outage-project-timezone/spec.md) and remains unverified until the coordinated bulk pass. E-01 remains open; this entry does not mark any task complete.

## E-01 Owner outage-evidence upload — independent verification (2026-11-05 17:00 UTC)

- Current checkout: `codex/site-grade-d-arabic` at `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`. The worktree contains unrelated local changes and `tmp/`; they were preserved. No commit, push, migration, deployment, or Notion update was performed by the verifier.
- The Owner upload and existing verification paths derive Owner, company, project, and Contract scope server-side. The upload creates a private original FileVersion tied to the exact proposed outage; replay checks current authorization and rejects changed bytes. Upload alone does not adjust inspection deadlines. Both API routes are present, and the BFF enforces trusted-origin and CSRF checks.
- Fresh serial MySQL tests passed: upload/replay/verify (**1 test / 19 assertions**) and Owner-grant/Contract denial (**1 / 4**). `node --test scripts/site-outage-evidence.test.mjs` passed **5/5**; Node 24 `npm run typecheck` passed; targeted Biome passed with one warning in the already-dirty dashboard adapter; route/OpenAPI test passed **7/7**; OpenAPI lint validated all nine documents; both Laravel route-list checks found the routes; `git diff --check` passed.
- The verifier fixed one formatting issue on the outage deadline parser line; no behavior defect was confirmed. Repository-wide `npm run validate` still fails on PL-01 accepted-artifact and operation-reference mismatches for EV-TENDER, EV-CONTRACTS, and EV-SITE. Accepted pins remain untouched.
- No production build or browser walkthrough of the upload form was run. E-01 remains In progress: the four-hour RE window, breach identity/notices, upstream contract/handover/drawing dependencies, and Owner review remain open. No signature, financial opening, payment, live email, or production action occurred.

## E-01 overdue notice and breach identity — 2026-11-05 20:10 UTC (partial; Owner review pending)

- The overdue scan now considers only current-version submitted or claimed IRs with a configured due time and the exact current handover. After the outage-adjusted due time, it records the existing Contractor notice for an unclaimed IR and an in-app Consultant notice only for the current execution appointment and exact-discipline `site.ir.claim` authority. A claimed IR targets only its current claim holder, after current authority checks.
- The four-hour response interval is continuous from the adjusted due time. A scan at the exact boundary does not record a breach; a later scan records one immutable `consultant-sla-breach` identity only while the IR remains submitted/claimed and an execution appointment was active at the escalation boundary. The breach fact and schema-version-1 outbox event retain the exact IR reference, Consultant company/appointment, original and adjusted deadline, and escalation time. No payment or penalty effect is created.
- Independent review initially found the runtime event causation did not satisfy the system-event schema. The schema now accepts a runtime `sourceRef` bound to the IR while preserving the fixture-only `sourceFixtureId`; Communications validation rejects mismatched runtime references. The verifier rechecked and passed the fix.
- Serial MySQL `ExecutionAppointmentLookupTest.php` passed **102 tests / 1,384 assertions** before the final schema-causation field addition; after that addition, the three affected Site deadline tests passed **3/3 / 37 assertions**. Communications contract tests passed **27/27**, `node scripts/validate-communications.mjs` passed, targeted Pint passed, PHPStan on the scanner passed with **0 errors**, and `git diff --check` passed.
- **Still open:** reassignment command and current assignee transfer are implemented locally, with the original deadline and inspection-keyed breach left unchanged; API lifecycle and bilingual browser checks are deferred to the bulk verification phase. The P-02 consumer/feed and hosted scheduler execution remain unverified. Owner delivery routing stays unresolved, email remains paused, and E-01 dependencies/upstream workflows plus Owner acceptance remain open. E-01 stays **In Progress**; no accepted evidence pin, signature, payment, penalty, live email, or deployment changed.

## E-01/E-08 source checkpoint — in-app Consultant breach alert (2026-11-10; verification deferred)

- The four-hour breach transaction now creates a persisted, source-bound in-app notice for the current responsible Resident Engineer, or current eligible claim candidates if the IR remains unclaimed. Inbox visibility rechecks the exact breach, inspection, Contract version, active appointment, claim state, role, discipline, and current permission; revocation or stale assignment suppresses it.
- The notice code is allow-listed in the proposed Site OpenAPI and strict web parser, with EN/AR title copy. The shared notice writer now rejects partial or malformed immutable source tuples and coded notices without a source. Regression sources cover visibility, revocation, source validation, parser acceptance, and contract vocabulary.
- No email/provider/relay behavior or Penalty effect was enabled. No tests or validators were run; include API/MySQL, OpenAPI, web checks, and bilingual browser review in the coordinated bulk pass. E-01/E-08 remain open.

The notification writer's source version check also matches the persisted unsigned MySQL INT range exactly and rejects numeric-string coercion and overflow; deferred API regression cases cover both.

## Site Grade C/D decision evidence preview source checkpoint — 2026-11-07 (not runtime-verified)

- `DownloadSiteInspectionEvidence` now additionally resolves only the Grade C/D photo IDs exposed by the current scoped inspection detail, and confirms exact immutable decision refs plus original Controlled Evidence ownership/scope before opening the private object. Existing Contractor-owned inspection evidence and dispute-context access keep their prior checks.
- Grade C/D correction-history evidence IDs are now shown with the existing in-page image/PDF preview and download fallback; the exact IDs remain visible for traceability. English/Arabic content is reused from the existing Site inspection locale dictionary. Site OpenAPI documents the expanded source membership.
- Synthetic API regression sources now exercise both C and D decision-photo delivery and reject unpinned Consultant evidence. Data helpers, local login identities, secret environment source, and the fact that the current browser seeder has no graded records or available Contract are recorded in `specs/133-site-grade-decision-evidence-preview/spec.md`.
- **Verification deferred by instruction:** no PHPUnit, web tests, OpenAPI checks, static analysis, typecheck, build, browser walkthrough, or diff check was run in this coding phase. Runtime security, both locales, preview stream headers/bytes/audits, and final source review remain unverified. E-03/W-05 remain open; no Notion status or accepted evidence pin changed.
## Contractor inspection-history status localization — 2026-11-07 (source implementation; verification deferred)

- The Contractor's own inspection-history card now maps known `submitted`, `claimed`, `accepted`, `correction-required`, and `rejected` state values through the existing EN/AR Site dictionary. Unknown values remain unchanged and are isolated with `<bdi dir="auto">`; user-entered discipline, activity and location data are not translated.
- Added `apps/web/scripts/site-inspection-history-status-localization.test.mjs` for deferred source regression. No API, seed, credential, or workflow behavior changed. Synthetic lifecycle data is available from `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`; the Contractor preview identity and private password source are documented in spec 136 without storing the secret.
- **Verification deferred by instruction:** the regression, lint, typecheck, build, and authenticated EN/AR walkthrough were not run. The local preview Contract remains locked, so no bypass or signature data was introduced. W-05 and Site parent tasks remain open.

## Site inspection detail state localization — 2026-11-07 (source implementation; verification deferred)

- The inspection detail heading, linked correction follow-up, and restricted Grade C/D dispute context now render known inspection states through the shared EN/AR dictionary. Unknown values remain unchanged and are isolated with `<bdi dir="auto">`; activity, reason, and discipline content retain their source text.
- Added `apps/web/scripts/site-inspection-detail-status-localization.test.mjs` for the deferred bulk pass. The change does not alter any BFF request, authorization-derived controls, preview, or workflow behavior. Synthetic lifecycle data and the local Contractor identity/password source are documented in spec 137; no credential value is stored.
- **Verification deferred by instruction:** no tests, lint, typecheck, build, browser walkthrough, or diff check was run. W-05 and Site lifecycle tasks remain open.

## Site notification title direction — 2026-11-07 (source implementation; verification deferred)

- Site notification titles now render unchanged in `<bdi dir="auto">` inside the Arabic/English command center. This covers authored text and system titles without rewriting the stored notification. Category labels, locale-formatted dates, unread state, filters, and target links are unchanged.
- Added `apps/web/scripts/site-notification-title-bidi.test.mjs` for the deferred bulk pass. No API, data, authorization, or notification behavior changed. Synthetic inbox fixtures and preview identity/password sources are documented in spec 138; no password value is stored.
- **Verification deferred by instruction:** the regression, lint, typecheck, build, and authenticated bilingual browser walkthrough were not run. W-05 and PL-16 remain open.

## Grade D NCR recipient intents — 2026-11-09 (source implementation; verification deferred)

- Grade D now writes a separate internal in-app intent for the designated
  Resident Engineer, Contractor Site Manager and Owner Project Manager only when
  the exact current Contract, discipline, role and `site.ncr.read` authority is
  present. All three accounts come from the completed signed handover; the
  separate grading Site Engineer remains only the immutable decision actor. No
  recipient is guessed.
- Each intent shares the Grade D transition event as its logical recipient-dedupe
  source, pins the decision, NCR and rejected IR chain, and includes static copy
  plus a safe inspection target only. Materialization and inbox reads repeat the
  source, latest NCR-decision, designation and authority checks; a closed or
  inconsistent latest NCR decision suppresses delayed materialization and hides
  a previously persisted notice. A revoked recipient is suppressed.
- Added deferred regression sources for recipient set/scope/redaction,
  revocation/dedupe, delayed-relay-after-close, post-close inbox concealment and
  scheduled relay locks. No test, check, relay, migration,
  seeder, browser, provider action or task-status change occurred.

## Grade A/B outcome notice source binding — 2026-11-09 (source implementation; verification deferred)

- The existing internal Grade A/B outcome notice to the exact submitting
  Contractor account now persists the immutable Grade A/B decision tuple. Inbox
  reads re-resolve that decision and its accepted inspection and fail closed on
  a missing, mismatched, non-current, cross-Contract, non-awarded-company, or
  non-accepted source. The current `site.ir.submit` authority gate remains
  unchanged.
- Added a deferred API regression for the persisted source tuple, required
  permission, and fail-closed inbox omission after a corrupted source version,
  a mismatched recipient, or a different awarded-Contractor account carrying a
  valid submit grant. No test, validator, lint, typecheck, build, migration,
  seeder, browser, provider action, or task-status change occurred.

## Grade C correction notice source binding — 2026-11-09 (source implementation; verification deferred)

- The existing internal Grade C correction notice to the exact submitting
  Contractor now persists its immutable Grade C decision tuple. Inbox reads
  re-resolve the original correction-required inspection, its linked correction
  IR, exact submitter, awarded company, and current Contract scope, failing
  closed on any mismatch. The existing current `site.ir.submit` gate remains
  unchanged.
- Added a deferred API regression for the tuple and fail-closed inbox omission
  after a corrupted Grade C source version or a different awarded-Contractor
  account with a valid submit grant. No test, validator, lint, typecheck,
  build, migration, seeder, browser, provider action, or task-status change
  occurred.

## Grade D NCR review notice source binding — 2026-11-09 (source implementation; verification deferred)

- The existing internal Grade D NCR review/closure notice to currently eligible
  Contractor Site Managers now persists the immutable NCR decision tuple. Inbox
  reads re-resolve the latest exact decision, its response, parent NCR, rejected
  inspection, awarded company, and current Contract scope, failing closed on
  any mismatch or superseded decision. The existing `site.ncr.respond` grant
  gate and recipient-candidate policy remain unchanged.
- Added a deferred API regression for the persisted tuple and fail-closed inbox
  omission after a corrupted NCR decision source version. No test, validator,
  lint, typecheck, build, migration, seeder, browser, provider action, or
  task-status change occurred.

## Grade dispute review notice source binding — 2026-11-09 (source implementation; verification deferred)

- The existing internal Resident Engineer review notice to the exact submitting
  Contractor Site Manager now persists its immutable dispute-action tuple.
  Inbox reads re-resolve the RE decision action, its exact persisted original
  Grade C/D decision source tuple and the resolved decision's own business
  version, dispute, original correction-required/rejected inspection, exact
  submitter, awarded company, and current Contract
  scope, failing closed on any mismatch. `site.ir.dispute` now receives the
  inspection's actual state, matching the command's scoped-authority check;
  adjudication semantics remain unchanged.
- Added a deferred API regression for the tuple and fail-closed inbox omission
  after independently corrupted dispute-action source type, source ID, source
  version, resolved-decision version mismatch with the action tuple otherwise
  matching the dispute pin, or a grant that excludes the current inspection
  state. No test,
  validator, lint, typecheck, build, migration, seeder, browser, provider
  action, or task-status change occurred.

## Inspection assignment notice source binding — 2026-11-09 (source implementation; verification deferred)

- The existing internal assignment notice to eligible appointed Consultant Site
  Engineers now persists its exact submitted inspection tuple. Inbox reads
  re-resolve the submitted inspection, Contract scope, current execution
  appointment, role, discipline, and `site.ir.claim` authority, failing closed
  after a claim or any source mismatch. The existing recipient pool remains
  unchanged.
- Added a deferred API regression for the persisted tuple and fail-closed inbox
  omission after a corrupted inspection source version. No test, validator,
  lint, typecheck, build, migration, seeder, browser, provider action, or
  task-status change occurred.

## Inspection reassignment notice source binding — 2026-11-09 (source implementation; verification deferred)

- The existing direct reassignment notice to the selected Consultant Site
  Engineer now persists its immutable reassignment tuple. Inbox reads
  re-resolve the claimed inspection, reassignment result version, exact current
  claim assignee, Contract scope, execution appointment, role, discipline, and
  `site.ir.claim` authority, failing closed on any mismatch. Reassignment
  policy and deadline behavior remain unchanged.
- Added a deferred API regression for the persisted tuple and fail-closed inbox
  omission after a corrupted reassignment source version. No test, validator,
  lint, typecheck, build, migration, seeder, browser, provider action, or
  task-status change occurred.

## 2026-11-07 coding checkpoint — Consultant SLA breach history

- Added a read-only, Owner-admin report for immutable Consultant SLA breach facts within the exact Contract scope, with any later inspection grade joined to the original inspection record. This preserves the recorded breach when a later grade is issued.
- The slice adds no penalty rules, fee calculations, payment effects, notifications, or inspection workflow mutations. E-01 remains in progress; P-02 remains unimplemented pending its dependencies and business decisions. No Notion status or accepted evidence pin changed.
- Added API and web regression sources under `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` and `apps/web/scripts/site-consultant-sla-history.test.mjs`, using synthetic fixtures.
- **Verification deferred by instruction:** no tests, validators, lint, typecheck, build, route inventory, or browser walkthrough were run. The new checks are queued for the agreed bulk verification phase.

## 2026-11-07 coding checkpoint — assignment-relative Consultant response window

- A valid reassignment after the outage-adjusted due time now starts a new four-continuous-hour response window for the replacement; a reassignment before due cannot move the window earlier. The inspection due time and SLA remain unchanged.
- Immutable breach history now includes the responsible current Consultant account where one exists. The Owner history UI and exact API contract expose that account ID in English and Arabic; unclaimed history keeps it null.
- Regression source covers reassignment during the original response window, the replacement's exact four-hour boundary, responsible-account persistence, and the existing breach-history projection.
- No tests, checks, build, or browser review were run. Results are deferred to the agreed bulk pass; E-01 remains open.

## Grade A/B/C designated Owner outcome notice — 2026-11-09 (source implementation; verification deferred)

- Grade A/B/C now adds a generic in-app outcome notice for the Owner Project Manager named by the exact current completed Site handover, and only when the Owner account has current Contract-scoped `site.ncr.read` permission for the inspection discipline. The notice contains no grade, accepted quantity, evidence, or payment detail; existing submitting-Contractor notices remain unchanged. Grade D retains its existing designated-party notice path.
- The inbox revalidates the exact grade decision and resulting accepted/correction-required IR state, exact Contract version, current handover designation, recipient company/role, and current scoped permission. A stale source, substituted Owner recipient, or revoked grant is omitted.
- Added deferred MySQL regression sources for Grade A and C Owner delivery, stale-source denial, non-designated Owner denial (A), and revoked-grant denial. EN/AR command-center copy assertions cover the generic code. No tests, validators, lint, typecheck, build, browser review, or Notion status changes were run. BA-E03 AC4 is partial pending bulk verification and full Owner review.

## M-06 current field drawing preview stream (2026-11-10; implementation only)

- Added a Site-owned private stream for a Shop drawing only while it remains in the current Contract field register. The stream rechecks current `contract.read`, Active/Site Available state, the exact current approved Design-backed Shop reference, and the original Contractor FileVersion owner tuple before streaming.
- The handover UI now previews through a session-bound same-origin BFF usable by Owner and awarded Contractor contract readers; it no longer relies on the Owner Procurement Manager-only Project document register. Response bytes are checksum-verified, length-pinned, private/no-store/nosniff, with Site download start/completion audit.
- Added an API regression source for current Owner/Contractor access, revocation, guessed IDs, exact bytes and audit counts; a BFF regression source; Site route inventory/OpenAPI entries; and spec 204. No tests, contract validators, lint/typecheck/build, database commands, or browser walkthrough were run. M-06/W-05 remain open pending bulk verification and role walkthrough.

