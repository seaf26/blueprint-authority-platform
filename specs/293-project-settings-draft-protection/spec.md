# Project locale and regional settings draft protection

## Goal

Prevent accidental loss of project language, timezone, currency, and display-country edits in the Owner project settings workspace.

## Scope

- Applies to the project locale and regional settings controls on the project overview page.
- Uses the shared dashboard unsaved-navigation guard, including same-origin links, browser history, and before-unload protection.
- Keep the existing server authorization, settings-version concurrency, validation, and save contracts unchanged.

## Acceptance

1. Changing a setting marks only that form as dirty and shows its localized unsaved status.
2. Restoring all fields to their currently persisted values clears that form's dirty state.
3. Navigating away with unsaved changes asks for confirmation in English or Arabic; cancelling keeps the current page and draft.
4. A confirmed save clears the matching form's dirty state. Denied, invalid, conflict, network, or unconfirmed results preserve the draft.
5. Project locale and regional settings use separate guard registrations so clearing one does not clear the other.

## Verification status

Deferred source assertions cover the guard, persisted-value reset behavior, save clearing, and EN/AR copy. Web tests, lint, typecheck, build, and authenticated browser walkthrough remain part of the coordinated bulk pass. PL-07/W-05 remain open.

## Boundaries

No project settings API, authorization, locale inheritance, regional interpretation, timezone conversion, currency conversion, or contract behavior changes.
