# Tasks

### E-01/W-05 reassignment response-window visibility — 2026-11-10 (coding checkpoint; unverified)

- The existing owner-approved four-hour calculation is now shared by the overdue scanner and authorized inspection queue. The queue returns the current response-window start/end, including the replacement's fresh window after an overdue reassignment; the bilingual page formats both in project timezone.
- OpenAPI and the strict BFF projection are aligned. Regression sources assert the synthetic 13:00–17:00 replacement window and reject malformed/non-four-hour intervals. Reassignment feedback distinguishes the unchanged Contract due time from the restarted review window.
- The same queue contract now declares the existing date-only proposed inspection window and due fields, and API serialization uses UTC ISO date-times for submitted/due timestamps.
- No tests, validators, lint, typecheck, build, or browser walkthrough were run; include the API/MySQL lifecycle, web, contract, and EN/AR queue checks in the final bulk pass. E-01/W-05 remain open.

### E-01 owner outage-evidence upload brief (2026-11-05; local implementation, not owner-accepted)

- **Task:** provide an Owner-facing private upload path for the exact original Controlled Evidence FileVersion required by the existing verified-outage command.
- **Current revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `codex/site-grade-d-arabic`; preserve all existing worktree changes and `tmp/`.
- **Owned files:** Site upload service/controller/route and focused MySQL regression; Site OpenAPI and any route-coverage fixture required for the new operation; authenticated Web BFF adapter/route, bilingual Site dashboard form/dictionary, and focused Web regression; this task entry and Site verification record.
- **Contract:** allow only the current Owner company with an active Owner-administrator `site.outage.verify` grant scoped to the exact Active/Available Contract. Upload exactly one private file as original evidence owned by `system-outage` business version 1, with project/company/contract scope resolved by the server. The existing verify command remains the only operation that records an outage interval or adjusts an inspection deadline. Preserve idempotent replay/conflict handling; do not expose storage metadata, accept raw FileVersion IDs as evidence, fabricate handover/signature approval, or weaken activation gates.
- **Checks:** focused serial MySQL API tests for allowed upload, exact scope, denied role/grant/Contract, private metadata and retry behavior; Site fixture/OpenAPI/route coverage; focused BFF/UI regressions in English and Arabic; changed-file Pint/Biome, Web typecheck/build when available, and `git diff --check`.
- **Dependency:** existing Controlled Evidence private object store and the already-implemented `site/commands:verify-outage` API. No signature, handover, email, price, payment, production, or deployment behavior is in scope.

### E-01 owner outage-evidence upload verification (2026-11-05; local, independently verified)

- On `codex/site-grade-d-arabic` at `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`, the Owner-admin upload route stores exactly one private original `system-outage` FileVersion against the proposed outage record, with scope resolved server-side. Upload alone does not verify an outage or change an inspection deadline; the existing verify command remains authoritative.
- Fresh independent checks passed: focused serial MySQL upload/replay/verification and denied-grant tests (**2 tests / 23 assertions**); `node --test scripts/site-outage-evidence.test.mjs` (**5/5**); Node 24 typecheck; targeted Biome; API route/OpenAPI coverage (**7/7**); nine-document OpenAPI lint; Laravel route-list checks; and `git diff --check`. The verifier corrected one formatter issue; no behavior defect was confirmed.
- Repository-wide `npm run validate` remains failing on PL-01 accepted-artifact pin and operation-reference mismatches for EV-TENDER, EV-CONTRACTS, and EV-SITE. No accepted pins were changed. A signed-in browser walkthrough of the new upload form and a production build were not run.
- **Still open:** the four-continuous-hour RE grade/reassign window, breach identity/notice behavior, upstream Contract/handover/drawing dependencies, aggregate validation, and Owner review. E-01 remains In progress; this slice does not complete the task or authorize signatures, financial opening, payment, email, or deployment.

### SITE-GRADE-DISPUTE-CONTEXT-AND-UI-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** enable an authorized Contractor Site Manager to submit a Grade C/D dispute from the inspection workspace.
- **Owned files:** API-only narrow dispute-context read/service/controller/route and regressions; Web BFF/routes/form/detail page and regressions; Site OpenAPI and this task record.
- **Contract:** `site.ir.dispute` permits only exact Active/Available Contract + IR + immutable Grade C/D decision + verified original Contractor evidence pinned to that IR. The context projection must not include Consultant evidence, storage metadata, correction history, or NCR data. Preserve the existing dispute command and its immutable audit/outbox behavior. No adjudication, notifications, NCR, payment, or grade outcome change.
- **Checks:** focused real-MySQL API tests, Web dispute/BFF regressions, changed-file Pint/Biome, Web typecheck, OpenAPI lint/route coverage, and `git diff --check`.
- **Base:** `819bd2a`.
- **Results:** dedicated dispute-context API regression passed 1/1 with 13 assertions; scoped Contractor evidence download regression passed 1/1 with 22 assertions. Web dispute/BFF tests passed 4/4; changed-file Pint/Biome, PHP syntax, Web typecheck, OpenAPI lint (9 documents), route/OpenAPI coverage, and `git diff --check` passed. Independent review found no in-scope defect.
- A later combined API rerun passed 7 tests but 3 failed during parallel MySQL test-schema setup (missing `migrations`/`failed_jobs` tables and pre-existing `cache`); those failures occurred before assertions and are consistent with two PHPUnit processes sharing the test database. Build and authenticated browser walkthrough were not run. Owner review remains pending.

### SITE-DAILY-REPORT-FORM-I18N-AND-RETRY-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** localize Site daily progress report submission/correction in English and Arabic, and recover the form after network failures.
- **Owned files:** daily report form, Site page locale wiring, dashboard locale dictionary, and focused Web regressions.
- **Contract:** preserve existing BFF routes, actor/Contract scope, payloads, idempotency/retry semantics, evidence behavior, and report state transitions. Keep form inputs fixed across ambiguous retries; allow editing after a definitive incomplete response, preserving draft/report/photo identity.
- **Checks:** focused localization/retry regressions (RED then GREEN), changed-file Biome, Web typecheck, and `git diff --check`.
- **Base:** `19b200a`.
- **Results:** `node --test scripts/site-daily-report-routes.test.mjs` passed 7/7; changed-file Biome, `npm run typecheck`, and `git diff --check` passed. Fresh independent review confirmed stable payload retries, safe incomplete-draft recovery, EN/AR copy, and that photo changes after an incomplete draft reset the prior upload identity.
- Build and authenticated browser walkthrough were not run. Owner review remains pending.

### SITE-INSPECTION-QUEUE-I18N-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** localize the Site inspection claim queue's scope, loading, empty, unavailable, claim, deadline, and date copy in English and Arabic.
- **Owned files:** Site page locale wiring, inspection queue component, dashboard locale dictionary, and existing route regression.
- **Contract:** preserve claim eligibility, payloads, authorization, and queue data. Format dates by active locale; retain user-authored work-item content. No API/workflow change.
- **Checks:** focused route regression (RED then GREEN), changed-file Biome, Web typecheck, and `git diff --check`.
- **Base:** `6a7b99e`.
- **Results:** `node --test scripts/site-dashboard-routes.test.mjs` passed 21/21, including the new queue-localization assertions. Changed-file Biome, `npm run typecheck`, and `git diff --check` passed. Fresh review confirmed EN/AR copy, RTL, locale date formatting, and unchanged claim access/payload.
- Two stale English-string assertions for already-localized grade/NCR forms were updated. Build and browser walkthrough were not run; owner review remains pending.

### SITE-INSPECTION-DETAIL-I18N-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** localize the Site inspection detail shell's summary, fallback, and navigation copy in English and Arabic.
- **Owned files:** inspection detail page, dashboard locale dictionary, and focused Web route/localization regression.
- **Contract:** preserve raw user-authored and technical values, exact evidence IDs/links, capability gates, and all read/submit behavior. Presentation-only; no API/workflow change.
- **Checks:** focused regression (RED then GREEN), changed-file Biome, Web typecheck, and `git diff --check`.
- **Base:** `57aa282`.
- **Results:** `node --test scripts/site-inspection-detail-i18n.test.mjs` passed 1/1; changed-file Biome, `npm run typecheck`, and `git diff --check` passed. Fresh review localized two remaining labels and confirmed IDs, evidence links, permissions, and read flow were unchanged.
- No browser walkthrough or production build was performed. Owner review remains pending.

### SITE-MEETING-MINUTES-I18N-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** localize meeting minutes issue/history/action forms, validation, and feedback in English and Arabic.
- **Owned files:** `site-meeting-minutes.tsx`, dashboard locale dictionary, and focused Web localization regression.
- **Contract:** preserve meeting/action workflows, API/BFF routes and payloads, user-authored content, and existing evidence-preview behavior. No workflow or authorization change.
- **Checks:** focused localization regression (RED then GREEN), changed-file Biome, Web typecheck, and `git diff --check`.
- **Base:** `16076d3`.
- **Results:** `node --test scripts/site-meeting-minutes-routes.test.mjs` passed 3/3; changed-file Biome, `npm run typecheck`, and `git diff --check` passed. Fresh independent review confirmed EN/AR coverage, RTL, locale-aware dates, and preservation of user-authored content and workflow behavior.
- Build and authenticated browser walkthrough were not run. Owner review remains pending.

### SITE-NCR-WORKFLOW-I18N-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** localize the manual Site NCR form, existing NCR history, and Contractor response/Consultant decision feedback in English and Arabic.
- **Owned files:** `site-ncr-workflow.tsx`, dashboard page only if locale wiring/direction needs it, dashboard locale dictionary, and focused Web regression.
- **Contract:** preserve BFF routes, actor/Contract scoping, validation rules, upload semantics, and state transitions. Presentation-only; no notification/decision authority changes.
- **Checks:** focused localization regression (RED then GREEN), changed-file Biome, Web typecheck, and `git diff --check`.
- **Base:** `2ed96a3`.
- **Results:** `node --test scripts/site-ncr-workflow-i18n.test.mjs` passed 1/1; changed-file Biome, `npm run typecheck`, and `git diff --check` passed. Fresh independent review confirmed EN/AR copy and RTL direction; routes, authorization, payloads, uploads, validation, and state transitions are unchanged.
- Build and authenticated browser walkthrough were not run. Owner review remains pending.

### SITE-INSPECTION-GRADE-FORM-I18N-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** localize the Site inspection grading form’s labels, grade options, quantity guidance, validation, upload, and submission feedback in English and Arabic.
- **Owned files:** grading form, inspection detail page, dashboard locale dictionary, and a focused Web regression.
- **Contract:** preserve server-derived grade/quantity availability, request payloads, evidence handling, and authorization. Presentation-only; no API/workflow change.
- **Checks:** focused regression (RED then GREEN), changed-file Biome, Web typecheck, and `git diff --check`.
- **Base:** `3d50389`.
- **Results:** `node --test scripts/site-inspection-grade-form.test.mjs` passed 1/1; changed-file Biome, `npm run typecheck`, and `git diff --check` passed. Fresh independent review confirmed EN/AR copy and RTL direction; grade availability, quantity checks, authorization, evidence flow, and payload were unchanged.
- Build was not run because of the known Turbopack port-binding restriction. No authenticated browser walkthrough was performed; owner review remains pending.

