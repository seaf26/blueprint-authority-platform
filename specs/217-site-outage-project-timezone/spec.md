# Site outage times use the project time zone

## Brief

- **Tasks:** PL-07 / E-01 / W-05.
- **Gap:** the Owner outage form receives the project's locale and time zone, but the `datetime-local` values are converted with the browser device time zone. This can record a different UTC interval when the Owner is outside the project's region.
- **Scope:** interpret the outage form's wall-clock inputs in the resolved project IANA time zone, explain that interpretation in English and Arabic, and reject ambiguous or nonexistent daylight-saving local times instead of silently guessing.
- **Authority:** project timezone comes from the existing permission-scoped project settings; fallback is the existing UTC default. No API, permission, outage rule, or deadline calculation changes.
- **Starting checkout:** `feature/blueprint-completion` at `5470a1d`; the worktree already contains extensive unrelated edits, all of which must remain untouched.
- **Owned files:** Site outage form and command-center prop wiring, shared date conversion helper, locale dictionary, and focused source regression.
- **Constraints:** preserve exact command IDs and retry behavior; keep identifiers and the IANA zone readable LTR; no tests, lint, typecheck, build, or browser check until the coding batch bulk pass.

## Acceptance

- A wall-clock value is converted to the unique UTC instant matching the configured project zone, independent of the viewer device zone.
- Invalid values, nonexistent daylight-saving times, ambiguous daylight-saving times, and invalid zones produce no instant and cannot be submitted.
- Both English and Arabic explain that outage start/end values use the project time zone.
- Existing file upload, exact FileVersion pin, idempotency/replay, and server-side authorization behavior remains unchanged.

## Verification

Regression source covers fixed-offset zones, a DST transition gap and overlap, invalid input, and the form/locale wiring. Execution is deferred to the coordinated bulk verification; E-01, PL-07, and W-05 remain open until then.
