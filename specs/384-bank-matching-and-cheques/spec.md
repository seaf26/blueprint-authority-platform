# Spec 384: Accounting part 7, bank matching and cheques

Owner request, 30 December 2026. Design: part 7 of `status/design-accounting.html`. Builds on spec 370. Not included:
hand-written entries, month closing, reports (parts 8 to 10), a live link to a bank, more than one bank account, cheques
received from clients. The app moves no money, fills in no tax rate and no legal number.

## Who does what

| Person | May |
|---|---|
| Accountant | writes the starting bank balance, uploads a statement, accepts pairs, enters what is missing, sends it for confirmation |
| Another Accountant, or a Contractor Director | confirms or sends back. Nobody who uploaded, answered a line or sent it can confirm it |
| Contracts Manager, site people | nothing here |
| Every other company | 404 |

A Director answers for their own contracts. The totals belong to the whole company, so a Director sees them. Rows of a
contract they do not direct are added up in one line without names.

## Rules

1. **Start.** The Accountant writes the bank balance of the company's own books at the end of the day before the books
   start here, and each payment or cheque that was already in those books but not yet at the bank. This writes no entry. It can
   change until the first statement is confirmed. It adds three accounts (bank charges, bank interest, bank amounts to
   sort out), so the Director approves the list again.
2. **Upload.** Excel (.xlsx) or CSV, read in the browser. The file itself is never sent or kept. The page shows every row
   as it was read, marks the doubtful ones, and nothing is saved until the Accountant says so. Opening balance + rows =
   closing balance, to the piastre, or it is refused.
3. **Never twice.** Rows that were already imported are left out, also when two files overlap or were renamed. A saved
   row that comes back in other words (the bank's other language) is recognised by its day and amount and refused. Rows
   before the books started are left out. What is new must continue from the last closing balance. One statement is open at a time.
4. **Account number.** A bank name and at most the last four digits. Any number of nine digits or more in a row's text is
   cut to its last four before it is saved, unless it is the reference of a payment the company recorded. No
   account number, text or amount goes into history, notices or logs. The file name is not kept.
5. **Pairs.** A pair needs the exact amount. One line may cover several recorded payments; a recorded payment is paired
   once, which the database also guards. The app suggests: "sure" when the number also matches, "check" when only the
   amount does, nothing when more than one fits. A suggestion counts for nothing until the Accountant accepts it.
6. **What is left over.** A recorded payment that is not on the statement stays as "not cashed yet". A line nobody entered is
   either entered in its own place (a bill payment, petty cash) or answered here with an account: a head office cost, bank
   interest, VAT or deductions handed over, or "to sort out" with a note. Its entry is written when the statement is confirmed.
7. **The two balances.**
   Bank: closing balance + money not cashed or not arrived yet = corrected balance.
   Books: bank account in the books at that day + lines to enter + pairs the books date later = corrected balance.
   Sending and confirming need every line answered and a difference of exactly 0. The confirmer confirms the figures on
   the screen: if the books changed meanwhile, the page asks to look again.
8. **After confirming** nothing in the statement changes, and a payment seen by the bank cannot be undone.
9. **Dated cheques.** A cheque payment may carry a later date. Until that day the bill stays unpaid, the promised amount cannot be paid
   a second time, and the entry carries that date. The monthly file never holds an entry dated after today.

## Must be tested

The design's example to the piastre; the same file, a renamed file and an overlap; a missing row; a gap; pairs that
differ; one item in two lines; own confirmation; confirmation after the books changed; the charge entry written once and in the
monthly file; long numbers cut in every saved text; a dated cheque before, on and after its day; undoing a paired
payment; a Director of one contract; every outsider gets 404.
