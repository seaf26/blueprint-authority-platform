# Account settings — preserve the identity boundary

## Goal

Provide a localized dashboard account page that presents only the authenticated
account data and existing display preferences that Blueprint Authority can
support safely. Password management remains unavailable until an approved
identity password-update contract is selected.

## Task brief

- **Task:** W-05 / account settings identity-boundary correction.
- **Base:** `ed792c1` on `dev`.
- **Owned files:** account page and account components, dashboard header, EN/AR dictionary, supported web BFF route/adapter boundary, focused regression source, and this specification.
- **Required contracts:** existing current-customer/current-grant read projections, existing locale and dashboard-preference mechanisms, and the existing same-origin CSRF-protected logout route. No password-update contract is selected.
- **Checkpoint:** no executable verification command was run by instruction; the source regression is deferred to the coordinated bulk pass.

## Acceptance

1. The authenticated account route uses the existing current-customer and current-grant projections only; it never presents sample identities or credential values.
2. English and Arabic render with the active dashboard locale, correct direction, bidi-isolated account data, natural-direction identifiers, and locale-formatted grant expiry.
3. The existing sidebar and dashboard header link to `/dashboard/account`; language, theme, and layout retain their existing locale and preference mechanisms.
4. Password changes are explicitly shown as unavailable in both locales. The page renders no password fields and makes no browser request to a password-change endpoint.
5. The only supported account mutation is the existing same-origin, CSRF-protected `POST /api/auth/logout` request, which returns the browser to sign-in after a successful response.
6. There is no password-change route or BFF adapter that accepts credential input until a reviewed Identity contract authorizes it.

## Boundaries

- Do not add profile editing, company switching, grant mutation, email/avatar lookup, password reset, password policy, identity-provider, or session-family behavior.
- No credential is displayed, retained, submitted, or logged by the dashboard account surface.
- The current account and grant reads remain subject to the existing current-session and server-side authorization checks; rendering an account/grant record never guarantees workflow access.

## Implementation checkpoint

- Removed the password-change form, browser password route, and BFF password adapter so this dashboard surface cannot collect or forward credentials.
- Restored explicit English/Arabic unavailable copy and an accessible status badge in the security section.
- Retained current account/grant presentation, existing locale and display-preference controls, and CSRF-protected sign-out.
- Added the localized account-settings header link and updated the focused deferred source regression to cover the route, available controls, unavailable password state, and absent password route.

## Deferred verification

No tests, lint, type checks, builds, browser walkthroughs, validators, or database actions are run in this coding checkpoint. During the coordinated bulk pass, verify authenticated account and grant reads, EN/AR desktop and mobile layout, header/sidebar reachability, preference persistence, and sign-out success/CSRF rejection using synthetic local accounts only. Keep this task open until the bulk pass and independent review complete.
