# Contracts phase contract candidate

## Brief

- Task: PL-01 overnight Contracts phase contract slice, candidate only; Seaf review
  remains required before acceptance.
- Current base: `72a7f2710337aacad6da0530deb4e76c82d3b1a8` on
  `codex/pl-01-contracts-phase-contracts`.
- Owned files: the six `contracts-phase` schema/fixture/OpenAPI/validator files
  and this folder's four records only.

## Source criteria and decisions

The executable candidate maps exact accepted-contract inheritance and explicit
differences (BA-M01.1–4), CEO/awarded-Director same-version signatures and
immutable signed terms (BA-M02.1–4), separately appointed execution roles and
independent reviewers (BA-M03.1–4), configured submitters and the warned
unapproved-design path (BA-M04.1–4), review assignment/independence
(BA-M05.1–3), exact decision and field eligibility (BA-M06.1–4), programme
baseline/RE override/progress (BA-M08.1–4, BA-M09.1–4, BA-M10.1–4),
three-party handover and per-contract activation (BA-M11.1–4, BA-M12.1–4), and
exact field/viewer references (BA-M13.1–4, BA-M14.1–5).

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
contracts. The business rules above are confirmed source decisions. Commercial
values, signature method, amendment/suspension/termination, source
invalidation, rejection corrections/idempotency detail, calendars, and all
penalty/EOT calculations stay supplied or unresolved.
