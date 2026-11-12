# QS review unsaved-change protection

## Purpose

Protect the Quantity Surveyor's per-line measured quantities, certified quantities, reduction reasons, and uploaded evidence from accidental loss before the exact claim certification is confirmed. Let the assessor inspect a selected decision-evidence file before attaching its FileVersion to the certification.

## Behavior

- Editing any of the per-line fields or starting a QS evidence upload marks that claim review as unsaved.
- The selected QS evidence file can be previewed in the page before certification. A local preview accepts only recognized PDF/JPEG/PNG/WebP file signatures within the existing preview byte limit; preview object URLs are revoked when the preview closes or the component unmounts. This preview does not grant or create a server download route.
- Browser exit prompts with localized English or Arabic copy. The shared page guard also confirms same-origin dashboard links and Back/Forward history traversal; same-page anchors, external links, new-tab links, and downloads are not intercepted.
- Confirmed navigation clears all registered page-level dirty markers before continuing, preventing duplicate prompts when several review forms are mounted. Cancelled navigation is stopped before the dashboard router handles the click and restores the current history entry.
- A successful or replayed certification clears the claim's dirty marker. Conflict, validation failure, transport error, and ambiguous results preserve the current form and the existing idempotency behavior.
- QS evidence uploads reuse the same idempotency key for a retry of the same claim-line and file metadata while the result is ambiguous. The key is cleared only after a confirmed upload or a definite rejection.
- This is presentation-only. It adds no API, database, authorization, financial, or payment behavior.

## Regression and verification

Deferred source assertions cover dirty tracking for measurements/quantities/reasons/evidence, the shared unload/link/history guard, success-only clearing, stable evidence-upload retry keys, bounded/signature-checked local file preview, object URL cleanup, and EN/AR warning copy. The Contractor quantity-draft form uses the same shared guard with one dirty key per work item; successful save, discard, or claim submission clears only that work item's key. Fields are disabled while mutations run so success cannot clear edits made during an in-flight request. Do not run tests, lint, typecheck, build, or browser checks until the coordinated bulk verification. W-05 and F-02 remain open until that pass and independent review.

## Shared payment claim work protection — 2026-11-12

- Replaced independent Contractor and QS navigation listeners with the shared page-level guard, so simultaneous dirty workspaces issue one confirmation rather than competing dialogs.
- Contractor unsaved quantities are tracked per Contract work item and cleared only after successful/replayed draft save, explicit discard, or successful/replayed claim submission. QS review state remains tracked per claim and clears only after successful/replayed certification. Unconfirmed, failed, and conflicted mutations preserve the marker.
- The in-page status copy is localized in English and Arabic. Quantity/work-item controls lock while Contractor mutations run; QS decision fields lock while certification is running.
- No API, authorization, quantity, evidence, or payment behavior changed. Existing deferred source regressions were updated; no executable checks were run. Include multi-form confirmation, per-work-item/per-claim clearing, cancellation/history restoration, mutation failure preservation, and bilingual rendering in the final Payments/Web bulk pass. F-01/F-02/W-05 remain open.
