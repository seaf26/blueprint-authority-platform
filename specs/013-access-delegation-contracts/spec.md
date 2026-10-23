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
  current inviter membership; it creates/reuses one membership and no business
  grant. A different-company account produces a visible conflict, never a move
  or second membership.
- External staff nomination is a request, not authority. Grant issuance needs
  one current target-role/company/scope delegation tuple plus relevant
  nomination, tender participation, or draft-contract appointment facts.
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

| Criterion | Contract evidence | Status |
| --- | --- | --- |
| BA-C01 AC3–4 | One-company invitation acceptance and cross-company conflict; project authority is not created | Partial |
| BA-C02 AC1–5 | Complete scoped delegation tuple, current relationship facts, history-aware changes and connected v3 read proof | Partial |
| BA-C02 AC6–7 / DEC-24 | No tuple mixing/self-grant or privilege escalation; duty denials remain outside the grant-change evaluator | Partial |
| BA-C03 AC1–2/4–6 | Contractor participation, draft signing and independent-grant evidence without Site activation | Partial |
| BA-C04 AC1–3 | Source-derived audit reason, old/new scope, effective time, actor/target and source version; matched outbox; denied-command no-effect rule | Partial |
