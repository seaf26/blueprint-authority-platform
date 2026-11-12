# Account settings — enable the existing password change flow

## Goal

The authenticated account page currently says password changes are unavailable even though the same-origin password endpoint, BFF adapter, and localized password form already exist. Connect that existing self-service flow so a user can update their own password from Account & settings.

## Acceptance

1. The account page renders the existing password-change form for the authenticated account in English and Arabic.
2. The form requires the current password, a new password of at least 12 characters, and confirmation; mismatch and API validation failures remain visible and localized.
3. The form uses the existing same-origin `/api/auth/password` endpoint, trusted-origin/CSRF protections, and current-password verification. It never displays or persists password values.
4. After a successful update, the API invalidates the current session and the UI asks the user to sign in again with the new password.
5. The page retains the existing locale/layout preferences and sign-out action. No identity API, endpoint, database, password policy, or session behavior changes are introduced.

## Implementation checkpoint

- Connected `PasswordChangeForm` to the existing Account & settings page.
- Removed obsolete English/Arabic text claiming that password updates are unavailable.
- Updated `account-settings.test.mjs` regression expectations and included it in the foundation test manifest.

## Deferred verification

No test or static-check command is run during the coding batch. During the bulk pass, verify account page access, CSRF/trusted-origin rejection, current-password mismatch, policy validation, session invalidation, sign-in prompt, and English/Arabic rendering using synthetic local accounts only. Keep the task open until bulk verification and review pass.
