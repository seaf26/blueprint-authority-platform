# Tender evaluation configuration workspace

## Goal

Give an authorized Owner Procurement Manager a bilingual screen to create and inspect the technical evaluation rubric and scoped committee/approval membership for one published Tender package.

## Scope

- Read only the published Tender's current package version, latest configuration pinned to that version, and eligible active accounts with current exact Tender-scoped grants.
- Committee candidates may be Owner or Consultant accounts and require `tender.evaluation.score` with an accepted technical assessor role. Approval candidates require `tender.award.approve` and an accepted Owner authority role.
- The API rechecks active account/company and scoped grant authority before returning candidate labels. No general cross-company account directory is exposed.
- Initial setup uses the existing versioned configuration command and exact package version. Criteria are technical-only, can have optional Arabic labels, and retain the existing scoring and evidence rules.
- Existing configurations are immutable. When amendments are enabled, the workspace lists issued addendum number/version pairs; a criteria amendment must select one and submits through the existing addendum-linked amendment command. Committee and approval membership remain pinned.
- The UI supports English and Arabic, project locale, RTL, keyboard labels, current denial/unavailable states, CSRF and idempotency.

## Out of scope and safety

- No financial criteria, prices, financial file selectors, bid opening, ranking, award, LOA, signature, or Contracts handoff.
- This screen does not grant access. It presents candidates returned by the current server-side scoped policy; the mutation revalidates all selected accounts.
- The approval-account selection is configuration metadata only. It does not activate an award or approval transition.

## Acceptance

1. A current Owner Procurement Manager can load the configuration workspace only for a published Tender in the same Owner company.
2. The response includes exact package version, current criteria configuration or null, expected configuration version, eligible Owner/Consultant committee candidates, and same-Owner-company approval candidates with current scoped grants. It includes no bids or envelope data and is private/no-store.
3. An unprivileged account, cross-company account, revoked grant, or guessed Tender ID cannot read candidate labels or configuration details.
4. Initial configuration submits the existing command shape with the exact package version and expected configuration version returned by the workspace, even when a newer Tender package needs a fresh configuration after older versions existed; retries retain one idempotency key until a definitive result.
5. The form supports at least two technical criteria, stable IDs, weights, score ranges, evidence requirements, optional Arabic labels, scoped committee and approval candidates, and the existing amendment-allowed flag.
6. A saved configuration is displayed as immutable. If amendment is enabled and an issued addendum exists, the user can append new criteria with that exact addendum number/version; no mutation is available without the addendum. Committee and approval membership cannot be changed through the criteria amendment screen.
7. English and Arabic copy, `lang`, RTL, accessible status messages, and unavailable/denied states are present.

## Verification sources

- API feature coverage: `apps/api/tests/Feature/Tender/TenderEvaluationConfigurationTest.php`.
- Web source regression: `apps/web/scripts/tender-evaluation-configuration-workspace.test.mjs`.
- Contract route inventory and Tender OpenAPI coverage.
- Runtime API/MySQL, web checks, and authenticated Owner English/Arabic browser review remain deferred to the coordinated bulk pass.
