# Spec 354: AI summary of a contractor's pre-qualification answers (AI job 5)

Status: built 11 Dec 2026, off by default (same switch and key as the Site Assistant, spec 301).

## Owner decisions (11 Dec 2026)

- First summary: each contractor's **pre-qualification answers** (spec 345), for the owner's technical evaluator on the
  pre-qualification review page. Grouping bidder questions for the design project director is not part of this spec.
- Money: the contractor's own figures (turnover, work in hand, value of similar projects) are repeated **as stated**,
  with no judgement on whether they are enough. Bid prices are never involved: the summary reads only the
  pre-qualification answers.
- **No comparison**: one summary per contractor plus a list of missing or unclear answers. No ranking, no
  "stronger / weaker", no Pass/Fail suggestion. The evaluator compares and decides.
- **Not kept**: made when the evaluator presses "Summarise", shown on screen, never saved, never in the award report.

## Behaviour

- Who: only a person the existing evaluator read allows (`TenderPrequalificationQuestionnaire::forEvaluator`: owner
  company, published tender, `owner-technical-evaluator`). Anyone else gets "not found".
- What the AI gets: the question list (English and Arabic wording, type, required, table columns, choice options) and
  that one contractor's answers and missing required questions. Not the company's evidence files, not other
  contractors, not bids, not scores.
- What comes back: a 2-4 sentence overview, up to 12 short fact lines (always with any turnover and work-in-hand figures), and up to 8 "missing or unclear" lines, in the
  page language.
- Checks in code, after the AI answers:
  - lines that judge (pass, fail, recommend, qualified, strong, weak, rank, and the Arabic equivalents) are dropped;
  - lines with a number of 4+ digits that does not appear in the contractor's answers are dropped, so figures are
    never invented or rounded into something new;
  - required answers the app already knows are missing are always listed, whatever the AI said.
- Each call is one row in `site_assistant_uses` (purpose `prequal-summary`, no contract, so `contract_id` becomes
  nullable) and counts toward the company's monthly AI allowance.

## API

- `GET /api/v1/tenders/{tenderId}/prequalification/summary`: `{available, remainingThisMonth}`.
- `POST /api/v1/tenders/{tenderId}/prequalification/summary` with `{registrationId, locale}`: `{overview, facts[],
  gaps[], remainingThisMonth}`. Errors as the other assistant routes (ASSISTANT_DISABLED, ASSISTANT_DECLINED,
  ASSISTANT_LIMIT_REACHED, ASSISTANT_UNAVAILABLE, PREQUAL_SUMMARY_NOT_FOUND).
- Contract in `contracts/openapi/site-assistant.yaml` (the tender contract file is pinned).

## Web

A "Summarise with AI" button under each contractor's name on the review page; the summary shows in a box above the
answers with the note "Written by AI from this contractor's answers only. It can be wrong and decides nothing."
