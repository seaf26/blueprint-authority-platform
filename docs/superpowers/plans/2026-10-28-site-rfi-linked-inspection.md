# Site RFI Linked Inspection Implementation Plan

> **For agentic workers:** Continue locally in this worktree, use MySQL, and preserve the original checkout. Do not merge, deploy, or mark the story done.

**Goal:** Let a Contractor submit a new inspection request linked to an exact issued RFI answer when offering corrected work.

**Architecture:** Site owns an optional immutable RFI-answer reference on each inspection request. The Contractor submits the new IR; the RFI answer never creates or accepts an IR. The server checks the issued answer belongs to an RFI submitted by the current Contractor account for the same current Contract, and only exposes selection options to accounts with the current `site.rfi.read` grant.

**Tech Stack:** Laravel, MySQL, Passport API, Next.js session-bound BFF, existing Site contract validators.

**Spec:** `specs/071-site-rfis/spec.md`, approved story BA-E11 AC4.

## Approaches

- **Selected — explicit optional link on IR submit:** smallest path that records the Contractor's relation to a prior answer and preserves normal IR source requirements.
- **Auto-create IR when the Design Consultant answers:** rejected because the answer lacks Contractor-submitted work, location, drawing, and evidence facts.
- **Require every IR to link an RFI:** rejected because ordinary inspections have no RFI.

## Constraints

- A reference must be the exact issued `site-rfi-answer` version, same active Contract and Project, and belong to an RFI submitted by the current Contractor account.
- Current `site.rfi.read` is required to list or link an answer.
- Preserve existing IR authorization, exact Contract/handover/work-item/drawing/evidence checks, audit, idempotency, outbox, and MySQL immutability.
- No automatic notification, inspection decision, quantity, IPC, payment, or legal effect is added.

## Tasks

1. [x] Add MySQL API regressions for exact links, wrong-account and wrong-Contract denial, stable replay fingerprints, and audit/outbox/result linkage.
2. [x] Add a nullable immutable link column and repository read method; validate and persist the reference in the submit transaction.
3. [x] Add scoped issued-answer options to the existing inspection-options response and strict BFF parsing.
4. [x] Add an optional selector to the shared Contractor inspection form and send the exact answer ref with the new IR.
5. [~] Extend OpenAPI and Site validators/fixtures and run focused checks. Site checks pass; the broad Contracts suite is 409/411 because artifact-coverage pins need owner review.
6. [x] Record implementation evidence and remaining BA-E11/E-05 gaps; keep story acceptance open.

## Verification checkpoint (2026-10-28)

- Full `ExecutionAppointmentLookupTest.php`: 70 tests / 905 assertions passed against the dedicated local MySQL database.
- New RFI-link and options cases: 2 tests / 34 assertions passed, covering exact link, eligible options, account and Contract isolation, exact retry, changed-answer retry conflict, and no-write rejection.
- Site contract validation: 33/33 passed. Web data/routes: 123/123 passed. Next typecheck/build, PHPStan (Site plus the focused test), Pint, changed-web-source Biome lint, and `git diff --check` passed.
- Broad Contracts suite: 409/411 passed; remaining artifact-coverage pin errors include prior Site evidence pins and artifacts outside this slice. They require review and were left unchanged.
- A concurrent MySQL run caused a schema-teardown deadlock and invalid results. The database test was rerun serially and passed in full; only the serial result above is valid evidence.
- Implementation is ready for user review. It is not owner-accepted, merged, pushed, deployed, and no Site story or gate is marked Done.
