# Payments and closeout candidate contracts

## Brief

PL-01 phase slice on `codex/pl-01-payments-closeout-contracts`, base
`72a7f2710337aacad6da0530deb4e76c82d3b1a8`.  This slice owns only the
payments/closeout schemas, fixture, standalone OpenAPI, validator/tests and this
spec folder. It is a proposed engineering contract, not HTTP/runtime, finance,
bank, signature, ledger, or legal-effect implementation.

## Confirmed business rules exercised by this contract candidate

- Own-contract accepted A/B IR evidence, remaining quantity and the exact
  FileVersion pin control a synthetic IPC claim. C/D, rival contract/company,
  unsupported and consumed quantities are denied. A Grade B warning remains
  visible. QS cannot certify above the locked submitted quantity.
- Current scoped grants, an effective Execution Consultant appointment, and
  separate QS, RE and Owner actors bind the same IPC business version. First RE
  certification fixes the clock origin; an identical retry preserves result,
  event and clock. Owner CEO or separately authorised Finance approval is an
  unpaid instruction.
- Supplied verified bank records with positive amount, date, unique reference,
  exact IPC and immutable evidence pin produce 40/100 Partially Paid and
  100/100 Paid. Receipt is a separate dated event. These are downstream contract
  shapes; this candidate performs no real bank verification or transfer.
- A requested advance recovery is capped at the supplied remaining balance.
  Effective same-version completion permits a first retention portion before
  DLP end; final release needs DLP end and required defects closed. Same-version
  CEO and Contractor Director final signatures produce Agreed while 25 remains
  due, and financially Complete is denied.
- Approved Contractor charge is reserved for one IPC during partial payment and
  applied at full verified settlement. Pending/disputed Contractor and
  Consultant charges are excluded from that deduction; a separate synthetic
  Consultant fee adjustment is linked to its source event.

Source links: `Blueprint_Authority_User_Stories.md` BA-F01–F16 and BA-PEN08;
`DECISIONS_AND_OPEN_QUESTIONS.md` DEC-05, DEC-08, DEC-10, DEC-11, DEC-15,
DEC-21; `Blueprint_Authority_Implementation_Tasks.md` F-01–F-07, P-01–P-07,
G4–G6.

## Boundaries

Foreign Site/Contract/Penalty, bank verification, completion and final-account
records are supplied synthetic facts only. The module consumes common v1 and
event-envelope v2 internally. The proposed HTTP DTOs expose FileVersion IDs,
not object versions or checksums; a future server must resolve the full pin.
`ScopeRef.companyId` is retained as a source scope attribute, not an actor
company rule. Authorisation derives from the current grant's home `companyId`,
the project's Owner company, the contract's Contractor company and the effective
Execution Consultant appointment. Event `attribution.organisationId` is audit
metadata, not a grant. No new event type/kind, shared schema, runtime route,
provider call, legal calculation or commercial default is selected. Exact
criterion coverage and unimplemented remainder are in `verification.md`.