### SITE-CORRECTION-RESUBMISSION-I18N-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** localize the Contractor correction-resubmission form in English and Arabic.
- **Owned files:** the resubmission form, inspection detail page, dashboard locale dictionary, and its focused Web regression.
- **Contract:** preserve the existing server-derived capability gate, request payload, authorization, retry semantics, and file evidence flow. Use existing locale/RTL behavior; no API/workflow change.
- **Checks:** focused form regression, changed-file Biome, Web typecheck, and `git diff --check`.
- **Base:** `9d4182f`.
- **Results:** `node --test scripts/site-correction-resubmission-form.test.mjs` passed 4/4; changed-file Biome, `npm run typecheck`, and `git diff --check` passed. Fresh independent review confirmed EN/AR labels and RTL direction and found no changes to the capability gate, auth, payload, retry, or upload behavior.
- The production build remains blocked because Turbopack cannot bind a local port in this environment. No authenticated browser walkthrough was performed; owner review remains pending.

### SITE-REPORT-RFI-NAV-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** link each period-report RFI to the correct existing routing or response queue item.
- **Owned files:** `apps/web/src/app/(main)/dashboard/site/site-period-report-model.mjs`, `apps/web/src/app/(main)/dashboard/site/report/site-period-report.tsx`, and focused report regression.
- **Contract:** retain the existing scoped routing/response reads, project and Contract context, and current EN/AR copy. No API or workflow change.
- **Checks:** regression for both source queues (RED then GREEN), changed-file Biome, Web typecheck, and `git diff --check`.
- **Base:** `37f1b79`.
- **Results:** `node --test scripts/site-period-report.test.mjs` passed 5/5; changed-file Biome passed; `npm run typecheck` passed; `npm run test:foundation` passed 166/166; `git diff --check` passed. Fresh independent review passed without fixes.
- The combined production build remains unverified because Turbopack was unable to bind a local port in this environment. No API or workflow policy changed; no authenticated browser walkthrough was performed.

### SITE-RFI-ANSWER-NAV-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** make the existing Site RFI answer notification link land on the matching Contractor history item.
- **Owned files:** `apps/api/app/Modules/Site/Services/AnswerSiteRfi.php`, `apps/web/src/app/(main)/dashboard/site/site-rfi-history.tsx`, and focused API/Web regressions.
- **Contract:** preserve current recipient and authorization checks, project/Contract query IDs, and notification semantics; provide a matching history-item anchor. No API behavior or workflow policy change.
- **Checks:** focused API notification regression and Web anchor regression, changed-file Pint/Biome, plus `git diff --check`.
- **Base:** `2dcc1fd`.
- **Results:** `node --test scripts/site-rfi-answer-navigation.test.mjs` passed (1); from apps/api, `vendor/bin/phpunit tests/Feature/Site/SiteRfiTest.php --filter=test_exact_appointed_design_consultant_issues_an_immutable_answer_against_current_revision --testdox` passed (1 test / 9 assertions); from apps/web, `npm run typecheck` passed. Changed-file Biome, Pint, and `git diff --check` passed.
- The existing notification path already retained the correct projectId/contractId and RFI ID; the history now renders a matching item anchor. Recipient and authorization checks are unchanged. A broader SiteRfiTest run was interrupted without results. No authenticated browser walkthrough was performed.

### SITE-NOTIFICATION-SCOPE-STALE-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** prevent Site notification inbox items from crossing Contract scopes or remaining visible after confirmed loss of read access.
- **Owned files:** `apps/web/src/app/(main)/dashboard/site/site-command-center.tsx` and `apps/web/scripts/site-command-center.test.mjs`.
- **Contract:** keep the existing session-scoped inbox API, SSE and notification behavior. Ignore superseded responses; clear items/unread count for current 401/404 access outcomes; keep transient failures distinct from an empty inbox. No API/policy change.
- **Checks:** focused inbox regressions (RED then GREEN), changed-file Biome, Web typecheck/build, and `git diff --check`.
- **Base:** `ef50f7840c87fe8c206afe8d5f18d57a073e23bc`.
- **Results:** from apps/web, `node --test scripts/site-command-center.test.mjs` passed 6/6; changed-file Biome, `npm run typecheck`, and `npm run test:foundation` passed (165/165); repository `git diff --check` passed. Fresh independent review passed with no fixes.
- **Build limitation:** `npm run build` remains unavailable because an unrelated active project build holds the Next `.next/lock`; that process was not interrupted.
- The focused regression checks guard wiring rather than mounting React to simulate a delayed response. Existing SSE and EN/AR states were preserved. No API or workflow policy changed; owner review remains pending.

### SITE-REPORT-CONTEXT-STALE-01 local checkpoint (2026-11-02; owner review pending)

- **Goal:** prevent a Site period report from showing data belonging to a previous project/Contract when context changes or overlapping reads resolve out of order.
- **Owned files:** `apps/web/src/app/(main)/dashboard/site/report/site-period-report.tsx` and `apps/web/scripts/site-period-report.test.mjs`.
- **Contract:** retain the existing session-scoped report list/detail reads and current EN/AR states; clear stale data on context change and ignore responses from superseded requests. No API or workflow change.
- **Checks:** focused report regression (RED then GREEN), changed-file Biome, Web typecheck/build, and `git diff --check`.
- **Base:** `0fadd18fb67515544bfbb9cf815811afe8ad9192`.
- **Results:** `cd apps/web && node --test scripts/site-period-report.test.mjs` — 4/4 passed after an expected RED. Changed-file Biome, `npm run typecheck`, and repository `git diff --check` passed. A fresh independent reviewer found no code defect.
- **Build limitation:** `npm run build` could not acquire the existing Next lock because another active process in this repo was already running the production build. It was left untouched; rerun build after that process exits.
- The regression checks stale-response guard wiring but does not simulate out-of-order responses in a mounted React component. No authenticated browser walkthrough was performed. No API or workflow policy changed; owner review remains pending.

### SITE-EVIDENCE-AND-DRAWING-HISTORY-01 local checkpoint (2026-11-02; owner review pending)

- Extended inline previews to existing protected RFI attachments, daily-report photos, and completed meeting-action evidence; added a read-only Contractor history for prior rejected/revise-and-resubmit drawing decisions, including consumed parents.
- Drawing history derives current Contractor company, active Site-ready Contract, completed handover, and discipline authority server-side; it returns exact immutable decision references and adds no state mutation or legal/signature effect.
- Focused API: 1 test / 14 assertions passed. Focused Web: 18/18 passed. Site contract tests: 41/41 passed; Site validator and OpenAPI lint passed. Changed-file Biome/Pint and focused PHPStan passed; Web typecheck/build and git diff --check passed.
- Fresh independent verification passed, including Contract-switch stale-state and Arabic label fixes. Repository-wide npm run validate still reports four unchanged PL-01 coverage-reference failures. No authenticated browser walkthrough was performed.
- **Still open:** Seaf review and aggregate Site acceptance. No story is marked Done.

### SITE-EVIDENCE-PREVIEW-01 local implementation checkpoint (2026-11-01; owner review pending)

- **Scope:** Added an in-page Site evidence preview for existing protected inspection, correction-follow-up, NCR, and Contractor-response evidence routes. PDF/JPEG/PNG/WebP previews require matching file signatures; reads are bounded to 20 MiB and protected responses must be same-origin, `no-store`, and `nosniff`. Unsupported or oversized files retain the existing open/download path. English and Arabic labels are supplied through the dashboard locale dictionary.
- **Checks:** `node --test scripts/site-evidence-preview.test.mjs` — 4 passed; changed-file `npx biome check` — passed; `npm run typecheck` — passed; `npm run build` — passed; `git diff --check` — passed.
- **Independent verification:** Fresh verification worker reviewed protected-route use, response checks, file sniffing, size bound and object URL cleanup; PASS, no confirmed defect. No authenticated runtime walkthrough was performed.
- **Still open:** Seaf review and broader Site acceptance. Decision-photo evidence remains ID-only where no existing protected download route is available. No Site story is marked Done.

### SITE-GRADE-A-B-QUANTITY-01 local implementation checkpoint (2026-10-27; review pending)

- The owner confirmed that cumulative Grade A/B accepted quantity must stay within the signed Contract work-item quantity; above-limit work is blocked until an approved Contract change supplies a new current signed source.
- Contracts now carries an immutable optional `contracted_quantity` on the exact work-item version. Site records immutable Grade A/B decisions and accepted quantities, locks that signed work item during grading, and checks the already accepted total plus the new quantity in the same MySQL transaction. Missing quantity source fails closed. Grade C remains correction-only; Grade D remains NCR-only. Grade B is accepted/payable with an open Contractor condition.
- The authenticated API and Next.js dashboard now accept Grade A/B, display the exact signed limit and accepted-to-date amount to the authorized Consultant inspector, and keep an accepted Grade B condition visible in the scoped inspection view. Server-side validation and transaction locking remain authoritative.
- **Checks:** focused serial MySQL Grade A/B regressions passed (`4 tests / 37 assertions`), including over-cap denial, missing-source denial, accepted A/B, immutable result data, and Grade B open-condition detail. Dashboard data and Site route tests passed (`114/114`); Next typecheck completed without diagnostics. Site OpenAPI lint passed. The broader contracts suite passed `400/403`; the remaining three failures are the pre-existing all-phase operation-count mismatch and stale/fabricated Tender evidence pins. The aggregate Site OpenAPI bundling issue seen in that run was fixed afterward; focused integration rerun is in progress.
- **Still open:** full serial API suite after this slice, final integration evidence, broader Site/payment workflows, no Contract work-item writer or runtime amendment/signature flow, Grade B condition closure authority, remaining Site workflows, and owner review. No story is marked Done; no push, merge, deployment, or real payment occurred.

### SITE-CONTRACTOR-DRAWING-DASHBOARD-01 partial checkpoint (2026-10-27; review pending)

- Added the scoped current-Design source-options read and proposal-bound private PDF upload required before Contractor drawing submission. Both derive awarded Contractor, active/available Contract, completed handover, contract/discipline `site.drawing.submit` grant, exact current Design source, owner/version and scope server-side. Private FileVersion/storage/owner data remains concealed. The broader drawing dashboard flow remains open; no story is Done.

### SITE-CONTRACTOR-IR-HISTORY-01 local verification checkpoint (2026-10-27; review pending)

- **Task ID:** SITE-CONTRACTOR-IR-HISTORY-01. **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree. Existing modified and untracked work was preserved.
- **Owned behavior:** current awarded Contractor account history for one active/available Contract. Candidate rows are exact Contract/project/current-submitter rows only; each is rechecked by the existing scoped inspection detail read, so current-grant revocation or disallowed record state conceals it. The existing source rule remains unchanged: the work item is from the itemized signed Contract and the Contractor drawing is current Consultant-approved and pinned to the exact approved Design revision.
- Strengthened the real-MySQL regression to assert actor scoping, allowed history, a persisted `submittedAt`, a persisted non-null `dueAt`, an unset `dueAt`, and revoked-grant concealment. The non-null due-date fixture is inserted as a persisted source row because the Site immutability trigger correctly prevents post-submission edits to source facts.
- Updated two stale scoped-detail dashboard fixtures with the required persisted timestamp fields; no browser authority or deadline calculation was added. The dashboard history remains session-bound and links the existing scoped detail view.
- **Checks:** focused serial MySQL history test passed (`1 test / 13 assertions`); the complete serial `ExecutionAppointmentLookupTest.php` passed (`52 tests / 670 assertions`). Targeted Pint and PHPStan passed (`0 errors`). Dashboard data plus Site routes passed (`104/104`), focused Biome passed, and Next typecheck passed. Site contract tests/validator passed (`31/31`); OpenAPI lint passed for all nine public documents with the five existing unrelated Foundation/Tender warnings.
- **Fresh verification:** an independent verification task passed the scoped behavior review and reran the focused MySQL history test (`1/13`), dashboard data plus Site route tests (`104/104`), focused Biome, Next typecheck, and `git diff --check`. It fixed one confirmed formatting-only Biome issue in the timestamp parser; the full web checks passed afterward. No test or dev-server process remains from this verification.
- **Next dependency:** owner review and integrated Site acceptance remain open. No story is marked Done. No commit, push, merge, deployment, provider activation, or real payment occurred.

