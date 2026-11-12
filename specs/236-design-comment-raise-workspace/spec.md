# D-04/W-05 — raise a Design comment from an exact revision

## Goal

Provide a dashboard form to raise a Major or Minor Design comment against the exact revision currently open in revision history, using the existing API command and authority checks.

## Source contract and data

- API: `POST /api/v1/projects/{projectId}/design/revisions/{revisionId}/comments` (`raiseDesignComment` in `contracts/openapi/phases/design.yaml`).
- Request fields are exactly `commandId`, `classification` (`major` or `minor`), and nonblank `text` up to 10,000 characters. Actor, author, drawing, project, time, comment ID, assignment, and state are server-derived.
- The source operation requires current Owner Technical Reviewer `design.comment.raise` authority, assignment on the exact revision's received transmittal, and a configured active Consultant discipline lead with `design.comment.respond` authority. The API rechecks these conditions transactionally. The form does not grant or imply authority.
- Synthetic lifecycle coverage is in `apps/api/tests/Feature/Design/DesignCommentServiceTest.php` and related Design comment feature tests. Existing local Design preview accounts do not acquire new permissions for this UI; do not add grants or reusable credentials.

## Dashboard behavior

- The revision history offers a progressive, localized form tied to the exact `projectId` and `revisionId` in its server response.
- The revision read returns a per-revision `can_raise_comment` capability only for the current assigned Owner Technical Reviewer when the exact revision is in a received transmittal and the configured Consultant lead remains active and authorized. Pending evidence reservations and other viewers receive `false`; the command still rechecks authority at write time.
- Same-origin POST validates trusted origin, CSRF, exact JSON keys, UUIDs, classification, and text. Idempotency command ID stays stable for an uncertain retry and changes after a definite result.
- A successful response shows the server-recorded time and a link to the exact comment detail. Denied, stale/frozen, invalid, unavailable, and expired-session outcomes are distinct and localized.
- Each response with a correcting revision links to that exact drawing revision anchor in a new tab, where the existing controlled preview action opens only after the destination API rechecks evidence access. The comment detail stays available in its original tab.
- No markup, file upload, email, notification, or comment resolution behavior is added. The API remains the sole authority for permissions and current assignment.

## Acceptance and verification

- Add Web parser/route/form source regressions and verify EN/AR labels and exact revision tuple wiring.
- Verify the revision capability is true for the assigned reviewer, false for an unassigned Consultant, and false for a pending reservation.
- API runtime behavior, OpenAPI/route inventory, Web lint/typecheck/build, and authenticated bilingual role walkthrough remain deferred to the coordinated bulk pass. D-04/W-05 remain open until then.
