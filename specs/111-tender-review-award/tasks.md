# Implementation Tasks

See the detailed task definitions in [`docs/superpowers/plans/2026-10-29-tender-review-award.md`](../../docs/superpowers/plans/2026-10-29-tender-review-award.md). Keep these checkboxes synchronized with that plan and current implementation evidence.

**Prerequisite status:** The dated TEN-01 v1.1 approved amendment is recorded on the Notion page `Tender — module review`; TEN-01 v1 remains unchanged. The implementation plan is approved. Owner decision: financial-envelope opening, BOQ prices, price review, financial scoring, recommendation, award, LOA, and Tender-to-Contracts handoff are deferred. PL-14 removes conflicting public financial contracts and closes public email ingress.

**Scope override (2026-10-30):** Keep future price/recommendation/award representation opaque and non-operational: no monetary fields in Tender schemas, fixtures, or handoff records, and no active Tender routes/commands for opening, price review/comparison, recommendation, award, or LOA. The encrypted-envelope selector may remain only for sealed intake. Contracts-owned amount fields are outside Tender. Older detailed task steps asking for prices or award flows are superseded; continue only independent nonfinancial work and do not mark deferred work complete.

## Current execution status (2026-10-30)

- **Tasks 1–2 and 4–5:** Partial overall. PL-14 resolves the previous scope uncertainty: financial-envelope opening, BOQ prices, price review, and financial scoring are closed, so public price/financial schemas and financial-criteria configuration are removed or rejected. Recommendation, award, LOA, and Tender-to-Contracts handoff are deferred pending secure financial opening/price review.
- **Task 3:** Focused implementation evidence is verified: addendum/revision suite (8 tests, 42 assertions), MySQL concurrency suite (2 tests, 12 assertions), acknowledgement-focused test (1 test, 9 assertions), and cutoff/extension/revision group (4 tests, 22 assertions). These are focused checks, not full API or repository-wide verification. Owner review is still required before Task 3 is Done.
- **Task 6:** Partial, not complete. Full API, repository-wide contracts, and broader phase checks remain incomplete; do not claim a full test pass. PL-14 replaces unsafe sender-claiming ingress with a trusted internal adapter boundary requiring future provider-signature verification, with audit/outbox evidence for unmatched or ambiguous replies. The Tender-to-Contracts award handoff is deferred, not an unverified runtime commitment.
- **Review/decision gates:** The applicable Owner review and scope decisions remain open. No Task 1–6 item is marked Done; the PL-01 accepted-artifact pins remain unchanged pending their Owner gate.

- [ ] **Task 1 — Partial / PL-14 correction:** Public BOQ price and financial-score schema/fixture inputs are removed; repository-wide and broader phase checks remain incomplete.
- [ ] **Task 2 — Partial / PL-14 correction:** Financial evaluation criteria are rejected. Recommendation, award, and related acceptance cases are deferred pending secure financial opening and price review.
- [ ] **Task 3 — Focused implementation verified; Owner review pending:** Addendum/revision suite (8 tests, 42 assertions), MySQL concurrency suite (2 tests, 12 assertions), acknowledgement-focused test (1 test, 9 assertions), and cutoff/extension/revision group (4 tests, 22 assertions) passed. These are focused checks; broader API verification remains incomplete. Do not mark Done before Owner review.
- [ ] **Task 4 — Partial / trusted ingress required:** An authenticated bidder portal response is implemented for an exact committee request, with account/company derived from session, append-only numbered responses, idempotent retries, deadline enforcement, audit/outbox, and no response text in event metadata. The contractor Tender documents workspace now lists only the current company's committee requests and response history and allows an authenticated portal response; recipient addresses and correlation tokens are excluded from this read model. Clarification/dispatch/correlation/route-inventory checks passed (13 tests, 121 assertions); this slice adds 7 focused API tests (48 assertions), 108 web data/foundation tests, OpenAPI contract validation, and a successful web build/typecheck. Public email delivery and inbound-email ingress remain held until a provider-authenticated protocol is selected; unmatched/ambiguous email replies continue to require audit/outbox evidence references.
- [ ] **Task 5 — Deferred:** Recommendation, award, LOA, and Tender-to-Contracts handoff await a secure financial-opening/price-review decision; no runtime handoff is authorized in this slice.
- [ ] **Task 6 — Partial:** Focused API (24 tests, 215 assertions), focused contracts/routes (74 tests, 0 failures), and the portal-reply/clarification/route set (13 tests, 121 assertions) passed. Tender validation, OpenAPI lint (existing warnings), Pint, and `git diff --check` passed. Full API, repository-wide contracts, and broader phase checks are incomplete. No full test pass is claimed.

## Execution slice: complete three review workflows (2026-10-30)

**Brief:** Seaf requested implementation of (1) bidder named-team/CV entry and authorized committee review, (2) technical-only weighted bid assessments, and (3) committee clarification request/history UI. This slice builds on the existing authenticated Tender portal. Use synthetic data only; keep financial envelopes closed, do not add price fields or award routes, and leave all email transport inactive.

**Owned files:** Tender API routes, services, repositories, migrations and feature tests; Tender Next.js pages, same-origin routes, BFF data adapters and web tests; Tender OpenAPI and route inventory; this task ledger.

**Rulings:**

- Technical aggregate display is a weighted normalized percentage: each criterion contributes `weight × (score − minimum) / (maximum − minimum)`. Show per-criterion scores and contributions; do not create a threshold, pass/fail, rank, recommendation, or award decision. This keeps the aggregate reversible if the Owner later selects another scale rule.
- A committee clarification action records the request and response deadline only. The UI must state that no email was sent; no provider/outbound mail transport may be invoked.
- Proposed bid team members and CVs are immutable once the sealed bid is submitted. Changes after award continue through the existing Site request and Consultant approval gate.

**Checks:** Add focused API, web and contract tests before implementation; run relevant focused suites, Tender contract validation, OpenAPI lint, Pint, Biome, typecheck, web build, and `git diff --check`. No prices, email, signature, deployment, or live effect.

**Implementation checkpoint (2026-10-30):**

- Bidder portal now loads draft/submitted named team entries, accepts a CV upload per person, and submits exact team CV references with the sealed technical bid. The sealed bid roster remains immutable.
- Assigned assessors now have a separate technical review page. It lists current eligible bids, technical criteria, named team members, and audited private downloads for technical submissions/CVs. Individual weighted scores are versioned and append-only; no threshold, ranking, recommendation, award, or financial value is produced.
- Committee clarification requests and response history are visible from the selected bid. The UI states that the request is recorded and no email was sent. SMTP/provider dispatch remains inactive.
- Focused API verification passed (45 tests, 433 assertions); web foundation tests passed (136 tests); typecheck and production build passed; Biome lint exited successfully with existing project-wide warnings/infos; Pint passed; OpenAPI lint passed for 9 public documents with one existing health-route 4xx warning; focused Tender route/OpenAPI/contract tests passed (38 tests); `git diff --check` passed.
- `npm run validate` was attempted and reported pre-existing PL-01 accepted-artifact pin/evidence drift across phases (including Tender); accepted artifact pins are intentionally untouched. This is not a pass for the full repository contract validator.
- Full repository-wide API/contracts/phase coverage is unverified. Do not mark plan Tasks 1–6 Done based on these focused results.
