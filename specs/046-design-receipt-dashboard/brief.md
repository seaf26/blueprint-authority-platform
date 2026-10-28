# Task 046 — Design receipt and reviewer dashboard

**Goal:** Let an authorized Owner Document Controller find sent packages awaiting receipt, assign eligible Owner Technical Reviewers, and record receipt; let assigned reviewers see their exact package in the project queue.

**Source of truth:** Approved Design architecture (DES-01), Phase 1 task D-03, and story BA-D05 AC01/AC03/AC05. The source keeps review duration and calendar unresolved. No due/elapsed/overdue clock or automatic decision is included.

## Existing state

- The API already records receipt and reviewer assignments and exposes an assigned-reviewer queue.
- No API currently lists sent packages awaiting receipt or eligible reviewers, so a real dashboard form cannot safely choose package targets or reviewers.
- The dashboard already uses a server-only BFF with opaque session cookies, refresh-token rotation, CSRF checks, and semantic shared components.

## Design choice

- Add two project-scoped, authenticated reads: an Owner Document Controller receipt inbox and its eligible reviewer list. Return only exact package/version references needed for the receipt action and account ID plus display label for eligible reviewers. The API validates all grants again when the receipt is submitted.
- Use Identity & Access as the only source of eligible account/grant facts. Require an active Owner-company account and a current project-scoped `owner-technical-reviewer` grant with `design.workspace.read`; exclude the acting Document Controller so combined roles cannot bypass separation of duties.
- Keep Design transmittals and queue records in Design tables. Reuse the existing receive command and review-queue API.
- Add a project Design review page using the existing dashboard shell and the established BFF/API boundary. Do not return file URLs or storage metadata and do not display unconfigured SLA values.

## Out of scope

- SLA timing, comment review, approvals, private file viewing, notification delivery, and provider activation.
- Marking BA-D05 complete: AC02 and AC04 remain open until the review SLA is decided; file viewing and notification delivery are also separate.

## Review checks

- A caller without current Owner Document Controller authority cannot list the receipt inbox or eligible reviewers.
- The inbox omits received packages and exposes only the exact sent package references required by the existing receive command.
- Only active Owner Technical Reviewers with current project grants are selectable; the acting controller is not selectable or assignable, even with combined grants.
- BFF pages and commands use the opaque server session and CSRF/origin checks; malformed, stale, inaccessible, or unauthenticated responses fail closed.
- The Dashboard displays no sample data, private storage locator, or invented SLA clock.