### SITE-GRADE-C-CORRECTION-EVIDENCE-DOWNLOAD-01 local checkpoint (2026-10-27; review pending)

- Added a private exact-version download for evidence attached to a Grade C correction follow-up. The API binds the selected correction to its parent inspection and current active Contract/handover, reuses the scoped parent inspection read, confirms exact evidence membership and correction business-version ownership, and verifies the private object checksum before streaming.
- Added the authenticated Next.js BFF route and a link from the inspection detail page. Downloads use `private, no-store` and `nosniff`, return no storage metadata, and record start/completion audits. A failed byte-copy result cannot create a completion audit.
- RED/GREEN: the MySQL regression for completion auditing failed first because `false` was coerced to zero and inserted a completion row. All five Site download completion callbacks now require a real nonnegative integer byte count. Focused original/correction download and failed-stream regressions passed (`4 tests / 41 assertions`); the full serial Site API file passed after the change (`51 tests / 657 assertions`).
- Web dashboard data and route tests passed (`104/104`); Next typecheck, Biome, PHPStan (`0 errors`), Pint, OpenAPI lint (all nine documents), Site fixture/phase integration tests (`39/39`), and `git diff --check` passed. No story is marked Done.
- Remaining Site gaps and decisions are unchanged; owner review and integrated acceptance remain open. No commit, push, merge, deployment, provider activation, or real payment occurred.

### SITE-IR-EVIDENCE-DOWNLOAD-01 local checkpoint (2026-10-27; review pending)

- Added an authenticated API and dashboard BFF path to download original evidence attached to an inspection request. The service requires an active Site-available Contract and completed current handover, reuses the scoped inspection detail authorization, confirms the exact FileVersion is on the inspection and owned by that inspection business version, and streams from the private object store only after checksum verification.
- Downloads return private/no-store attachment headers, reveal no storage metadata, and write start/completion audit rows. The inspection detail page now links each authorized opaque evidence ID to the session-bound downloader.
- RED: the focused MySQL test first returned the expected concealed 404 because no original inspection-evidence download route existed. GREEN: `test_original_inspection_request_evidence_download_requires_current_scoped_read_access` passed, covering uploaded exact bytes, Consultant claim/read authority, private headers, audit rows, revoked grant denial, and foreign FileVersion concealment.
- Dashboard data/route tests passed (`101/101`), Next typecheck passed, Biome passed for the changed Web files, OpenAPI lint passed for all nine public contracts, PHPStan passed (`0 errors`), phase integration and Site validator tests passed (`39/39`), Pint passed, and the full serial MySQL Site API file passed (`48 tests / 631 assertions`). `git diff --check` passed. No story is marked Done.
- **Still open:** Owner review, remaining Site behaviors, original submitter read authorization where current grant state restrictions apply, Grade A/B quantity/allocation, Grade D redo acceptance/closure, and integrated acceptance remain open. No commit, push, merge, deployment, provider activation, or real payment occurred.

### SITE-GRADE-D-NCR-01 brief (2026-10-27; active local work, not owner-accepted)

- **Task ID:** SITE-GRADE-D-NCR-01.
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree; all pre-existing modified and untracked work remains preserved.
- **Owned files:** Site Grade D controller/service/repository/migration and route; focused real-MySQL Site API regression; Site OpenAPI plus fixture validator/test coverage; this task and verification notes.
- **Required contracts:** claimed IR and exact claimant; Active/Available Contract and exact completed three-party handover; current exact Contract work item; current Consultant-approved Contractor drawing and current CEO-approved Design revision; immutable original Consultant-owned inspection-photo FileVersion pins; current Execution appointment and contract/discipline-scoped `execution-site-engineer` `site.ir.grade-d` grant. One transaction must persist the terminal IR decision facts, immutable Grade D decision, one linked NCR, command receipt, audit and outbox. No severity, deadline, payment, hold, automatic penalty, response, closure, notification delivery, quantity, or other NCR consequence is in scope.
- **Checks:** intentional focused MySQL RED before production code; focused Site file and full API suite; Pint; PHPStan; Node 22 Site fixture, validator and OpenAPI checks; `git diff --check`; no remaining test process.
- **Next dependency:** owner review and the unimplemented NCR response/closure, remaining grade/payment/SLA workflows and their UI, and aggregate work remain open; no story is marked Done.

### SITE-GRADE-D-NCR-01 local verification checkpoint (2026-10-27; not owner-accepted)

- Added the bounded Grade D branch to the existing grade command. It rechecks current claimant, home company, Execution appointment, contract/discipline grant, Active/Available Contract, exact completed handover, exact signed-Contract work item, current Consultant-approved Contractor drawing/current approved Design revision, and exact source evidence pins.
- One MySQL transaction changes only the original IR terminal facts to `rejected`, records immutable Grade D decision and one linked Site NCR, and writes the idempotency receipt, audit, and transactional outbox event. The NCR retains exact IR/decision/Contract/work-item/drawing links, reason, and Consultant-owned original photo pins. It stores no severity, deadline, SLA, payment/hold, penalty, response, closure, delivery, or quantity effect because no approved runtime input/default authorizes them.
- MySQL triggers reject update/delete of Grade D decisions, NCRs, and Grade D receipts; a Site inspection trigger rejects changing source facts while retaining allowed state/version transitions. Grade C remains correction-only and now asserts zero Grade C NCR rows instead of table absence.
- RED: `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter test_appointed_consultant_records_grade_d_with_one_linked_ncr_and_exact_consultant_evidence` failed as intended (`400`, expected `201`). GREEN focused run: 2 tests / 30 assertions passed. Serial Site file and full API suite each passed using an after-exit success marker; no PHPUnit process remained.
- `./vendor/bin/pint --test`, `./vendor/bin/phpstan analyse --no-progress --memory-limit=1G`, Node 22.23.2 Site tests (31/31), Site fixture validator, Site OpenAPI lint, and `git diff --check` passed. The aggregate lint walk reported five pre-existing Foundation/Tender warnings and no Site warning. Accepted evidence pins were not changed; no story is marked Done.

### SITE-GRADE-A-B-QUANTITY-01 — implementation authorized by quantity decision (2026-10-27)

- **Owner-confirmed rule:** Seaf selected the signed Contract work-item quantity as the cap. Accepted Grade A and B quantities consume that cap cumulatively; a quantity above the remaining contract amount is blocked until an approved Contract change is represented by a new current signed-contract source. This was confirmed in chat on 2026-10-27.
- **Concurrency rule:** Grade decisions are synchronous. The Site command locks the current Contract work-item row and calculates committed accepted quantities inside the same MySQL transaction before writing a new accepted quantity. There is no reservation for ungraded or pending inspections.
- **Implementation boundary:** Contracts owns the source quantity on its exact signed work-item version. Site owns grade decisions and immutable accepted-quantity records. Grade C and D do not consume quantity. Grade B remains accepted/payable with an open warning condition.
- **Open dependencies:** the accepted-Contract lifecycle still has no work-item writer, so runtime tests must seed the signed source row until that lifecycle exists. B-condition closure authority remains separate and is not implemented by this task. No story is marked Done.

### SITE-GRADE-A-B-QUANTITY-01 — current full-suite follow-up (2026-10-27)

- Re-ran `DB_CONNECTION=mysql DB_DATABASE=blueprint_authority_platform_test ./vendor/bin/phpunit --configuration phpunit.xml` from `apps/api/`: passed, `391 tests / 3,045 assertions`, exit code 0. PHPUnit configuration confirms this suite targets MySQL; no SQLite result is used.
- Re-ran `DB_CONNECTION=mysql DB_DATABASE=blueprint_authority_platform_test php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='grade_[ab]_|signed_100'`: passed, `5 tests / 47 assertions`.
- `composer run analyse` from `apps/api/` passed with `0 errors`; the earlier six test-type findings are no longer present, so no cleanup edit was needed.
- This closes the Site task's recorded full-API/type-check verification gaps only. Contract work-item creation and activation remain upstream; owner review and integrated Site acceptance remain open. No story is marked Done.

### SITE-GRADE-A-B-QUANTITY-01 — owner confirmation and Grade B cap regression (2026-10-27)

- Seaf confirmed: for a signed item quantity of 100 metres, after accepted quantities of 30 and 40, only 30 remains; block acceptance above 100 until an approved Contract change provides a new current signed source.
- Focused MySQL checks passed: Grade A individual and cumulative boundaries, `3 tests / 23 assertions`; Grade B after a prior Grade A quantity, `1 test / 8 assertions`. The Grade B test confirms that its payable-with-warning behavior still cannot exceed the signed total and failed decisions write no extra accepted quantity.
- Story-level IPC duplicate-consumption evidence and overall owner acceptance remain open; no story is marked Done.

### SITE-DASHBOARD-WORKFLOW-01 initial partial backend checkpoint (2026-10-27; historical, superseded)

- **Task ID:** SITE-DASHBOARD-WORKFLOW-01. **Owned UI intent:** current scoped queue/read, Consultant claim, and the existing Grade C/D and correction-resubmission commands through the Next.js authenticated BFF.
- `GET /site/inspection-requests/{inspectionRequestId}?projectId=&contractId=` now returns a safe projection of the scoped IR, immutable drawing/version refs, opaque FileVersion IDs, assigned claim metadata, decision/NCR, and Grade C correction follow-up. It rechecks active Contract, current home-company account, owner/claim binding, appointment, and scoped grant, and returns 404 for out-of-scope access. It returns no storage location or evidence owner pin.
- The Grade C/D command now accepts only `inspectionPhotoFileVersionIds`. The new claimed-IR photo upload route derives the Consultant actor, company, Contract/project scope, IR owner and immutable claimed business version server-side, and accepts JPEG/PNG/WebP bytes only. The command resolves each supplied opaque ID against that exact server-owned scope. The correction command already accepts opaque correction-evidence IDs. This removes browser-provided owner pins, but it does not provide the missing scoped claimed-IR/follow-up read surface.
- At this checkpoint, the Next.js BFF still had no Site queue/claim adapter or route. Later local work added the authenticated dashboard queue, claim action, and Contractor request form; see the subsequent completion and contractor-request checkpoints below. No sample/fabricated Site data, browser authority fields, A/B quantity UI, or unsupported state was added. No story is marked Done.

### SITE-DASHBOARD-WORKFLOW-01 local dashboard completion checkpoint (2026-10-27; not owner-accepted)

