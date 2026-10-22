# Design phase contract slice

Task: PL-01 phase-contract candidate for Design. Base: `72a7f2710337aacad6da0530deb4e76c82d3b1a8`. Owned files are the two Design schemas, Design fixture/validator/tests, phase OpenAPI, and this folder.

Business decisions represented: exact immutable drawing revisions and issued packages; Owner receipt distinct from sent/overdue; Owner-only comment closure; Major-comment sign-off gate; CEO approval distinct from freeze; complete all-five discipline readiness, including section tender (DEC-16); optional concept gate; Lead Architect read-only cross-discipline access absent a separate grant (DEC-17); and scoped exact-version export/viewer boundaries (DEC-25).

The schemas and OpenAPI wire names are proposed engineering contracts, not confirmed runtime/API decisions. Confirmed business rules remain source-controlled in `Blueprint_Authority_User_Stories.md` BA-D02–D19 and DEC-14/16/17/25.

Out of slice: multi-reviewer aggregation, SLA duration/calendar, draft-state transitions, coordination-blocker closure/freeze effect, reopening/invalidation after sign-off, post-publication unfreeze, appointment-departure, actual signatures, Autodesk and persistent HTTP behavior.
