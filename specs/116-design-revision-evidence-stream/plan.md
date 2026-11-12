# Implementation plan — exact Design revision evidence stream

1. Add an exact revision lookup to the Design-owned repository, scoped by project and drawing; never resolve a revision or file by global ID alone.
2. Add a read service that requires an authenticated customer account, verifies current discipline access through `DesignWorkspaceAccess`, and resolves only the exact original Controlled Evidence row owned by that Design revision and business version.
3. Open bytes only through `PrivateEvidenceObjectStore` with the resolved opaque object version and expected checksum. Stream within the authenticated request and close the stream after response completion/abort.
4. Add a Design-owned read audit boundary for started and fully completed delivery; do not emit workflow or outbox events for reads.
5. Add one authenticated API route and controller with non-disclosing failure responses and private no-store/octet-stream headers.
6. Register the exact revision stream in the standalone Design OpenAPI document, aggregate OpenAPI document, and API route inventory.
7. Write synthetic MySQL feature regressions for current Owner/Consultant access, historical revision selection, exact scope and access denials, checksum failures, and audit completion. Do not run them during implementation.

## Data and local acceptance access

Feature tests create and roll back all synthetic companies, accounts, project, appointments, grants, revisions, Controlled Evidence metadata, and local private bytes. Authenticate test requests with Passport `actingAs`; there are no plaintext credentials or persistent local preview accounts for this API-only slice.

## Deferred bulk verification

Run the new API test and relevant Design/ControlledEvidence suites serially against MySQL, then the Design/OpenAPI route validators, Pint, PHPStan, full API suite, and `git diff --check`. Do not change accepted pins or run these checks during coding.
