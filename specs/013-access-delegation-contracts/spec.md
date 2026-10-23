# PL-01 access delegation contracts

## Brief

This bounded PL-01 slice models ordinary own-company invitations, external
nomination, explicit Owner delegation authority and scoped construction-role
grant changes. It defines proposed schema, fixture, HTTP and additive
company-event encodings; it does not implement runtime identity, delivery or
database behavior.

## Scope

- An authorised own-company administrator may invite a named recipient for a
  stated purpose. Acceptance rechecks recipient proof, invitation state and
  current inviter authority for that fixed company, recipient and purpose; it
  creates/reuses one membership and no business grant. A different-company
  account produces a visible conflict, never a move or second membership.
- External staff nomination is a request, not authority. Grant issuance needs
  one current target-role/company/scope delegation tuple plus relevant
  nomination, tender participation, contract relationship or Consultant
  appointment facts.
- One Consultant company may hold independent Design and Execution functions;
  each role still needs its own matching appointment and delegation tuple.
- The catalogue records all 26 distinct construction roles and their allowed
  Company, Project, Tender or Contract contexts. It is not a permission
  catalogue. Privileges and role possession alone do not administer grants.
- Issue, demonstrable narrowing and removal retain a historical source grant;
  denied commands have no committed audit/outbox success effects. Removal
  rechecks actor authority, not target eligibility or consent. Committed audits
  bind actor, target, reason, previous/next scope, effective time and source
  version to the outbox event.
- A connected proof applies grant status changes to accepted v3 Design facts and
  uses its existing complete-grant predicate: revocation denies and an
  independent valid grant still permits access.

## Boundaries

Company invitation events use an additive company-capable domain event; no
project ID is fabricated and the existing human event-v2 envelope remains
unchanged. Token transport, lifetime, resend, recipient-verification mechanics,
acceptance replay response, protected-administrator approval, lifecycle,
subscription-expiry administration, Communications adaptation/delivery, JWT,
SQL atomicity and concurrency are unresolved. This fixture does not claim live
authorization, transactions, delivery or UI behavior.

## Supported criteria

The rows below identify source provenance and the limit of this synthetic
contract proof. They do not mark the complete product acceptance criteria Done.

| Source criterion | Evidence in this slice | Limit |
| --- | --- | --- |
| Approved PL-01.4A §5 | Fixed-purpose own-company invitation and acceptance create/reuse one membership without a project grant; another-company membership conflicts. | Partial contract proof; transport, recipient-verification mechanism and live account behavior remain unresolved. |
| BA-C01 AC3–4 | One Consultant company can hold separate Design and Execution appointments and grants; company membership alone grants no other party's records. | Partial synthetic proof; live interface/API record isolation remains unverified. |
| BA-C02 AC1,4–5; PL-01.4A §6 | Versioned issue/narrow/revoke facts and a connected v3 Design read: revocation removes this grant's access, while a separately valid grant can still permit the read. | Partial synthetic proof; live change propagation and cross-role combined-grant enforcement remain unverified. |
| BA-C02 AC5; DEC-24 | An authority command needs one complete company/project/tender/contract/time tuple; the connected v3 read reuses its complete-grant predicate rather than combining partial scopes. | Discipline, phase and record-state checks rely on the accepted v3 grant predicate or later access policy; this evaluator does not prove all dimensions. |
| Approved PL-01.4A §3; PL-01.4C §§2,5 | One current Owner delegation tuple binds actor, target role, company and scope; ordinary self-grant and self-expansion are denied. | Partial synthetic proof; protected-administrator approval remains unresolved. |
| PL-01.4C §§1,3,6 | Tender participation and draft-contract signing grant examples may precede contract or Site activation. | These grants do not satisfy later signing, handover or Site business gates. |
| BA-C02 AC6–7; DEC-24 | Record-level duty denial overrides permissive grants; Billing Administrator and Platform Operator privileges confer no construction permission. | Inherited access-policy requirements outside this grant-change evaluator; no fresh full-criterion proof. |
| BA-C03 AC1–2/4–6 | Rival-contractor isolation, authorised Owner/Execution Consultant collaboration, dependent Design/shop duty conflict, own-submission/conflicting-decision denial, and cross-company subscription/revocation independence. | Inherited requirements outside this slice; the draft-signing and alternate-grant examples do not prove them. |
| BA-C04 AC1–3 | Source-derived audit actor/target, reason, old/new scope, effective time and source version; matched outbox and denied-command no-effect rule. | Partial contract proof; role/IP completeness, linked correction, persistence and audit immutability remain unverified. |
