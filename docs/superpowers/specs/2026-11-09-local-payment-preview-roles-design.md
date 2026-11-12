# Local Payments preview roles

## Intent

Provide distinct synthetic local sign-ins for the Payments review stages so the Owner can navigate Contractor, QS, Resident Engineer, and Owner Finance views without reusing one identity across separated duties.

## Goals

- Add local preview identities for a Consultant Quantity Surveyor, Consultant Resident Engineer, and Owner Finance user.
- Give each identity only its existing role-specific, Contract-scoped read/review permissions.
- Expose the identities as temporary EN/AR login shortcuts under the existing development-only, loopback-only preview-login guard.
- Reuse the local Site preview seeder, its shared synthetic password, identity checks, and deterministic scoped-grant validation.

## Non-goals and safety boundaries

- Do not create IPC claims, accepted quantities, payments, bank evidence, or transfer records.
- Do not allow one preview account to act in multiple review stages.
- Do not change production authentication, permission policy, payment workflow behavior, or business terms.
- Accounts may see empty queues until the full synthetic workflow data exists.

## Approaches

1. Extend the existing guarded `LocalSiteAcceptancePreviewSeeder` and `site:preview-seed` command. This reuses its environment/database guards and deterministic login/grant helpers; selected.
2. Add a new standalone Payments seeder and command. This separates module files but duplicates the Site contract, identity, password, and appointment setup and increases the chance of mismatched preview state.
3. Reuse Owner or Site Consultant logins for additional stages. This is rejected because it violates the intended separation of duties and makes review journeys misleading.

## Design calls

- Preview roles: `site-quantity-surveyor`, `site-resident-engineer`, and `owner-finance`.
- Use independent customer accounts and `.example.test` emails. Passwords continue to come only from `SITE_PREVIEW_PASSWORD`; no credential value is committed or printed.
- The Consultant accounts share the existing active project/Contract execution appointment by company, while each receives its own exact grant and identity.
- QS and RE grants expose `contract.read` plus only their existing certification permission. Owner Finance receives `contract.read` plus `ipc.owner-approve`, scoped to the same synthetic Contract and Payment phase.
- The preview buttons remain available only under the existing development-mode, explicit-enable, local-host and local-API checks.
- Add deferred regression sources for deterministic account/grant metadata, role separation, locale labels, and safe preview-login gating. Defer executing them until the project bulk verification pass.

## Constraints and acceptance

- The existing local preview database guard remains `APP_ENV=local`, MySQL, loopback host, and `blueprint_authority_platform_local`.
- Seeder reruns accept only matching deterministic account and grant records; conflicts fail closed.
- Each account remains distinct, and no synthetic workflow records or financial facts are created by this change.
- English and Arabic login labels are required for all three roles.
- The feature is not considered verified until the local seed path and authenticated role journeys are included in bulk verification.
