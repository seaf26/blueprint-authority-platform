# Tender contractor flow completion

**Status:** In progress. Contractor opportunity discovery/registration, synthetic qualification upload, and EN/AR contractor-facing Tender screens are implemented and verified. Qualification decision, issued-doc gate, sealed-bid receipt, and committee recommendation approval remain gated or incomplete.
**Existing authority:** `specs/111-tender-review-award/spec.md`, `specs/081-tender-bid-dashboard-envelope-contract/brief.md`, current Tender and IdentityAccess contracts.

## Goal

Make the Contractor Tender journey usable from discovering a published tender through registration, qualification, bid preparation, and receipt, while completing the tender-configured committee workflow and English/Arabic UI.

## Boundaries

- Use synthetic data and the local API only. No live email, signature, deployment, or production effect.
- Financial evidence remains an opaque sealed envelope. No BOQ prices, decryption, opening, comparison, or financial score fields or routes.
- Committee recommendation work is technical and advisory only; it cannot rank bids, select an award, create an LOA, or hand a contract to Contracts.
- Keep requirements, deadlines, technical criteria, weights, evidence types, and alternate handling configurable per Tender. Preserve the existing exact-version, authorization, audit, and module ownership boundaries.
- Reuse the existing authenticated dashboard, BFF, shared UI components, locale cookie, and dictionaries. Do not add a second auth, theme, or locale system.

## Work order

1. Make the local preview qualification usable with synthetic files attached through normal Controlled Evidence uploads; verify the existing pass/review and issued-document gate.
2. Complete the sealed-bid draft path with separate technical and opaque financial uploads, named team/CVs, status, preview, and receipt; do not open or inspect prices.
3. Add published tender opportunity discovery and a register-interest UI backed by scoped Tender APIs; never reveal unregistered bid data.
4. Ensure per-tender configuration drives qualification evidence, deadlines, technical criteria/weights, and optional alternative review without global defaults.
5. Complete Owner/Consultant committee membership, individual technical assessment, clarification, and separate technical recommendation approval with self-approval denied.
6. Localize the entire Tender dashboard journey in English and Arabic, including RTL, locale-aware dates, accessible status/errors, and in-page document previews.

## Verification

Use test-first changes with focused API, contract, and web coverage; run only the affected checks plus typecheck/lint/build as relevant. Review the full diff before completion. Existing repository-wide accepted-artifact drift must be reported, not edited as part of this work.

## Current implementation checkpoint

- Published opportunities and scoped Register Interest are available at `/dashboard/tenders/browse` and from the Tender sidebar. Listing and mutation stay on the authenticated BFF/API path; the response excludes bid and price data.
- Local preview has six synthetic qualification evidence records uploaded and submitted through Controlled Evidence. The attempt correctly remains awaiting review because the exact project/work-field qualification criteria version is absent.
- Contractor registration, prequalification submission, issued-document, and sealed-bid screens use the shared English/Arabic locale dictionary. Arabic renders through the existing RTL dashboard shell.
- Existing per-Tender setup, technical assessment, committee clarification, sealed envelope, and CV preview paths remain in place. This implementation has not added technical recommendation/approval or committee membership management.
- Local checks: API `TenderRegistrationTest` 6/6 (35 assertions); Web foundation 140/140; TypeScript, Biome, and production build pass.

## Remaining work / local prerequisite

- Configure and activate an approved qualification criteria version for this exact Project + Work Field using an authorized Platform Tender Operations account. No such account is present in the local database, so no Pass or issued documents can be created safely from the available local authority.
- After a valid Pass and document issuance, complete the Contractor sealed-bid receipt trial with separate technical and sealed financial uploads. Keep the financial envelope opaque and unopened.
- Implement or confirm the missing committee technical recommendation and separate approval flow, including the no-self-approval rule, then verify it with scoped synthetic committee members and eligible bids.
- Broaden translation verification to the remaining Owner/Consultant Tender setup, opening, and review routes. Preserve the existing technical-only/no-award boundary.
