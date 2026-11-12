# D-02 — explicit drawing revision supersession

## Goal

Preserve an explicit relationship between a resubmitted drawing revision and the exact earlier revision it replaces. The relationship is optional: first revisions and corrections without a predecessor remain valid. No revision is chosen by date, revision code, or status.

## Behavior

- During reservation, an authorized Consultant Engineer may select an existing revision of the same project drawing as the predecessor.
- The server rechecks that the predecessor exists in that exact drawing scope and has neither a completed successor nor another open supersession reservation. Invalid, foreign-scope, self-referential, or already superseded IDs fail before reservation, audit, or outbox writes.
- The reservation holds the explicit choice; evidence attachment copies it to the new immutable revision. Identical retries preserve that choice; changed command reuse conflicts.
- Database uniqueness prevents more than one reserved or completed successor for a predecessor. History reads expose `supersedes_revision_id` and completed `superseded_by` links; the dashboard links both records in English and Arabic and omits pending predecessors from the selection list.
- This relationship does not change D-01 concept gates or infer current approval from revision chronology.

## Regression sources and verification boundary

- `apps/api/tests/Feature/Design/DesignDrawingRegistrationTest.php` covers same-drawing predecessor selection, replay, immutable attachment, history links, repeated-successor rejection, and cross-drawing guessed-ID rejection with no reservation/audit/outbox writes.
- Database triggers now prevent direct changes to an attached revision's `supersedes_revision_id` and deletion of a revision carrying that link, while allowing ordinary lifecycle-field updates. The regression attempts both operations, checks for immutable-trigger errors, and confirms revision history retains the original predecessor.
- `apps/web/scripts/design-revision-supersession.test.mjs` covers the request, scoped repository check, read projection, OpenAPI shape, explicit UI selection, and bilingual copy.
- Checks remain deferred to coordinated verification.
