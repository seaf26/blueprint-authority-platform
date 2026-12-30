# Spec 379: Loans and advances (HR part 6)

Requested 30 December 2026: the owner was asked "Should the HR chat carry on with those two once Leave is built?" and
answered "Yes, carry on" (build and test; commit and release need their own yes). Design: "HR in eight parts", part 6,
agreed 23 December 2026. Builds on spec 368 (people), 377 (leave: who answers for whom) and 378 (overtime: shared pages).

The app moves no money and takes nothing from a salary. It keeps what was agreed, what was paid, what came back and what
is left. Real deductions come with payroll (part 7). No legal limit comes from the app: it starts empty, the HR Officer
enters it and a director confirms it.

## Owner decisions used here

1. A person asks for an amount and a number of months. The HR Officer checks, the Contractor Director approves, the
   Accountant records it as paid.
2. The most that may be taken from a salary each month is a company setting. Without it, no plan can be approved.
3. The Site Manager is not told.
4. Nobody approves their own request. Nothing is ever readable by another company.

## How it works

- **The most.** A share of the monthly salary, an amount in pounds, or both (then the smaller counts). HR enters it, a
  director confirms it; whoever entered it cannot. A change is a new entry; the confirmed one counts until then.
- **Asking.** Amount, number of months, and a reason if the person wants to give one. One request at a time until it is
  paid; a second loan may run beside the first. HR writes the request for somebody who has no sign-in.
- **Checking.** HR sets the number of months and the first month. If the limit is a share, HR enters the monthly pay it
  is counted on. The plan is refused if any month, together with the person's other loans, takes more than the most.
- **Approving.** The same check runs again with the limit of that day. The director may send it back to HR or refuse it,
  with a reason, until the money is paid.
- **Paid.** The day the money was handed over is recorded. If that is later than planned, the plan moves with it. A
  mistake is undone with a reason while nothing has come back yet.
- **Coming back.** For each month: what was taken from the salary, or that nothing was taken, with a reason (the plan
  then runs one month longer). Money paid back by hand is entered with its day. A wrong entry is taken out with a
  reason, stays readable, and stops counting. At zero the loan is finished.
- **Above the most.** What was really taken can always be written down, after a clear warning.

## Who answers

- Checks: an HR Officer; for the only HR Officer, a director.
- Approves: a director other than the one who checked, if there is one.
- Records money: the company's Accountant or Finance; if there is none, an HR Officer; for that HR Officer, a director.

Never the person themselves. If a step would have nobody, the request cannot be sent, and the app says so.

## Who sees what (own company only; anyone else, the project owner included, gets 404)

| Person | Sees | Does |
| --- | --- | --- |
| The person | their own loans, the plan, the answers | asks, takes back until it is paid |
| HR Officer | every loan, reasons, the pay used, the limit | checks, refuses, enters the limit |
| Director | the same | confirms the limit, approves, sends back, refuses |
| Accountant or Finance | every loan and the pay used, not the reasons | records paid and paid back |
| Site Manager, colleagues, company administrator | nothing | nothing |

Reasons and the pay are encrypted. The bell never holds an amount. The project Activity Log, AI helpers, chat, search and
exports get nothing.

## Defaults chosen (owner may change)

- The live app has no Accountant for a contractor yet, so an HR Officer records money until that role exists. It then
  takes over by itself. In an owner company, Finance does it now.
- No interest and no fee: what was paid is what comes back. An advance is a loan of one month.
- HR may refuse a request, and may choose another number of months than was asked for. The person can still take it back.
- The company's only director cannot ask in the app, because nobody else could approve.
- The Accountant does not read why somebody needs the money.
- Instalments are equal, rounded up to a piastre; the last one is the smallest.

## Still open, for the labour-law adviser

1. What is the most that may be taken from a salary each month to pay back a loan: a share, an amount, or both?
2. On which pay is it counted: the basic pay, or everything the person receives, before or after tax and insurance?
3. Do loans, absence and penalties share one limit? Is a salary advance counted in the same way as a loan?
4. Must the person sign a paper for a loan and for the monthly deduction, and is an approval in the app enough?
5. May the company ask for interest or a fee? Is there a longest time for paying back?
6. If the person leaves, may all that is left be taken from the last payment, or does the same limit apply?

## Not built here

Taking instalments through payroll, showing what is left on the last payslip (part 7), advances of daily-paid workers
(their pay waits for the adviser), and changing the plan of a loan that is already being paid back.

## API (all under `/api/v1/company/loans`)

`GET /`, `GET rules`, `POST rules`, `POST rules/versions/{versionId}/commands:decide`, `POST requests`,
`GET requests/{loanId}`,
`POST requests/{loanId}/commands:check|approve|refuse|send-back|withdraw|pay|undo-paid|repay|take-out`.
