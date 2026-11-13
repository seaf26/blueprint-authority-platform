# M-04 — Contract programme and weekly progress runtime

## Task brief

- **Task:** M-04 / BA-M08–BA-M10, implementation in Contracts.
- **Branch / baseline:** `feature/blueprint-completion` at `5470a1d`; preserve the existing dirty worktree and every unrelated edit.
- **Goal:** Store structured, immutable programme versions with exact source-file lineage; support Contractor submission, appointed Consultant review/rejection/approval, a reasoned RE date override, and immutable weekly progress reports with corrections and baseline comparisons.
- **Owned areas:** `apps/api/app/Modules/Contracts/**`, Contract-owned migrations, API routes, Contracts OpenAPI/route inventory, authenticated BFF and bilingual Contract programme UI, focused synthetic regression sources, this spec and its verification checkpoint.
- **Authoritative criteria:** Notion M-04, BA-M08, BA-M09 and BA-M10 (retrieved 2026-11-09); `specs/007-contracts-phase-contracts/verification.md`; the existing `contracts-phase` programme source shape and approved identity/controlled-evidence contracts.
- **Required invariants:** current contract/company/grant/appointment checks on every command; exact Contract business version and source FileVersion; immutable submitted/rejected/approved versions and weekly reports; correction appends a new report and preserves its author/time/reason; approvals lock the exact baseline; actual progress never rewrites it; transactionally persist decision/audit/outbox; deny cross-contract and cross-company access.
- **Unresolved source:** Contract completion date and milestone source may be absent until accepted LOA/Contract runtime supplies them. Store as unset and make mismatch approval unavailable; never infer from a different version or file. Cash-flow entries are captured only as Contractor-supplied, versioned source values; no calculation, currency conversion, or payment effect.
- **Testing cadence:** Add focused regression sources during implementation. Do not run tests, validators, lint, type checks, migrations, seeds, or browser walkthroughs until the coordinated final bulk pass, per Seaf's standing instruction.
- **Next dependency:** Accepted contract completion-date/milestone provenance for date comparison and mismatch override. Implement all independent programme version, review-history, and actual-progress behavior while that source is unset.

## Implementation slices

1. Contractor draft, exact-source upload/attachment, structured activity validation, submission, and immutable revision lineage.
2. Current appointed Scheduler/RE review, reasoned rejection, exact-version approval, RE-only reasoned date override, and locked baseline facts.
3. Contractor weekly actuals, scoped Owner/Consultant comparison, and append-only reasoned correction history.
4. Bilingual UI, exact-file preview, empty/loading/denied/unavailable states, and focused regression sources.

## Explicit boundaries

- A programme command does not activate or amend a Contract, create an EOT, alter payment or penalty eligibility, or start external notification delivery.
- No OCR, external scheduling provider, email, signature, or production effect is introduced. Structured activity data is reviewed and corrected by the Contractor before formal submission.
- A missing, stale, or ambiguous completion date/milestone source remains unavailable and blocks only the dependent comparison/approval; it does not stop independent M-04 work.
- M-04 remains open until the entire task passes the deferred MySQL/API, contracts, static, browser, and independent-review gates.

## Coding checkpoint — 2026-11-09

- Implemented the programme runtime, scoped workspace read, draft/source upload, submit/review transitions, weekly reports/corrections, bilingual programme workspace, source preview route, and preview UI. Source-file delivery resolves the FileVersion pinned by the exact contract/programme/version and records started/completed delivery audits.
- Added exact-source delivery, guessed-file denial, submission locking, and awarded-company authorization regression sources, plus activity validation and bilingual/source-preview regression sources.
- Approval requiring completion-date comparison remains unavailable unless the Contract has both a date and a valid source reference. The approved source has not yet been supplied by M-01; no date was seeded or inferred.
- The local preview seeder now provisions narrowly scoped Contracts-phase grants for the synthetic Contractor and appointed Consultant programme roles.
- Reconciled the historical `programme.approve` fixture as the compatibility representation of a runtime `programme.review` approval, while retaining it for contracts-phase consumers. The contract schema now advertises `programme.submit` and `programme.review`; the fixture pins the private preview target to the exact Contract, programme revision, and source FileVersion with no-store delivery. Regression sources cover legacy compatibility and guessed/cross-revision preview denial.
- The scoped workspace now returns immutable revision creator/timestamps and review actor/event provenance, and the bilingual programme workspace renders that history alongside report author/time/reason. A focused synthetic API regression covers appointed Consultant approval of the exact baseline plus append-only weekly-report correction history.
- The dashboard project list now presents responsive project cards; both card titles and actions navigate to the live project overview while retaining the active Design filter.
- The M-04 programme migration now assigns explicit short foreign-key names to every relation, preserving its table and delete semantics while avoiding MySQL's generated-name length limit.
- **Verification status:** code and regression sources only. No tests, contract validators, lint, type checks, migrations, seeders, or browser checks have been run; include these paths in the coordinated bulk pass. M-04 remains open.

