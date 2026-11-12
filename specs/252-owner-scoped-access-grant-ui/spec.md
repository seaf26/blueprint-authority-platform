# PL-02/W-05 Owner scoped-access grant interface

## Purpose

Expose the existing scoped grant issuance, narrowing, and revocation APIs through a bilingual Owner dashboard screen. The API remains authoritative for Owner administrator appointment, exact active delegation, target eligibility, required nominations/appointments, record versions, and the delegation-owned permission allowlist.

## Scope and source contracts

- Existing command: `POST /api/v1/access-grants` in `contracts/openapi/access-delegation.yaml`, referenced by `contracts/openapi/v1.yaml`.
- Existing identity behavior: `ScopedAccessGrantService::issue` and `EloquentScopedGrantMutationAuthorizer::authorizeIssue`.
- Existing same-origin session/CSRF conventions: `apps/web/src/server/auth/bff.ts` and dashboard API route handlers.
- Existing grant inventory: `/dashboard/account` and `GET /api/v1/me/access-grants`.

This screen accepts exact account, role, permission, scope, period, context, restrictions, and reason values, and provides maintenance commands using a selected or manually supplied grant UUID and expected record version. A narrow grant list includes active grants whose company, role, and exact scope tuple match the authenticated account's current delegation, and which pass the current Owner-administrator appointment, protected-role, and project-ownership checks. There is no account directory, permission catalogue, invitation, nomination, appointment, or arbitrary target lookup. Role-specific values are not inferred from company type or another grant.

## Acceptance

1. Owner company accounts can open `/dashboard/access`; the localized sidebar exposes the link only for Owner companies. Non-Owner accounts receive an unavailable/denied page.
2. The form supports exact company, project, Tender, and Contract scope shapes and rejects unknown/missing scope identifiers before forwarding.
3. Permission IDs are submitted as a unique list. The current server-side delegation remains the only source of valid permissions; denial does not create a grant, history, audit, outbox, or cache effect.
4. Date/time inputs are interpreted in the user's device time zone and serialized to the API's required offset timestamp format. End must be after start.
5. Context and restrictions are JSON objects; reason is required. CSRF, trusted-origin, authenticated session, and exact request-shape checks run at the same-origin BFF.
6. A successful response presents the committed grant ID and its record version for subsequent maintenance. It does not expose directory data, credentials, or authority shortcuts.
7. The grant list uses bounded pages, exact cursor validation, private no-store responses, and current server authorization per returned record. It shows target account, role, exact scope ID, permissions, effective-until date, and record version; it omits context/restrictions and unauthorized or revoked records. Grant mutations repeat authorization independently.
8. A successful issue response includes the exact grant record version; the UI carries that ID/version into the maintenance form, refreshes the current managed-grant list, and shows the issued grant if it remains manageable.
9. Narrowing requires a unique nonempty permission subset, a valid effective interval, reason, and expected grant record version. Revocation requires explicit confirmation, reason, and expected record version. Both commands use same-origin API operations.
10. A successful maintenance response displays the returned record version. Stale version, denied, invalid, conflict, expired-session, and uncertain transport outcomes are stated clearly in English and Arabic. An uncertain response disables resubmission and instructs the user to reconcile the exact grant before retrying.
11. After successful narrowing or revocation, the UI refreshes the current authorized managed-grant page. It updates the selected record version when still listed and clears the selection when the grant is no longer manageable. If refresh fails, stale grant rows are hidden and the list displays its unavailable state; a stale-version conflict also refreshes the list.
12. The server API retains all existing Owner-administrator appointment, delegation allowlist, target company/account, role/scope, nomination, appointment, audit/history/outbox, transaction, and optimistic concurrency checks.

## Regression sources and deferred verification

- API adapter regression source covers exact scope serialization, UTC-offset serialization, duplicate permission rejection, managed-grant parsing/cursor validation, and that malformed requests do not reach the API.
- API lifecycle regression source covers listing the current actor's grant under active delegation, minimal projection, private no-store response, and exclusion after delegation revocation.
- UI regression source covers Owner-only sidebar/page scoping, same-origin CSRF/origin guards, managed-grant paging, issue receipt handoff and refresh, post-mutation refresh, manual grant ID and record-version maintenance, explicit revocation confirmation, uncertain-response handling, and EN/AR copy.
- Do not run checks during the coding batch. Include these sources in the coordinated IdentityAccess/MySQL, OpenAPI, web lint/typecheck/build, and authenticated EN/AR walkthrough.

## Decisions and boundaries

- No accounts or permissions are enumerated. Target UUIDs and permission identifiers must come from an existing authorized organizational process.
- The API's generic denied response remains generic; client-side company type only controls presentation and is not authority.
- Reused command IDs remain conflicts per the existing API contract. If transport outcome is uncertain, the UI prevents another submit until an administrator confirms whether the grant was committed.
- The list includes all active grant records matching current delegated company/role/scope tuples, regardless of which Owner administrator issued them; each result is independently reauthorized. Exact known IDs may still be entered manually, and the server remains authoritative.

## Current status

Source implementation and regression sources are in the dirty feature checkout. No tests, lint, typecheck, build, browser walkthrough, or Notion update has been performed. PL-02/W-05 remain open pending coordinated verification and review.
