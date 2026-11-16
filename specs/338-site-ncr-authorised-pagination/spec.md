# Site manual NCR authorised pagination

## Status and intent

**Status:** implementation checkpoint, bulk verification deferred. This focused slice removes the Site manual NCR list's raw 100-row cap so authorized actors can reach every currently authorized record without learning about rows outside their current scope.

## Contract

- `GET /api/v1/contracts/{contractId}/site/ncrs` accepts an optional opaque `cursor` and returns `data.items` plus `data.nextCursor`.
- Each cursor is Laravel-authenticated ciphertext, bound to the current customer account and Contract, and contains only the ordered `issuedAt`/NCR-ID keyset continuation. It is not a portable selector and is rejected when malformed, altered, or replayed by a different account or Contract.
- The API orders manual NCR candidates by `issued_at DESC, id ASC`. It checks current per-record `site.ncr.read` authority before adding a candidate to a 50-item response page, continuing past denied rows until it has a full authorized page, a lookahead authorized row, or exhaustion.
- The authenticated BFF and same-origin route pass the opaque cursor unchanged and fail closed when the exact `{ data: { items, nextCursor } }` envelope is malformed.
- The interactive NCR queue exposes localized Load more behavior, rejects a repeated continuation cursor, and deduplicates records across and within pages. The Site command center and period report read every continuation page before deriving their counts and report content, stopping if a cursor repeats.

## Boundaries

No manual-NCR lifecycle, evidence pin, deadline, penalty, payment, role, company, appointment, or persistence policy changes. The current authorization check remains authoritative on every candidate read; pagination never grants access and does not expose denied record fields or cursor contents.

## Deferred acceptance

- Run the Site feature regression covering 100 newer denied Electrical rows followed by 51 authorized Structural rows with tied `issued_at` values (ordered by ascending ID), continuation completion, and malformed, tampered, and cross-account cursor denial.
- Run the focused BFF, Site queue, command-center, and period-report regression sources; then run API/MySQL, OpenAPI/route contract, lint, typecheck, build, and authenticated EN/AR browser checks in the coordinated bulk pass.
