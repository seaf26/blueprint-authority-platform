# PL-16 / D-05 Owner CEO drawing revision decision notices

## Goal

Notify the original submitter when an Owner CEO records an exact drawing
revision approval or rejection. Keep the notice in the authenticated project
inbox and current in-app stream; do not send email or reveal the rejection
reason or submitted files through the notice.

## Source and transaction

- The source is the existing immutable `design.ceo.approve` or
  `design.ceo.reject` transition for one exact submitted drawing revision.
- The notification row is written in the same transaction as the decision,
  audit, and transition outbox event, keyed by that transition event ID and the
  original submitting account.
- Exact source binding includes project, drawing, revision, business version,
  submitted FileVersion, decision result record version, and stored transition
  event ID.
- Replayed commands do not create additional notifications. The project
  notification dedupe key remains event ID plus recipient.

## Recipient authorization and projection

- Recipient is only the active account recorded on the exact immutable drawing
  submission, in the submission's original company.
- List, open, and stream resolution rechecks the source decision, exact
  submission/FileVersion/version tuple, active account/company, and current
  `design.workspace.read` authority for the exact drawing discipline. Consultant
  recipients also require the current Design appointment through the existing
  access policy.
- A stale source, changed identity, revoked grant, expired appointment, or
  wrong project produces no notice.
- Projection uses one fixed code (`design-revision-ceo-approved` or
  `design-revision-ceo-rejected`) and the exact same-project revision-history
  path. No reason text, file reference, storage detail, or external destination
  is included.
- EN/AR inbox copy distinguishes approval from rejection and directs the
  recipient to the existing revision history for the recorded decision.

## Regression sources and verification

- API feature sources cover approval and rejection, exact event and revision
  target, absence of reason from notification data, opening, and current-grant
  revocation suppression.
- Web source regressions cover strict same-project target parsing for both
  codes; the panel also parses the exact target for its current SSE snapshot.
- OpenAPI code enum and target-path pattern include only the exact drawing
  revision-history route for these notices.
- Tests, database runs, contract validation, lint, typecheck, build, and browser
  verification remain deferred to the coordinated project bulk pass.

## Boundaries

No signing, email, provider, new permission, automatic decision, status change,
or payment/Contract effect is introduced. D-05, PL-16, and W-05 remain open
until bulk verification and owner review.
