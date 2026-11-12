# M-05 attachment provenance fix verification

## Independent review

- `currentAttachment` joins `contract_site_handover_attachments.file_version_id` to `controlled_file_versions.file_version_id` and reads `file_version.uploader_company_id`. It no longer derives historical provenance from the mutable current `customer_accounts.company_id`.
- The download service still checks the requester's current exact-Contract read authority first, resolves the handover referenced by the Contract, checks membership in that current revision, then verifies the exact immutable FileVersion owner/scope before opening the private object or recording delivery-start audit.
- The regression creates the synthetic handover and uploads its attachment as the Resident Engineer before changing that account's company. It then authenticates the separately authorized Owner PM and requests the exact current handover version and uploaded FileVersion. It asserts the exact bytes and confirms the stored FileVersion uploader company remains the consultant company while the account mapping has changed.
- This regression does not bypass Owner PM read authorization: its actor is unchanged, and the request still uses the normal authenticated route. No contract/handover state, signatures, activation, payments, or broader FileVersion lookup was changed.

## Paths reviewed

- `apps/api/app/Modules/Contracts/Repositories/Eloquent/EloquentContractSiteHandoverRepository.php`
- `apps/api/tests/Feature/Contracts/ContractSiteHandoverTest.php`
- `docs/superpowers/plans/2026-11-08-m05-handover-preview-report.md`

No defect was found in the scoped change or report; no implementation correction was needed.

## Checks

- PHP syntax checks passed for the changed repository and feature-test files.
- Scoped `git diff --check` and trailing-whitespace scan passed for the reviewed paths and this verification report.
- Tests, database work, build, browser, contract validation, and Notion updates were not performed.

M-05 remains in progress and is not claimed complete. Bulk verification and Owner review remain outstanding.
