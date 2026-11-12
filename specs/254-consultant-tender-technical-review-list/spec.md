# Consultant Tender technical-review list

## Goal

Make a published Tender's technical-review workspace discoverable to a Consultant Design Project Director when the current evaluation configuration explicitly includes that account and its scoped technical-review grant remains active.

## Behavior and authority

- Owner / legacy Client accounts continue to list only published packages owned by the actor's company, with exact committee membership and a current allowed Owner evaluator role.
- Consultant accounts list only published packages whose current evaluation configuration includes the exact actor account. The actor must retain the current Tender-scoped tender.evaluation.score grant under design-project-director.
- A multi-type account receives the union of those role families, with Owner-company filtering retained for Owner-only accounts.
- The API checks current authority per Tender. Company type only selects the possible role family; it does not grant access.
- An unsupported company type is denied. A Consultant who is not listed on a Tender's active evaluation configuration does not see it, even when the Consultant has an otherwise current Tender-scoped score grant.
- The list response contains only Tender ID, package number/version, and the existing initial deadline presentation value. It contains no bidder records, evidence references, prices, or financial-envelope data.
- The per-Tender technical workspace and every file preview keep their existing exact Tender scope and current permission checks.
- The local Tender preview seeds a separate synthetic Consultant evaluator identity with only the Tender-scoped score grant and committee membership needed to walk this route; it does not alter shared/global preview role grants.
- Local preview role sign-in opens a role-appropriate workflow: Tender evaluators go to the technical review list, Contractors go to opportunities or their registrations, and Site roles go to the Site workspace.
- Local seed reconciliation treats JSON object-key order as non-semantic while preserving list order, so an existing equivalent synthetic evidence reference does not prevent adding the Consultant preview identity.

## Interfaces and regression sources

- Keep the existing /api/v1/tenders/my-technical-review-tenders route and response shape.
- Update its OpenAPI description to document Owner and Consultant committee access.
- Add API feature coverage for a Consultant Design Project Director included in the current committee, an unassigned Consultant with a valid scoped grant, and denial after grant revocation.
- Extend the dashboard role-navigation source regression for Consultant discoverability and accurate English/Arabic denial copy.

## Verification deferred

The new MySQL/API regression, Tender OpenAPI/route validation, Web regression, static checks, and authenticated Consultant EN/AR browser walkthrough remain in the coordinated bulk pass. Do not mark W-01, W-05, or a Tender task Done from source changes alone.
