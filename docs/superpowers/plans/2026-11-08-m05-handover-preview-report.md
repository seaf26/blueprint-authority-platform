# M-05 handover attachment preview checkpoint report

## Acceptance map

| Accepted/read-side requirement | Current boundary | Checkpoint result |
| --- | --- | --- |
| Current exact-Contract `contract.read` governs attachment reads | `ReadScopedContract` remains the first check in `DownloadContractSiteHandoverAttachment` | Unchanged. |
| Only the currently referenced handover version and an exact listed FileVersion can be read | `currentHandover`, `currentAttachment`, and exact owner-scope lookup all remain required before private bytes open | Unchanged. |
| Exact FileVersion provenance is immutable | `currentAttachment` now obtains `uploader_company_id` from the immutable `controlled_file_versions` row, not the uploader account's mutable current company mapping | Fixed. |
| Denied/stale/cross-scope tuples disclose no bytes or delivery audit | Existing non-disclosing outcomes, private stream opening order, and audit start-after-authorization sequence remain unchanged | Unchanged. |
| Preview stays session-bound, same-origin, redacted, and bilingual | Existing BFF stream route, bounded `SiteEvidencePreview`, and EN/AR labels remain unchanged | No interface or UI change was needed. |

## Exact gap and minimal repair

`EloquentContractSiteHandoverRepository::currentAttachment` joined the mutable `customer_accounts` row to obtain the uploader company used by the exact Controlled Evidence owner-scope lookup. If a historical uploader's account later moved company, an otherwise valid immutable FileVersion could no longer be read, despite its unchanged attachment membership and FileVersion provenance.

The lookup now joins the existing `controlled_file_versions` row already identified by the attachment and uses its immutable `uploader_company_id`. The subsequent exact owner-scope repository lookup still verifies Project, Contract, handover ID, business version, lifecycle, replacement state, and FileVersion ID.

The new feature-test source uploads a valid current attachment, remaps the historical uploader account in the isolated test database, and confirms that a separately authorized Owner PM can still stream the exact immutable bytes. Before this repair, that request would resolve the remapped company and deny the valid version.

## Paths changed

- `apps/api/app/Modules/Contracts/Repositories/Eloquent/EloquentContractSiteHandoverRepository.php`
- `apps/api/tests/Feature/Contracts/ContractSiteHandoverTest.php`
- `docs/superpowers/plans/2026-11-08-m05-handover-preview-report.md`

No OpenAPI, API route, BFF, locale, or UI contract change was required.

## Tests and checks

- Added one focused Contract API feature-test source for immutable uploader-company provenance after customer-account remapping.
- Tests, database runs, builds, browser checks, and contract validation were not run, per the batch instruction.
- Only changed-PHP syntax and scoped diff/whitespace hygiene are to be run for this checkpoint.

## Gated effects and boundaries

- No handover creation, revision, sign-off, attachment upload, accepted-LOA activation, Contract/Site activation, or state mutation is introduced by this read-side repair.
- No signature validation, payment, external delivery, provider configuration, public URL, or broader FileVersion access is added.
- The M-05 three-party sign-off and per-contract Site unlock gates remain authoritative and unchanged.

M-05 remains in progress and is not claimed complete. Bulk MySQL/API/Web/bilingual-preview verification and Owner review remain required.
