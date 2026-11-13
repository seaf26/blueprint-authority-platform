# Design concept decision notices

## Task brief

- **Task:** PL-16 / D-02 continuation — notify the original submitter when an exact Architectural concept decision is recorded.
- **Base:** `8bc3715` on `dev`.
- **Source contract:** [Design concept approval runtime](../226-design-concept-approval-runtime/spec.md) and [PL-16 notification contracts](../011-notification-contracts/spec.md).
- **Owned files:** Design concept service/repository interface and implementation, Design notification resolver/provider, ProjectNotifications projections, Design review/main pages, EN/AR copy, API/Web regression sources, OpenAPI, and plan/spec records.
- **Data:** synthetic project `72000000-0000-0000-0000-000000000001`; Consultant concept submitter account `62000000-0000-0000-0000-000000000002`; current Design project-reader grant and appointment required. Existing feature fixture creates the submission and exact FileVersion; no real account credentials are stored.
- **Verification cadence:** add regression sources while coding. Defer execution, migrations, contract validation, lint, typecheck, build, and browser walkthrough to the coordinated bulk pass.

## Acceptance

1. A committed `approved` or `revise` decision emits one persistent notification in the same transaction as its immutable decision, audit, and outbox transition, keyed by the exact transition event ID.
2. The source resolver binds the exact project, concept submission, business version, decision, and FileVersion, and only the active original submitting account may see it while current Architectural Design read authority remains.
3. A stale version, altered decision/source tuple, wrong recipient, revoked grant, or expired appointment suppresses list/open visibility. The notification contains only a fixed code and the exact same-project target `/dashboard/projects/{projectId}/design#design-concept-approvals`; no reason, authored text, or file data is exposed. List and open adapters reject malformed or different project IDs and every other target path for these notice codes.
4. The Design workspace displays approved/returned notices with English and Arabic copy and lets the recipient open the exact concept history anchor.
5. Existing transmittal assignment notices and project notification read commands remain compatible; OpenAPI and typed Web parsing accept only the new fixed codes and targets.

## Limits

No email, external provider, automatic approval, decision mutation, or additional recipient policy is introduced.
