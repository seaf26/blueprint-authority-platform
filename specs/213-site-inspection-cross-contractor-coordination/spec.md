# BA-E15 cross-Contract inspection coordination

## Task brief

- **Parent:** Site E-06 / BA-E15.
- **Purpose:** expose only current exact date overlaps between active Site-available Contracts at the same location, then let an authorized project RE record coordination with separate instructions for each affected Contractor.
- **Depends on:** proposed inclusive date ranges on inspection requests, defined in [spec 212](../212-site-inspection-request-window/spec.md).
- **Scope:** Contracts current-source reader; Site overlap projection and immutable decision history; project-scoped access; API/OpenAPI/schema/route inventory; same-origin BFF and bilingual UI; Contractor-only private instruction projection.

## Eligibility and overlap calculation

An overlap is listed only when both requests are currently `submitted` or `claimed`, belong to the same project and exact `locationGrid`, have distinct awarded Contractor companies, and have inclusive date ranges that intersect. Each source must match the current Active, Site Available Contract business version and its completed current handover. Requests with no valid proposed window, stale versions, or a superseded handover are omitted. The projection returns source identifiers, versions, Contractor company IDs, state, location, window, and submission time; it does not return evidence, activity, CVs, or submission attachments.

Read and write require the current `site.ir.coordinate` project grant, the `execution-resident-engineer` role, and Execution phase. The coordinator's company must also have a current Execution appointment on both exact Contracts in the overlap pair; decision history is returned only while those exact appointments remain current. The authority is not auto-granted. A caller without these current relationships receives the normal concealed unavailable response.

## Decision record

The RE may append a reasoned `sequence`, `joint-inspection`, or `release-condition` coordination record for a currently overlapping exact pair. Sequence order is represented by the order of exact inspection references. Each awarded Contractor must receive one non-empty bounded instruction keyed to its own company ID. The command is idempotent and binds to the actor, project, pair versions, decision, reason, and instructions. A retry with a changed command fingerprint conflicts. Audit and outbox append atomically with the immutable decision; updates and deletes are blocked at the database layer.

The coordination record is not an appointment, reassignment, grade, correction/dispute adjudication, release of an inspection, payment event, or SLA change. The term `release-condition` records an instruction only; it does not release or unblock work. Any actual decision that changes an inspection workflow remains in its separately authorized command.

## Privacy and presentation

The coordinator view is limited to a user with the project grant. Contractor history includes only the instruction keyed to that Contractor's own awarded company and its own inspection reference. No other Contractor name, inspection reference, or instruction is added to the Contractor projection. EN/AR copy uses RTL layout for Arabic, keeps identifiers LTR, and formats dates with the project timezone.

## Acceptance evidence to collect in the deferred bulk pass

- Current exact overlapping pairs are shown; non-overlaps, same-company pairs, different locations, stale Contract/handover versions, terminal requests, and missing windows are absent.
- Grant, role, phase, tenant/project, guessed-ID, and revoked-authority denials are concealed.
- Both Contractors receive only their own instruction; the RE authorized view contains both instructions.
- Changed source versions conflict; exact retry replays; changed retry fingerprint conflicts; audit/outbox and immutable-record constraints hold.
- No coordination type changes assignment, request state, grade, payment eligibility, or SLA.
- EN/AR coordinator page and Contractor history are walked in browser at supported widths.

## Implementation checkpoint (2026-11-10)

Implementation source now exists across the Site and Contracts API, immutable migration, current overlap query, private Contractor projection, BFF route, linked bilingual coordination workspace, OpenAPI/schema, and route inventory. A dashboard parser regression source covers private instructions and rejects malformed entries. Checks remain deferred to the agreed bulk verification pass; E-06/BA-E15 remain open.