- **Task ID:** SITE-DASHBOARD-WORKFLOW-01. **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree. Existing modified/untracked work was preserved; no commit, push, merge, deploy, provider activation, payment action, accepted-evidence pin edit, or story completion occurred.
- Added regression coverage for the scoped inspection detail and Grade C/D BFF boundary: strict UUID and exact-payload checks, no browser-owned authority/storage/owner fields, session refresh/revocation, concealed 403/404 behavior, and malformed upstream detail projections failing closed. Detail data is now allowlisted before render rather than cast from `any`.
- Added the thin authenticated claimed-IR photo BFF. It accepts a single multipart file and idempotency UUID only; the server derives actor, company, Contract/project scope and evidence owner/version from the existing API endpoint, and returns only an opaque FileVersion ID.
- The detail screen now shows Grade C and Grade D forms only for the current assigned Consultant on a claimed, undecided IR. It uploads JPEG/PNG/WebP photos through the BFF, retains command IDs across ambiguous retries, then posts only the existing exact IR/drawing versions, reason, grade, and opaque returned FileVersion IDs. Success refreshes the scoped detail.
- Contractor correction resubmission remains intentionally absent from the dashboard: the backend can consume opaque correction-evidence IDs but has no safe Contractor evidence-upload endpoint to mint FileVersion IDs bound to the correction follow-up. Grade A/B quantity UI remains absent because signed Contract quantity/allocation fields and reservation semantics are unresolved.
- **Checks:** Node 22.23.2 focused dashboard tests passed `69/69`; web typecheck passed; changed-file Biome lint passed. Site fixture tests passed `31/31`, validator passed, and OpenAPI lint passed with only five pre-existing Foundation/Tender warnings. Focused serial MySQL tests passed: `ExecutionAppointmentLookupTest.php` `31 tests / 388 assertions`; `ContractSiteHandoverTest.php` `6 tests / 112 assertions`. Full web lint exited `0` with `13` warnings and `610` informational Tailwind-order diagnostics outside this change. `git diff --check` passed and no PHPUnit process remained.
- Owner review remains open; no story is marked Done.

### SITE-CORRECTION-EVIDENCE-UPLOAD-01 active local work (2026-10-27; not owner-accepted)

- Added the API-only Contractor correction-evidence upload boundary at `POST /site/inspection-requests/{inspectionRequestId}/correction-evidence`. It accepts one file and idempotency key only; the service derives the awarded Contractor home company, active/available Contract, completed handover, current `site.ir.submit` grant, exact correction follow-up, Contract/project scope, and next follow-up business version server-side. It uses Controlled Evidence's append-only storage adapter and returns only an opaque FileVersion ID.
- The follow-up remains `correction-required`; Site correction-evidence rows are still created only by the existing resubmission transaction. This upload creates the exact original Controlled Evidence version consumed by that command and accepts no client ownership, storage, company, actor, version, role, or scope pins.
- OpenAPI was added and Node 22.23.2 OpenAPI lint passed with the five existing unrelated Foundation/Tender warnings. Focused real-MySQL regressions passed (`2 tests / 19 assertions`) for exact owner/scope/next-version binding, foreign/revoked/stale denial, replay, and FileVersion immutability. The complete serial Site feature file passed (`33 tests / 407 assertions`, 84.791 seconds); no PHPUnit process remained. Targeted Pint/PHPStan, fixture validation, and `git diff --check` passed. No story is marked Done.
- Added the authenticated Contractor BFF at `POST /api/contracts/{contractId}/site-inspections/{inspectionId}/correction-evidence` and its safe adapter. It requires trusted origin/CSRF, a session, UUID route/idempotency context, and exactly one multipart `file`; it forwards no browser authority/ownership/storage pins and exposes only the opaque FileVersion response. Under Node 22.23.2, its focused Node regression passed `2/2`, web typecheck and focused Biome lint passed, and `git diff --check` passed. No UI was added in this increment and no story is marked Done.
- Added the authenticated Contractor correction-resubmission BFF at `POST /api/contracts/{contractId}/site-inspections/{inspectionId}/correction-resubmission`. It accepts only `commandId`, `businessVersion`, and unique opaque `evidenceFileVersionIds`, derives the documented target and Contract request server-side, and sends the required Idempotency-Key/If-Match headers. CSRF/session, malformed/forbidden fields, revoked sessions, concealed access, and stale/idempotency conflicts fail closed; no UI was added. Under Node 22.23.2, the focused route/data regressions passed `70/70`, the web foundation suite passed `80/80`, typecheck and focused Biome lint passed, and `git diff --check` passed. No story is marked Done.
- The scoped Site detail now renders the Contractor correction form only when the API's server-derived follow-up capability is true for the current original authorized Contractor submitter. It uploads files through the existing evidence BFF, keeps only returned opaque FileVersion IDs client-side, then posts the current follow-up business version to the resubmission BFF. Safe stale, revoked, validation, and ambiguous-result guidance is shown; no ownership, company, role, or storage pin reaches the browser. Under Node 22.23.2, focused UI/data/route regressions passed `72/72`, typecheck and focused Biome lint passed, and `git diff --check` passed. No story is marked Done.

### SITE-CONTRACTOR-IR-DASHBOARD-01 local work (2026-10-27; pending end review)

- Added a scoped `GET /contracts/{contractId}/site/inspection-options` read that lists only current signed-Contract work items with a matching current Consultant-approved field drawing and exact current approved Design revision. It filters by the current Contractor Site Engineer grant and complete handover, returns no storage identifiers, and conceals unavailable scope.
- Added a Contractor photo upload endpoint bound to a proposed IR UUID at business version 1. The upload rechecks the same current Contract, handover, grant, exact work-item and drawing sources before writing a private immutable Controlled Evidence FileVersion; retries use an idempotency receipt and changed bytes conflict.
- Added authenticated, CSRF-protected Next.js BFFs and a Contractor dashboard form. The Contractor selects an eligible signed-Contract item and approved drawing, records location/activity/inspection type, uploads a work-completion photo, and submits the existing Site command. The existing Consultant queue continues to expose the open request for an eligible engineer to claim; unauthorized queue/form panels are hidden.
- This slice does not add a due-time/SLA calculation, availability matching/dispatch notification, Grade A/B quantity acceptance, or an automatic reassignment rule. An uploaded photo may remain as private orphan evidence if the user abandons the form before submitting; no cleanup lifecycle was authorized.
- No story is marked Done. Grade A/B quantity source/allocation, NCR response/closure, SLA policy, notification delivery, aggregate accepted evidence and Seaf's end review remain open.
- Added a concurrent same-target submission regression after the dashboard checkpoint: independent MySQL workers race distinct idempotency keys for one IR target; exactly one commits and the other sees `target-exists`, with one request, receipt, audit and outbox row. Focused MySQL run passed `1 test / 17 assertions`.

### SITE-CONTRACTOR-IR-UX-RECOVERY-01 active local checkpoint (2026-10-27; not owner-accepted)

- **Task:** verify the Contractor Site inspection-request path against the accepted source rules and fix the Consultant queue's silent claim failures.
- **Owned files:** `apps/web/src/app/(main)/dashboard/site/site-inspection-queue.tsx`, `apps/web/scripts/site-dashboard-routes.test.mjs`, and this checkpoint plus `verification.md`.
- **Required source rules:** signed-Contract work item, current approved-for-field Contractor drawing linked to the current CEO-approved Design revision, active/available Contract with complete handover, current Contractor discipline grant, and immutable exact-scope photo FileVersion. Contractor submission creates an open task with no preassigned Consultant; the eligible engineer with the first accepted claim gets it.
- The existing Contractor API, authenticated BFF, form and MySQL transaction already implement that full submit path; current scoped MySQL source/upload/submit tests passed. No production gap or unsupported state was added to that path.
- Fixed the adjacent Consultant queue defect: it now checks the claim HTTP result, tells the user whether access was denied, the task was already claimed/unavailable, or the result could not be confirmed, handles network failures, and refreshes the queue. Failed queue fetches now show the existing unavailable state instead of an unhandled rejection.
- The regression was added first and failed against the prior queue component. Focused UI/BFF checks then passed; exact commands and results are recorded in `verification.md`.
- **Next dependency:** signed-Contract work-item and Site drawing source writers remain upstream; signed-in browser walkthrough, aggregate coverage reconciliation and Seaf's final review remain open. No story is Done.

### SITE-QUEUE-CURRENT-SOURCE-01 local checkpoint (2026-10-27; not owner-accepted)

