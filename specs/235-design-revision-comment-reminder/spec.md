# D-03 — comment reminder after revision evidence upload

## Goal

After a Consultant attaches a new drawing revision file, provide a direct reminder and link to the Design comment inbox filtered to that drawing. This addresses BA-D03 AC4 without sending email or asserting that a particular comment has been corrected.

## Source data and authorization

- Upload uses the existing exact project/drawing/revision route and the existing current Design write authorization.
- The reminder link uses the current `projectId` and `drawingId`; it does not accept a FileVersion ID or create a comment-to-revision link.
- The filtered comment inbox uses its existing project-scoped comment response and filters the current page by the exact `drawingId`. Existing continuation cursors remain available, and the drawing filter is preserved across pages.
- Comment detail continues to recheck its existing project/user read policy. No comment text, author identity, or restricted comment is copied into the revision page.

## User experience

- After a successful evidence attach, display localized guidance to review comment threads for the drawing before submitting the revision, with a direct link to the filtered inbox.
- The inbox labels the active drawing filter and shows a distinct no-match-on-this-page state when further pages are available.
- The reminder is advisory: it does not claim that an open comment exists, mark a comment addressed, or mutate a comment.
- No email, in-app notification, API, permission, persistence, or workflow contract is added.

## Regression coverage and acceptance

- Web source regressions cover successful-upload CTA, exact project/drawing filter, filtered empty state, and cursor preservation.
- English and Arabic copy is required.
- Synthetic data can use the existing `design:preview-seed` source and Design comment fixtures; no reusable credentials or new seed records are required.
- Automated checks and authenticated bilingual browser walkthrough remain deferred to the coordinated bulk pass. D-03/W-05 remain open until then.
