# Task ledger — Tender technical submission preview

- [x] Record the current direct-download behavior, exact authenticated source, synthetic records, acceptance identity, boundaries, and deferred verification before implementation.
- [x] Add the exact technical-submission path to the shared bounded in-page preview with a download fallback.
- [x] Add bilingual technical-preview copy without exposing sealed financial files.
- [x] Extend Web source regression coverage without executing it during this coding phase.
- [x] Complete independent source review of the UI and shared-parser correction; no remaining source findings. Keep runtime/browser checks for the later bulk phase.

Parent Tender/W-04 acceptance and tracker status remain open.

## Coding checkpoint — 2026-11-07

- Replaced the technical-submission direct link with the shared bounded preview and preserved the existing authenticated, audited exact-bid route as the separate download fallback.
- Keyed the preview to the selected bid so switching bids unmounts the prior file preview and triggers request/object-URL cleanup.
- Added English/Arabic preview messages and source-regression assertions. No financial-envelope path or amount is introduced.
- Independent source review found an unbounded `arrayBuffer()` fallback in the shared parser. It now rejects a bodyless response without reading it, and the parser regression source covers that path; neither code nor regression has been executed.
- No tests or other checks were run; independent review found no remaining source issues after the shared-parser correction. All bulk verification remains pending.
