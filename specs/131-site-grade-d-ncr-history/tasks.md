# Grade D NCR history — task checklist

- [x] Confirm matrix gap and current latest-only inspection projection.
- [x] Document fixture, data fields, authorization, local synthetic identities, files and deferred bulk verification.
- [x] Add repository projections for ordered responses and decisions scoped to one Grade D NCR.
- [x] Validate exact NCR/response/decision version links before exposing history.
- [x] Add history arrays to the existing inspection detail response while preserving latest fields.
- [x] Extend OpenAPI and authenticated BFF parsing/types for the response history.
- [x] Render full history and exact per-response previews in English and Arabic.
- [x] Add API and Web regression sources for ordered history, tampered links, exact evidence links and access denial; do not run them during coding.
- [x] Update BA-E07 local evidence only; leave tracker status unchanged.
- [ ] Defer all test, static, build and browser checks to the bulk phase.
