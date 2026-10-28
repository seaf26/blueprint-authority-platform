# Site Grade C/D dispute intake

## Brief

- **Task:** implement BA-E14 AC1 only: a Contractor Site Manager may submit an immutable dispute against an exact Grade C or D decision with a reason, supporting exact-version evidence, server-derived submitter, and server time.
- **Authority:** approved BA-E14 user story and the Site dispute contract fixture in `contracts/fixtures/site.fixture.json`; existing Site, Identity, Contracts, and Controlled Evidence boundaries.
- **Starting revision:** `dc1795b` on `feature/site-rfi-answer-inspection-link`; preserve the existing branch and local commits.
- **Owned areas:** Site persistence/repository/service/controller/route and MySQL tests; Site OpenAPI and fixture validator if the runtime contract needs registration; session-bound Next.js BFF and Contractor Site dashboard form if the exact source data supports a safe UI.
- **Checks:** failing real-MySQL test first; focused Site PHP suite; Site fixture/schema/OpenAPI tests; PHPStan/Pint; BFF/dashboard tests, typecheck, build, and `git diff --check` if web files change.
- **Next dependency:** Resident Engineer decision, notifications, Owner escalation, operative outcome, and payment eligibility remain unresolved and are explicitly out of scope for intake.

## Required behavior

1. Resolve the exact immutable Grade C or D decision and its Inspection Request within the same active Contract/Project scope.
2. Derive the actor from the authenticated user and require the current awarded Contractor company, active `contractor-site-manager` role, `site.ir.dispute` permission, exact Contract scope, discipline restriction, and effective grant.
3. Accept only a non-empty reason and FileVersion IDs already pinned to the exact IR or its exact Contractor drawing source; resolve each full immutable Controlled Evidence pin server-side.
4. Commit a `submitted` dispute, idempotency receipt, audit, and Site outbox event atomically. Exact retries replay; changed retries and stale/foreign/unsupported sources write nothing.
5. Preserve the original grade, IR state, accepted quantity, and payment behavior. This command does not decide the dispute, send notifications, create an NCR, or change payment eligibility.

## Open product branches kept out of this slice

- The story requires Resident Engineer review and possible Owner CEO escalation, but the operative outcome, notification routing, and payment consequences are not settled.
- No new evidence-upload purpose, file-count limit, or file-size limit is introduced; the intake can reference only exact source FileVersions already attached to the IR or its linked drawing.