## Accepted LOA source guard — 2026-11-11

Programme draft validation and exact source-file upload now share the Contracts accepted-LOA parser. It accepts only the two existing representations (`letter-of-award` from Contracts examples and `tender.loa` from Tender runtime), a UUID record ID, and a positive integer business version. Malformed JSON and unrecognized or contradictory references fail closed before upload or programme writes. Regression sources are recorded in [spec 243](../243-contract-accepted-loa-reference/spec.md), but remain unexecuted. This validates the stored reference shape only; it does not prove an LOA source record exists or provide issuance, acceptance, legal effect, contract activation, or signature behavior.

## Contractor weekly actuals UI improvement — 2026-11-10

The weekly progress form now presents the activities from the exact approved baseline and lets the Contractor select only the activities being reported. For each selected activity, the form captures required percent complete and optional actual start/end dates. It sends the existing `activity_id`, `percent_complete`, `actual_start`, and `actual_end` fields; it does not calculate progress, rewrite the baseline, add cash flow, or change Contract state. English and Arabic labels are provided, and an actual end date before its start is rejected before submission. Regression source assertions were added to the existing programme UI source test but were not executed, per the batch verification instruction.

## Weekly report correction target selection — 2026-11-10

The Contractor correction form now selects a prior report from persisted report history instead of requiring a manually copied UUID. The picker is scoped in the UI to the selected week-ending date and exact approved programme baseline, matching the existing API eligibility checks. The correction reason appears only after selecting a target and is required for submission. Changing the week clears the prior selection and reason. API authorization, immutable report creation, exact baseline references, and correction history behavior are unchanged. English/Arabic source regression assertions were added but not run.

## M-04 structured facts and progress comparison — 2026-11-11

- Activity duration is now nullable through the service, HTTP validator, and OpenAPI contract; omitted and explicit `null` values are accepted, while supplied durations remain bounded to integer days from 1 to 36500. An optional nullable `calendar_ref` is stored in the immutable activity JSON and accepted by the HTTP validator. The reference is not resolved or used for calculations. No duration or calendar is inferred. Discipline, planned dates, predecessor links, resources, milestone reference, Contractor-supplied critical-path classification, and optional supplied cash-flow entries remain part of each exact programme version. Cash-flow data has no derived total, conversion, payment, or eligibility effect.
- Contracts OpenAPI now describes this activity shape explicitly. Weekly progress percentage is validated again in the workflow boundary, in addition to HTTP validation.
- Owner and currently appointed Execution Consultant Scheduler/RE programme reads now expose each report's planned-to-actual signed calendar-day deltas and whether an unfinished/late activity marked critical by that exact baseline is delayed. Comparisons resolve only against the exact locked programme ID and business version. Weekly actuals remain append-only and do not update revision activities.
- A completion percentage variance is returned as unavailable because no versioned planned-progress curve or calculation method is approved. Working-day variance is also not calculated because no calendar is configured; the exposed date delta is explicitly in calendar days.
- Regression sources cover nullable duration/calendar facts, missing-reason rejection for an RE mismatch override, recorded override provenance, out-of-range service-level progress rejection, comparison output, and unchanged baseline JSON. They were added but not executed.
- **Verification status:** implementation and regression sources only. No tests, validators, lint, type checks, migrations, seeds, builds, or browser checks were run as instructed. M-04 remains open pending the coordinated checks and independent review; completion percentage variance remains dependent on an approved, versioned progress curve and method.


## M-04/W-05 programme unsaved-work protection — 2026-11-12

- Contractor programme edits, source-file selection, Consultant review decisions/reasons, and weekly actual/correction drafts now register separate dirty keys with the shared dashboard navigation guard. The page displays localized unsaved-work status and confirms before browser exit, same-origin dashboard navigation, and Back/Forward navigation.
- Confirmed programme source upload clears only the browser file selection; its FileVersion remains unpinned and the programme draft stays dirty until a successful draft save. A successful draft save clears the draft marker only when no unuploaded file remains. Confirmed/replayed review and weekly commands clear their respective markers and reset their form state before the workspace refresh. Failures and conflicts retain the relevant draft marker.
- No API, authorization, lifecycle, or Contract activation behavior changed. Added deferred Web source assertions in `apps/web/scripts/contract-programme-source-preview.test.mjs`.
- **Verification status:** no executable tests, lint, typecheck, build, or browser walkthrough was run. Include the programme guard in the coordinated Contracts/Web bulk pass and authenticated EN/AR walkthrough. M-04/W-05 remain open pending full acceptance and independent review.

