# Site Command Center

## Goal

Give authorized project participants a bilingual project/contract overview of current Site work and direct entry points to resolve it.

## User stories

- As a project participant, I can see overdue inspections, unanswered RFIs, open NCRs, drawings awaiting review, recent daily reports, and pending meeting actions for the selected contract.
- As a user with access to a workflow, I can open its existing queue or record from the overview.
- As a user without access to a workflow, I do not receive its protected data; its card may be hidden or marked unavailable without leaking record existence.
- As an Arabic user, I can read and navigate the overview in RTL; all new visible strings are available in Arabic and English.

## Acceptance criteria

1. Every category is derived from an existing authorization-scoped read response, except daily reports which gain a read-only contract-scoped list projection.
2. An inaccessible or failed category does not suppress successful categories and does not expose raw error details.
3. Overdue inspections are open inspection requests whose configured `due_at` is before the current time. Open NCRs, submitted/routed unanswered RFIs, unreviewed drawings, recent issued reports, and open meeting actions are labeled according to their source states.
4. Summary links retain the selected contract context and open the relevant existing queue or supported record detail.
5. No command, notification, external mail, signature, or state mutation is added to the command center.
6. Existing English/Arabic locale switch and RTL behavior remain functional.

## Boundaries

- One selected project/contract context, using existing `projectId` and `contractId` query parameters.
- Site owns the new daily-report listing projection. Other module tables are read only through their existing published Site contract sources and scoped read APIs.
- Partial data is allowed; a missing permission or temporarily unavailable endpoint must be visible as a section state.
