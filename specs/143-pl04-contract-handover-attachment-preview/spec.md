# PL-04 exact Contract handover attachment preview

## Task alignment

This adds one missing PL-04 exact-file path for an already implemented Contract-owned record. The handover API already lists exact attachment FileVersion IDs and the dashboard shows names, but bytes cannot currently be opened or previewed. Use the approved authenticated, current-authority, one-file stream contract. Do not add bulk export, signed URLs, or a new permission.

## Current implementation and authorization source

- `ReadContractSiteHandover` first calls `ReadScopedContract`, which requires current `contract.read` in exact Contract scope, active account/company and role/scope policy, with the existing contract party or appointed Execution access boundary.
- `ContractSiteHandoverRepository::currentHandover` resolves only the exact revision referenced by `contracts.required_handover_ref`. `attachments(revisionId)` returns FileVersion metadata from that exact revision.
- `UploadContractSiteHandoverAttachment` writes an immutable attachment row tied to handover revision, handover ID, Contract, Project and business version. The FileVersion is an original `site-handover` Controlled Evidence object scoped to the exact Contract and version.
- The API exposes attachment metadata at `GET /api/v1/contracts/{contractId}/site-handover`, and upload at `POST /api/v1/contracts/{contractId}/site-handovers/{handoverId}/attachments`. The approved exact-content operation, download controller/service, and authenticated Laravel API route are present in the current worktree. The route is inside the authenticated API group and has a matching route-inventory fixture entry; actual runtime registration remains unverified until the bulk checks.
- `site-handover-panel.tsx` lists filename, media type, recorded time and FileVersion ID as text. The reusable `SiteEvidencePreview` already provides bounded PDF/image preview, signature detection, a protected same-origin fetch, download fallback, abort handling, URL cleanup and safe response-header checks.

## Synthetic records and credentials

- API regression data source: `apps/api/tests/Feature/Contracts/ContractSiteHandoverTest.php`, particularly the attachment case around the `site-condition-photo.txt` synthetic upload. It creates a disposable Active Contract, Project, handover revision, scoped grants, customer accounts, and fake Controlled Evidence bytes, then authenticates test identities with `Passport::actingAs`; no email/password credentials are needed.
- Cross-scope regression records use the same test's `UploadScopedEvidenceFileVersion` service and fake local object store to create existing immutable FileVersions in a synthetic foreign Project or under a different uploader company. The test adds deliberately inconsistent attachment membership rows only inside the isolated test transaction, then proves the exact owner tuple rejects them before delivery audit or byte streaming. This creates no persistent local preview data.
- Existing read authorization comes from the same test's synthetic `contract.read` grants and appointments. Add eligible and denied actors using the existing fixture builders only; do not seed persistent records or relax the Active Contract/handover checks.
- Browser credentials: this source regression does not use browser credentials. The current local Site preview Contract is deliberately locked and has no handover attachment, so a full browser walkthrough needs a separately prepared valid synthetic handover through the existing local workflow. Existing ignored local preview environment values remain private; do not record their values here.

## Scope and acceptance criteria

1. Keep `GET /api/v1/contracts/{contractId}/site-handovers/{handoverId}/versions/{businessVersion}/attachments/{fileVersionId}/content` registered under the authenticated API group and dispatch it to the existing exact-file download controller, matching the approved OpenAPI operation.
2. Recheck current exact-Contract `contract.read` authority on every request. Conceal missing, malformed, stale, superseded, cross-Contract, cross-Project, non-current-handover, and non-member FileVersion tuples with the existing non-disclosing not-found response.
3. Confirm membership in the exact `required_handover_ref` revision and verify the immutable Controlled Evidence owner tuple (`site-handover`, exact handover ID/version, Project, uploader company and Contract) before opening private bytes.
4. Denials return no file bytes, download headers, or delivery-start/completion audit rows. Permitted reads record the existing exact-file start/completion audit only after authorization and only record completion for the exact byte count with no reported client abort.
5. Add an authenticated same-origin BFF stream route that uses the current server session, does not expose bearer tokens/storage locators, and forwards only validated private stream headers.
6. In the existing handover attachment list, add PDF/image in-page preview and a deliberate download fallback using `SiteEvidencePreview`; bound preview buffering to its existing 20 MiB limit and preserve signature checks, loading/error/unsupported states, keyboard access, abort behavior and object-URL cleanup.
7. Provide preview labels in English and Arabic using existing locale dictionaries. Preserve the current attachment metadata and all handover/sign-off behavior.
8. Update Contracts OpenAPI and route inventory for the exact-file path and add API/Web regression sources for membership, scope denial, stream completion and exact tuple proxying. Do not execute checks during this implementation phase.

## Out of scope

- No handover creation/revision/signature, Contract activation, attachment mutation, grant vocabulary, or permission change.
- No legal-signature effect, financial opening, payments, email, provider integration, bulk export, public URL, or production operation.
- No database migration or seed execution.

## Dependencies and expected files

- Approved PL-04 delivery decision in `specs/019-controlled-evidence-contracts/pl04-delivery-decision.md`.
- Existing exact-file services: `PreparePrivateEvidenceDelivery`, `PrivateEvidenceStreamCompletion`, `FileVersionRepository` and the current Contract read policy.
- API: existing download service/controller and `ContractSiteHandoverRepository` exact attachment lookup; register the missing operation in `apps/api/routes/api.php`, update the route inventory fixture if generated coverage requires it, and preserve/add focused route regression source in `apps/api/tests/Feature/Contracts/ContractSiteHandoverTest.php` only if needed.
- Web: `apps/web/src/server/auth/bff.ts`, strict stream route under `apps/web/src/app/api/contracts/[contractId]/site-handovers/[handoverId]/versions/[businessVersion]/attachments/[fileVersionId]/content/route.ts`, `site-handover-panel.tsx`, existing locale dictionaries, and a focused source regression.
- Local task record: this spec and `tasks.md`. No Notion status or accepted evidence pin changes in this batch.

## Deferred bulk verification checklist

- [ ] Serial MySQL API checks: current exact attachment allowed; missing/stale version, other handover, another Contract, foreign project/company, unlisted FileVersion and revoked `contract.read` denied with no audit or bytes.
- [ ] Verify complete, partial, and aborted stream audit outcomes and private response headers.
- [ ] Validate route inventory, Contracts OpenAPI and aggregate contract integration.
- [ ] Run focused BFF/source regression, web lint/typecheck/build and changed PHP static checks.
- [ ] Walk the handover preview in English and Arabic with a valid synthetic current handover; retain the locked preview gate and do not seed/mutate data during coding.

## Current worktree recheck — 2026-11-07

- Targeted current-source inspection confirms that the download service/controller, same-origin Web stream route, UI preview, OpenAPI operation, authenticated route in `apps/api/routes/api.php`, and route-inventory entry are all present in the dirty worktree.
- An earlier exploratory report said the Laravel route was absent; direct source inspection disproved that report. No route code change is needed. All API lifecycle, stream, contract, Web, build, and bilingual browser verification remains deferred to the bulk pass.
