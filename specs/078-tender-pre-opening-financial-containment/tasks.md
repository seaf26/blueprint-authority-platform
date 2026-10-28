# Tasks

## PL09-TENDER-FINANCIAL-DOWNLOAD-CONFINEMENT-01 — active

- [x] Add a characterization integration regression: a Tender evaluator with current qualification-evidence authority cannot fetch a sealed-bid financial FileVersion through the qualification evidence download route.
- [x] Keep the official opening path blocked while encryption protection remains unvalidated.
- [x] Run focused MySQL checks, Pint, PHPStan, and record the exact result.
- [x] Audit the current Tender direct-read surface: bidder-only bid reference, evaluator denial through both FileVersion download routes, non-disclosing committee workspace, no direct financial-envelope route, and no opening command.
- [ ] Keep PL-09 and T-04 open pending key lifecycle/opening-control validation and owner acceptance.

## PL09-TENDER-FINANCIAL-ENVELOPE-INTAKE-02 — active

- [x] Record the exact starting revision, Tender-only file ownership, approved AES-256-GCM/key decision, governing Tender contracts, checks, and fresh-verification dependency before implementation.
- [x] Replace the financial branch of the existing sealed-bid upload path with Tender-owned AES-256-GCM envelope persistence; never write financial plaintext to Controlled Evidence.
- [x] Bind ciphertext authentication to the server-derived Tender, project, and bidder-company IDs so ciphertext copied across scopes cannot authenticate.
- [x] Reject missing or invalid dedicated Tender-key configuration without generating, logging, or returning a key.
- [x] Preserve safe pre-opening reads and the existing qualification-evaluator FileVersion denial; do not introduce decryption, download, or opening behavior.
- [x] Prove ciphertext integrity/wrong-key rejection, idempotency and duplicate conflict, exact Tender/company scope isolation, and same-transaction Tender audit/outbox behavior using synthetic MySQL tests.
- [x] Record a recoverable complete API-suite result, then retain PL-09 and T-04 as open pending fresh verification and Seaf review.

## PL09-TENDER-BID-CLOSE-RECEIPT-03 — active

- [x] Record the exact start revision, Tender-only ownership, pinned contract rules, acceptance checks, and fresh-verification dependency before code.
- [x] Add an immutable Tender receipt binding for the exact financial-envelope selector alongside the existing technical evidence binding.
- [x] Prove server-time-only strict deadline behavior, no late partial state, atomic receipt/audit/outbox commit, and exact replay/conflicting retry behavior with synthetic MySQL tests.
- [x] Record exact focused verification; keep T-04 open pending fresh verification and Seaf review.

## PL09-TENDER-KEY-SETUP-DOCS-04 — local checkpoint

- [x] Record the approved dedicated Tender-key setting in `.env.example` without adding key material.
- [x] Document the required base64-encoded 32-byte key, separation from `APP_KEY`, and fail-closed behavior.
- [x] Re-run focused Tender MySQL tests and Tender contract validation.
- [ ] Keep official opening disabled until key lifecycle and opening controls are reviewed; no story is complete from this setup documentation.
