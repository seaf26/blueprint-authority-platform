# Plan — PL-01 scoped notification contracts

1. Preserve all accepted human event schemas/fixtures and introduce a separately
   versioned, closed system envelope.
2. Define a synthetic Communications fixture that references actual Site records.
3. Validate producer Site facts first, then derive source event and recipient-free
   intents. Check named notices against the supplied route and current scoped Site
   facts separately from their producer snapshot.
4. Check channel/attempt identity, per-consumer progress, recoverable rejected
   envelopes and operation-specific private projections.
5. Register focused validation/tests in the cumulative entrypoints and document
   contract proof separately from runtime claims.

## PL-16 Design project notification slice — 2026-11-12

- Added dedicated `project_notifications` persistence, separate from the
  Contract/Site inbox. Store source event, exact Design transmittal version,
  recipient, dedupe key, and read timestamp only.
- Persisted reviewer notices inside the Design receipt transaction using the
  receipt's assigned reviewer accounts and transition event ID.
- List/open/read commands resolve through the module-owned Design source
  resolver and current `design.workspace.read` Owner Technical Reviewer grant.
  Opening remains a side-effect-free GET. Explicit per-item and mark-all POST
  commands revalidate source state and recipient authority before writing read
  state; same-origin web requests require trusted Origin and CSRF proof.
- Exposed the localized project inbox in the Design review workspace through
  the session BFF. Render only the static assignment code, date, and internal
  Design review route. No email or provider is invoked.
- Added concept approval/return notices for the exact original submitter. The
  transition event ID is shared with the persistent notice; its resolver binds
  the exact submission/decision/FileVersion and current Architectural read
  authority. Only a fixed code and Design history anchor are projected.
- Regression source: `apps/api/tests/Feature/Design/DesignTransmittalTest.php`.
  It remains unexecuted; run the coordinated verification pass separately.

## PL-16 project.read stream revocation follow-up — 2026-11-13

- [Project notification live stream](../314-project-notification-live-stream/spec.md)
  now maps the exact-project current `project.read` gate through stream opening
  and each poll, including client clearing of the Design and programme inboxes
  after `access-revoked`. The API regression emits an inbox event while the grant
  is active, revokes it between polls, then requires the next poll to terminate
  with `access-revoked` and no further inbox data.
- OpenAPI list and stream descriptions document this gate without changing
  response shapes. Keep PL-16 open until its coordinated verification and review.


## PL-16 Site meeting-action review correction — 2026-11-16

- Independent review found the Site page allowlist excluded
  `site-meeting-action-completed`; add it alongside the Site RFI answer code so
  the existing localized notice and validated meeting-minutes destination render
  in the intended Site workspace.
- Extend the existing meeting-minutes API regression source for grant-revoked
  open/read denial, inactive-recipient suppression, and mismatched minutes/action
  version linkage. Extend the Web source assertion for the Site allowlist.
- Regression sources remain unexecuted per instruction. Keep PL-16 open for the
  coordinated verification pass and independent review.
