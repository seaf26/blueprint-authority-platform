# Design transmittal receipt and reviewer queue plan

**Goal:** Let an Owner Document Controller record receipt and assign current Owner Technical Reviewers, then let each assigned reviewer read the exact issued package through a protected queue API.

**Architecture:** Design owns receipt and assignment persistence. Identity's public authority service validates the current Owner Document Controller and each active Owner Technical Reviewer grant. Receipt, assignments, audit and a transition event commit together. No review clock is calculated while SLA duration/calendar are unresolved. The queue returns only exact business revision IDs and FileVersion IDs; private file access stays with Controlled Evidence.

**Requirements:** Approved Design architecture DES-01; Phase 1 D-03; BA-D05 AC01/AC03/AC05; Design receipt fixture `DES-OWNER-RECEIPT` and its current API command shape. AC02/AC04 remain explicitly deferred pending SLA validation.

## Constraints

- Record `received_at` separately from immutable `sent_at`.
- Keep the sent package immutable; receipt and assignments are separate records.
- Require current project-scoped Owner Document Controller authority to receive.
- Require every reviewer to be an active Owner-company account with a current project-scoped `owner-technical-reviewer` grant and Design workspace read permission.
- Return a reviewer queue only to an active Owner Technical Reviewer with current project access and a matching assignment.
- Do not infer review approval, reviewer aggregation, SLA timing, or file-viewer access.
- Save the original post-issue transmittal version in the API response so receipt can target the exact issued package version.

## Steps

1. Add failing tests for distinct sent/received times, receipt+assignment persistence, current-role denials, exact assigned queue output, idempotent replay and no private metadata.
2. Add Design-owned receipt/assignment tables and repository methods, including locks and unique constraints.
3. Implement thin receipt and queue controllers with current Identity authority checks and atomic outbox/audit behavior.
4. Extend OpenAPI and aggregate contract paths; validate the all-five fixture set.
5. Run focused and full API checks, formatting/static analysis, SQLite migration smoke, contract/OpenAPI validation, and diff check. Record unresolved requirements and keep owner review pending.
