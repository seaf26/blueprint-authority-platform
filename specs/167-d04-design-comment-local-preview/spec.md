# D-04 Design comment workflow — local preview access

**Task:** Make the already implemented Design comment workspace exercisable locally by the existing synthetic Design Consultant and Owner Technical Reviewer identities.

**Authority:** [Design review comment loop](../048-design-review-comment-loop/brief.md), [comment inbox/dashboard](../049-design-comment-queue-dashboard/brief.md), and [Design revision preview seed](../121-design-revision-preview-seed/spec.md). The existing API and current authority checks remain authoritative.

## Current behavior and demonstrated gap

The API already implements project-scoped comment reads and the raised → response → resolve → close/dispute lifecycle. The web application already provides the comment inbox, detail/history, and permission-gated action controls. `LocalDesignRevisionPreviewSeeder` creates a synthetic Design Consultant, an Owner Technical Reviewer, a current Design appointment, and a Structural discipline assignment, but its grants omit `design.comment.raise`, `design.comment.respond`, `design.comment.resolve`, `design.comment.close`, and `design.comment.dispute`.

Consequently, the local accounts can authenticate and see Design revision data, but cannot exercise the existing comment actions in the authenticated browser workflow. This is a fixture-authority gap only; it is not an API, workflow, or decision-model gap.

## Acceptance criteria

1. The existing local Design Consultant action grant remains project-scoped to the synthetic Structural discipline and includes its existing drawing/revision actions plus `design.comment.respond` and `design.comment.resolve`.
2. The existing local Owner Technical Reviewer grant remains project-scoped and includes its existing workspace/sign-off actions plus `design.comment.raise`, `design.comment.close`, and `design.comment.dispute`.
3. Rerunning the guarded local seed safely upgrades only its known legacy permission sets to the exact new sets. Any other collision fails closed; no unrelated grant is rewritten.
4. No comment, response, history, receipt, transmittal, review assignment, sign-off, CEO decision, freeze, approval, notification delivery, or business decision is seeded or changed.
5. The existing local preview role map remains the sole source of browser login roles. No password value is added, logged, or documented.
6. Source-level regression coverage records the intended permission sets and the prohibition on seeding comment workflow rows.

## Dependencies and owned files

- Existing `LocalDesignRevisionPreviewSeeder` guard, local synthetic project, identities, Design appointment, and Structural assignment.
- Existing comment action authority: `DesignCommentService` and `DesignCommentReadAccess`.
- Existing local web preview login map and source regression script.

Owned files:

- `specs/167-d04-design-comment-local-preview/spec.md`
- `specs/121-design-revision-preview-seed/spec.md`
- `apps/api/database/seeders/LocalDesignRevisionPreviewSeeder.php`
- `apps/web/scripts/preview-login.test.mjs`

## Synthetic records and preview identities

Use only the pre-existing, guarded local fixture: its synthetic project, Design Consultant, Owner Technical Reviewer, current consultant appointment, and Structural assignment. The roles are selected through the existing local preview-login role map; password values remain only in private environment configuration and are never displayed.

The seed intentionally starts with no comment workflow records. A later authenticated walkthrough must create the required issued/received transmittal and reviewer assignment through the normal workflow before raising a comment; this fixture must not bypass those controls.

## Explicit boundaries and unresolved decisions

- Optional markup and meeting-reference evidence contracts remain unresolved.
- Notification delivery recipients, timing, templates, and providers remain unresolved; internal outbox behavior is unchanged.
- No private CAD viewing, export, public URL, SLA/calendar, automatic closure, or approval semantics are added.
- No new role, grant scope, action vocabulary, API endpoint, or web mutation is introduced.

## Deferred verification

By current batch instruction, do **not** run tests, seed commands, linters, type checks, builds, browser walkthroughs, validators, or diff checks. Bulk verification must later confirm the local guard/idempotency behavior, exact scoped grants, absence of seeded comment records, grant revocation behavior, API lifecycle enforcement, and authenticated English/Arabic browser paths.

This task remains open pending that bulk verification and Owner review.
