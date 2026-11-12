# Local preview role-login contract — task ledger

- [x] Document the existing role set, synthetic account seeders, local credential sources, security gates, acceptance, and deferred checks before coding.
- [x] Use the server's `PreviewLoginRole` type in both browser login declarations and require localized button copy for every configured role.
- [x] Extend preview-login regression source to cover all configured roles and English/Arabic labels; do not execute it during coding.
- [x] Assert the local role-to-email mapping corresponds to the existing synthetic account seeders without exposing credential values.
- [ ] Bulk verification: preview-login and login-flow regression sources, Web lint/typecheck/build, then authenticated localhost walkthrough in both locales.
- [ ] Preserve this as a temporary local-only convenience; no new identities, grants, credentials, or production behavior.

## Coding checkpoint — 2026-11-07, reconciled 2026-11-10

- The client type declarations and button copy contract now match the existing 12 fixed server role IDs plus the optional configured Owner role. The source regression checks the exact shared union and asserts both locale dictionaries contain labels for every role.
- No account, seed data, password, grant, route, authentication policy, or production behavior changed.
- Verification is intentionally deferred. No tests, lint, typecheck, build, browser walkthrough, or seeder was run.
