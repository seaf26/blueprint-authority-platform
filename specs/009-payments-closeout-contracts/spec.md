# Payments and closeout candidate contracts

## Brief

PL-01 phase slice on `codex/pl-01-payments-closeout-contracts`, base
`72a7f2710337aacad6da0530deb4e76c82d3b1a8`.  This slice owns only the
payments/closeout schemas, fixture, standalone OpenAPI, validator/tests and this
spec folder. It is a proposed engineering contract, not HTTP/runtime, finance,
bank, signature, ledger, or legal-effect implementation.

## Confirmed business decisions and criteria

- BA-F01–F05: own-contract accepted A/B IR evidence supports a submitted,
  immutable IPC; C/D, rival-contract and consumed quantities cannot support it;
  B conditions remain visible and non-blocking; QS cannot exceed submitted
  quantities.
- BA-F07–F10; DEC-08, DEC-15, DEC-21: current exact QS → RE → Owner sequence;
  first RE certification fixes the due-clock origin; Owner approval is not Paid;
  verified distinct positive transfers produce Partial then Paid at full
  settlement; receipt is independent.
- BA-F11–F16; DEC-10: approved, IR-supported VO inclusion; bounded advance
  recovery; once-only retention; CEO-countersigned completion; configured DLP
  and required-defect conditions; CEO+Contractor Director same-version final
  agreement and settlement are distinct.
- BA-PEN08; DEC-11: eligible Contractor charges reserve on Owner-approved IPC,
  apply only once at full paid; pending/disputed/Consultant charges stay out of
  Contractor deductions; Consultant fee ledger stays separate.

Source links: `Blueprint_Authority_User_Stories.md` BA-F01–F16 and BA-PEN08;
`DECISIONS_AND_OPEN_QUESTIONS.md` DEC-05, DEC-08, DEC-10, DEC-11, DEC-15,
DEC-21; `Blueprint_Authority_Implementation_Tasks.md` F-01–F-07, P-01–P-07,
G4–G6.

## Boundaries

Foreign Site/Contract/Penalty records are supplied facts only. The module
consumes common v1 definitions and event-envelope v2 and only specializes the
existing two event forms. No new event kind/type, shared schema, legacy v1 event,
runtime route, generic CRUD, provider call, legal calculation, or commercial
default is selected.
