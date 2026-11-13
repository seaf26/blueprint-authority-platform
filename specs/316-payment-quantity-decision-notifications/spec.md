# Payment IPC quantity review notifications

## Goal

Notify the correct participant when a payment decision moves to the next
reviewer: the Contractor when the Quantity Surveyor records a decision or the
Resident Engineer records its certification, and the exact Quantity Surveyor
when the Resident Engineer returns the claim for further review. The Owner
account that raised a payment quantity dispute is also notified when the
Resident Engineer records the immutable response. The Contractor claim
submitter is notified when the Owner records its exact claim instruction.
Notices use the existing durable project notification store and live stream.

## Behavior and limits

- The QS decision transaction records a notification using the same committed
  workflow event ID, exact decision ID, and decision business version.
- The RE certification and return transactions each record a notification
  using their committed workflow event ID and exact immutable source ID/version.
- The RE dispute response transaction notifies only the Owner account that
  raised that exact dispute, while the same dispute, response, claim, Contract,
  and current Owner authority remain valid.
- The Owner instruction transaction notifies only the awarded Contractor's
  original claim submitter, after its exact QS/RE/claim/Contract sources and
  current scoped `contract.read` access resolve.
- The source resolver re-reads the exact decision, IPC claim, Contract, current
  submitter account, awarded Contractor company, and current `contract.read`
  permission. A changed source or revoked/inactive recipient suppresses the
  notice.
- The RE return resolver targets only the exact QS account that recorded the
  source decision and rechecks its current execution appointment and
  `payments.ipc.qs-certify` grant. The RE certification resolver targets only
  the original claim submitter with current Contract read access.
- QS decision, RE certification/return, and Owner instruction notices target
  the same-project Contract payments workspace anchored to the exact
  claim-history card. The RE dispute response notice targets the same-project
  Contract payments workspace anchored to its exact Owner dispute-history card,
  `#ipc-owner-dispute-{disputeId}`. The UI uses fixed English/Arabic text and does not
  show a quantity, reduction reason, amount, payment status, or file metadata
  in the notification.
- The payments route resolves only those fixed payment-history fragment forms
  after hydration. If the exact async history card is not present at the
  browser's initial hash lookup, the UI observes for that card once, then
  scrolls and moves focus to it. Claim and Owner dispute history cards accept
  programmatic focus and retain their locale-specific direction.
- The immutable Contractor claim history remains the authoritative source for
  the decision details. Existing access checks and sealed financial data
  behavior are unchanged. No transfer, payment eligibility, or email behavior
  is added.

## Acceptance evidence to collect

- [ ] Isolated-MySQL test: one exact notice is created for the claim submitter
  alongside the QS decision and its outbox event; retry creates no duplicate.
- [ ] Isolated-MySQL tests: RE certification, RE return, Owner dispute
  response, and Owner instruction notices use their
  exact event, source, recipient, and claim target; wrong or revoked recipients
  are omitted, and notification copy exposes no comments or quantity data.
- [ ] Current recipient with exact Contract read access sees the fixed code and
  exact payments/claim target; response contains no quantity or amount fields.
- [ ] Wrong recipient, revoked access, inactive account, changed decision, and
  wrong-project source receive no notice.
- [ ] OpenAPI and API route inventory validate the notification code and target
  pattern; Web adapters reject a mismatched project or unsafe target.
- [ ] English/Arabic authenticated Contractor walkthrough confirms live
  delivery, navigation to the exact history card, read controls, RTL layout,
  and empty/denied behavior.
- [ ] Independent source review and owner review of the exact verified result.

No checks have been run for this implementation checkpoint. PL-16, F-02, and
W-05 remain open until the coordinated verification and review pass.

## W-05/PL-16 older claim notice deep link — 2026-11-13

Task brief: the fixed `#ipc-claim-{id}` resolver can only focus cards that the
Contractor's currently loaded 50-item history page has rendered. Owned files
are the Contractor claim-history component, its existing deferred hash
navigation regression source, and this spec. Preserve the current
Contractor-history endpoint, page-size/authority checks, list rendering, and
notice target allowlist. Follow sequential pages only while the exact target
claim remains absent and `hasNext` permits another bounded page; stop on a
match, exhaustion, or request/response error. Allowed checks: source syntax
parsing and `git diff --check`; do not run the regression or other tests.
Starting revision: `254ecf6428616b73a7f8db95181f52ab56490858` on `dev`, matching
`github/dev`. Preserve untracked `tmp/`. Next dependency: coordinated Web
verification, browser walkthrough, and independent review.

Implementation checkpoint: the Contractor history now recognizes only the
fixed UUID claim fragment and requests the next existing 50-item page while
that exact card is absent and the response says `hasNext`. It stops when the
card renders, pagination is exhausted or bounded, or a page/size/continuation
response is malformed. Authorization denial retains the existing hidden state;
HTTP and network failures retain the existing unavailable state. The existing
resolver then focuses and scrolls the rendered card once. Added a
deferred source regression for target validation, page advancement and stop
guards, error/exhaustion handling, and focus ordering. Authorization, list
content, endpoint, and notification target validation are unchanged. The
source regression and application tests were not run. `node --check
apps/web/scripts/payment-history-hash-navigation.test.mjs`, TypeScript TSX
syntax parsing of `contractor-ipc-claim-history.tsx`, and `git diff --check`
passed. Browser walkthrough and independent review are deferred; W-05, PL-16,
and F-02 remain open pending the coordinated pass.

## Review correction — bound automatic deep-link lookup — 2026-11-13

Independent review found that using the API's one-million-page ceiling for
automatic lookup could turn an absent but well-formed claim fragment into up
to one million sequential authenticated requests. The Contractor history now
automatically checks at most 20 pages (1,000 claims). At that limit it shows a
localized English/Arabic message and leaves the existing Next control enabled
for deliberate manual search. If pagination exhausts sooner, it states that
the linked claim is not in this Contract's history. This does not change API
pagination, authorization, or the exact-card focus behavior. Regression
source now checks the automatic cap and both localized messages. Tests remain
deferred to the coordinated bulk pass.

## W-05 / PL-16 delayed payment history fragment — 2026-11-13

Task brief: W-05/PL-16 UI gap; owned files are the payment route, its three
anchored history cards, the focused hash resolver, its deferred Web regression
source, and this spec. Required contracts are the existing payment notification
target allowlist and async claim/Owner history cards. Base revision was
`565f3113af173d5a1d5799337278759a1b79297b`; allowed checks are syntax parsing
and `git diff --check`. Next dependency is the coordinated Web verification,
browser walkthrough, and independent review.

Added a fixed-pattern post-hydration hash resolver for claim and Owner dispute
history fragments. It observes async panel rendering until the exact matching
card exists, focuses and scrolls that card once, and ignores other fragment
shapes. The cards are programmatically focusable with a visible ring and retain
the existing English/Arabic language and direction attributes. The notice
paths, BFF allowlist, authorization, and payment data are unchanged. Added a
deferred Web regression source for delayed appearance, one-shot focus/scroll,
and EN/AR direction compatibility. Only syntax parsing and `git diff --check`
are permitted for this checkpoint; no tests, lint, typecheck, build, browser,
DB, validators, or Notion update were run. PL-16, F-02, and W-05 remain open.
