# Spec 374: telling people about the newer payment steps

Parts 3 to 6 of [spec 363](../363-payment-certificate-money/spec.md) went live without notices, so nobody was told when something
waited for them. Each step below now puts a notice in the bell of the next person, and tells the person who sent it
what happened. Home lists the same work, and the optional 08:00 e-mail counts the notices by title.

## Who is told what

"Acts" means the notice asks for something. "Knows" means it only gives the result. The person who took the step is
never told about it.

| Step | Acts next | Only knows |
|---|---|---|
| Advance, settlement or returned retention approved | Owner Finance: record the transfer | Contractor Director |
| Bank transfer recorded | Contractor Director: confirm receipt | – |
| Receipt confirmed | – | The person who recorded the transfer, and the person who approved the payment |
| Variation claimed | Quantity Surveyor: check | – |
| Variation claim checked | Resident Engineer: certify | The person who claimed |
| Variation claim certified | Owner CEO and Owner Finance: approve | The person who claimed |
| Variation claim approved | Owner Finance: record the transfer, when there is something to pay | The person who claimed |
| Variation claim sent back | The person who claimed: read the reason, claim again | The Quantity Surveyor and Resident Engineer who had passed it on |
| New payment rules prepared (contract already signed) | Owner CEO: confirm or refuse | – |
| Rules confirmed by the Owner CEO | Contractor Director: confirm or refuse | The person who prepared them |
| Rules confirmed by the contractor (now in use) | – | The person who prepared them, and the Owner CEO |
| Rules refused | – | The person who prepared them; the Owner CEO too when the contractor refused |
| Rules withdrawn | – | Owner CEO; the Contractor Director only if the Owner CEO had confirmed |

Two steps start by themselves, so nobody's action can send a notice: the advance becoming due when the contract is
signed, and retention becoming due after completion. Both appear on Home as "Payments to approve".

## Rules

- **Saved with the step.** The notice is written in the same save as the step. A step that fails tells nobody, and a
  repeated request tells nobody twice. It does not use the message relay.
- **No amounts** in any notice or Home row, in either language.
- **Only people who may open the page.** This is checked when the notice is sent and again every time it is listed or
  opened. A person whose role ends loses the notice too.
- **The contractor never hears of rules the Owner CEO has not confirmed**, including when they are refused or withdrawn.
- **Reader's language.** The words are chosen when the notice is read, not when it is sent.
- **No notices for old records.** Work already waiting before the release appears on Home, not in the bell.
- An approver is not asked to record the transfer of a payment they approved.

## How it works

- `PaymentStepNotices` offers the step to everyone who might be next. One of two resolvers then decides, per person,
  whether they get a notice, which one, and the page it opens: `ContractPaymentStepNoticeResolver` (advance,
  settlement, retention, rules) and `VariationClaimStepNoticeResolver` (variation claims).
- The source of a notice is the step's own audit row, so no table or migration was added.
- The web keeps all 16 titles and their allowed pages in `lib/notifications/payment-step-notices.mjs`. The bell, the
  project list and the link opener read that one file. A test compares it with the e-mail titles.
- Home reads three more records per active contract (payments, variations, rules), side by side, under the same
  contract limit as before.

## Repaired on the way

The notice "The Owner recorded a decision on your payment claim" carried an address the web refused. After an owner
approved an ordinary claim, the contractor's whole project notice list showed "unavailable". The web now accepts it.

## Defaults chosen (owner may change)

1. No catch-up notices for work already waiting on the live site.
2. Notices stay in the list after the work is done, like the older ones. Home drops the row at once.
3. All Owner Finance people on the contract are told, not one named person.
4. The approver is told when the money arrives, not at each bank transfer.
5. Certificates for ordinary (not variation) claims still do not tell Finance to record or the contractor to confirm.
   They belong to the older steps and were left as they are.
