# Account settings — authenticated account and password management

## Goal

Provide a localized account page with the authenticated account and current
access information, the existing display preferences, supported sign-out, and
self-service password change through the existing Identity API contract.

## Task brief

- **Task:** W-05 / account settings.
- **Base:** `4a36668` on `dev`.
- **Owned files:** account page and components, dashboard header/sidebar links, EN/AR dictionary, same-origin password route, BFF adapter, focused regression source, this specification, and the full-completion checkpoint.
- **Required contracts:** current-customer/current-grant read projections, existing locale/theme/layout mechanisms, the same-origin CSRF-protected logout route, and `POST /api/v1/me/password` in `contracts/openapi/v1.yaml`.
- **Identity boundary:** use the password rules and token-revocation behavior already defined by the API. Do not add profile editing, account/company switching, password reset, new identity-provider behavior, or session-family semantics.
- **Checkpoint:** source implementation was independently reviewed. Tests, lint, typecheck, build, browser checks, contract validation, and database checks remain deferred to the coordinated bulk pass.

## Acceptance

1. The authenticated account route reads the current customer and current grants only; it never presents sample identities, tokens, or credential values.
2. English and Arabic render with the active dashboard locale, correct direction, bidi-isolated account data, natural-direction identifiers, and locale-formatted grant expiry.
3. The sidebar and dashboard header link to `/dashboard/account`; language, theme, and layout retain their existing locale and preference mechanisms.
4. The password form requires the current password, a new password, and its confirmation. Client-side guidance matches the API contract: the new password is at least 12 characters, differs from the current password, and matches its confirmation.
5. The same-origin `POST /api/auth/password` route requires a trusted origin, valid CSRF token, and current session. It accepts exactly `current_password`, `password`, and `password_confirmation`; it does not select a user or company.
6. The BFF sends the request to the existing authenticated `POST /api/v1/me/password` endpoint using the current access token. It does not log or return password values. The API verifies the current password, rate-limits attempts, and revokes the actor's active OAuth access and refresh tokens after success.
7. On API success, the BFF session and browser session/CSRF cookies are cleared. The page presents a localized sign-in-again action. Validation, authentication, throttling, CSRF, and service-unavailable failures remain understandable and localized without exposing credential data.
8. The existing account/grant presentation, EN/AR preferences, and CSRF-protected sign-out remain available. The page is not considered accepted until the complete deferred verification and owner review pass.

## Security and behavior boundaries

- Password values are held only in the submitted request and transient form state. They are not placed in URLs, logs, local storage, or persistent browser/session state, and they are never echoed in responses.
- The API's existing minimum-length, current-password, confirmation, difference, throttle, and token-revocation rules remain authoritative; the Web layer does not weaken them.
- Do not add password reset, profile/company changes, a new identity provider, or additional authentication/session policy.
- Account and grant display does not itself grant workflow access; each workflow continues to enforce its existing current authorization checks.
- Use synthetic local accounts for verification. No real email, signing, production, or provider effects are part of this task.

## Implementation checkpoint

- Added a bilingual password form on the account page with current/new/confirmation fields, client-side checks, pending/error/success states, and a sign-in-again link.
- Added the same-origin CSRF- and trusted-origin-checked route with a strict three-field allowlist. On success it clears the browser session and CSRF cookies.
- Added the BFF adapter to call only the existing OpenAPI password endpoint with the current session token; successful API token revocation also removes the BFF session.
- Updated the deferred account-settings regression source to cover the account routes, password form/route security boundary, session clearing, localized copy, existing preferences, and sign-out.
- The independent source review found no actionable security defect in the implementation. It identified that this specification still described password change as unavailable; this update aligns the specification with the already-published API contract and requested account flow.

## Deferred verification

Do not run tests, lint, type checks, builds, contract validators, migrations,
database checks, or browser walkthroughs during this coding batch. Include the
account page and API route in the coordinated bulk pass. Verify EN/AR access,
header/sidebar navigation, preference persistence, CSRF/trusted-origin denial,
strict payload handling, wrong/current password, minimum-length/confirmation,
rate limits, token and BFF session revocation, cookie clearing, sign-out, and
service-unavailable behavior with synthetic local accounts. Keep W-05 open
until bulk checks, a fresh independent review of this aligned specification,
and owner review pass.
