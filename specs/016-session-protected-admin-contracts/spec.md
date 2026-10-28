# Session checks and protected administrator contracts

## Brief

PL-01 session/protected-administration contract slice.  This adds closed,
synthetic evidence inputs which derive the classifications consumed by the
accepted read and capability evaluators.  It is not a login, JWT, cookie,
CSRF, refresh, approval-issuance, or database transaction implementation.

## Outcomes

- Trusted synthetic validation binds a public principal to one current session,
  explicit person/company mapping, configured policy and accepted evidence
  version, purpose, and supplied trusted clock.
- Reads receive only derived `valid`, `missing`, or `invalid` authentication
  classifications; public request facts cannot assert authentication.
- Protected administration invokes `deriveCapabilityDecision` only after exact
  actor/session/action/company/target/capability/profile/duty-record and
  current-source bindings derive fresh-authentication and independently
  authorised approval facts.
- Exact-target invalidation is a pure effect.  It cannot select broad targets,
  restore grants, or mutate company/subscription facts.
- Replays return a recorded result only after current disclosure authority;
  forged effects and changed intent cannot commit.

## Acceptance matrix

| Invariant | Contract evidence | Guard invoked | Fixture cases |
| --- | --- | --- | --- |
| Trusted authentication ([IA-01 §§5–6](https://app.notion.com/p/400364308dec8120b956e447c7b942d8)) | purpose-specific policy, key/algorithm/issuer/audience/claims classification, explicit accepted version, mapped human/company, session version and clock | `deriveAuthenticationState` before accepted reads | `AUTH-ALLOW`, `AUTH-WRONG-*`, `AUTH-REVOKED`, `AUTH-EXPIRED`, `FRESH-ADA-A` denied as read access |
| Current user and access ([shared permissions §§4.1–5](https://app.notion.com/p/401364308dec81bb8b60cbd5b3dc2a65)) | current public identity/snapshot plus actual grant and appointment facts | accepted `/me` fixture/schema seam (`validateApiContracts`; no separately exported `/me` evaluator), plus `derivePermittedProjectIds` | `ME-OWNER`, `ME-NOMINATED`, `ME-CONSULTANT`, `ME-REVOKED`, `READ-GRANT-REVOKED`, `READ-INDEPENDENT-GRANT`, `READ-CONSULTANT-APPOINTMENT-ENDED` |
| Protected decision ([access delegation §§3,6](https://app.notion.com/p/401364308dec81dc966cd6b297021f18); [role matrix §§4–5](https://app.notion.com/p/401364308dec8176b750e7d3894f28b9)) | exact fresh proof/approval intent, current company approver authority, account/profile/target and duty-record versions | `deriveCapabilityDecision` with derived facts | `ADMIN-ALLOW`, `ADMIN-CHANGED-INTENT`, `ADMIN-SOD`, `ADMIN-REMOVE-LAST`, stale/held/suspended variations |
| Exact invalidation ([company recovery §§2–5](https://app.notion.com/p/401364308dec813191dacfcb51ba21bd)) | trusted logout, verified-reset or approved-containment source with exact session IDs and versions | `deriveInvalidationEffect` / commit | `INVALIDATE-LOGOUT-SELF`, `INVALIDATE-RESET-TWO`, `INVALIDATE-ALLOW`; other-user and stale-effect denials |
| Replay and safe output ([company recovery §5](https://app.notion.com/p/401364308dec813191dacfcb51ba21bd)) | receipt fingerprint, exact stored audit/outbox binding and separately supplied current disclosure session | `deriveProtectedAdministrationOutcome` / commit | original session invalidated, current same-person disclosure allowed; changed intent, foreign disclosure and duplicate commit denied |

## Boundaries and unresolved decisions

Fixture policy values and trusted reset/containment case outcomes are synthetic
inputs, never production defaults or proof of case issuance. Ordinary company
approval uses a distinct current company-side authoriser; the first-admin
platform-reviewer process is not applied to it. No
actual cryptography, credentials, browser cookie/CSRF enforcement, database
races, token lifetime/skew, session-family logout scope, entitlement-after-
expiry rule, or protected-approval issuance protocol is selected here.
