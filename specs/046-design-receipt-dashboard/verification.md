# Task 046 verification

**Status:** Implemented locally; waiting for Seaf's review. BA-D05 is not marked complete.

## What changed

- Added project-scoped Design APIs for sent transmittals awaiting receipt and eligible Owner Technical Reviewers.
- Eligibility comes from current Identity & Access membership, project scope, role, permission, and effective dates. The acting Document Controller is excluded, and receive commands reject self-assignment even when the actor also holds the reviewer role.
- Connected those reads and the existing receive action through the server-only Next.js BFF and opaque session, then added the project's Design review page and assigned-reviewer queue.
- Preserved exact business/concurrency versions and controlled-evidence references. The Dashboard/API responses omit storage locators and private evidence metadata.
- Kept review-SLA fields absent because duration and calendar remain unresolved. No migrations were added for this slice.
- Corrected the shared session declaration so all Dashboard readers use the typed Passport token shape. Tightened the Design command contract and fixture so reviewer assignment is part of the authoritative receipt command and cannot be changed in its public projection.

## Checks

| Check | Result |
|---|---|
| Focused Design API tests | Passed: 12 tests, 158 assertions |
| Full API tests | Passed: 145 tests, 728 assertions |
| PHP static analysis | Passed: 0 errors |
| PHP formatting check | Passed |
| Web foundation tests | Passed: 27 tests |
| Web lint | Passed; Biome also reports informational Tailwind class-sort diagnostics and 6 warnings |
| Web typecheck | Passed |
| Web production build | Passed |
| Focused Design contract tests | Passed: 23 tests |
| Full contracts tests | Passed: 359 tests |
| Contract fixture validation | Passed for foundation and all five phases/integration |
| OpenAPI lint | Passed for 9 public documents; existing warning remains for the health route's missing 4xx response |
| `git diff --check` | Passed |

## Remaining work and review boundary

- BA-D05 AC02 and AC04 remain open until the review duration/calendar are decided and implemented.
- Private CAD/evidence viewing and notification delivery remain separate work.
- The receipt/reviewer Dashboard flow is not complete user acceptance until Seaf reviews the actual page and confirms the behavior.
- Work remains local and uncommitted; nothing was pushed, merged, deployed, or connected to live provider actions.
