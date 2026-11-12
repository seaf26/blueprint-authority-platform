# BA-E15 overlap-window source data

## Task brief

- **Parent task/story:** E-06 / BA-E15, specifically the prerequisite data needed to detect requested inspection-window overlaps across different Contractor companies.
- **Authority:** current Notion BA-E15 requires same location/grid and overlapping inspection windows; the current Site IR has a location but no proposed inspection window.
- **Owned files:** Site submission API/controller/service/repository storage, immutable migration, Site OpenAPI, authenticated BFF, Contractor request UI, and focused deferred regression sources.
- **Starting checkout:** `feature/blueprint-completion` at `5470a1d`; preserve the dirty worktree.

## Ruling

Represent an inspection window as an optional Contractor-proposed inclusive calendar-date range (`startDate`, `endDate`) on the exact submitted IR. Both dates must be present together and the end cannot precede the start. This is a proposal for overlap coordination, not a Consultant appointment, guaranteed visit time, schedule commitment, or SLA override. Missing dates remain unset and do not imply overlap. This reversible representation uses only facts already named by BA-E15 and does not add an inferred time zone or inspection duration.

## Invariants

- Exact submitted window dates become immutable IR source facts and are included in idempotency identity.
- Existing submissions without a proposed range remain valid.
- Current Site/Contract authority and existing submission scope remain unchanged.
- Dates alone do not expose another Contractor's records, create a coordination decision, block a request, alter assignment, or affect grade/payment eligibility.
- Follow-up inspections may carry a new proposed range; the predecessor lineage remains independent.
- EN/AR UI copy explains the range is proposed.

## Follow-on implementation

The cross-Contract overlap and RE coordination slice is recorded in [spec 213](../213-site-inspection-cross-contractor-coordination/spec.md). Proposed dates remain source facts only; the separate coordination record does not confirm a visit, alter assignment, unblock inspection work, or change payment/SLA behavior.

## Verification

Implementation checkpoint (2026-11-10): the optional date pair now flows through the Contractor request form, authenticated BFF and API validation, immutable Site IR storage, scoped IR reads, Consultant queue projection, typed dashboard parsing, EN/AR labels, and the Site OpenAPI contract. The exact date pair is included in the command fingerprint and historical retry comparison. Regression sources cover persisted dates, immutable update denial, localized form rendering, and request payload shape.

The cross-Contract overlap query and append-only RE coordination record have now been added in the follow-on slice. This spec remains only the source-date acceptance surface and does not alone satisfy BA-E15.

Regression sources are deferred. Do not run tests, lint, typecheck, migration, database, contract validators, or browser checks until the coordinated bulk pass. E-06 and BA-E15 remain open.
