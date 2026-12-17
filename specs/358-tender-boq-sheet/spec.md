# Spec 358: BOQ sheet in the tender (Excel-style مقايسة)

Status: **owner answered 17 Dec 2026. Not built yet.** Mock-up: `status/boq-sheet-design.html`.

## Why

Today the new-tender form takes the BOQ as **one uploaded file**. Bidders download it, price it on their own, and put
the prices in their sealed financial envelope. At opening, the committee reads each envelope and **types each total by
hand**. Nobody can compare prices line by line, and after award the BOQ is **typed again** into the contract draft.

Egyptian practice (see the Rowad templates, e.g. `09. شيتات مقايسات`) is a sheet with these columns: item no., description,
unit, quantity, rate and amount. It is grouped into works sections, each with a subtotal, and has a grand total at the end.

## The idea in one line

The owner builds the مقايسة **once** as a sheet in the app. Every bidder prices **the same sheet**. At opening, the
committee gets the totals and a line-by-line comparison automatically. The winner's priced sheet becomes the contract BOQ.

## Who does what

| Step | Who | What they see |
|---|---|---|
| 1. Build the sheet | Owner procurement manager (and whoever can create tenders today) | Grid with sections and lines; rates column hidden |
| 2. Publish | Same as today | The sheet is part of the tender documents; an Excel copy with empty rates is made automatically |
| 3. Price it | Each registered bidder (contractor estimator, contracts manager, director) | Same sheet; only the **rate** column (and an optional note per line) can be typed |
| 4. Submit | Bidder, as today | The priced sheet is sealed inside the financial envelope; nobody can read it before opening |
| 5. Opening | Opening committee, as today | Totals are filled in automatically; a comparison table shows every bidder's rate per line |
| 6. Award | Owner CEO, as today | The winner's priced sheet is copied into the contract draft BOQ |

## Building the sheet (step 1)

- Three ways to fill it, all on one screen:
  1. **Type** in the grid. Enter goes to the next row, Tab to the next cell, and arrow keys move around, like Excel.
  2. **Paste** rows copied from Excel straight into the grid.
  3. **Import an Excel file** (.xlsx or .xls). The app shows the first rows and asks which column is description,
     unit and quantity, guessing from headers such as "البيان", "الوحدة" and "الكمية". The owner ticks and confirms.
- **Sections** (bills): Preliminaries, Earthworks, Concrete, Masonry, Finishes, Mechanical, Electrical, Plumbing,
  External works, plus Other. This is the same standard list as the tender form (decision 17 Dec). Each section has a subtotal.
- Columns: **No.** (automatic, e.g. 3.04, can be changed), **Description**, **Unit** (a list: m³, m², m.l, ton, kg, no.,
  lump sum, plus free text), **Quantity**, then **Rate** and **Amount** (empty until bidders price them).
- Special lines the owner can mark:
  - **Provisional sum** (مبلغ احتياطي): the owner fixes the amount. Bidders cannot change it, but it counts in totals.
  - **Rate only** (no quantity): the bidder gives a rate and it does not count in the total. This is used for
    day-work and extra items.
- Checks while typing. They are information only and never block: empty description, quantity zero, or the same
  description twice in a section.
- Saved as a draft as you go. **Download Excel** gives the sheet as .xlsx at any time.

## Publishing (step 2)

- The Documents step of the tender form gets a choice: **"Build the BOQ here"** (new, the default) or **"Upload a BOQ
  file"** (today's way, kept for owners who only have a PDF).
- On publish, the app turns the sheet into an Excel file with empty rates and saves it to Project Documents. It then sends
  that file as the tender's BOQ file, the same as today. **The tender publishing API does not change** (pinned file, see
  PL-01).
- After publishing, the sheet is locked. Changes go through an **addendum**, as today. The addendum shows which lines were
  added, removed or changed, and bidders must re-check those lines before submitting.

## Pricing (steps 3–4)

- Bidders open **"Price the BOQ"** from their bid page. They see the same grid: description, unit and quantity are locked,
  and the rate is typed. Amount, section subtotals and the grand total update live.
