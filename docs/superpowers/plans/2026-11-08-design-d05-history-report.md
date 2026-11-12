# D-05 decision history checkpoint report

- **Current revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion` (working tree remains uncommitted).
- **Scope:** contract/history and persistence checkpoint for D-05. This report does not mark D-05 complete.
- **Live criterion source:** Notion D-05 page, last edited 2026-11-05; its latest evidence entry records the 2026-11-06 serial MySQL run. The page remains in Review.
- **Repository contract sources:** `specs/005-design-contracts/spec.md`, `specs/051-design-ceo-decisions/brief.md`, `specs/052-design-discipline-freeze-g1/brief.md`, and `specs/165-d05-design-decision-history-checkpoint/spec.md`.

## Acceptance mapping

| Current D-05 criterion / gate | Implementation and persistence mapping | Checkpoint disposition |
| --- | --- | --- |
| Open Major blocks approval | `DesignDecisionService` rechecks open Major comments before and inside the sign-off transaction; `DesignTransmittalTest::test_open_major_comment_blocks_design_technical_signoff` asserts no sign-off, audit, or outbox write. | Existing source coverage; no new behavior. MySQL-specific concurrency remains open. |
| Exact approved revisions freeze | `DesignDisciplineFreezeService` derives the complete register and exact approved revision/FileVersion membership; `EloquentDesignDisciplineFreezeRepository` persists the immutable snapshot and transaction records. Freeze and all-five readiness coverage is in `DesignTransmittalTest` and Tender publication tests. | Existing implementation and focused coverage retained. No policy or pin changes. |
| Owner-authorised unfreeze reblocks publication | Freeze/unfreeze repository history retains the prior freeze; Tender publication rechecks current Design readiness. Existing tests cover scoped reasoned unfreeze, preserved prior freeze/Tender pins, and blocked new publication after unfreeze. | Existing implementation and focused coverage retained. Historical Tender read access remains outside the approved contract. |
| Section Tender also waits for all five | Tender publication requires current five-discipline Design readiness even for section scope; the section stale-freeze regression checks denial and no package/pin/receipt/audit/outbox writes. | Existing implementation and source regression retained. |
| Durable technical sign-off / CEO decision history | `design_revision_signoffs` and `design_revision_ceo_decisions` each bind one immutable record to the exact revision, versions, actor, command and result. Writes, audit and outbox are transactional; CEO rejection leaves the prior sign-off intact. Before this checkpoint, the tables had no database guard against later direct UPDATE/DELETE. | **Concrete gap addressed:** added SQLite/MySQL/MariaDB immutability triggers and a regression source covering both operations on both history tables. Runtime verification is not claimed. |
| Public decision-history read/export | The accepted Design revision-list schema exposes current status/version/evidence only. The owner-approved read audience, fields, chronology, redaction, pagination/retention and export semantics are not defined. | **Open owner decision.** No read route, export, public fields, or history semantics added. |
| Current grant/appointment and exact revision checks | Decision commands use the current scoped action guard and re-read the actor and exact revision under transaction lock. Reviewer assignment and signer/CEO separation are rechecked; version, status and Major-comment conditions are checked before writing. Freeze/unfreeze has its own current scoped authority checks. | Existing behavior preserved. Parallel grant-revocation and database lock/deadlock outcomes still need MySQL concurrency evidence. |

## Changes

- Added `apps/api/database/migrations/2026_11_08_000000_add_design_revision_decision_immutability_triggers.php`, protecting sign-off and CEO decision rows from UPDATE/DELETE on SQLite, MySQL, and MariaDB.
- Added a regression source to `apps/api/tests/Feature/Design/DesignTransmittalTest.php` that creates the exact sign-off/approval history, attempts UPDATE and DELETE against both rows, and asserts both records remain.
- Added this checkpoint report. No OpenAPI or public response changes, data migrations against a live database, freeze policy changes, or Tender selection/history behavior were introduced.

## Tests and checks

- **Added but not run:** `DesignTransmittalTest::test_technical_signoff_and_ceo_decision_history_reject_updates_and_deletes`.
- **Syntax checks:** `php -l apps/api/database/migrations/2026_11_08_000000_add_design_revision_decision_immutability_triggers.php` and `php -l apps/api/tests/Feature/Design/DesignTransmittalTest.php` both passed with no syntax errors.
- **Path-scoped diff hygiene:** `git diff --check` for the tracked test file and `git diff --no-index --check /dev/null <new-file>` for the new migration and report produced no whitespace errors (the no-index commands return the expected status 1 because those files are new).
- **Bulk tests, contract validators, and database commands:** not run per the checkpoint instruction.
- **MySQL runtime:** deferred. No database was started or altered. The latest live task evidence reports serial MySQL Design/Tender checks passed on 2026-11-06 (45 tests / 556 assertions), but MySQL concurrent-writer/deadlock behavior remains unverified; that earlier evidence does not verify this newly added trigger migration.

## Unresolved gates

- Define and approve the decision-history read/export audience and exact response contract before exposing actor, reason, chronology, historical versions, or export.
- Run migration and immutability regression against MySQL, then verify parallel decision writers and lock/deadlock handling on MySQL.
- Resolve the accepted-pin/aggregate contract gate and D-04 / PL-06 dependencies recorded on the live D-05 task.
- Complete the full all-five freeze/readiness and Tender publication acceptance evidence and obtain Owner review of this exact revision.
- D-05 remains **Review / open**. This checkpoint does not claim task completion.
