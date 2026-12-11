# Spec 355: AI suggests rate-library items for BOQ lines (AI job 6)

Status: built 11 Dec 2026, off by default (same switch and key as the Site Assistant, spec 301).

## Owner decisions (11 Dec 2026)

- In a company price build-up (spec 346), after BOQ lines are imported or typed, the AI suggests for each line that has
  no rate item the closest item from the company's **own** rate library, with a short reason, or says there is no good
  match. It does not read or clean up BOQ files: the CSV import stays as it is.
- **No prices go to the AI**: only each line's ref, description and unit, and each library item's code, description,
  unit and discipline. No quantities, costs, rates, overheads or totals.
- Applied **one by one**: each suggestion shows on its line with Accept / Ignore, plus "Accept all". Nothing is saved
  until the estimator presses Save, as today.
- Who: the people who can already edit build-ups (company administrator, contractor director, contracts manager,
  estimator). Each call counts toward the company's monthly AI allowance.

## Behaviour

- `CompanyRateLibrary::buildup()` decides access: the build-up must belong to the person's company and they must be
  able to edit it. Anyone else gets "not found".
- Up to 150 lines per call (the page sends the first 150 lines without a rate item; pressing again does the rest).
  Up to 800 library items are offered.
- Checks in code: a suggestion must name a line that was sent and a code that exists in the library; anything else is
  dropped. A suggestion whose unit differs from the line's unit is kept but marked so the page can warn.
- One usage row per call (purpose `boq-match`), with no project or contract (`project_id` becomes nullable).

## API

- `GET /api/v1/company/price-buildups/{buildupId}/rate-suggestions`: `{available, remainingThisMonth}`.
- `POST /api/v1/company/price-buildups/{buildupId}/rate-suggestions` with `{lines:[{line, ref, description, unit}],
  locale}`: `{suggestions:[{line, rateItemId, code, description, unit, unitDiffers, reason}], noMatch:[{line, reason}],
  remainingThisMonth}`. Contract in `contracts/openapi/site-assistant.yaml`.

## Web

On the build-up editor, a "Suggest rate items with AI" button (only for editors, only when the AI is on). Suggestions
appear under their lines with Accept / Ignore; "Accept all" fills every suggested item. A note says the AI saw no prices
and that nothing is saved until Save.