- They can also **download the Excel file, price it offline, and upload it back**. The app reads only the rate column and
  checks that the lines match. If a line or quantity has been changed, it is refused and the row is named.
- **Upload check screen (owner decision 17 Dec).** Nothing from an uploaded file is saved straight away. First the bidder
  sees **what the app read**: every line with the rate it took from the file, the amount it worked out, the subtotals and
  the grand total. Before the table, it gives counts: lines read, lines with no rate, lines whose amount in the file differed
  (the rate was used), and anything it could not read (text in the rate cell, merged cells). Lines that need a look are
  marked and listed first. The bidder presses **"These prices are right — use them"** or **"Cancel"**. Only then are the
  rates put into their draft, where they can still change any of them by hand.
- A bidder's prices are saved privately as a draft for their own company only, and are shown to no one else.
- **Submit** is blocked only by: a priced line with no rate (unless marked "rate only"), or a negative rate. The blocked
  message names the lines (blocker-help rule, 17 Dec).
- On submit, the priced sheet is **sealed inside the financial envelope**, encrypted the same way as today. The total
  comes from the sheet, so the bidder can't type a total that differs from it.

## Opening (step 5)

- When the committee opens the envelopes (unchanged rules: deadline passed, attendance met), each bid's **total is filled
  in automatically** from its sheet. The committee confirms it instead of typing it.
- **Comparison table** (owner decision 17 Dec: **committee chair and owner procurement manager only**; other
  committee members see the totals only): one row per BOQ line and one column per bidder, giving each bidder's rate and amount. The lowest
  rate in each row is marked, along with any rate more than 30% above or below the middle rate. Section subtotals and
  grand totals are at the bottom. **Download Excel** gives the same table.
- Every view of prices is logged, as today (`tender_price_access_audits`).
- **Arithmetic check**: if a bidder uploaded Excel where amount ≠ quantity × rate, the **rate wins** and the line is
  flagged so the committee can see it (owner decision 17 Dec). The bidder already saw this on the upload check screen.

## Award (step 6)

- When the Letter of Award is accepted, the winner's priced sheet is **copied into the contract draft BOQ**, with its
  codes, descriptions, units, quantities and rates. Sections map to disciplines (Concrete/Earthworks → structural,
  Mechanical/Electrical/Plumbing → MEP, Finishes/Masonry → architectural, External works → civil). The contract team can
  still edit it there before signing, as today.

## Not in this spec

- Original vs extra quantity columns (الكمية الزيادة), and measured quantities for payments: these belong to
  payments/variations later.
- Rate analysis inside the tender. Bidders keep using their private price build-ups (spec 346).
- Formulas inside the sheet beyond quantity × rate and the totals.

## API (new file, not the pinned ones)

New routes go in `contracts/openapi/tender-boq-sheet.yaml`. The pinned tender, contracts-phase, site and payments files
are not edited.

