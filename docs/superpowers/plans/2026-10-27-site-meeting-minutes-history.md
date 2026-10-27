# Site Meeting Minutes History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a currently authorized user discover only Site meeting-minute summaries for one exact active Contract and reopen an authorized saved meeting from the dashboard.

**Architecture:** Add a Site-owned repository collection query and a transaction-free read service that authorizes the exact Contract before fetching any rows. Publish the narrow summary collection in the Site contract, then have the server-side BFF allowlist and dashboard consume only that collection and each returned opaque record reference.

**Tech Stack:** Laravel/PHP/MySQL, OpenAPI/JSON Schema, Next.js/TypeScript, Node test runner.

**Spec:** `specs/076-site-meeting-minutes/spec.md`

## Global Constraints

- Preserve the existing dirty worktree and do not change migrations or the shared MySQL schema.
- API derives actor and rechecks current Contract, handover, grant, and appointment scope; inaccessible Contracts and records are concealed.
- Site owns its tables; return only meeting summaries and opaque Site record references, never object/storage/evidence metadata.
- No participant/options/directory endpoint, visibility role, action-completion change, notification, signature, payment, or acceptance behavior.
- Use explicit isolated MySQL settings and `--no-configuration`; verify `SELECT DATABASE()` before each PHPUnit invocation.

## Review Focus

- A revoked grant after issuing minutes makes the collection uniformly inaccessible.
- A current grant scoped to a different Contract cannot enumerate any meeting from this Contract.
- A changed Contract business version or missing current handover makes the collection inaccessible.
- Returned collection items contain no attendee/action owner, evidence, issued-file, signature, storage, or account directory data.
- Dashboard navigation uses the returned opaque minute reference rather than accepting a browser-supplied record ID for discovery.

### Task 1: Site scoped history API

**Files:**
- Modify: `apps/api/app/Modules/Site/Repositories/Contracts/SiteMeetingMinutesRepository.php`
- Modify: `apps/api/app/Modules/Site/Repositories/Eloquent/EloquentSiteMeetingMinutesRepository.php`
- Create: `apps/api/app/Modules/Site/Services/ListScopedSiteMeetingMinutes.php`
- Create: `apps/api/app/Modules/Site/Http/Controllers/ListScopedSiteMeetingMinutesController.php`
- Modify: `apps/api/routes/api.php`
- Test: `apps/api/tests/Feature/Site/MeetingMinutesWorkflowTest.php`

**Interfaces:**
- Produces `GET /api/v1/contracts/{contractId}/site/meeting-minutes` returning `data.items` only after exact current Contract scope authorization.
- Uses `SiteMeetingMinutesRepository::summariesForContract(string $contractId): array` with only Site meeting columns required by the summary DTO.

- [ ] Write allowed, wrong-Contract, and revoked-grant feature tests proving the collection only returns issued meeting summary facts for its exact Contract.
- [ ] Run the focused feature test with the explicit isolated MySQL environment; observe the expected missing-route failure.
- [ ] Implement the scoped repository query, transaction-free authorization/read service, thin controller, and protected route.
- [ ] Re-run the focused feature test and confirm all collection scenarios pass.

### Task 2: Published contract and server BFF allowlist

**Files:**
- Modify: `contracts/openapi/phases/site.yaml`
- Modify: `contracts/openapi/v1.yaml`
- Modify: `contracts/schemas/site-contracts.schema.json`
- Modify: `contracts/fixtures/site-meeting-minutes.fixture.json`
- Modify: `contracts/scripts/validate-site-meeting-minutes.test.mjs`
- Modify: `apps/web/src/server/auth/dashboard-data.mjs`
- Modify: `apps/web/src/server/auth/dashboard-data.d.mts`
- Modify: `apps/web/src/server/auth/bff.ts`
- Create: `apps/web/src/app/api/contracts/[contractId]/site-meeting-minutes/history/route.ts`
- Test: `apps/web/scripts/site-meeting-minutes-routes.test.mjs`

**Interfaces:**
- Produces a documented `SiteMeetingMinutesHistoryEnvelope` of safe summary items.
- Produces `siteMeetingMinutesHistory(handle, { contractId })`, whose upstream request is only `/api/v1/contracts/{contractId}/site/meeting-minutes` and whose response allowlists `data.items` with matching Contract-scoped summary refs.

- [ ] Write validator and BFF-route tests that require the collection endpoint, server-only access token flow, session binding, exact Contract validation, private no-store response, and no sensitive fields.
- [ ] Run the focused Node test and observe its expected failing assertion.
- [ ] Add the narrow schema/OpenAPI projection and BFF adapter/route without adding options or any client-supplied authority fields.
- [ ] Re-run focused contract and BFF tests and confirm they pass.

### Task 3: Persisted dashboard history

**Files:**
- Modify: `apps/web/src/app/(main)/dashboard/site/site-meeting-minutes.tsx`
- Test: `apps/web/scripts/site-meeting-minutes-routes.test.mjs`

**Interfaces:**
- Consumes the BFF history response and renders meeting type/date/issued time plus a link containing the exact returned record ref and current Contract ID.

- [ ] Write a dashboard-source test requiring persisted history loading and an exact-ref reopen link while rejecting directory/sample/private-storage behavior.
- [ ] Run the focused Node test and observe its expected failing assertion.
- [ ] Implement loading, empty/error handling, and reopen links using existing dashboard tokens/components.
- [ ] Re-run the focused Node test and confirm it passes.

### Task 4: Verification record

**Files:**
- Modify: `specs/076-site-meeting-minutes/tasks.md`
- Modify: `specs/076-site-meeting-minutes/verification.md`

- [ ] Record the bounded brief, changed paths, exact commands/results, existing-check limitations, and remaining owner review without marking BA-E13/E-05 Done.
- [ ] Run focused isolated MySQL, Site contract/OpenAPI validators, BFF/web tests, PHPStan/Pint, Biome/typecheck/build, and `git diff --check`; record any unavailable or pre-existing failure honestly.

## Self-Review

- The plan maps exact-contract scope, grant revocation, current Contract version/handover, safe output filtering, and safe dashboard reopening to Tasks 1–3.
- It adds a collection only; all mutation and evidence paths remain unchanged.
- The API interface is Site-owned and BFF access is session-bound; the browser neither receives an API token nor supplies authority fields.