## M-04/W-05 programme locale and mixed-direction values — 2026-11-12

Programme activity durations and contractor-supplied cash-flow minor-unit values now use the active project locale for digit grouping. Period labels and correction reasons use automatic text direction; currency codes and amount values remain left-to-right. No monetary scale, conversion, calculation, or payment behavior is inferred. The correction-reason input also selects its natural direction while typing. Deferred source regression assertions were added to `apps/web/scripts/contract-programme-source-preview.test.mjs`; no checks or browser walkthrough were run. M-04/W-05 remain open for the coordinated bulk pass and authenticated bilingual review.

## M-04 programme activity-count validation — 2026-11-12

Programme revisions remain capped at 5,000 activities. Manual additions stop at the limit with localized English/Arabic guidance, while existing activities remain editable and removable. Draft save and submit both validate the count before sending; over-limit values show a specific localized message. Import parsing and the API limit are unchanged, and imported candidates remain available for correction. The existing deferred source regression now covers the 5,000/5,001 boundary and all save paths. No tests, lint, typecheck, build, database, or browser checks were run; include this source in the coordinated Contracts/Web bulk pass. M-04 remains open.

## M-04/W-05 weekly report uncertain-response retry — 2026-11-13

- **Task brief:** M-04/W-05; owned files are the Contract programme workspace, its existing deferred Web source regression, and this spec. Required contract: weekly command identity is forwarded by the authenticated BFF as `Idempotency-Key`, and the API replays a matching command receipt. Checks are source syntax parsing and `git diff --check` only; tests and broader verification remain deferred. Baseline: `a749885a5e78c3e9fbccb15bffd7c2da9ac67160` on `dev`, with `github/dev` verified at the same SHA. Next dependency: coordinated bulk verification and independent review.
- Weekly report and correction submissions now retain a command ID bound to the serialized weekly payload when the response is uncertain. Editing weekly fields clears pending identities; a changed payload gets a new ID. New reports and corrections use separate identities, and confirmed success clears both before resetting the form. Existing validation and API behavior are unchanged.
- Deferred source assertions cover retry reuse for an unchanged payload, identity separation, invalidation after weekly edits, and confirmed-success clearing. No tests, lint, typecheck, build, database, or browser checks were run. M-04/W-05 remain open.

## Contractor programme activity extraction and correction — 2026-11-12

- The Contractor can select a structured CSV as the programme source. The built-in parser accepts the exact ordered activity payload headers: `activity_id`, `discipline`, `planned_start`, `planned_end`, `duration_days`, `calendar_ref`, `predecessors`, `resources`, `milestone_ref`, `critical_path`, `cash_flow`. Predecessors and resources use `|` separators; `cash_flow` is a JSON array in its CSV field. CSV quoting follows the standard doubled-quote convention; fields containing commas or quotes must be quoted. There is no external parser, AI/OCR service, or new dependency.
- Supported CSV input is limited to 5,000 non-empty activity rows and 20 MiB. The row ceiling is enforced as rows are parsed, and the selected file's byte size is rejected before its text is read. The 20 MiB client-side bound reuses the existing upload limit used by other dashboard evidence flows; it does not claim a server-side programme upload limit.
- Malformed CSV quoting, headers, column counts, and empty input fail with an explicit error before upload. Missing/invalid semantic values are shown as editable Contractor candidates with row/field issues; the Contractor must correct them before a valid draft can be saved.
- Browser validation mirrors the draft API and `ContractProgrammeActivitySet`: activity IDs and disciplines are trimmed non-empty text up to 120 characters; IDs are unique; planned dates are real `YYYY-MM-DD` calendar dates and the end is not before the start; optional references and supplied values follow their API length/count bounds; predecessor entries are unique and refer to another activity in this version, with no cycles; resource entries are unique non-empty text labels, not foreign-key references. Row/field feedback is shown for invalid imported or edited values before save.
- Candidate values are parsed from the same browser `File` object sent to the private upload endpoint. The returned exact `file_version_id` is pinned on draft save. Draft submission stays unavailable while an upload or correction is unsaved and is sent only for that persisted revision and its exact source FileVersion. Existing API validation remains authoritative.
- No programme approval, baseline, completion-date/override, LOA, signature, or activation behavior changed. These regression assertions are source-only until the coordinated bulk pass.
- **Verification matrix:** structured headers/quoted fields and malformed row rejection; semantic field issues and Contractor corrections; no source substitution between parse and upload; corrected activities saved with returned FileVersion ID; submit disabled until save and tied to saved revision; EN/AR guidance; existing API exact FileVersion and submit authorization regressions. No tests, lint, typecheck, build, database, or browser checks were run. Include all listed paths in the authorized bulk verification and independent review; M-04 remains open.
