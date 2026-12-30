# Spec 370: Accounting, parts 1 to 6

Owner decisions, 23 Dec 2026: connect to the company's own accounting system first; one Excel file; contractors first;
the Site Manager sees percentages only; parts 1 to 6 are in today's price; the job is called "Accountant" (المحاسب).
Design: `status/design-accounting.html`. Not included: bank matching, hand-written entries, month closing, reports (parts
7 to 10), foreign currency, e-invoicing, depreciation. The app never moves money and never fills in or suggests a tax rate.

## Privacy

- Everything belongs to one contractor company. Every other company, the project owner and consultant included, gets 404.
- Nothing is written to a table the project activity log reads, nor sent to the AI helpers, team chat, search or exports.
  Accounting keeps its own `accounting_events`, without amounts.
- The bell carries no amounts.

## Who does what

| Person | Where | May |
|---|---|---|
| Accountant (new, `contractor-accountant`, company-wide, permission `accounting.books.keep`) | all | starts the books, edits the list, enters bills, payments, certificates' split, petty cash, makes the file |
| Contractor Director | their contracts, head office, outside projects | approves the accounts list, bills and budgets, sets the limit, sees cost and profit |
| Contracts Manager (reached through the tender the contract came from) | those contracts | writes budgets, approves bills up to the limit, sees cost and profit |
| Site Manager, Site Engineer | their contracts | only the petty cash they hold; the Site Manager also sees whole percentages |

Nobody approves what they entered. Company administrators get nothing from being an administrator.

## Rules

Money is whole piastres. Only EGP. All commands lock the company's books row, so two people cannot do one step twice.

1. **Accounts.** The Accountant writes the codes in one form; the Director is asked to approve once the first code is in. Starting the books needs a start date and creates a list in both languages. Names and codes can change;
   cost accounts can be added under a cost line (materials, labour, equipment, subcontractors, site expenses, head
   office). Any change makes the Director's approval out of date. The starting list still needs an accountant's check.
2. **Bills.** Supplier bill or monthly wages total (until HR payroll exists). For one project or for head office. Lines
   (account + amount) + VAT − deduction = to pay; VAT and deduction are typed from the paper. Same supplier + same number
   is refused. Sending a supplier bill needs the paper, and "as ordered" and "arrived" ticked or a written reason.
   Above the company's limit, or with no limit set, only the Director approves. Below it, also the Contracts Manager or
   another Accountant. Payments (transfer or cheque) may be partial, never above what is left. An approved bill or a
   payment is never edited: it is cancelled with a reason, which writes the opposite entry.
3. **Money due.** Approved certificates appear by themselves, with due date and receipts the contractor confirmed. The
   split (work, VAT, retention, advance, deduction) is automatic when the app's own sum equals the approved amount.
   Otherwise the Accountant types it, and it must add up exactly. A certificate approved with payment
   rules (spec 363) brings its own saved parts, and nobody can change them. Certificates of clients outside the app are added by hand on an "outside project".
4. **Petty cash.** One float per holder and contract. Should be in hand = given − returned − receipts not refused.
   Receipts work without a signal. Approval without a photo needs a reason. A count shows the difference and changes nothing.
5. **Cost.** The budget has five lines, each with what was already spent before the start. The Contracts Manager writes it
   (or an Accountant), the Director approves it, a change is a new version. Spent = approved bills and petty cash.
   Work done = value of work on approved certificates ÷ signed contract value. "Ordered, not billed" is not counted: nothing reads Purchasing's orders yet, and the page says so.
   The Site Manager's answer holds whole percentages and no amounts.
6. **File.** All entries from the start date up to the end of the month that were not sent before. Refused while the list
   is not approved, a used account has no code, or a certificate has no split. Making it locks the entries and copies
   codes and names, so the same file can be downloaded again. Later corrections go in the next file.

## Must be tested

Every entry balances; the design's example to the piastre; duplicates; own approval; limits; part payments; cancel after
sending; split that does not add up; petty cash sums and repeated sends; percentages only for the Site Manager; a file is
never sent twice; every outsider gets 404; a director of one contract does not see another contract.

## Joined with the live payment certificates (30 December 2026)

- Approved advances, returned retention and settlements appear in Money due and in the monthly file, each once.
- Where the owner approved a different amount than the certificate came to, the difference waits in its own account
  ("Certificate amounts not settled") and leaves it when a settlement is approved. A settlement is never new income.
- Money the contractor confirmed as received is written once, on the day it was received.
- A contract with payment rules adds its approved variations to the contract value. Its starting figures count as held
  retention, and only later certificates are read.

## Not confirmed by an accountant yet

The company sees these as "Check with your accountant", before starting the books and beside the monthly file. No rate, limit
or code is filled in. If an answer differs, the entry rule has to change; nothing before the answer is settled.

- Income is written when a certificate is approved, not as the work is done (`MoneyDue::certificateEntry`).
- VAT and deductions on supplier bills are written on the bill date, with typed amounts (`AccountingBills::entry`).
- Petty cash receipts without a tax invoice are accepted, with no limit.
- Store materials, the company's own machines and shared head office costs are not charged to projects.
- The names on the starting accounts list, and how long the books and papers must be kept. Nothing is deleted meanwhile.

## Two promises, and where they are kept

- Nothing is recorded until the company's own Accountant starts the books: every command goes through
  `AccountingDesk::command`, which answers `notStarted`; only `AccountingSetup::start` creates the settings row.
- The payment records are only read. `tests/Support/WatchesAccountingWrites.php` watches every accounting request of the tests and
  fails on a change outside `accounting_*`; `AccountingPromisesTest` compares every other table before and after.
