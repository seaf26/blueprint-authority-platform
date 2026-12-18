# Spec 361: AI review of opened bid prices for the tender committee (AI job 8)

Status: owner said go 18 Dec 2026; built 18 Dec 2026 (not committed, not pushed). Off unless the AI switch and key are on.
Not yet checked on screen: no practice tender has an opened bid priced on an in-app BOQ sheet, and the practice API
(localhost:18080) does not run this code yet.

## Why this spec changes two standing rules

- **AI rule (7 Dec 2026)** said the AI never sees sealed tender prices. It still never does: this job only runs
  **after the envelopes are opened** in the opening session, when the prices are no longer sealed. Before opening,
  nothing about prices is sent to the AI.
- **Award report rule (6 Dec 2026)** said no bid is ever labelled "recommended". The owner now allows the AI to name
  the bid it thinks is the better choice, shown inside the AI text **and** as an "AI's pick" badge on that bid in the
  tender bid list. This is the only exception: there is still no committee "recommend a bidder" step, the award
  report is unchanged and carries no AI text or badge, and **the CEO alone awards**. The AI never awards, approves,
  scores or pays.

## Owner decisions (18 Dec 2026)

1. **When**: only after the envelopes are opened (an opening session exists for the tender). Before that the button
   does not show.
2. **Who**: the committee chair, the owner procurement manager **and the owner CEO**. Nobody else, not other
   committee members, not bidders.
3. **What the AI may say**: describe differences and risks, **and** may name the bid it sees as the better choice with
   its reasons.
4. **Badge**: the named bid gets an "AI's pick / اختيار الذكاء الاصطناعي" badge in the tender bid list, seen only by
   the three people above. Never in the award report, never to bidders.
5. **CEO sees line detail**: the CEO reads the whole AI review and also gets the line-by-line BOQ comparison page
   (spec 358 part 3), which today is chair + procurement manager only.
6. **Kept**: saved with the tender, **not** in the award report.
7. **Write again**: any of the three may press "Write again"; every version is kept and readable, with who asked and
   when. The badge follows the newest version.
8. **AI allowance**: each review counts as one use of the company's 300-a-month AI allowance.

## Behaviour

- Same switch and key as the other AI jobs (`SITE_ASSISTANT_ENABLED`, server-side key). Off = no button, nothing sent.
- Access: reuse the check in `TenderBoqComparison::read` (owner company, opening session exists, BOQ sheet issued),
  widened to the three roles: chair (committee member who is chair), `owner-procurement-manager`, `owner-ceo`.
  Anyone else gets "not found". The comparison page widens the same way for `owner-ceo` (decision 5).
- What the AI gets: the issued BOQ sheet (sections, line ids, descriptions, units, quantities) and, per opened bid,
  the company label, line rates and amounts, and totals, worked out by `TenderBoqComparison` (rate wins). Plus the
  flags the comparison already computes (lowest rate, >30% from median, "points to review"). Not technical scores,
  not pre-qualification answers, not bidder files or messages.
- Every envelope read for the AI is logged in `tender_price_access_audits` with the asking person's role, as the
  comparison page does.