- Part 1 as built (17 Dec): sheets belong to the project, not to a tender draft (the draft lives on the owner's device).
  `GET/POST /api/v1/projects/{projectId}/boq-sheets`, `GET/PUT …/boq-sheets/{sheetId}` (saves are checked with
  `recordVersion`, 409 on a clash), `POST …/boq-sheets/{sheetId}/commands:issue`. Procurement manager of the owner
  company only; anyone else gets 404. Excel import, paste and the Excel download run in the browser (no PHP spreadsheet
  library: the live server image lacks ext-gd). "Use this sheet in the tender" uploads the empty-rates Excel to Project
  Documents (kind BOQ) as today, then `commands:issue` records that file version and a copy of the sheet as it was.
  Today's publish call still takes that `boqFileVersionId`, so the pinned tender API is unchanged.
- Part 2 as built (17 Dec): `GET/PUT /api/v1/tenders/{tenderId}/my-bid/boq-prices` holds the bidder company's private
  rates (encrypted at rest, version-checked). The sheet is found through the tender's BOQ file: the sheet whose issued
  file version is the tender's pinned BOQ file. A tender whose BOQ was uploaded as a plain file answers 404
  `BOQ_SHEET_NOT_USED` and the bid page keeps the file upload. Same access as uploading a financial envelope: registered,
  qualified bidder with bid-submission authority; anyone else 404.
  `POST …/my-bid/boq-prices/commands:seal` (in place of the planned `financial-envelope-from-boq`) works out every amount
  with exact decimals (quantity × rate rounded half up to 2 places), writes the priced sheet as an .xlsx on the server
  (RTL when Arabic; rates, amounts, section totals and grand total as numbers; hidden columns G and H keep line id and
  line type for part 3), and seals it through the same path and encryption as an uploaded financial file. It returns
  the `financial_envelope_id`; today's submit call is unchanged. Refused with `BOQ_RATES_MISSING` and the line ids while a
  priced line has no rate. Sealing is final: rates are locked afterwards.
  The priced-Excel download and the upload check screen run in the browser: rows are matched by the hidden line id;
  the check screen lists rows with an amount that is not quantity × rate (rate used), a changed quantity (kept the
  owner's), a rate rounded to 2 decimals, an unreadable or missing rate, repeated or missing lines. Nothing is used
  until the bidder presses "These prices are right — use them".
  Not changed in part 2: bid revisions after an addendum still take an uploaded financial file.
- Part 3 as built (17 Dec): `GET /api/v1/tenders/{tenderId}/opening-session/boq-comparison`, after opening only
  (409 `NOT_OPENED` before; 404 `BOQ_SHEET_NOT_USED` for a plain BOQ file; anyone else 404). For each opened bid the
  server decrypts the sealed financial envelope, checks it against the opening snapshot, logs one
  `tender_price_access_audits` row per bid per view, and reads the .xlsx back by line id (the column holding the most
  known ids; rate/amount/quantity columns found by their headings above the first line, else E/F/D). Totals are worked
  out from the tender's own sheet with exact decimals: the tender quantity × the bidder's rate, provisional sums at the
  owner's amount, rate-only lines not added. Flags: amount in the file differs (rate wins), quantity changed (tender
  quantity used), rate missing or unreadable, line missing. A financial file that is not a priced copy of the sheet
  (for example a PDF) gets status `not-from-sheet` and no total; the committee types it as before.
  Committee members (opening committee + `tender.opening.attend`) get totals and flag counts only. The committee chair
  and the owner procurement manager (`tender.opening.configure`) also get the sheet, every line's rate and amount per
  bid, section subtotals and the flags. The CEO alone gets 404.
  The opening page shows the totals card under the opened bids; the chair can press "Fill totals from the priced BOQs"
  to put them in the minutes form (still checked and recorded by hand). The line-by-line table marks the lowest rate
  in each row (green) and any rate more than 30% above or below the middle rate (amber; the median of the bids that
  priced the line, two rates needed). "Download Excel" builds the same table in the browser from the data already
  loaded, so no separate `.xlsx` route.

Tables: `tender_boq_sheets` (built in part 1: sections and lines kept as one JSON document with stable ids, plus the
copy issued with the file) and, in part 2,
`tender_bid_boq_price_drafts` (bidder's draft, own company only, rates encrypted). The submitted prices live only inside the encrypted
envelope.

## Owner decisions (17 Dec 2026)

1. **Keep both**: "Build the BOQ here" is the default and "Upload a BOQ file" stays as a second choice. A tender with an
   uploaded file gets no automatic totals or comparison; the committee types totals as today.
2. **Bidders may upload a priced Excel file**, but they first see an upload check screen showing what the app read, and
   confirm it.
3. **The rate wins** when amount ≠ quantity × rate; the line is flagged.
4. **Bidders can't add lines.** Missing items go through clarification questions and an addendum.
5. **The comparison table is for the chair and the procurement manager only.** Other committee members see the
   totals. Every view is logged.

## Build order (once approved)

1. Owner sheet: grid, sections, paste, Excel import/download, publish file. *Usable on its own.*
2. Bidder pricing and sealing into the envelope.
3. Opening auto-totals and comparison table.
4. Copy to contract draft at award; addendum line changes.
