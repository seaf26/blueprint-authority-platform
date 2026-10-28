# Project document register — verification

Status: implemented locally; pending Owner review. No story is marked Done.

## Implemented

- Projects owns immutable document identity and append-only exact-version rows for `boq`, `conditions`, and `specifications`. A database trigger prevents identity edits and version-row rewrites; revisions advance through an expected-version check.
- ControlledEvidence stores the private immutable FileVersion. Public list/upload responses allowlist name, media type, exact version ID, version number and current marker; storage locator, provider object version and checksum stay private.
- Current Owner procurement role plus `tender.publish` project grant is checked for both list and upload, including a fresh check when file ingestion commits. Upload retries are idempotent and bind title/kind/version context.
- Tender publication verifies the selected sources are current exact versions registered under the same project and expected category in its publication transaction. Already-issued Tender pins remain immutable.
- Next.js project-document screen supports registering and replacing versions. Tender creation offers current registered versions in selectors. The browser uses a same-origin CSRF-protected BFF; access tokens remain server-side.

## Evidence

- MySQL API: complete suite 248/248 tests, 1,557 assertions passed; focused Project Document Register + Tender publication suite 20/20, 163 assertions passed.
- Next.js dashboard data: 41/41 cases; full web foundation suite 51/51 passed; TypeScript no-emit passed; production build passed and includes `/dashboard/projects/[projectId]/documents` and `/api/projects/[projectId]/documents`.
- Biome targeted check exits 0; remaining output is four informational Tailwind class-order notes. API Pint formatting was applied and `git diff --check` passed.
- OpenAPI phase integration validator passed. Tender evidence schema tests: 3/3 passed. CI gate tests: 4/4 passed.
- Full contracts suite: 365 tests, 363 passed, 2 existing accepted PL-01 coverage-pin failures. EV-TENDER fixture/BA-T09 and EV-CONTRACTS/BA-M12 accepted references were not changed. OpenAPI lint reaches only pre-existing warnings after this slice; no new lint errors remain.

## Not included / still open

- Tender sections, bidder document reads, sealed bids, addenda, opening, award, LOA, notification delivery and Owner final review remain open.
- File size/type allowlists, retention/deletion policy, storage provider activation and upload expiry remain unconfigured. No example categories or values were seeded.
- T-01 and stories BA-T01, BA-T02 and BA-PEN01 remain In progress and not Owner-reviewed.

Open decisions preserved: allowed file formats and size limits, storage retention/deletion, catalog authority beyond the three T-01 categories, provider setup and publication policy remain unconfigured. No values will be seeded for these.