- **Task:** keep superseded inspection requests out of the Consultant claimable queue and verify first-claim ownership across distinct eligible engineers. **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree.
- **Owned files:** `apps/api/app/Modules/Site/Services/SiteInspectionQueue.php`, `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, and this task plus `verification.md`.
- The queue now applies the claim command's current-source boundary before projecting an open item: exact current Contract and completed handover versions, current Contract work item, approved-for-field Contractor drawing, exact current approved Design revision, and the immutable original drawing FileVersion in its exact Contract/project/company/owner scope.
- Added real-MySQL coverage that a Design revision superseded after submission removes the stale request from the open queue without changing its persisted submitted state. Added a concurrent first-claim regression using two distinct eligible Consultant accounts; one claim, audit, and outbox event remain.
- The queue is read-only. A stale request remains persisted as submitted, with no reassignment, cancellation, or automatic new-request lifecycle inferred.
- No story is marked Done; aggregate integration, remaining Site workflows and Seaf's end review remain open.

- [x] Record scope, sources, ownership and integration interface.
- [x] Add closed Site and fixture schemas.
- [x] Implement deterministic semantic fixture validator and test suite.
- [x] Add standalone Site OpenAPI document.
- [x] Fresh verification corrected source links, multi-company authority, SLA/outage, retry, decision/quantity/NCR and public transport boundaries.
- [x] Apply the clarified Site dispatch rule: Contractor submits without a preassigned inspector; an eligible Consultant Site Engineer claims the open task; the first active claim wins. Preserve predecessor-release checks and align overdue notice routing with the exact claimant.
- [x] Connect Site submission to an authoritative signed-contract work-item record and approved field-drawing reference before adding a persisted endpoint.
- [x] Implement the open queue and atomic MySQL first-claim operation; prove concurrent claims, authorization, handover gate, exact evidence, and transactional outbox behavior.
- [ ] Add notification routing after Communications recipients and channels are approved.
- [x] Record exact AC-to-assertion coverage and Node 22 evidence, including partial and uncovered requirements.
- [ ] Serial integrator registers and tests the Site runner and aggregate API after phase conflict review.
- [ ] Seaf reviews the exact cumulative revision; no local contract check marks a story Done.

## Candidate verification (2026-10-27)

- `node --test contracts/scripts/validate-site.test.mjs contracts/scripts/validate-communications.test.mjs` — 57/57 passed on Node 20.20.0. The required Node 22 executable is not available in this checkout.
- `node contracts/scripts/validate-site.mjs` — passed.
- `node contracts/scripts/validate-communications.mjs` — passed.
- `node contracts/scripts/validate-contracts.mjs` — blocked by unchanged accepted PL-01 coverage pins after the candidate Site and Communications fixtures changed. The validator reports EV-TENDER and EV-SITE artifacts as differing from pinned revisions and API evidence as stale. Pins were not rewritten; this candidate is not aggregate-accepted.
- `git diff --check` — passed.
- These fixture updates alone did not implement persistence; the separately dated local API checkpoint below adds only queue and claim, not the complete Site workflow.

### 2026-10-28 — Site runner registered in the aggregate test entrypoint

- `contracts/package.json` and `contracts/scripts/validate-contracts.test.mjs` execute the Site validator suite through the full Node 22 contract test entrypoint; the current run includes the Site runtime-envelope and fixture cases.
- Full aggregate contract tests completed **409/411**. The Site-focused cases passed; two aggregate accepted-evidence inventory checks remain failing on stale approved pins. The Site runner is exercised, but the aggregate gate remains open until the pin reconciliation is reviewed. No accepted evidence pin was changed and no Site story is marked Done.

## Confirmed source rules and implementation order (2026-10-27)

### Follow-up brief: Site source module boundaries

- **Task ID:** SITE-SOURCE-BOUNDARIES-01.
- **Current revision:** `eacc924` on the existing dirty `feature/dashboard-login-action-gates` worktree.
- **Ownership:** publish read DTOs/interfaces in Contracts, Design and Controlled Evidence; keep Site command/query implementation in Site; add focused MySQL tests and Site OpenAPI updates only as needed.
- **Required contracts:** exact active Contract/work-item/current handover and appointment references; latest CEO-approved Design revision; exact original FileVersion scope and owner; Site-only persistence and one-transaction audit/outbox.
- **Checks:** focused Site MySQL tests, full API suite, Pint, PHPStan, Site OpenAPI lint, and `git diff --check`.
- **Next dependency:** finish source interfaces and migrate Contract work-item table ownership, then add Site IR submission and drawing-review commands without changing accepted evidence pins.

- Seaf confirmed that Contractor work selection comes from the itemized list in the signed Contract.
- Seaf confirmed that a Site drawing must be the current Consultant-approved Contractor drawing, linked to the exact Design drawing revision.
- Contractor submits after finishing a specific Contract item. An open visit task is visible to eligible Consultant Site Engineers; the first eligible claim wins.
- Contract items remain owned by Contracts. Site stores references to their exact immutable Contract version and source item. Controlled Evidence owns file versions. Design owns Design drawing revisions. Site stores the Contractor drawing review result and IR/claim records; it must not write foreign-module tables.
- Implementation sequence: (1) source-read contracts and schema, (2) Contractor drawing submission/review with exact Design revision and file-version pins, (3) IR submission against active signed Contract, complete three-party handover, item and approved drawing, (4) open queue and atomic first claim, (5) focused MySQL and API verification.
- Acceptance evidence must include source mismatch/revocation denials, appointment/grant scoping, concurrent first claims, audit/outbox behavior, and the confirmed rule that a PendingApproval programme baseline does not lock a site made Available by the completed handover.
- Contract signature method and activation workflow remain unresolved. This Site slice may consume only an already Active Contract; it must not activate or imply the legality of a Contract.
- No task is marked Done until Seaf reviews the exact cumulative result.

### Local implementation checkpoint (2026-10-27; not owner-accepted)

- Added MySQL tables for exact-version Contract work items, Contractor drawing submissions, Site inspection requests, first claims and Site audits.
- Added `GET /api/v1/contracts/{contractId}/site/inspections/queue` and `POST /api/v1/contracts/{contractId}/site/inspections/{inspectionId}/commands:claim`.
- The queue filters by current contract-scoped `execution-site-engineer` grant, Execution appointment and discipline. Claim serializes on the inspection row, rechecks active Contract and three exact handover signatures, verifies the work item against the current Contract file/version, verifies the Contractor drawing's latest CEO-approved Design revision and exact immutable original FileVersions, then commits claim, audit and outbox event in one transaction.
- The test confirms a PendingApproval programme does not block a Site claim after site activation is Available.
- At this earlier checkpoint, these endpoints were not yet end-to-end usable. Subsequent local work added Site drawing submit/review, IR submission, and connected dashboard paths. The source-producing Contract lifecycle remains absent, so the focused integration tests still seed the authoritative prerequisite Contract/Design records directly. Acceptance and owner review remain open.

### SITE-SOURCE-BOUNDARIES-01 local IR submission checkpoint (2026-10-27; not owner-accepted)

- **Starting revision/branch:** `eacc924` on dirty `feature/dashboard-login-action-gates`; no existing change was reset, stashed, committed, pushed, merged, or deployed.
- Added `POST /api/v1/site/inspection-requests` with an exact public selector body, `Idempotency-Key`, and quoted `If-Match` version `"1"`. The server resolves the current Contract item selector, active Contract, complete three-party handover, approved current Design revision, approved Contractor drawing, and immutable Controlled Evidence pins. Client authority, company, role, storage data, checksum, and scope fields are rejected.
- Site now persists a submitted IR, Site-owned command receipt, exact IR evidence pins, audit, and transactional outbox event in one transaction. No SLA/deadline is calculated. Submitted IRs project as `open` in the Consultant queue and retain `submitted` as the persisted workflow state before the existing atomic claim route.
- The contractor submit check is the contractor home company plus a current contract-scoped `contractor-site-engineer` `site.ir.submit` grant in Execution and matching discipline. It deliberately uses no Consultant appointment; the Consultant queue/claim appointment boundary remains unchanged.
- Focused MySQL RED evidence: before implementation, `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_contractor_submits_a_current_inspection_request_with_pinned_evidence_and_it_enters_the_consultant_queue'` failed as intended with `404` versus expected `201` for the missing route. GREEN: focused file passed `12 tests / 73 assertions`; full API suite later passed `281 tests / 1,886 assertions`.
- At this checkpoint, Contract item lifecycle writing, Contractor drawing submit/review commands, UI connection, SLA semantics, grade/NCR flows, and aggregate contract acceptance were outside this local IR-submit slice. Later checkpoints added drawing commands and dashboard connections; the Contract item writer, remaining workflow rules, aggregate acceptance, and owner review remain open. Accepted evidence pins were not changed.

### SITE-DRAWING-COMMANDS-01 implementation checkpoint (2026-10-27; local evidence, not owner-accepted)

- **Task ID:** SITE-DRAWING-COMMANDS-01.
- **Owned files:** Site command/controller/repository code and migration, focused Site API test coverage, Site OpenAPI, and this task/verification record.
- **Required contracts:** current CEO-approved Design revision, original Contractor FileVersion pin, Active/Available Contract with complete current three-party handover, and current contract/discipline-scoped Consultant appointment and grant for review.
- **Checks:** focused MySQL API test, Site OpenAPI lint, full API suite if feasible, Pint, PHPStan, and `git diff --check`.
- **Current revision:** `eacc924` on the existing dirty `feature/dashboard-login-action-gates` worktree; existing dirty and untracked files are preserved. No commit, push, merge, deploy, provider activation, or payment action is authorized.
- **Implemented bounded source workflow:** `POST /api/v1/site/contractor-drawings` accepts only a Site drawing selector, Contract, Design-revision selector, FileVersion ID, discipline, number and title; it resolves the current CEO-approved Design revision and exact original Contractor FileVersion pin server-side. `POST /api/v1/site/contractor-drawings/{drawingId}/commands:review` admits only the `approved-for-field` decision after current Consultant Execution appointment, contract/discipline-scoped grant and role checks. Both commands write only Site records, audit and outbox entries in one transaction.
- **Immutable-pin correction:** review advances the Site drawing business version without changing its original FileVersion owner version; existing IR submission/claim now resolve that owner version from the stored immutable evidence ref instead of treating a later review version as a new evidence version.
- **Checks:** focused MySQL file passed `16 tests / 103 assertions`; full MySQL API suite passed `285 tests / 1,916 assertions`; Site contract test passed `31/31`; fixture validator passed; Site OpenAPI lint passed; Pint, PHPStan and `git diff --check` passed. Exact commands and constraints are recorded in `verification.md`.
- **Remaining gaps at this checkpoint:** Contract lifecycle writing, rejection/resubmission semantics, drawing-specific UI wiring, SLA rules, concurrent command/fault-injection coverage, grades/NCR/payment workflows, aggregate API integration and owner review remained open. Later checkpoints add other Site dashboard flows; the listed workflow gaps and owner review remain open. No story is marked Done by this checkpoint.

### SITE-COMMAND-RELIABILITY-01 brief (2026-10-27; active local work, not owner-accepted)

- **Task ID:** SITE-COMMAND-RELIABILITY-01.
- **Current revision:** `eacc924` on the existing dirty `feature/dashboard-login-action-gates` worktree; existing modified and untracked files remain preserved.
- **Owned files:** the three Site command services and repositories only if regressions expose a defect; focused Site MySQL regressions; this task record and Site verification notes.
- **Required contracts:** command key/fingerprint replay-conflict semantics; current Contract/handover, grant and appointment checks; Site-only rows; one MySQL transaction containing business state, receipt, audit and transactional outbox writes.
- **Checks:** real-MySQL focused race and injected audit/outbox-failure tests (separate connections/processes when feasible), full API suite, Pint, PHPStan, Site fixture/contract/OpenAPI checks, and `git diff --check`.
- **Next dependency:** owner review remains open; aggregate Site OpenAPI/evidence-pin integration, Contract lifecycle writing, SLA, grades/NCRs and UI are out of scope.

### SITE-COMMAND-RELIABILITY-01 local verification checkpoint (2026-10-27; not owner-accepted)

- The focused regressions exercise real MySQL. Two forked PHP workers reconnect independently, wait behind a held source-row lock, then issue the same command simultaneously. For all three Site command services, identical command fingerprints yield one committed result and one replay; changed fingerprints yield one committed result and one conflict, with one Site record and one receipt only.
- MySQL `BEFORE INSERT` triggers inject failures at each Site audit and outbox write for IR submission, Contractor drawing submission and Contractor drawing review. Each failed command leaves no new Site state, receipt, audit or outbox row; failed review leaves the existing drawing submitted at business version 1.
- The first execution of these new regressions was green because the existing Site-only transaction and bounded retry implementation already provided the required behavior. No production service, repository, module boundary, source/version pin, grant, appointment, or duty-separation logic was changed merely to manufacture a red-to-green transition.
- Exact commands/results, including the required Node 22.23.2 Site fixture/OpenAPI pass, and remaining limitations are recorded in `verification.md`. No task or story is marked Done; owner acceptance remains open.

### SITE-MANUAL-NCR-EVIDENCE-01 brief (2026-10-27; active local work, not owner-accepted)

- **Task ID:** SITE-MANUAL-NCR-EVIDENCE-01.
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree; all pre-existing dirty and untracked work remains preserved.
- **Owned files:** Site manual-NCR evidence read service/controller/route and scoped summary projection; Controlled Evidence lookup/delivery integration only; dashboard server adapter/BFF and evidence links; focused MySQL API and web route tests; Site OpenAPI; this task and verification record.
- **Required contract:** disclose only a FileVersion explicitly pinned to the exact NCR, response, or decision business version; require an active contract, current three-party handover, and current contract-scoped `site.ncr.read` grant with applicable role/appointment; conceal inaccessible and unattached versions uniformly; stream through private evidence storage without returning storage metadata; use private/no-store response and audit delivery.
- **Checks:** MySQL `SiteRfiTest.php` (focused and full), Site dashboard route tests and typecheck, Site fixture/contract/OpenAPI validation, targeted Pint/PHPStan, and `git diff --check`.
- **Next dependency:** evidence is now downloadable through the private session-bound path. The critical-severity alert threshold and which *manual NCR* corrections require inspection remain unresolved; they block only those alert/reinspection branches. Grade C correction resubmission and Consultant reinspection are already implemented. Grade D redo-IR closeability depends on the Grade A acceptance/quantity rule. Owner review and aggregate Site acceptance remain open.