- What comes back (page language, EN or AR):
  - `overview`: 2–3 sentences;
  - `differences`: up to 5 lines where bidders differ most;
  - `outliers`: up to 6 lines with unusually low or high rates (line id + bidder);
  - `risks`: up to 4 lines (front-loaded rates on early items, very low rates on items with large quantity risk,
    lump sums hiding detail, etc.);
  - `gaps`: missing, zero or odd lines per bidder (the app's own finds plus up to 6 from the AI);
  - `pick`: `{bidId, reasons[]}` (up to 3 reasons) or null when the AI will not choose.
- Checks in code after the AI answers:
  - figures of 4+ digits not present in the input are dropped (no invented or rounded prices);
  - line ids and bid ids not in the input are dropped; a `pick` with an unknown bid id becomes null;
  - words that award or approve ("award", "approve", "must award", "رسّ", "اعتماد") are dropped; naming a better
    choice is allowed;
  - missing/zero lines the app already knows about are always listed in `gaps`, whatever the AI said.
- Saving: new table `tender_bid_price_reviews` (id, tender_package_id, opening_session_id, version, locale,
  requested_by_customer_account_id, requested_role, content json, picked_bid_id nullable, model, created_at). Rows are
  never edited or deleted. A new version is written by "Write again".
- Allowance: one row in `site_assistant_uses` per call (purpose `bid-price-review`, no contract), counted toward the
  monthly allowance; refused with "limit reached" at 300.
- Activity log: "AI price review written (version N)" on the tender, owner-company only.

## API

Contract in `contracts/openapi/site-assistant.yaml` (tender contract files are pinned).

- `GET /api/v1/tenders/{tenderId}/opening-session/price-review`: `{available, remainingThisMonth, versions[]}`
  (each `{version, createdAt, requestedBy, locale}`) and the newest review, or `?version=N`.
- `POST /api/v1/tenders/{tenderId}/opening-session/price-review` with `{locale}`: writes a new version, returns it.
- Errors as the other assistant routes: ASSISTANT_DISABLED, ASSISTANT_DECLINED, ASSISTANT_LIMIT_REACHED,
  ASSISTANT_UNAVAILABLE, PRICE_REVIEW_NOT_FOUND (also before opening).
- The badge comes from `pickedBidId` in the GET answer (newest version), which only the three roles receive; the
  opening-session bid list is unchanged.

## Web

- On the BOQ comparison page (opening session), a card "AI price review / مراجعة الأسعار بالذكاء الاصطناعي" with
  "Write review" (then "Write again"), a version picker, and the sections above. Line mentions link to the line in
  the comparison table.
- The pick shows as a marked paragraph "AI's view" with its reasons, and the badge in the bid list.
- Note always shown: "Written by AI from the opened prices. It can be wrong and decides nothing. The CEO awards."
  (Arabic equivalent.)
- Uses the AI Elements look (`components/ai-elements`), as the other AI jobs.

## Not in this spec

- Nothing in the award report or its print.
- No committee recommendation or vote step.
- No AI before opening, no AI for bidders.

## Tests (`tests/Feature/Tender/TenderBoqPricingTest.php`, passing 18 Dec)

- Before opening: 404, nothing sent to the model.
- Committee member who is not chair, technical evaluator, bidder: 404; chair, procurement manager, CEO: allowed.
- CEO can open the line-by-line comparison.
- Invented figure / unknown bid id in model output is removed; unknown `pick` becomes null.
- Each call adds one `site_assistant_uses` row; at the cap the call is refused.
- Write again keeps older versions; badge follows the newest.
- Award report output unchanged.

Lines are kept short (each under 25 words) so a large BOQ fits in one answer: a first try on a 55-line Arabic BOQ
ran past the 4,000-token answer limit.

## Files

- API: `app/Modules/Tender/Services/Assistant/ReviewOpenedBidPrices.php`,
  `app/Modules/Tender/Http/Controllers/ReviewOpenedBidPricesController.php`, routes in `routes/api.php`,
  migration `2026_12_18_230000_create_tender_bid_price_reviews.php` (text stored as `content_encrypted`),
  `TenderBoqComparison` (CEO sees every line; `lineByLineRole()` shared with the review).
- Contract: `contracts/openapi/site-assistant.yaml` + `v1.yaml` path ref.
- Web: `opening-session/price-review.tsx` (card + badge), `opening-session-workspace.tsx` (wiring),
  `app/api/tenders/[tenderId]/opening-session/price-review/route.ts`, activity-log wording in `dashboard-locale.ts`.

## Redesign (owner, 18 Dec 2026: "too much information, hard to read")

Design canvas: https://claude.ai/artifact/11pp33usqGvUu4HRTZk6T9 (owner said "build it").

- The review card leads with three tiles: lowest bid and total, lowest-to-highest spread, and how many points to check
  before deciding. Totals are saved with the review when it is written (no envelope is opened again to show them).
- The AI's pick is a short card: company, up to 3 reasons, and one "Before deciding" line (`pick.checkFirst`).
- The four lists became one table of `findings` (kind missing/check/difference/risk, line ref + name, bidder, note, the
  bid's rate and the other bids' rates), with filter buttons. Line names, refs and rates come from the input, not the AI.
- Lines get a unique key (L1, L2, ...) in the AI input because refs repeat across sections; the AI points to keys.
- AI Elements patterns: folded "Reviewed N priced BOQs · M lines" steps with the bids read, copy, write again, version
  picker, a "write it in the other language" suggestion, working steps with skeleton while writing.
- Answers whose letters come back garbled (UTF-8 read as Latin-1, seen once 18 Dec 2026) are asked for once more, then
  refused with ASSISTANT_UNAVAILABLE; each try counts as a use. Nothing garbled is saved.
- Content `format: 2`. Version 1 reviews (four lists) still show, as table rows with only the note.
- The "AI's pick" badge in the bid list is a black pill.
