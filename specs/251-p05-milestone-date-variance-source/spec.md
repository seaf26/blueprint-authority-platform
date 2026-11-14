# P-05 Reported milestone date variance source

## Purpose

Retain source evidence when a Contractor weekly progress report explicitly reports a completed, named baseline milestone after its pinned planned end date. This is a factual date comparison only. It does not determine delay liability or whether an extension of time is due.

## Source definition

- The accepted Contract programme baseline is authoritative for `programmeRef`, activity identifier, `milestone_ref`, and `planned_end`.
- An immutable weekly progress report is authoritative for the exact reported `actual_end`, `week_ending`, and optional correction link.
- A source event is emitted only when the baseline activity has a non-empty milestone reference, the report explicitly supplies `actual_end`, and `planned_end < actual_end <= week_ending`.
- Missing actual end dates do not create a variance. Future actual dates beyond the report's week ending are rejected as invalid progress input.
- The source event and weekly report are committed in the same Contracts transaction. Penalties stores the exact report/programme references and date facts in an append-only source table. A correction creates its own immutable report source, linked to the report it corrects.
- Before retaining an event, Penalties rechecks the Contract scope, exact programme business version, immutable report version 1 and event/causation, correction link, recorded time, baseline milestone dates, and reported actual end against the Contracts source tables. A well-formed event envelope alone cannot assert source facts.
- The Owner read endpoint requires current contract-scoped `contract.read` under the Owner administrator role, returns only the Penalties-owned source rows, and provides bounded pagination with denied/not-found and malformed-source unavailable states.
- The dashboard presents the date comparison, exact baseline/report refs, optional correction linkage, and the source-only boundary in English and Arabic. Date-only values use calendar-date formatting; identifiers keep left-to-right rendering. Each candidate links to its exact weekly report anchor in the Contract programme workspace, where later correction history is visible.

## Boundaries

- The record is a `reported-milestone-date-variance-source`, not an overdue determination or Penalty event.
- The Owner projection preserves the exact report's values and warns that a later correction may supersede them; it does not rewrite earlier source history.
- No contractual milestone taxonomy is inferred beyond the exact non-empty `milestone_ref` supplied by the baseline.
- No grace period, calendar, extension-of-time ruling, critical-path analysis, liable party, formula, amount, charge, debt, reservation, deduction, or settlement is created.
- The Owner's penalty candidate page presents the source as reported date evidence only. A signed terms/decision lifecycle remains open and gated on approved policy.

## Regression sources

- Contract programme feature coverage verifies a named late milestone creates a source event pinned to the exact baseline and weekly report, the Owner can read the source while the Contractor cannot, retries remain governed by the existing report command receipt, and future reported actual dates are rejected.
- Penalties feature coverage verifies idempotent immutable intake, exact scope/reference/date validation, source-date ordering, and absence of financial columns.
- Source-binding regressions reject a mismatched report version/causation ID, Contract scope, or date fact even when the event envelope otherwise matches the v1 schema.
- The event schema and synthetic fixture are included in the existing penalty source-event contract regression script; web loader and bilingual page regression sources cover strict parsing and rendering.

## Verification status

Implementation and regression sources are present on `dev`. Source verification, migrations, static checks, contract validation, and browser checks remain deferred to the coordinated bulk pass. Keep P-05 open pending that verification, independent review, and its unresolved EOT/penalty decision policy.