### SITE-MANUAL-NCR-EVIDENCE-01 local verification checkpoint (2026-10-27; not owner-accepted)

- Exact original NCR, Contractor response, and Consultant decision FileVersions can now be downloaded through a private, audited API stream and session-bound dashboard BFF link. Access rechecks the active Contract, current completed handover, exact record pin, current scoped read grant, permitted role, and Consultant appointment where required. Inaccessible or unattached files are concealed; storage metadata is omitted.
- MySQL `SiteRfiTest.php` passed (`24 tests / 169 assertions`); focused manual NCR tests passed (`3 / 65`). Web dashboard route tests passed (`15/15`), typecheck passed, Site contract tests passed (`31/31`), fixture validation and OpenAPI lint passed, and targeted PHPStan, Pint, and `git diff --check` passed.
- This is implementation evidence only. BA-E09/BA-E10 and E-04 remain unverified/in progress; no story is marked Done. Grade D redo closure still depends on the separate Grade A rule, and the unresolved manual-NCR threshold/reinspection inputs remain explicit blockers.

### SITE-MANUAL-NCR-EVIDENCE-DOWNLOAD-01 brief (2026-10-27; pending owner end review)

- **Task ID:** SITE-MANUAL-NCR-EVIDENCE-DOWNLOAD-01. **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` workcopy; unrelated tracked and untracked work remains preserved.
- **Owned scope:** manual-NCR exact private FileVersion delivery hardening, its focused MySQL regression, the Site OpenAPI description, the existing session/CSRF BFF evidence path, and this Site task/verification record. No NCR response/decision/closure, SLA/critical threshold, Grade A quantity, follow-up inspection, notification, attachment, provider, grant, or payment semantics change.
- **Required contract:** read-time current actor/account/company, Active/Available Contract, current completed handover, current contract-scoped `site.ncr.read` role/grant and applicable Consultant appointment; exact manual NCR/response/decision evidence membership; original FileVersion owner, business version, company scope, contract scope, and object checksum. Inaccessible, unpaired, replaced, foreign, revoked, or unscoped versions remain concealed.
- **Current bounded change:** the manual-NCR download service now uses Controlled Evidence's exact-owner-and-contract-scope lookup rather than the broader owner lookup, preventing a FileVersion without the Contract scope from being streamed even if its record identifiers happen to match. The added regression builds that malformed stored reference and expects a concealed 404.
- **Verification plan:** first preflight DBngin MySQL with `SELECT DATABASE()` under an explicit MySQL environment and synthetic `APP_KEY`; then only if it is `blueprint_authority_goal_20261027` and the current schema is usable, run the no-configuration focused allowed/denied MySQL test. Run scoped Pint/PHPStan, BFF/Web route checks, changed-file Biome, typecheck/build, Site schema/OpenAPI checks, and diff check. This task remains pending Seaf's end review.

### SITE-GRADE-C-CORRECTION-01 brief (2026-10-27; active local work, not owner-accepted)

- **Task ID:** SITE-GRADE-C-CORRECTION-01.
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree; existing modified and untracked work remains preserved.
- **Owned files:** Site Grade C controller/service/repository/migration and route; focused real-MySQL Site API regressions; Site OpenAPI/fixture only if the public shape needs documentation; this task and verification record.
- **Required contracts/checks:** claimed IR; Active/Available Contract and current completed handover; current approved Design revision; exact Consultant-owned original inspection-photo FileVersion pins; current contract/discipline-scoped `execution-site-engineer` grant and Execution appointment. Site writes decision/correction/receipt/audit/outbox atomically and retains original evidence pins. Grade C emits neither quantity nor NCR; no SLA, inspection-window, notification delivery, acceptance or reinspection behavior is inferred.
- **Next dependency:** Contractor correction submission and a later reinspection remain separate work; Grade A/B quantity acceptance and Grade D NCR workflow remain outside this slice. Owner review and all aggregate Site stories remain open.

### SITE-GRADE-C-CORRECTION-01 local verification checkpoint (2026-10-27; not owner-accepted)

- Added the sole implemented grade route: `POST /api/v1/site/inspection-requests/{inspectionRequestId}/grades`. It accepts only Grade C, a required reason, the exact existing Site drawing reference, and exact Consultant-owned original `inspection-evidence` FileVersion selectors. Authority, storage metadata, scope pins, quantity and NCR fields are rejected by the strict public body.
- The command locks the claimed IR and rechecks its claimant, current contract/three-party handover, work-item source, approved Contractor drawing/current CEO-approved Design revision, immutable drawing pin, current contract/discipline-scoped Consultant grant, and active Execution appointment. It writes only Site rows: immutable Grade C decision, correction-required follow-up, idempotency receipt, audit, and transactional outbox message in one MySQL transaction. MySQL rejects later Grade C decision updates or deletes. The original IR changes from `claimed` to `correction-required`; the follow-up remains `correction-required` and is not submitted, accepted, queued or reinspected by this slice.
- Grade C has no accepted-quantity table/field/event reference and creates no NCR. The command result/event returns only original-IR, decision, and correction-follow-up refs. Existing Contractor/IR evidence is retained as source data; new Grade C photo pins remain Consultant-owned originals.
- Focused real-MySQL regressions passed: allowed decision/no quantity/no NCR, current-grant denial, Design-source mismatch denial, non-photo evidence denial, exact idempotency replay/conflict, audit/outbox trigger rollback, and database immutability (`5 tests / 64 assertions`). The full Site feature file passed in a retained terminal (`20 tests / 265 assertions`, 52.833 seconds). Full API passed after this slice (`292 tests / 2,104 assertions`).
- Remaining limitations: no Contractor correction-submission command, reinspection, Grade A/B quantity acceptance, Grade D NCR, SLA/window calculation, notification delivery, UI, aggregate Site registration, accepted-pin change, or owner acceptance. No overall Site story is marked Done.

### SITE-GRADE-C-CORRECTION-RESUBMISSION-01 brief (2026-10-27; active local work, not owner-accepted)

- **Task ID:** SITE-GRADE-C-CORRECTION-RESUBMISSION-01.
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree; existing modified and untracked work remains preserved.
- **Owned files:** Site correction-resubmission controller/service/repository/migration and route; focused real-MySQL Site API regressions; Site OpenAPI and this task/verification record.
- **Required contracts/checks:** one existing Grade C-linked correction follow-up only; Contractor home-company authority and current contract/discipline `site.ir.submit` grant; Active/Available Contract; current complete handover; current exact Contract work item; current approved Contractor drawing linked to the exact current Design revision; new original Contractor FileVersion evidence scoped to the follow-up's next business version. The command must advance only that follow-up to `submitted`; it writes Site state, Site evidence pins, command receipt, audit and outbox in one MySQL transaction.
- **Least-privileged ambiguity decision:** use the pre-existing follow-up's immutable snapshot fields for Contract, handover, work item, drawing, location/activity/discipline/type and original IR linkage. The public command admits only its own exact follow-up version, Contract ID and new evidence FileVersion IDs; it never accepts company, role, grant, actor, owner, storage or scope pins from the client.
- **Checks:** focused real-MySQL Grade C-to-resubmission-to-queue-to-claim regression including wrong-company/stale-source, exact pins, replay/conflict and audit/outbox rollback; full API suite if feasible; Pint; PHPStan; Node 22 Site fixture/validator/OpenAPI checks; `git diff --check`.
- **Out of scope:** original IR or Grade C edits, new IRs, SLA/default, quantity, NCR, payment, notification delivery, UI, accepted-evidence-pin edits, commit/push/merge/deploy, and story completion. Owner review remains open.

### SITE-GRADE-C-CORRECTION-RESUBMISSION-01 local verification checkpoint (2026-10-27; not owner-accepted)

- Added `POST /api/v1/site/inspection-requests/{inspectionRequestId}/commands:resubmit-correction`. Its strict public body admits only the Grade C follow-up target/version, Contract ID and new FileVersion IDs. The server resolves home company, role, grant, handover, Contract item, Contractor drawing, current approved Design revision and immutable original FileVersion provenance; client company, actor, role, grant, owner, storage and scope pins are rejected.
- The command locks the existing Grade C-linked follow-up, leaves its original IR and immutable Grade C decision unchanged, persists exact Site-owned evidence pins at the follow-up's next business version, advances only that follow-up from `correction-required` to `submitted`, and commits the receipt, audit and outbox atomically. The existing queue projects it as `open`; the existing appointed Consultant claim path remains the reinspection entrypoint.
- Focused real-MySQL regressions prove Grade C → linked follow-up correction resubmission → open queue → fresh Consultant claim; wrong-company denial even with a relevant role/grant; stale work-item denial; exact pins; same-command replay versus changed-command conflict; and audit/outbox trigger rollback (`3 tests / 49 assertions`). The full API suite passed (`295 tests / 2,153 assertions`). No story is marked Done; owner review remains open.
- **Independent verification follow-up:** the fresh verifier found that persisted correction-evidence pins lacked database-level append-only enforcement. It added MySQL `UPDATE` and `DELETE` guards for correction evidence and correction command receipts, with corresponding immutability regressions; the update guard test was RED before the guard and GREEN afterwards. Its serial checks passed (Node 22.23.2 Site checks `31/31`, validator, Site OpenAPI lint with five pre-existing Foundation/Tender warnings only, targeted Pint, PHPStan `0` errors, and `git diff --check`). The verifier could not freshly rerun the MySQL resubmission trio because concurrent PHPUnit runs left the shared test schema mid-migration; no database reset was performed. No story is marked Done and owner review remains open.

### SITE-FIRST-CLAIM-RACE-01 verification checkpoint (2026-10-27; local, end review pending)

- Added a real-MySQL concurrent claim regression using two independent worker processes. Both compete for one submitted IR with distinct idempotency keys; the expected outcomes are exactly one `claimed` and one `already-claimed`, with one persisted claim, audit, and transactional outbox event.
- Focused race test passed (`1 test / 17 assertions`). The full `ExecutionAppointmentLookupTest.php` passed (`37 tests / 462 assertions`). The full MySQL API suite passed after this addition (`308 tests / 2,290 assertions`); Pint, PHPStan (`0 errors`), and `git diff --check` passed.
- Notification delivery remains unimplemented until Communications recipient and channel rules are approved. No story is marked Done.

### SITE-RUNNER-INTEGRATION-01 verification checkpoint (2026-10-27; local, owner review pending)

- Registered the existing Site fixture validator tests in the contracts package `npm test` runner. The aggregate contract validator already imports and runs Site validation; no aggregate semantics or accepted evidence pins changed.
- A fresh verification task independently reviewed the one-file change. Under Node 22.23.2, `node --test scripts/validate-site.test.mjs` passed (`31/31`), `node scripts/validate-site.mjs` passed, package JSON parsed, and `git diff --check` passed.
- The expanded `npm test` run completed with `394` passing and `2` failing; the failures are the existing stale accepted-evidence pin assertions for EV-TENDER, EV-CONTRACTS, and EV-SITE. The test command does not rewrite pins. No task/story is marked Done; owner review remains open.

### E-05 daily reports implementation checkpoint (2026-10-27; local, owner review open)

- BA-E12 daily-report implementation brief and ordered plan: [spec.md](../070-site-daily-progress-reports/spec.md). The task record and exact verification evidence are in [tasks.md](../070-site-daily-progress-reports/tasks.md) and [verification.md](../070-site-daily-progress-reports/verification.md).
- Scope: draft/completeness, exact Contractor Contract scope, private photo versions, authorized Owner/Consultant reads, immutable correction history, and a real dashboard path. No payment, penalty, SLA, or inspection-grade effects.
- Implementation and independent verification completed locally. The result includes incomplete-draft retry, exact evidence pinning, current-grant/company boundaries, immutable linked corrections with stale-source protection, and session/CSRF-bound dashboard issue/correction actions.
- Residual checks and caveats are recorded in the linked verification record, including the inconclusive full legacy PHP test capture and unrelated accepted-evidence pin failures. No task/story is marked Done: BA-E12 remains open for owner review.

### E-05 Site RFI implementation checkpoint (2026-10-27; active)

- BA-E11 is now recorded as `specs/071-site-rfis/`. The initial boundary review confirms the exact contractor, Document Controller, execution, and Design appointment adapters already available to Site.
- The changed-completed-work answer branch is deliberately fail-closed: the present IR API has no safe RFI answer-to-new-IR creation boundary. No RFI implementation may imply inspection acceptance or payment.
- BA-E11 and E-05 remain open pending RED-first implementation, focused verification, and owner acceptance.

### E-04 independent manual NCR workflow brief (2026-10-27; local work, not owner-accepted)

- **Task:** BA-E09/BA-E10 manual Site NCR raise, response, Consultant review, and dashboard connection.
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree. All previously present changes remain preserved.
- **Owned files:** Site manual NCR migration/repository/services/controllers/routes, Site API tests, Site OpenAPI, dashboard BFF/data/component, and this task/verification record.
- **Required rules:** an appointed Execution Resident Engineer can independently raise; Contractor Site Manager responds without closing; current appointed Consultant Site Engineer can close with reason/evidence or leave open with required further instructions. Exact private FileVersion references, current Contract/three-party handover, scoped current grants, idempotency, audit, and outbox are required. A manual NCR does not become a Grade D NCR or accepted quantity.
- **Checks:** MySQL Site feature test; focused Site dashboard routes and TypeScript; Site fixture/contract validation and OpenAPI lint; Pint, PHPStan, Biome, and `git diff --check`.
- **Next dependency:** add private exact-version evidence display/download and settle how inspection-required corrective actions are identified before implementing the Grade D redo-IR-A closure chain. The project-configured critical-open-NCR threshold also has no persisted source yet; do not invent a value.

### SITE-GRADE-D-NCR-RESPONSE-01 brief (2026-10-27; local work, not owner-accepted)

- **Task:** let a Contractor Site Manager append one correction response to an existing Grade D NCR from its source inspection detail.
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the preserved dirty local workcopy; no existing changes were reset.
- **Rules:** require current awarded-Contract company and `site.ncr.respond` contract grant for `contractor-site-manager`; require active Contract and completed current handover; bind the action and one private original image FileVersion to the exact Grade D NCR and business version; append response, command receipt, audit, and outbox in one MySQL transaction; replay exact commands and reject changed retries; keep the NCR open and do not create payable quantity, deadline, late status, or Consultant decision.
- **Dashboard:** expose the action only when the private source read returns `canRespond`; use current session and same-origin CSRF, strict allowlisted fields, stable command/upload IDs through retries, and private no-store API responses.
- **Checks:** MySQL `ExecutionAppointmentLookupTest.php`; Site dashboard route/data tests and TypeScript; Site OpenAPI lint; targeted Pint/PHPStan and `git diff --check`.
- **Still separate:** Consultant decision and Grade D redo-IR Grade A closeability are covered by the following task. Overall Site story acceptance and owner review stay open.

### SITE-GRADE-D-NCR-REVIEW-INSTRUCTIONS-01 brief (2026-10-27; local work, not owner-accepted)

- **Task:** allow the appointed Consultant Site Engineer to review the Contractor's latest Grade D NCR response, record a reason and further instructions, and let the Contractor append a new exact-version response.
- **Authority:** active Contract and current three-party handover; current Execution appointment; contract/discipline-scoped `site.ncr.close` for `execution-site-engineer` to review; awarded Contractor company and current `site.ncr.respond` grant for `contractor-site-manager` to reply. Consultant review requires neither the NCR issuer nor the original visit claimant.
- **Persistence:** every response and Consultant instruction is a separate immutable record. Each command, current access result, audit, and transactional outbox write is checked in MySQL; exact retries replay and changed retries conflict. A decision must reference the latest response and exact response/decision business versions.
- **Product boundary:** this slice records `further-instructions` only and keeps the original Grade D NCR open. It creates no accepted quantity, late status, deadline, or implicit closure. The Consultant cannot close through this action while the linked redo-IR Grade A closeability rule remains unresolved.
- **Dashboard:** authorized roles see only the response or review form currently allowed by the private source read. The Contractor can retry an unchanged upload/response; the Consultant can retry an unchanged instruction command.
- **Checks:** focused and full MySQL `ExecutionAppointmentLookupTest.php`; Site dashboard/data tests and TypeScript; Site fixture validation/OpenAPI lint; Pint, PHPStan, Biome, and `git diff --check`.
- **Still open:** Grade A/B quantity and Grade D closure eligibility, exact-version response-evidence download in the Grade D inspection detail, remaining Site workflows, aggregate Site acceptance, and owner review.

### SITE-GRADE-D-NCR-EVIDENCE-DOWNLOAD-01 checkpoint (2026-10-27; local work, not owner-accepted)

- Added a dedicated private download route for an exact Grade D response and FileVersion. It verifies the active Contract, current handover, current scoped authority, Contractor award or active Consultant appointment, immutable response ownership and FileVersion ownership; unavailable/foreign evidence stays concealed. Delivery is no-store, nosniff, and audited at start and completion.
- The inspection detail now exposes only opaque evidence FileVersion IDs to already-authorized readers and links each one to its exact response ID through the session-bound dashboard BFF.
- Verified focused MySQL Grade D response/download test (`1 test / 76 assertions`), Site dashboard route tests (`16/16`), dashboard-data tests (`98/98`), TypeScript check, production build, Site OpenAPI lint, and aggregate OpenAPI lint. Full Site MySQL file test had three shared-schema migration errors (`failed_jobs` already exists); this focused integration test passed. Contract validator suite had three unrelated failures: aggregate OpenAPI coverage already omits three Site RFI routes, and accepted `EV-TENDER` test/fixture/operation pins do not match their approved artifact revision. Accepted pins were not changed. No story/task is marked Done; no commit, push, merge, deployment, provider activation, or real payment occurred.
- **Next:** resolve the Grade D redo-IR-A quantity/closure rule once its pending answer arrives, then continue the Site workflow gaps. Aggregate acceptance and owner review remain open.

### SITE-GRADE-D-NCR-EVIDENCE-DOWNLOAD-01 serial Site integration recheck (2026-10-27)

- Re-ran `php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` serially after confirming no competing PHP test runner was active. It passed: `47 tests / 616 assertions` in MySQL. This supersedes the earlier shared-schema migration-collision attempt for this file; no schema reset or test-runner termination was needed.
- The full API suite, cross-module acceptance, user review, and unresolved Grade A/B quantity / Grade D closure policy remain open.

### SITE-INDEPENDENT-VERIFICATION-02 (2026-10-27; review evidence only)

- A fresh verification pass ran only against DBngin MySQL schema `blueprint_authority_goal_20261027`. `SELECT DATABASE()` confirmed that schema before each PHPUnit invocation; PHPUnit used `--no-configuration --bootstrap vendor/autoload.php` with explicit testing/MySQL variables, so `phpunit.xml` and its shared-schema override were not loaded.
- The full `tests/Feature/Site` suite passed (`30 tests / 235 assertions`). Focused Contract Appointment/inspection-claim coverage, including both concurrent claim cases, passed (`3 tests / 50 assertions`). No PHPUnit process remained after the checks.
- Under Node 22.23.2, Site contract tests passed (`34/34`), Site validator passed, all-nine-document OpenAPI lint passed with the existing five Foundation/Tender warnings only, Site dashboard route tests passed (`37/37`), Web foundation tests passed (`101/101`), Next typecheck passed, and the production build passed. Targeted Pint passed. `git diff --check` passed.
- Targeted PHPStan passed for `app/Modules/Site` but failed for the included Site test paths with six type-analysis findings: missing iterable value types and an always-true negation in `ExecutionAppointmentLookupTest.php`, plus a missing `TestResponse` generic in `MeetingMinutesWorkflowTest.php`. This verifier made no code or test change because the pass is verification-only and no false failure was established.
- Remaining Site limitations are unchanged: owner review and integrated acceptance; the unresolved Grade A/B quantity and Grade D closure rule; no safe meeting collection/account-options read; unverified competing-write behavior for meeting actions; and no live authenticated browser walkthrough. No story is marked Done, no accepted evidence pins were changed, and no shared PhpMyAdmin/test schema was used.

### SITE-GRADE-D-NCR-CLOSE-AFTER-REDO-01 checkpoint (2026-10-27; local work, pending owner review)

- **Confirmed quantity rule:** cumulative Grade A/B accepted quantity for an exact signed Contract work item cannot exceed its signed total. A change requires a new current signed Contract source.
- **Implemented closure rule:** a Grade D NCR can be closed only by an appointed, scoped Consultant Site Engineer after the exact NCR-linked redo inspection is accepted as Grade A against the same current Contract/work item/discipline. Grade B/C/D or a submitted-but-ungraded redo cannot close it. The explicit decision records a reason, immutable redo-IR version, accepted-quantity ref, audit and transactional outbox event with the Grade A photo evidence refs. Closure reuses accepted quantity; it creates no additional quantity or payment.
- The authorized inspection projection retains closed state and its accepted-quantity/redo refs. Dashboard offers closure only when the scoped read shows the exact accepted Grade A source. The server BFF keeps JWT/session credentials server-side and requires same-origin CSRF and exact IDs/versions.
- **Checks:** final focused MySQL closure/API test passed (`1 test / 101 assertions`), including denied premature closure, successful Grade A-linked closure, retained references, and event evidence binding. Full MySQL API suite passed earlier in this same work cycle (`390 tests / 3,030 assertions`); the later event evidence-ref change was covered by the focused final test. Dashboard/data/route tests passed (`115/115`), typecheck and production build passed; Site/integration contract tests passed (`42/42`) and both fixture validators passed; all-nine OpenAPI lint passed; targeted Pint/PHPStan passed (0 errors); `git diff --check` passed.
- **Still open:** payment consumption/duplicate-balance protection at IPC, Site dispute and overlapping-inspection authority, remaining Site stories, aggregate acceptance and owner review. BA-E04 remains `Unverified`; no story is marked Done. No commit, push, merge, deploy, provider activation or real payment.

### SITE-GRADE-QUANTITY-BALANCE-PROJECTION-01 (2026-10-27; local work, review pending)

- Added `remainingQuantity` to the scoped inspection detail, computed by MySQL decimal arithmetic from the exact current Contract work-item version and accepted-quantity rows. Updated the Site OpenAPI response, Next.js allowlisted projection and Site grading form to show signed total, accepted total and remaining amount; Grade A/B options are hidden when the server reports zero remaining. The API still rechecks and enforces the cap in the write transaction.
- The 100 metre example is covered: after accepted 30 and 40, the scoped inspection response returns `remainingQuantity: 30.000000000`; a subsequent 31 is rejected. A separate test confirms Grade B cannot exceed the same cumulative cap.
- **Files:** Site inspection repository contract/Eloquent query and detail service; `contracts/openapi/phases/site.yaml`; dashboard projection/type, grading form, and targeted API/Web tests; this task and verification record.
- **Checks:** configured MySQL Site feature suite `33 tests / 277 assertions`; focused Grade A/B balance tests `3 / 41 assertions`; Web foundation tests `116/116`; Next typecheck and production build; Site contract tests/validator and all-nine OpenAPI lint; targeted Pint; Site PHPStan `0` errors. OpenAPI lint reports its existing health-route `4XX` warning and Node 20 deprecation notice; validation passes.
- **Still open:** no full live browser workflow has been performed; BA-E04 IPC duplicate-consumption and remaining acceptance criteria are still unverified. RFI inspection-impact policy and other explicitly unresolved upstream choices remain dependencies for their own paths. No story is marked Done; no accepted evidence pins were changed; no commit, push, merge, deployment, provider activation, or real payment.

### Site grade form shared-component alignment — 2026-10-27

- Replaced the Grade A/B/C/D native controls with the existing theme-managed shared `Input`, `Label`, `Select`, and `Textarea` components. The server-computed remaining quantity is still the only basis for showing A/B; no UI permission or quantity arithmetic was added.
- Focused Site BFF route tests passed `19/19`; the quantity-projection adapter test passed; changed-file Biome, Next typecheck, and production build passed. This UI alignment does not mark any Site story complete.
### SITE-IR-HISTORY-CHAIN-01 — Contractor/Consultant correction history (2026-11-01)

- **Status:** implemented and independently reviewed locally; Seaf review pending. No Site story is marked Done.
- **Brief:** expose the authorized exact chain of inspection requests, Grade C correction decisions, and subsequent supported Grade A/B or Grade D outcomes.
- **Boundary:** read-only; current Site inspection authorization remains the gate. Links must match exact predecessor/follow-up, Contract, handover, work item, drawing, submitter, claim and immutable business-version refs. Corrupt or cross-scope links fail closed. No grade, dispute, quantity, payment, or permission rule changed.
- **Files:** scoped inspection read service, Site OpenAPI, dashboard allowlist/types, inspection detail, English/Arabic locale strings, and focused API/web regressions.
- **Next dependency:** Seaf reviews this exact implementation and its verification; broader Site acceptance remains open.

### E-01 verified outage clock brief (2026-11-05; active local work, owner review pending)

- **Task:** record an Owner-administrator-verified system-outage interval from an exact controlled-evidence FileVersion and use only its non-overlapping continuous-hour duration to project Site inspection adjusted deadlines.
- **Starting revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `codex/site-grade-d-arabic`; the worktree was already dirty and all unrelated changes, including `tmp/`, remain preserved.
- **Owned files:** new Site outage migration/repository/service/controller/test and the narrow Site queue/detail/scanner projection updates; Site OpenAPI and API-route inventory; this Site task/verification evidence. Contract SLA configuration remains another in-progress slice and is read only through its published reader.
- **Required rules:** exact Owner company plus current `owner-administrator` / `site.outage.verify` contract grant; server-resolved original Controlled Evidence FileVersion pin; immutable outage/receipt/audit/outbox transaction; command replay with changed-retry conflict; `due_at` unchanged; adjusted due is original due plus the union of verified outage intersections, using continuous hours only.
- **Checks:** RED then GREEN isolated MySQL feature coverage, focused Site API and contract/OpenAPI checks, Pint/PHPStan, relevant web validation if projections change, and `git diff --check`.
- **Next dependency:** an Owner-facing secure upload flow for a `system-outage` original FileVersion is not currently exposed; this slice must not substitute a raw file ID as proof or add an untrusted upload path.

### SITE-CONTRACTOR-DAILY-REPORT-HISTORY-01 (2026-11-07; code added, bulk verification deferred)

- **Task brief:** `specs/129-site-contractor-daily-report-history/spec.md`. Expand E-05/BA-E12 to let the current awarded Contractor company read only its own issued daily reports with a current exact-Contract `site.daily-report.read` grant.
- **Implementation:** list and detail now admit the awarded company under that grant; list rows must be authored by the awarded company, and detail additionally requires issued state/current Contract business version/exact company authorship. Existing photo delivery reuses the same detail gate and exact FileVersion membership checks. OpenAPI summaries were updated without schema changes. The local Contractor preview grant now carries only this exact-contract read permission; its deliberately locked Contract was not unlocked and no report was seeded around the handover gate.
- **Regression sources added:** API coverage checks denial without the read grant, allowed Contractor list/detail, a rival Contractor with a grant-shaped ID receiving concealed not-found, allowed exact-photo streaming, and the existing appointed Consultant detail/photo paths. Sources are unrun under the code-first verification rule.
- **Acceptance data:** synthetic fixture in `ExecutionAppointmentLookupTest.php`; local login identity `preview.contractor@example.test` is supplied by `LocalSiteAcceptancePreviewSeeder`, with password supplied privately by `SITE_PREVIEW_PASSWORD`. The local preview Contract remains locked, so browser acceptance requires a separate valid Active/Available synthetic Contract fixture.
- **Remaining:** focused MySQL regressions, Site/OpenAPI checks, static/web bulk checks, bilingual browser walkthrough against an available synthetic Contract, and Owner review. E-05/BA-E12 remains open; no status or accepted evidence pin changed.

### SITE-GRADE-DECISION-EVIDENCE-PREVIEW-01 (2026-11-07; implementation source added, bulk verification deferred)

- **Task brief:** `specs/133-site-grade-decision-evidence-preview/spec.md` records scope, contract, acceptance criteria, data paths, local identity/secret sources, and deferred checks.
- **Implementation source:** the existing private inspection evidence stream now admits only Grade C/D photo FileVersions pinned by that exact immutable decision and current scoped read; owner type, IR, original business version, project, Contract, and decision Consultant company are checked before bytes are streamed. Grade C/D correction-history evidence now uses the existing bounded, signature-detected preview component with download fallback in the detail page; the Site OpenAPI description reflects the allowed source.
- **Regression sources added:** MySQL feature coverage includes Grade C and Grade D decision-photo streams plus unpinned-photo denial while retaining original Contractor evidence coverage. The focused Web localization/source regression checks preview wiring in the existing English/Arabic page. No tests or checks were run in this coding phase.
- **Data/identity:** API synthetic evidence uses `ExecutionAppointmentLookupTest.php` helpers. Browser identities are `preview.consultant@example.test` and `preview.contractor@example.test`; password values stay only in private local env via `SITE_PREVIEW_PASSWORD`. The current preview seeder does not include Grade C/D decisions or an Active/Available contract, so browser acceptance remains deferred until a dedicated synthetic fixture exists.
- **Remaining:** run the spec's bulk API/Web/contract/static/build checks, add or prepare the separate local browser fixture if needed, walk both locales, and obtain Owner review. E-03/W-05 remain open; no Notion status, accepted pin, deployment, email, or live workflow changed.

### E-01 reassignment response-window checkpoint (2026-11-07; code added, bulk verification deferred)

- Seaf confirmed that a replacement Site Engineer receives a fresh four-hour response window after a valid reassignment. The response window starts at the later of the outage-adjusted due time and that assignment's recorded start; the original Contract due time remains unchanged.
- The deadline scanner now resolves the current claimant/reassignment by exact record version, rechecks it under the breach transaction, and records the current Consultant account on the immutable breach and Owner history response. Unclaimed inspections retain the due-time-based window.
- Detailed acceptance, synthetic data/identity sources, and deferred checks are in `specs/152-site-reassignment-sla-window/spec.md`. Regression sources were added to `ExecutionAppointmentLookupTest.php` and `apps/web/scripts/site-consultant-sla-history.test.mjs`; none were run.
- E-01 remains In progress pending the bulk verification phase, complete upstream dependencies, and Owner review. No email, payment, penalty, or production action was enabled.

### E-04 local NCR preview roles (2026-11-10; synthetic grants added, bulk verification deferred)

- Added separate exact-Contract local preview grants for RE NCR raise, Contractor response, and Site Engineer review in `LocalSiteAcceptancePreviewSeeder`. Existing grants are not widened, and no NCR or dependent business record is seeded.
- Extended `apps/web/scripts/preview-login.test.mjs` to assert the three actor/action pairings, exact Contract scope, and absence of NCR row inserts.
- The existing preview Contract is deliberately locked and NCR commands require completed handover. Do not attempt mutations on it or seed a bypass; complete the E-04 browser journey only if a valid synthetic Active/Available Contract is available through the ordinary handover path. Keep the API lifecycle fixture in the bulk verification plan.
- E-04 remains Review; no test, seed, browser walk, Notion update, or status change was performed.
### E-05 daily progress report draft recovery (2026-11-16; local, bulk review open)

- **Task brief:** [spec.md](../../specs/297-site-daily-report-draft-recovery/spec.md). Preserve `tmp/` and existing issued-report history; add current-author-only draft recovery under current Contract and Site Engineer submit authority.
- **Implemented:** added a separate concealed draft list; extended exact report detail and existing protected private photo stream for the active exact author only. Owner/Consultant reads explicitly require issued state. The EN/AR report form can restore fields and saved photo FileVersion IDs and preview them through the existing private stream. OpenAPI and route inventory include the new list route. No schema, notification, outbox, or financial behavior was added.
- **Deferred sources:** API `DailyProgressReportTest.php` and web `site-daily-report-routes.test.mjs` cover author, non-author/role, current-version, and form restoration boundaries; not run.
- **Verification:** `git diff --check` passed. No tests, lint, typecheck, build, database, contract validation, or browser check was run. E-05 remains open for bulk verification and independent review.

### E-03 Grade C correction lineage source follow-up (2026-11-16; local, bulk verification deferred)

- **Gap:** correction resubmission rechecked current follow-up sources but did not compare the immutable Grade C decision and follow-up source pins against the exact predecessor inspection.
- **Implemented:** `ResubmitGradeCCorrection` now locks and checks the predecessor's current correction-required state and exact link to the Grade C decision. It requires matching project/Contract/business version, handover, work item, drawing ID/version, NCR lineage, location, activity, discipline, inspection type, and original Contractor submitter before storing resubmission evidence.
- **Deferred sources:** `ExecutionAppointmentLookupTest` now checks the complete Grade C decision/follow-up pin chain, stale drawing-version denial, revoked Contractor authority denial, and malformed decision pin denial with no correction evidence/receipt. The linked C → resubmission → Grade A journey confirms there is no payment source or IPC option before separate A/B quantity acceptance.
- **Verification:** source review and edits only. No tests, lint, typecheck, static analysis, database, contract validation, build, browser, or diff check was run. No public flow changed, so API/OpenAPI/schema/fixture/UI/locales required no update.
- **Remaining:** execute the requested deferred API/Payments regression sources in the coordinated bulk pass and obtain independent and Owner review. E-03/BA-E03 remain open; no payment or closure rule, task status, or accepted evidence pin changed.
