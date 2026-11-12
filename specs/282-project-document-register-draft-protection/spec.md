# Project Document Register Draft Protection

## Goal

Warn project users before dashboard navigation discards unsent document upload or revision metadata in the Project Document Register. Reuse the shared `useUnsavedDashboardNavigation` behavior and localized dashboard copy.

## Existing flow and constraints

- The register form accepts a document kind, title, and file.
- Submitting an existing current document title creates its next version; a new title creates a new document.
- The UI sends the existing command ID, document ID, exact expected version, metadata, and selected file to the current project document endpoint. The client keeps command/document IDs stable when retrying an unchanged payload and replaces them when fields or the selected file change.
- A confirmed `uploaded` result resets the form and refreshes the register. Failed, denied, unavailable, or ambiguous results must not clear the draft guard.
- A network interruption, server failure, or malformed successful response preserves the command identity and locks edits until the page is refreshed to resolve whether the upload was recorded.
- The existing private exact-file preview and download routes remain unchanged.
- The API remains authoritative for upload authorization and version conflict handling. This slice does not change those rules or the request contract.

## Behavior

1. Changes to document kind, title, or selected file mark the upload/revision draft dirty.
2. Dashboard link navigation, browser back/forward, and page unload use the shared hook's existing confirmation behavior.
3. The dirty-state notice and leave confirmation are provided in English and Arabic.
4. The draft guard clears only after the existing API returns `uploaded`, alongside the existing form reset and route refresh.
5. Submission payload and exact expected-version semantics remain unchanged; unchanged retries reuse their idempotency identity, while changed fields or selected file use a fresh one. Authorization, file preview, and download behavior remain unchanged.

## Acceptance

- The register calls `useUnsavedDashboardNavigation` with the localized leave-confirmation copy.
- Editing any upload/revision field registers the form draft with the shared hook.
- The localized unsaved status is visible while the draft is dirty.
- Failed, denied, and network-ambiguous submissions keep the draft protected; a confirmed upload clears it.
- Same-payload retries reuse command/document IDs. Changing the selected file resets the attempt identity even when file metadata matches.
- English and Arabic have matching leave-confirmation and unsaved-status copy.
- A deferred source regression covers guard wiring, confirmed-only clearing, and preservation of exact version and file-version references.
- No API, schema, authorization, upload, preview, or download behavior changes.

## Verification status

Verification is deferred to the parent coding batch. Do not treat the source regression as executed until the agreed bulk verification pass runs it.
