# Project notification live stream

## Goal

Show newly recorded project-scoped in-app notices in the Design and Contract
project inbox without requiring navigation or a page refresh. The stream reuses
the existing `ProjectNotifications` read projection; it does not add recipients,
notification content, channels, or workflow side effects.

## Contract and boundaries

- The authenticated API requires current `project.read` authority for the exact
  requested project before opening the stream and rechecks it on every poll.
  Losing project access emits `access-revoked` and ends the stream. The Design
  and programme inboxes immediately clear rendered notices and unread state on
  that event and ignore any later inbox event from the revoked stream. Source or
  recipient authority loss removes that notice from the next snapshot.
- `inbox` events contain only `projectId` and the existing projection's bounded
  items: opaque notification ID, fixed code, validated internal target, read
  timestamp, and occurrence timestamp.
- The stream polls for at most 25 seconds, emits keep-alives while unchanged,
  and then closes so `EventSource` reconnects through the normal session BFF.
- API and BFF responses are private and non-cacheable. No bearer token appears
  in a URL. Email, chat, and external providers remain disabled.
- The browser accepts at most 100 known notice codes, expected same-project internal
  routes, UUIDs, and parseable dates. Malformed events do not replace the inbox.
- Existing JSON list/open/read APIs remain authoritative. Mark-read commands
  retain their current CSRF and source-revalidation requirements.

## Regression coverage

- API route inventory and OpenAPI expose the authenticated event-stream path.
- BFF stream helper rejects malformed project IDs and uses the current session.
- API regression sources cover inbox denial without `project.read`, inbox denial
  after access revocation, `access-revoked` termination before an authorized
  stream poll, and delivery of an authorized inbox event followed by revocation
  with no later inbox data. UI regression source covers revocation clearing,
  the initial access gate, per-poll revocation, bounded polling, private cache
  headers, EventSource lifecycle, and same-project event validation.
- Runtime MySQL authorization, SSE delivery, reconnect, and browser checks are
  deferred to the coordinated bulk verification pass.

## Status

Implementation and regression sources are present. PHP and TypeScript syntax
checks and `git diff --check` passed; no tests, lint, typecheck, OpenAPI
validation, build, or browser walkthrough has run. PL-16 and W-05 remain open
pending bulk verification, independent review, and owner acceptance.
