# Contracts phase contract candidate

## Brief

- Task: PL-01 overnight Contracts phase contract slice, candidate only; Seaf review
  remains required before acceptance.
- Current base: `72a7f2710337aacad6da0530deb4e76c82d3b1a8` on
  `codex/pl-01-contracts-phase-contracts`.
- Owned files: the six `contracts-phase` schema/fixture/OpenAPI/validator files
  and this folder's four records only.

## Source criteria and decisions

The executable candidate tests the settled core of accepted LOA inheritance,
explicit reviewed value/currency/rule differences, same-version CEO and
awarded Director signatures, scoped execution appointment and independent
shop reviewer, configured submission with a confirmed unapproved-design
warning, exact shop/design/FileVersion references, reasoned RE programme
override, three-party handover, and contract-local Site activation. It derives
one eligible field reference from an approved exact shop decision. The exact
criterion-level assertions and unimplemented remainder are in
`verification.md`; no full BA-M story is claimed complete.

It traces M-01 through M-06 and P-03/P-05 without implementing them, and maps
G2 (accepted exact LOA before contract) and G3 (active contract plus all three
same-version handover signatures; programme baseline may remain pending).
DEC-20 is confirmed: a pending programme does not block per-contract site
activation. DEC-24 denies combined grants where separation of duties applies;
DEC-25 and DEC-26 constrain controlled evidence and committed-only events.

## Contract boundary

Foreign tender, design, controlled-evidence and identity/appointment records
are supplied facts and references, never owned or mutated here. The candidate
uses shared `workflow-common/v1` definitions and event-envelope/v2 only. Its
event specializations constrain the existing v2 transition envelope (producer,
source, scope, transition and evidence); they add no closed-payload fields or
new event type.

`contracts-phase.*` wire names and synthetic cases are proposed engineering
contracts. The business rules above are confirmed source decisions. The
synthetic award value is supplied data, not a commercial choice. Signature
method, amendment/suspension/termination, source invalidation, rejection
corrections/idempotency detail, calendars, and all penalty/EOT calculations
stay supplied or unresolved. Internal v2 evidence pins remain full; public
HTTP DTOs contain only application FileVersion IDs and exact selectors.
