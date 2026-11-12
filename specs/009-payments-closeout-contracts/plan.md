# Plan

1. Define closed internal phase commands and derived event-v2 bindings using
   workflow-common v1, plus separate public read/command DTOs in OpenAPI.
2. Define deterministic synthetic source snapshots for projects, companies,
   appointment, grants, IRs, IPC versions, bank records, penalties and closeout.
   The validator derives outcomes, payment balances, reservation/application,
   retry identity and event effects from each requested action.
3. Publish standalone OpenAPI 3.1 public selectors with FileVersion IDs only,
   scoped read, explicit commands, conflict/idempotency and safe errors.
4. Exercise positive and denied cases in a Node 22 test-first validator, then run
   local/accepted-contract/OpenAPI/diff checks.

## Handoff

The serial integrator must register `validatePaymentsCloseoutContracts` from
`contracts/scripts/validate-payments-closeout.mjs` and run
`node contracts/scripts/validate-payments-closeout.mjs`; it must not alter this
phase contract to solve cross-phase/runtime ownership.

## F-04 bounded variation-order runtime — source reconciliation 2026-11-12

The 2026-11-09 lifecycle gate has been superseded by the current implementation.
The bounded API now records immutable Contractor/RE proposals and revisions,
separate same-version RE scope and Owner value decisions, scoped authorization,
idempotent commands, audit/outbox events, and historical Contract-version
reads. Its combined approval state remains gated because no authoritative
changed-work-start source exists. The API does not verify or preview proposal
evidence, amend signed terms, include variations in IPC, calculate amounts, or
change payment eligibility. See
`f-04-variation-order-lifecycle-boundary.md` for current scope and remaining
acceptance gates. Regression source exists but has not been run; F-04 remains
open for coordinated verification, independent review, and any missing
authoritative inputs.

## RE certification history regression gate — 2026-11-09

The existing read-only RE history runtime now has feature-level source coverage
for its current/revoked `contract.read` and appointment gates, invalid-page
rejection, historical Contract-version retention, and no-write behavior. It remains a read-only
payment-clock projection: no period, due date, rate, amount, Owner instruction,
transfer, payment state, or revision lifecycle is inferred. Bulk verification
and owner acceptance remain open.

## Owner IPC instruction queue coding checkpoint — 2026-11-09

Task brief: W-06 / PL-API Payments UI slice at `feature/blueprint-completion` revision `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`. Owned files are the Payments queue service/repository/controller/route, the web dashboard-data/BFF/route/component/locales, payment OpenAPI and route inventory, and focused API/web regression sources. Required source contracts are the existing `ipc.owner-approve` command, current Contract/QS/RE version links, and the acceptance wording for W-06. Next dependency is the coordinated final API/MySQL, contracts/OpenAPI, web, and role-based bulk verification; no verification has run for this slice.

Added a Contract-scoped Owner queue for submitted IPC claims only after exact
current QS decision and RE certification exist, and before an Owner instruction
exists. Current Owner CEO/Finance authority is required; the queue excludes the
claim submitter, QS actor, and RE actor, is limited to 100 entries, and returns
exact accepted Site quantity references, review timestamps, and open Grade B
condition snapshots. It does not return monetary values, payment terms, bank
evidence, or transfer state. The existing Owner command records the instruction
as `OwnerApproved` and `Unpaid`; payment remains explicitly unavailable. API and
same-origin dashboard paths, OpenAPI, route inventory, bilingual UI, and
deferred API/web regressions were added. No tests, validators, migrations, lint,
or type checks have been run in this coding batch.
