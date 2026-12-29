# Spec 363: Full money on the payment certificate (advance, retention, variations, VAT, deductions)

Status: owner accepted all 8 design choices on 22 Dec 2026. Last two choices (sections 6 and 9) accepted 23 Dec 2026.
**Parts 1, 2 and 3 are live since 27 Dec 2026 (release 800163ea).** Parts 1 and 2 were checked on screen 23 Dec 2026, part 3 on 27 Dec 2026, in English, Arabic and at phone width. **Part 4 is live since 27 Dec 2026 (release de75c427)**, checked on screen in the test copy before release. **Part 5 is live since 28 Dec 2026 (release 922085ad)**, checked on screen in the test copy before release. **Part 6 is live since 28 Dec 2026 (release a27707a1)**, checked on screen in the test copy before release. All six parts are live.
Waiting for: 3 tax answers from the owner's accountant (section 8).
Mock-up: `status/payment-money-design.html` in the main project folder. Every percentage in it is a round example.

## 1. What the app does today

- The preview (`IpcMoneyPreview`) works out certified quantity × contract rate, less the contract's retention percentage.
- The owner then types the amount to pay by hand, with an evidence file (`SetIpcApprovedPayable`).
- There is no advance payment, retention limit, retention release, VAT or deduction.
- An approved variation order cannot be paid.
- Certificates have no number.

## 2. Owner decisions (22 Dec 2026)

1. **Advance recovery**: the same percentage from every certificate until the advance is all back.
2. **Retention limit**: optional. Each contract sets one or leaves it empty (no limit).
3. **Retention returned at completion**: each contract sets its own percentage.
4. **Different amount**: the owner may approve an amount other than the calculated one, with a written reason that the
   contractor sees.
5. **Who sees the money**: owner approvers, Resident Engineer, Quantity Surveyor and this contractor's managers.
6. **Variations**: paid by % done, certified by the Resident Engineer, never above the approved value.
7. **Variation work started before approval**: payable once both approvals are recorded.
8. **Contracts already signed**: the owner proposes the rules and the contractor confirms them before the next
   certificate. Until then the contract keeps today's way of working.

Unchanged from spec 009: recovery never exceeds the advance; the first retention part may be returned from completion; the
rest only after the defects period with all defects closed; penalties stay out of the deductions.

## 3. Contract payment rules

One set per contract. Stored in basis points and piastres, never as floating point numbers.

