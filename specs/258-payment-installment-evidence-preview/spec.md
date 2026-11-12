# F-03 / W-05 — Exact IPC payment evidence preview

## Goal

Allow authorized Owner and awarded Contractor users to preview the exact immutable payable and transfer evidence attached to an IPC payment position without downloading files or exposing storage locators.

## Contract

- The API accepts only `approved-payable` and `payment-transfer` evidence kinds and one exact FileVersion ID under the Contract and IPC business version.
- The FileVersion must resolve through the exact project, Contract, `ipc-version` owner record, IPC business version, and matching evidence kind. The object store verifies the stored checksum before opening bytes.
- Approved-payable evidence is Owner-only, must match the exact FileVersion recorded on the approved payable, and requires a current Owner approval or Owner Finance verification permission. Payment-transfer evidence is available to current Owner Finance for exact IPC uploads, and to Owner/awarded Contractor Contract readers only after it is pinned to a verified installment.
- A guessed, stale, cross-Contract, cross-company, wrong-kind, or unpinned Contractor file returns the same unavailable response and creates no completion audit.
- File delivery is private, no-store, `nosniff`, exact-length, and audited at start. A completion audit is written only after the whole byte stream is sent.
- The payment position exposes the payable FileVersion ID only to Owner-company readers. Contractor projections never receive it.
- English and Arabic payment screens provide bounded in-page PDF/JPEG/PNG previews for Owner payable evidence, Finance transfer uploads, and exact recorded installment evidence. The preview UI uses same-origin authenticated routes and never previews financial tender envelopes.

## Out of scope

This does not verify bank facts, initiate or settle transfers, define duplicate-reference policy, or change IPC amount, currency, balance, status, or due-date rules.

## Acceptance

1. Owner payable and Finance transfer evidence can be previewed after exact upload; recorded transfer evidence is previewable by current Owner/awarded Contractor readers.
2. Other companies, unauthorized roles, stale contract versions, wrong evidence kind, and unpinned payable/Contractor requests are concealed without storage access or audit mutation.
3. API and same-origin BFF preserve exact content length, private cache headers, safe media handling, and bounded UI preview size.
4. Payment position schema, phase/aggregate OpenAPI, and route inventory describe the new route and Owner-only payable reference consistently.
5. English and Arabic Owner, Finance, and Contractor screens expose labeled preview controls with accessible loading, unsupported, failure, close, and open/download behavior.

## Verification state

Regression sources were added for exact audience access, denied outsider access, byte length/audit completion, parser shape, route forwarding, and all three preview surfaces. No tests, route validation, OpenAPI validation, lint, typecheck, build, or browser walkthrough has run. F-03/W-05 remain open pending the coordinated bulk pass, independent review, and authenticated role walkthrough.
