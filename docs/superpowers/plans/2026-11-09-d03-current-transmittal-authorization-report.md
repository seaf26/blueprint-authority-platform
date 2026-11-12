# D-03 current transmittal authorization checkpoint

## Acceptance map

| Boundary | Current recovery behavior |
| --- | --- |
| Create draft | Re-resolves the selected revisions to retain their exact Design disciplines, then requires the same current Consultant Document Controller account/company, scoped issue permission, Design appointment, project, and discipline authority before command-receipt lookup. |
| Issue | Requires the same current Consultant Document Controller account/company and existing full project/discipline authority before command-receipt lookup. |
| Owner receipt | Requires the same current Owner Document Controller account/company and existing full project authority before command-receipt lookup. |
| Replays and changed command IDs | Remain available only after the applicable current authority check succeeds. |

## Minimal change

`DesignTransmittalService` already performed workflow-specific current checks inside its create-draft, issue, and receipt transactions. Its `QueryException` recovery paths then read command receipts without repeating that check. Each recovery path now reuses the existing current-authority helper before that read. No new authorization model, role, appointment, assignment, grant, endpoint, or response shape was added.

`DesignTransmittalTest` adds three synthetic recovery sources. Each forces a persistence conflict after the normal authorized path and supplies no current grant during the recovery check. The mocked transmittal repository permits exactly one receipt lookup from the transactional path, proving recovery must deny before a second receipt/duplicate lookup. The sources cover draft creation, issue, and Owner receipt.

## Independent source review

A separate source-only review found no additional defect. It confirmed that D-02 reservation/attachment recovery and all three D-03 recovery paths validate the applicable current authority before retry/duplicate reads. No check command was run by that review.

## Scope and deferrals

- No D-02/D-03 UI, BFF, OpenAPI, fixture, seed, project-governance, appointment, assignment/freeze, signature, review-SLA, notification-delivery, or file/viewer behavior changed.
- No tests, lint, static analysis, type checks, build, database, browser, contract validation, Git delivery, deployment, or live effect was run in this follow-up.
- D-03 remains open pending the planned MySQL lifecycle/authorization verification, broader bulk checks, bilingual walkthroughs, and Owner review.
