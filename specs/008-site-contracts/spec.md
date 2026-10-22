# PL-01 Site contract slice

## Verification brief

- **Task:** independently verify and correct the proposed phase-four Site engineering contract.
- **Shared base:** `72a7f2710337aacad6da0530deb4e76c82d3b1a8`; submitted candidate `0b0f9106e5425c03c2a7b1a04ae1ff5c2853209f` on `codex/pl-01-site-contracts`.
- **Ownership:** `contracts/{schemas,fixtures,openapi/phases,scripts}/site*` and `specs/008-site-contracts/{spec,plan,tasks,verification}.md` only.
- **Checks:** Node 22 Site tests and CLI, inherited contracts tests/fixtures/API validator, standalone Redocly lint/bundle and executable public examples, diff check.
- **Next dependency:** serial integration registers this phase in the aggregate runner and OpenAPI after the other phase diffs and shared-contract review. Seaf reviews the exact integrated revision later.

## Candidate contract

The fixture uses a Contractor company that owns the IR, a different appointed Execution Consultant company, and a different Owner company. Canonical `CustomerUser.companyId` and `scope-grant/v2.companyId` are each actor's home company; a contract-scoped grant, Execution phase and discipline restriction, active user, exact appointment, and exact IR assignment bind authority. The phase `ScopeRef.companyId` on an IR means the owning Contractor in this proposal. It is never used as proof of the actor's company. Event `attribution.organisationId` is checked as an output assertion against the actor's home company; it does not grant access. The final shared wire meaning needs integration review.

Submission requires the active exact contract revision, its exact completed three-party handover version, current appointment, eligible same-revision field drawing and full FileVersion pin, work item/location/activity/discipline, and a current inspector assignment. A pending programme baseline is permitted. Supplied standard/complex SLA hours use continuous time; only an Owner-administrator-verified outage with its own pinned evidence extends the due time. The fixture distinguishes an on-time case, the four-hour RE opportunity, and one consultant-attributed breach.

Every grade has a separate immutable `inspection-grade` ref, actor, inspection time, reason where required, drawing and evidence pins. A/B publish separate decision and verified-quantity refs; B retains an open condition and warning. C retains the failed decision and linked correction IR without automatic NCR or quantity. D retains one linked NCR, and a completed retry returns the prior result/event while a new key for the same graded target is denied. A separately observed manual NCR and Contractor response permit an explicit consultant closure without producing quantity. A dependent IR can receive its **own** grade only after an exact accepted predecessor decision releases it; general assignment/release authority remains unresolved.

The internal command/event fixture keeps full `EvidenceRef` pins, including original upstream `owningBusinessVersion`, scope, checksum and object version. Public OpenAPI bodies accept application FileVersion IDs and source selectors; the server must resolve the full pin and current authority. Public bodies reject actor, grant, company, fingerprint and storage fields.

## Scope limits

This is a local executable contract fixture, not a persisted workflow or transactional outbox. The exact criterion matrix in [verification.md](verification.md) marks partial and uncovered behavior. In particular, queue ordering, notification delivery, independent NCR creation command, Contractor response command, dispute decision, B-condition closure, IPC consumption balance, and connected five-phase persistence are not implemented. No E11–E13 RFI/report/minutes acceptance semantics are implied by Site records. Product decisions still open: blocked/superseded drawings between submission and grade, operative outcome of RE grade disputes, B-condition closure authority, general assignment/release authority, canonical quantity/correction-chain identity, and reservations. SLA values in the fixture are supplied configuration, never product defaults.
