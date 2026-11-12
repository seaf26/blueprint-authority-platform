# Design settings and transmittal unsaved-work protection

## Goal

Prevent accidental loss of edits in active Design settings and transmittal composition screens by using the dashboard's shared unsaved-navigation guard. Preserve existing project authorization, exact FileVersion handling, command idempotency, and issue behavior.

## Covered screens

- Architectural concept-gate setting: a changed selection is dirty; restoring the currently saved value clears it. A confirmed save clears its marker; failures and conflicts retain the selection.
- Drawing-number prefix setting: a changed prefix is dirty; restoring the exact current prefix clears it. Inputs are locked while saving. A confirmed save clears its marker.
- Transmittal composer: selecting one or more exact revisions marks the draft dirty; clearing all selections clears it. Creating or restoring the exact draft clears selection dirtiness because the selections are then represented by the server draft. Selecting a cover-letter file marks the upload dirty; a confirmed attachment clears it. An accepted-but-not-yet-confirmed upload remains dirty and retains its retry identity. A confirmed issue clears the composer marker.

## Interaction requirements

- Use the shared dashboard hook for same-origin dashboard navigation, browser exit, and Back/Forward navigation.
- Show an in-page localized unsaved status while any form owned by that component is dirty.
- Use English and Arabic copy and render each screen with its locale and direction.
- Keep distinct dirty keys so one successful action cannot clear another component's unsaved state.
- Do not change API contracts, authorization, project rules, revision membership, file access, or transmittal lifecycle.

## Acceptance evidence

- Regression source asserts guard registration, per-screen dirty/clear behavior, pending control lock, and both localized messages.
- Deferred bulk browser verification must cover navigation cancellation, confirmed discard, restoring original setting values, uncertain cover-letter upload retry, and successful command cleanup in English and Arabic.
- No task is Done until the deferred bulk verification and independent review pass.

## Current implementation checkpoint — 2026-11-12

The three screens use `useUnsavedDashboardNavigation`; their English/Arabic dictionaries contain the warning and confirmation strings. Regression source was added/extended but has not been executed. Include the screens in the coordinated Design/Web lint, typecheck, build, and authenticated bilingual walkthrough. D-01 and W-05 remain open.
