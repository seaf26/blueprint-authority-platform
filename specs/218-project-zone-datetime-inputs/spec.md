# Project-zone date-time inputs across active workflows

## Brief

- **Tasks:** PL-07 / W-05; Site E-01/E-04, Tender T-01/T-03/T-05 as applicable.
- **Starting checkout:** `feature/blueprint-completion` at `5470a1d`; preserve all existing dirty and untracked work.
- **Gap:** active Site and Tender `datetime-local` fields parse and display in the viewer's device timezone, even though their pages have the project's authorized IANA timezone.
- **Starting checkout:** `feature/blueprint-completion` at `5470a1d`; preserve all existing dirty and untracked work.
- **Owned surface:** Site NCR issue/deadline and Grade D NCR response time; Tender package deadlines, opening schedule, bid deadline extension, and clarification response deadline; shared project-zone conversion/note; focused regression source and this spec.
- **Boundary:** no API, permission, workflow, or deadline-rule changes. The configured timezone comes only from the existing project-settings read, with existing UTC fallback. Reject invalid, nonexistent, or ambiguous wall-clock values; never silently reinterpret them in the viewer's zone.
- **Checks:** add regression source now; defer test, lint, typecheck, build, and browser walkthrough to the coordinated bulk pass.

## Acceptance

- All active `datetime-local` fields in the listed workflows display stored instants in the project timezone and convert submitted wall-clock values to the unique matching UTC instant.
- DST gaps/overlaps and invalid values cannot be submitted. Existing exact command/retry, request shape, authorization, and server-side validation behavior stays intact.
- Each form identifies the IANA project timezone in localized English/Arabic copy; the zone text remains LTR and readable within RTL forms.

## Verification

The regression source covers fixed and seasonal zone conversion, invalid dates/zones, DST gaps/overlaps, round-trip display, and wiring for each listed form/page. Execution is deferred to the coordinated bulk pass. A task remains open until that pass and review.
