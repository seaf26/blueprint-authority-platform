# Task ledger — PL-04 handover attachment preview

- Task ID: PL-04 implementation slice (spec 143)
- Owned files: Contract handover attachment API/service/repository/controller/routes; exact route inventory and Contracts OpenAPI; authenticated same-origin BFF; handover attachment preview UI and locale copy; API/Web regression sources; this spec/ledger.
- Required contracts: approved exact-file decision in `specs/019-controlled-evidence-contracts/pl04-delivery-decision.md`; current `contract.read` policy; exact current handover revision membership; Controlled Evidence original ownership; existing private stream completion behavior; existing `SiteEvidencePreview` limits and security checks.
- Synthetic data source: `apps/api/tests/Feature/Contracts/ContractSiteHandoverTest.php` existing isolated fixtures and fake bytes. No persistent seed or credential values.
- Current revision: `5470a1d` before implementation; branch `codex/site-grade-d-arabic`; preserve all existing dirty changes.
- Next dependency: implement exact-file read end-to-end; then include in the planned bulk verification batch and bilingual authenticated preview walkthrough.

## Implementation checklist

- [x] Add exact current-handover attachment membership and original FileVersion owner verification.
- [x] Add API download service/controller with private headers and start/completion audit semantics.
- [x] Register the API route in `apps/api/routes/api.php` using the exact OpenAPI path and keep the route-inventory fixture aligned.
- [x] Add strict same-origin BFF stream route without exposing credentials or storage locators.
- [x] Add in-page PDF/image preview and deliberate download fallback to the existing handover attachment list.
- [x] Add English and Arabic preview labels, preserving RTL and user-entered metadata direction.
- [x] Update Contracts OpenAPI aggregate and phase plus sorted API route inventory.
- [x] Add API and Web regression sources for exact tuple, denial, byte completion, and BFF forwarding.
- [x] Record implementation evidence and remaining acceptance gaps below. Do not update Notion or accepted pins in this batch.

## Bulk verification (deferred until code batch is complete)

- [ ] Serial MySQL API lifecycle tests: permitted current attachment and stale/wrong tuple, foreign scope, unlisted FileVersion, and revoked permission denials.
- [ ] Complete, partial and aborted stream audit outcomes; assert no bytes or delivery audit on denials.
- [ ] Contract route inventory, OpenAPI and aggregate contract validation.
- [ ] Focused BFF/Web regression, PHP static analysis, Web lint/typecheck/build.
- [ ] Authenticated English/Arabic browser preview with a valid synthetic current handover; no preview seeded during coding.

## Evidence and unresolved items

- Start state: spec 143 written before code; task ledger captured branch `codex/site-grade-d-arabic` at `5470a1d`.
- Implemented exact GET route `contracts/{contractId}/site-handovers/{handoverId}/versions/{businessVersion}/attachments/{fileVersionId}/content`; it rechecks current `contract.read`, the Contract's current handover reference, exact attachment membership, and exact original Controlled Evidence owner scope.
- Delivery start/completion are appended to `contract_site_handover_audits`; completion is recorded only for the expected byte count and no reported abort. Failed membership/authority checks do not write delivery audits.
- Added same-origin BFF streaming without returning access tokens or storage metadata, and reused the bounded 20 MiB signature-checked `SiteEvidencePreview` with English/Arabic labels and locale-aware recorded dates.
- Added API regression coverage for exact bytes/headers, stale and mismatched handover tuples, an unlisted FileVersion, another Contract, revoked `contract.read`, an existing foreign-Project FileVersion, an existing FileVersion from a different uploader company, and no audit writes on denials. Added a unit regression source for partial/aborted streams and Web adapter cases for exact tuple/session and unsafe response headers. Registered the Web regression in `test:foundation`.
- Independent source reviews found no access-control bypass. A reviewer identified missing foreign Project/company fixture cases; those synthetic cases are now represented in `ContractSiteHandoverTest.php`. This latest test-source extension has not had its own fresh review.
- No tests, lint, typecheck, builds, contract validators, route inventory checks, seeders, or browser actions have been run. Remaining for bulk verification: execute MySQL/API/Web/contract bulk checks and complete bilingual browser preview with a valid synthetic current handover. PL-04 remains In Progress until full criteria, hosted evidence and Owner review are satisfied.
- Remaining evidence: serial MySQL/API and Web/contract bulk verification; authenticated bilingual browser preview using a valid synthetic current handover. PL-04 remains In Progress until the broader task criteria, hosted evidence and Owner review are satisfied.
- Current dirty-worktree recheck (2026-11-07): direct source inspection confirms the API route and matching inventory entry are present, alongside the service/controller, Web BFF stream, preview, OpenAPI operation, and regression source. An earlier exploratory report incorrectly said the route was absent. No further route code was needed; runtime and end-to-end acceptance remain deferred to bulk verification.
