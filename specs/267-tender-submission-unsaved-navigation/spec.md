# Contractor Tender submission unsaved-work protection

## Goal

Protect the Contractor's sealed-bid draft/revision and prequalification selection from accidental navigation while preserving the published Tender versions, deadlines, encrypted financial-envelope behavior, exact evidence versions, and existing command identities.

## Sealed bid requirements

- File selection, named-team edits/CV selection, and revision-file selection register as dirty.
- Dirty state clears only after the corresponding sealed bid or revision returns a recognized server receipt. Ambiguous uploads/submissions retain their form state and retry command identity.
- Disable mutable inputs while submission is pending so a confirmed receipt cannot clear newer edits.
- Lock named-team fields while a CV upload is in flight so the saved CV cannot become associated with changed local metadata.
- No financial content is rendered, decrypted, or made available to evaluators.

## Prequalification requirements

- Evidence-category selection, file/expiry upload form, and exact-version selection register as dirty.
- A stored upload alone does not clear the marker because evidence selection has not yet been submitted for qualification review.
- Clear only after the API accepts the qualification submission; retain selections and retry identity on failure.
- Keep category-specific expiry rules and deadline checks unchanged.

## Acceptance

- Source regression asserts the shared guard, dirty and receipt-based clear paths, localized EN/AR messages, and sealed-envelope behavior.
- Deferred browser walkthrough covers cancellation/confirmation, failed and uncertain commands, successful receipt cleanup, and Arabic RTL layout for Contractor previews.
- T-02/T-04/W-05 remain open until full module verification and independent review pass.

## Implementation checkpoint — 2026-11-12

The sealed-bid and prequalification workspaces use shared navigation protection. Regression sources were extended but not executed. Include in bulk Tender API/Web checks and authenticated bilingual role walkthrough.
