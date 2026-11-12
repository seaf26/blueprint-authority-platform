# Site dispute unsaved-action protection

## Goal

Prevent accidental loss of an in-progress Grade C/D review, escalation, final decision, or dependent-inspection release action.

## Scope

- A form is dirty when it contains a nonblank reason, selected evidence, or a non-default uphold/overturn choice.
- Dirty forms show an inline English/Arabic status and register with the shared dashboard navigation guard for browser exit, same-origin navigation, and Back/Forward traversal, including sidebar navigation.
- A page with several dispute actions or other dirty workspaces shows one confirmation. User-confirmed navigation proceeds once without duplicate browser-exit prompts; cancellation preserves the route and form data.
- A confirmed command clears the form's dirty marker before the existing page refresh. Rejected or uncertain submissions keep the draft and stable retry identity.
- No action payload, server authority, command ID, source version, or dispute lifecycle behavior changes.

## Acceptance

1. Each dispute action tracks unsaved reason/evidence/outcome state.
2. Browser exit and same-origin dashboard navigation warn while any form is dirty; canceling keeps the current page and form data.
3. Confirming navigation proceeds without asking twice.
4. Successful command confirmation clears the dirty marker before refresh; failed or uncertain commands preserve the draft and existing retry behavior.
5. Inline and confirmation copy is localized in English and Arabic.

## Verification state

Implementation and Web source-regression coverage are in the current feature worktree. No tests or checks were run; include this slice in the coordinated Web lint/typecheck/build and authenticated Site browser walkthrough. W-05 remains open.

## Shared navigation guard integration — 2026-11-12

Site dispute forms now use the shared navigation guard rather than querying form DOM and installing their own unload/click listeners. Each action form tracks its reason, evidence, and outcome independently; reverting all fields to their defaults clears that form's dirty key. Confirmed action results clear the key before the existing page reload. No Site command or API semantics changed. The source regression was updated but not run; include the form-revert, multiple-dirty-form, history, cancellation, and bilingual cases in the bulk Web walkthrough.