| Rule | Allowed values |
|---|---|
| Advance payment | 0–100% of the signed contract value (signed BOQ, variations not included) |
| Advance recovery | 0–100% of the value of work; must be above 0 when there is an advance |
| Retention | 0–20% of the value of work (today's field and limit) |
| Retention limit | empty (no limit), or 0–100% of the signed contract value |
| Retention returned at completion | 0–100% of the retention held |
| VAT | "No VAT on this contract", or a rate |
| VAT base: before or after advance recovery | must be answered when there is VAT |
| VAT base: before or after retention | must be answered when there is VAT |
| Deductions | none, or a list; each has a name (EN and AR), a rate, and a base: value of work, or after recovery and retention |

- **Nothing is pre-filled** for VAT or deductions, and the app never suggests a tax rate.
- An invalid percentage is refused with a message. It is never treated as 0.
- The rules are refused if a certificate could come out below zero (recovery + retention + deductions above 100%).
- Any change to the draft after a signature makes that signature out of date. The same party can then sign the new content; only signatures on the current content count.
- With no advance, recovery is saved as 0.
- **New contracts**: the Procurement Manager fills the rules in the contract draft. They become part of the content both
  sides sign (`contentDigest`), so changing one after a signature makes that signature out of date, as with other terms.
  Missing rules block signing.
- **Drafts already signed by one side on release day** finish under today's way, and may then use section 7.

## 4. The calculation

Everything is worked out **to date**, then the earlier certificates are taken off. Limits and rounding then always agree.
Each line is rounded half-up to a whole piastre (`App\Support\Money`).

To date, for this certificate and every one approved before it:

1. BOQ work = certified quantity × contract rate, line by line.
2. Variations = approved value × certified % done.
3. **Value of work** = 1 + 2.
4. Advance recovery = value of work × recovery %, at most the advance paid.
5. Retention = value of work × retention %, at most the retention limit.
6. **After recovery and retention** = 3 − 4 − 5.
7. VAT = rate × (3, less 4 if the base is after recovery, less 5 if the base is after retention).
8. Each deduction = its rate × its base (3 or 6).
9. **To pay, to date** = 6 + 7 − all of 8.

This certificate = to date − the same line on the previous approved certificate.

### Worked example (also the first automated test; the rates are examples)

Contract EGP 40,000,000. Advance 10%, recovery 10%, retention 10%, limit 5%, VAT 10% on the value of work, one deduction
of 2% on the value of work. This certificate adds EGP 3,000,000 of BOQ work and 50% of a EGP 1,000,000 variation.

| EGP | Before | This certificate | To date |
|---|---:|---:|---:|
| BOQ work | 12,000,000 | 3,000,000 | 15,000,000 |
| Variations | 0 | 500,000 | 500,000 |
| Value of work | 12,000,000 | 3,500,000 | 15,500,000 |
| Advance recovery | −1,200,000 | −350,000 | −1,550,000 |
| Retention | −1,200,000 | −350,000 | −1,550,000 |
| After recovery and retention | 9,600,000 | 2,800,000 | 12,400,000 |
| VAT | 1,200,000 | 350,000 | 1,550,000 |
| Deduction | −240,000 | −70,000 | −310,000 |
| **To pay** | **10,560,000** | **3,080,000** | **13,640,000** |

## 5. Certificate steps

The path stays as today: contractor claims → Quantity Surveyor checks → Resident Engineer certifies → owner approves →
Finance pays → contractor confirms receipt. The due date stays: certification date + the contract's payment period.

- **Approve this amount** (Owner CEO or Owner Finance, `ipc.owner-approve`, not someone who claimed, checked or certified
  it). The server works the amount out again while holding the contract row. If it differs from what was on screen,
  nothing is saved and the person is asked to look again.
- The full calculation is **frozen** with the approval: every line, rate and base, and the rules version. Later changes
  never alter it. It replaces the evidence file that is required today; a file may still be added.
- **Approve a different amount**: needs an amount and a reason; a file is optional. The calculated amount, the approved
  amount, the difference and the reason are all kept, and shown to everyone who may see the money.
- **Certificate number**: given in order of approval. Before approval the screen shows the next number.
- If the calculated amount is 0, the certificate is recorded as "nothing to pay" and no payment is asked for.

### Variations on a certificate

- A variation can be paid when both approvals are recorded (RE scope and Owner CEO value) on its current version.
- Today its value is stored as text with a free-typed currency. It can be paid only if the currency is the contract's and the
  value has at most 2 decimals. Otherwise it must be revised and approved again; the app does not guess.
- The contractor gives a % done **to date**. The Resident Engineer certifies a % before certifying the claim. It cannot be
  lower than last time or above 100%.
- A claim with variations only, and no BOQ line, must be possible.
- Work left out of the contract needs no line here: that quantity is never claimed.

## 6. Advance payment and retention release

These are payments of their own, not certificates. Both use the existing pattern: owner approves (CEO or Finance), a
different Finance person records the verified transfer, the Contractor Director confirms receipt.

**Advance**
- Amount = advance % × signed contract value. A guarantee letter may be attached (optional).
- (Owner accepted 23 Dec 2026.) If the contract has an advance, the first certificate cannot be approved until the advance is fully paid. The screen says
  so and links to it. This stops a large catch-up recovery later.
- If VAT is worked out **after** recovery, VAT is paid with the advance. If **before**, it is not. One setting drives both,
  so VAT on the advance is never missed or charged twice.

**Retention release**
- First part opens when the completion certificate is in force (issued, countersigned, defects period set). Amount =
  completion % × retention held that day.
- The rest opens when the defects period has ended **and** no defect is open. Amount = everything still held.
- Work certified between the two parts still has retention taken; it is returned with the second part. After the
  second part no more is taken. The limit counts all retention ever taken, not only what is held now.
- If VAT is worked out **after** retention, VAT is paid with each release. If **before**, it is not.
- The owner always approves a release. Nothing is released automatically.

**Deductions on both**: a deduction worked out on "after recovery and retention" is also taken from the advance and from
each release, for the same reason as VAT. One worked out on the value of work is not: it was already taken in full.

## 7. Contracts already signed

1. The Procurement Manager prepares the rules and the **starting figures**: value of work so far, advance paid, advance
   recovered, retention held.
2. The Owner CEO confirms, then the Contractor Director confirms, with the same exact-content check as signing. Either may
   refuse with a reason.
3. The rules apply from the next certificate approved. Old certificates are never recalculated: percentages apply only
   to work after the start, while the advance and retention limits count the starting figures too.
4. A later change of rules uses the same steps and makes a new version. The app then fills the starting figures itself.

## 8. Tax answers needed from the accountant

The screens can be built without these. A real contract must not use VAT or deductions until they are answered.

1. The VAT rate, and whether it is worked out before or after advance recovery, and before or after retention.
2. Whether VAT is due when the advance is paid, or as it is recovered. This must agree with answer 1 (section 6).
3. Which deductions apply (withholding tax, social insurance, stamp duty, others), with each rate and base.

## 9. Difference after a different amount (owner chose A, 23 Dec 2026)

**After a different amount is approved, does the difference come back on the next certificate?**
Example: calculated 3,080,000, approved 2,900,000.
- **A (chosen)**: no. The 180,000 stays listed as "not settled" until the owner settles it by another approval with a reason.
- B: yes. The next certificate adds it back by itself.

Suggested because B would quietly undo the owner's decision a month later.

## 10. Who sees the money

| Sees amounts | Role |
|---|---|
| Owner approvers | Owner CEO, Owner Finance |
| Consultant | Resident Engineer, Quantity Surveyor of this contract |
| This contractor's managers | Contractor Director, Contractor Site Manager |

- **This is narrower than today.** Anyone in the owner's or contractor's company who can read the contract can see the
  approved and paid amounts now. After this, others (for example the Owner Project Manager, auditor and contractor site
  engineer) see the certificate's stage without amounts. The payment CSV and the accounting file follow the same rule.
- The people who prepare or sign the rules see the rules and starting figures, not the certificates.
- Notifications, the daily email, Ask your project and the other AI helpers carry no amounts.
- No new permission names: access comes from the roles above, so nobody has to be given a role again.

## 11. Data and API

- New tables (names may change in the build):
  - `contract_payment_rules`: versions, with the deductions as JSON on the row (built);
  - `contract_payment_rule_proposals` and `contract_payment_rule_answers`: part 6, proposed rules with starting figures, and each party's answer;
  - `payment_certificate_calculations`: one frozen calculation per approved certificate, with number, calculated amount,
    approved amount and reason;
  - `payment_ipc_claim_variation_lines`: % claimed and % certified;
  - `payment_contract_payables`, with transfers and receipts: the advance and the retention releases.
- Saved calculations, confirmations and payments are never edited or deleted. This is enforced in code: **no triggers**,
  because the live database refuses them and the deploy fails.
- `payment_ipc_claim_approved_payables.evidence_file_version_id` becomes optional.
- New routes go in a new file, `contracts/openapi/payments-money.yaml`. `phases/payments-closeout.yaml` is locked and is
  **not** edited. Its variation answer always says payment is unavailable, so the new screens read payment status from the
  new route. The payment position answer requires a paid amount, so people who may not see money are refused that route and
  get the certificate's stage from the new one.
- The rules in a contract draft go in `contract-signing.yaml`, which is not locked.

## 12. Screens (English and Arabic equal)

- **Contract draft**: a "Payment rules" section with a live example of the effect.
- **Payments**: the certificate table (before, this certificate, to date), the amount to pay with both approve buttons,
  and the steps. Numbers line up by their last digit in both languages. On phones each line shows its three figures
  stacked.
- **Advance and retention**: recovered and left, held and limit, and the release cards with what is still missing.
- **Print**: the certificate prints on the company letterhead, with the same figures as the screen.
- A blocked button says why and links to the fix (spec for blocker help, 17 Dec).

## 13. Build order

1. Payment rules in the draft, signing, and the calculation with its tests.
2. Certificate screen, both approvals, numbers, who sees the money, print.
3. Advance payment.
4. Variations on certificates.
5. Retention release.
6. Rules for contracts already signed.

Parts 1–3 go live together: rules that are signed but not used by certificates would mislead people. Parts 4–6 can follow one
by one. Contracts without rules keep working exactly as today throughout.

### How part 2 was built (23 Dec 2026)

Working choices made while building; the owner has been told, and can change them:

- The running "not settled" total is shown on the contract's Payments page to everyone who sees the money. It is settled by
  approving a later certificate at a different amount with a reason. Settling it without a next certificate comes with the
  contract payments in part 3.
- A higher amount than calculated is allowed, with a reason; the screen says how much higher it is.
- A different amount of 0 is refused. To refuse the work itself, the owner disputes the claim.
- Who sees the money (section 10) applies to every contract, also those without rules, and to the CSV and accounting files.
- The Resident Engineer and Quantity Surveyor see the amounts but still cannot download the bank transfer files.
- The printed certificate keeps both languages of an item name, one per line; the screen shows the reader's language only.
- Certificates approved before the rules existed keep no number and are not counted in "Before". Section 7 (part 6) covers
  their starting figures.

### How part 3 was built (27 Dec 2026)

Working choices made while building; the owner has been told, and can change them:

- The page is "Advance and retention" under the contract's Payments. It holds the advance, the settlements of the "not settled"
  amount, and what has been recovered and held. The retention release cards come with part 5.
- Owner CEO or Owner Finance approves the advance or a settlement; a different finance person records the transfers; the
  Contractor Director confirms each one. A payment may be made in several transfers.
- The advance can be approved once the contract is signed, before the site is handed over.
- The guarantee letter is optional (one PDF or image). Each transfer needs at least one bank proof.
- The Resident Engineer and Quantity Surveyor see the amounts and the guarantee letter, not the bank proofs.
- A settlement needs a reason, which the contractor sees, and can be for part of the "not settled" amount.
- These steps have their own audit table (`payment_contract_audits`): the certificate audit table is tied to a claim. They show
  in the activity log.
- The next person is told by a notice since [spec 374](../374-payment-step-notices/spec.md).

### How part 4 was built (27 Dec 2026)

Working choices made while building; the owner has been told, and can change them:

- A variation is claimed on its own: one claim holds one variation and no bill-of-quantities line, so it gets its own certificate.
- Steps: the contractor's Site Engineer claims the % done to date, the Quantity Surveyor checks it (may lower it, with a reason),
  the Resident Engineer certifies it (not above the claim; a reason if it differs from the check), then the owner CEO or Finance
  approves the amount on the certificate page. Paying and confirming receipt work as for any certificate.
- The QS, the RE and, after certification, the owner can send a claim back with a reason; the contractor claims again. For a
  variation claim this takes the place of the quantity dispute.
- One open claim per variation. The % must be above the last approved % and at most 100.
- A variation claim needs what any certificate needs: signed payment rules, an active contract, the site handed over, and the
  advance paid if there is one.
- A variation with both approvals can be revised only when its value cannot be paid as written.
- The variation steps show in the activity log, and tell the next person since [spec 374](../374-payment-step-notices/spec.md).
- New table `payment_ipc_claim_variation_lines`; new routes in `contracts/openapi/payments-money.yaml`.

### How part 5 was built (27 Dec 2026)

Working choices made while building; the owner has been told, and can change them:

- The two releases are two payments of kind `retention` in `payment_contract_payables` (sequence 1 at completion, 2 the rest).
  No new table. Approval, bank transfer and receipt are the same steps, people and permissions as the advance.
- Retention counts as returned when the owner approves it, not when it is paid. Held now = taken by certificates - approved returns.
- Completion opens when the latest certificate is countersigned, its date has come and the defects period is set. The defects
  period has ended on the day after its last day, because a defect can still be reported on the last day.
- If the rest is open before the completion part was approved, everything goes back together in the last payment.
- Issuing a new certificate version closes a release that is not yet approved until the new version is countersigned.
- Any open defect on the contract stops the last payment, whichever certificate version it was reported under.
- Once the last payment is approved, later certificates take no retention. Those calculations carry `retention_closed`; earlier
  saved calculations are unchanged.
- The Completion module answers through `ContractCompletionStanding`; Payments does not read its tables.
- "Still missing" links to the Completion page, where the certificate, the period and the defects are handled.
- Approvals show in the activity log, and tell the next person since [spec 374](../374-payment-step-notices/spec.md).

Fault found and fixed on the way: two people approving a payment outside certificates at the same moment could both succeed,
because the first plain read was made before waiting for the contract row. Shown with two real connections: a settlement was
approved twice, leaving -1,000,000 "not settled". The contract row is now taken first, and the second person is asked to look again.
The advance and each release are also protected by a unique key; settlements were not. The fault was live in de75c427 and is fixed since 922085ad.

### How part 6 was built (28 Dec 2026)

Working choices made while building; the owner can change them:

- One page, "Payment rules", under the contract's Payments. The Procurement Manager prepares, the Owner CEO confirms, then the
  Contractor Director. The contractor sees the proposal only after the Owner CEO has confirmed.
- A proposal is never edited. The Procurement Manager withdraws it and prepares it again; the answers stay filled in.
  Either party can refuse with a reason.
- First rules on a signed contract ask for starting figures. An advance already paid outside the app is a starting figure, with
  an advance percentage of 0. Later changes take the figures from the app.
- Once an advance is approved or paid inside the app, its percentage cannot change. The signed retention percentage cannot change here.
- If another certificate is approved the old way while a proposal waits, its typed figures are out of date and it must be prepared again.
- Old certificates keep their amounts and show no number. Numbers start at 1 under the new rules.
- In a later change, each rule that differs shows what it was ("Was 10%"), what is new and what is removed.
- Same rights as preparing and signing a contract; no new permissions. Notices since [spec 374](../374-payment-step-notices/spec.md); the activity log
  shows each step.
- Risk, said on screen and in the manual: work already in the starting figures must not be claimed again. The app cannot detect it.

## 14. Must be tested

- The example in section 4, to the piastre.
- The recovery that reaches the advance mid-certificate, and the retention that reaches its limit mid-certificate.
- No limit; limit of 0; no advance; no VAT; no deductions; three deductions with different bases.
- Many small certificates add up to exactly the same as one large one.
- VAT and deduction totals over a whole contract are the same for each base choice once the advance is recovered and retention released.
- Two approvals at the same moment: one succeeds, the other is asked to look again.
- A different amount without a reason is refused. The contractor sees the reason.
- A variation: one approval missing, % going down, % above 100, unclear value or currency.
- Release refused: no countersigned certificate; defects period not ended; one defect open; already released.
- Starting figures: old certificates unchanged; recovery and retention stop at the right point.
- Every role in section 10, and people from another contract and another bidder, on screen, in the API and in the CSV.
- A contract without rules behaves as before; the existing payment tests still pass.

## 15. Not in this spec

Penalties, final account, price adjustment, payment for materials on site, tax invoices (e-invoicing), subcontractor
payments, and stage-based advance recovery.
