# Contract site handover runtime

Implement the accepted three-party, exact-version site handover and contract-local site activation. Keep Contracts service/repository/controller separation, current scoped grants, MySQL as authority, append-only audit/outbox, and no programme-baseline dependency for site unlock.

## Confirmed behavior

- Only an active contract can start a handover.
- One exact handover version is signed by the designated Owner Project Manager, Contractor Site Manager and appointed Resident Engineer.
- Site is available only for that contract after all three role signatures exist on the current handover version.
- Pending programme baseline does not block site activation.
- Each action is idempotent and tied to exact contract/handover versions.
- Read access is checked per contract; a project-level contract list filters every contract through its own access grant.

## Current implementation boundary

The local runtime records immutable handover versions, captures all three signoffs per current version, emits audit/outbox records, exposes a scoped project contract summary and handover read projection, and unlocks Site only after all signatures for the current version. The appointed Resident Engineer can append private exact-version attachments before the first party signs. Corrections create a new version, retain earlier signatures/history, relock Site, and require the three designated parties to sign the new version. The project dashboard displays each visible contract's state, programme status and site lock state and provides the assigned Resident Engineer a revision form.

This does not complete BA-M11/BA-M12. Contract signing/activation from an accepted LOA, detailed handover creation UI, and Site IR/inspection workflows remain absent; the legal signature method is not validated. Do not mark the task done until these dependencies and acceptance evidence are resolved.
