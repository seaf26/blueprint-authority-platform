# Payment quantity-dispute evidence preview

## Intent

Let an authorized Resident Engineer or Owner inspect the exact Contractor, QS, and RE evidence already attached to a quantity dispute, without exposing storage locators or widening file access.

## Requirements

- The RE audience must still be present in the live RE dispute queue; the Owner audience must still be present in the Owner's scoped dispute history.
- The requested source is limited to Contractor, QS, or RE evidence pinned on that exact immutable dispute record.
- A file must resolve through the immutable project and Contract owner tuple and match its stored FileVersion pin and checksum. Replacements, guessed IDs, cross-project or cross-Contract files, and evidence absent from the dispute are inaccessible.
- The API streams bytes with private no-store headers, a bounded preview-compatible response, and audit records for stream start and successful completion.
- The web BFF accepts only the expected binary response shape and exposes a same-origin route. The RE and Owner views use the shared bounded in-page preview with an accessible fallback.
- English and Arabic labels and RTL layout are preserved. No amount, financial-envelope data, broad export, or storage locator is returned.

## Deferred verification

Add API lifecycle and authorization coverage plus web BFF/route regression coverage. Run them in the coordinated bulk verification pass; implementation-source presence alone is not acceptance evidence.
