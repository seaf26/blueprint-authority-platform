# QS claim source evidence preview

## Intent

Allow the currently authorized Quantity Surveyor to inspect Contractor source evidence while assessing a submitted quantity claim.

## Requirements

- The current pending QS queue projects only the FileVersion IDs pinned on each immutable claim line; it adds no Contractor identity or storage locator.
- A preview request must still resolve to the currently pending claim and line, with current QS authority, appointment, Contract availability, and completed handover.
- The requested ID must appear in that claim line's immutable evidence refs and resolve to the exact Project, Contract, owner tuple, original FileVersion, and checksum.
- Guessing IDs, cross-company or cross-contract files, replaced versions, and files from a claim no longer in the QS queue return the same inaccessible response.
- Bytes use private no-store headers and exact Content-Length; access is audited at stream start and successful completion.
- The QS screen uses the existing bounded in-page evidence preview, with English/Arabic labels and RTL layout.
- No claim quantity, certification, payment, or financial-envelope behavior changes.

## Deferred verification

API success/denial lifecycle, BFF byte-shape checks, route/OpenAPI parity, and bilingual browser coverage are added to the coordinated bulk pass; they are not acceptance evidence until executed.
