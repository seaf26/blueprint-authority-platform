# Site meeting minutes: mixed-direction text and identifier display

- [x] Inspect the active Site meeting-minutes UI, current bilingual dictionary, API request boundary, and existing synthetic fixture/identity sources.
- [x] Record the implementation gap, owned files, synthetic data, acceptance criteria, current browser-data limitation, and deferred verification before production edits.
- [x] Add a source regression for LTR identifiers, natural-direction user content, and unchanged API command shape; leave it unrun during coding.
- [x] Isolate UUID-only input areas as LTR and wrap user-authored/mixed-direction display values with `<bdi dir="auto">` or an exact-ID `<bdi dir="ltr">`.
- [x] Preserve the existing page locale direction, localized copy, locale-aware dates, and request semantics.
- [x] Defer source test, Web lint/typecheck/build, and any authenticated browser review to the bulk phase.
- [ ] Keep Site/W-05 task statuses open pending full acceptance and Owner review.

## Coding checkpoint — 2026-11-07

- Added `dir="ltr"` to UUID-only attendee, FileVersion, and required-signature textareas; user-authored meeting type, agenda, decisions, and actions use natural text direction.
- Isolated authored meeting type, agenda, decision and action titles with `<bdi dir="auto">`; exact action-owner UUIDs use `<bdi dir="ltr">`. Dates are isolated and completion evidence counts use the active locale's number formatter.
- Split action owner/date display into localized labels so the UUID can be isolated independently. Removed the now-unneeded interpolated history/action templates from both locale dictionaries. Updated the existing route/localization source regression and added `site-meeting-minutes-bidi.test.mjs`.
- API paths, methods, payload fields, permissions, CSRF, idempotency, and workflow behavior were not changed. No data or credentials were added.
- **Deferred:** all source regression execution, lint, typecheck, build, browser walkthrough, and task-status changes.
