# Session checks and protected administrator contracts

## Brief

PL-01 session/protected-administration contract slice.  This adds closed,
synthetic evidence inputs which derive the classifications consumed by the
accepted read and capability evaluators.  It is not a login, JWT, cookie,
CSRF, refresh, approval-issuance, or database transaction implementation.

## Outcomes

- Trusted synthetic validation binds a public principal to one current session,
  configured policy/version, purpose, and supplied trusted clock.
- Reads receive only derived `valid`, `missing`, or `invalid` authentication
  classifications; public request facts cannot assert authentication.
- Protected administration invokes `deriveCapabilityDecision` only after exact
  actor/session/action/company/target/capability and current-source bindings
  derive fresh-authentication and independent-approval facts.
- Exact-target invalidation is a pure effect.  It cannot select broad targets,
  restore grants, or mutate company/subscription facts.
- Replays return a recorded result only after current disclosure authority;
  forged effects and changed intent cannot commit.

## Acceptance matrix

| Invariant | Contract evidence | Guard invoked | Fixture cases |
| --- | --- | --- | --- |
| Trusted authentication ([IA-01 §§5–6](https://app.notion.com/p/400364308dec8120b956e447c7b942d8)) | policy, validation result, purpose, clock, explicit identity map | `deriveAuthenticationState` then accepted reads | `AUTH-ALLOW`, `AUTH-WRONG-*`, `AUTH-REVOKED` |
| Current user and access ([shared permissions §§4.1–5](https://app.notion.com/p/401364308dec81bb8b60cbd5b3dc2a65)) | session/account/hold/grant facts | accepted `/me` fixture/schema seam (`validateApiContracts`; no separately exported `/me` evaluator), plus `derivePermittedProjectIds` | `AUTH-ALLOW`, invalidated-session `/me`, `READ-ALLOW`, `READ-GRANT-REVOKED`, `READ-INDEPENDENT-GRANT` |
| Protected decision ([access delegation §§3,6](https://app.notion.com/p/401364308dec81dc966cd6b297021f18)) | exact fresh/approval/version/source bindings | `deriveCapabilityDecision` | `ADMIN-ALLOW`, `ADMIN-CHANGED-INTENT`, `ADMIN-SOD` |
| Exact invalidation ([company recovery §§2–5](https://app.notion.com/p/401364308dec813191dacfcb51ba21bd)) | authorised actor plus target list | `deriveInvalidationEffect` / commit | `INVALIDATE-ALLOW`, `INVALIDATE-FORGED` |
| Replay and safe output ([role delegation §§4–5](https://app.notion.com/p/401364308dec8176b750e7d3894f28b9)) | receipt fingerprint and current disclosure authority | `deriveProtectedAdministrationEffect` / commit | `ADMIN-REPLAY`, `ADMIN-STALE-EFFECT` |

## Boundaries and unresolved decisions

Fixture policy values are synthetic inputs, never production defaults.  No
actual cryptography, credentials, browser cookie/CSRF enforcement, database
races, token lifetime/skew, session-family logout scope, entitlement-after-
expiry rule, or protected-approval issuance protocol is selected here.
