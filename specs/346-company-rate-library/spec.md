# Private rate library, price build-up and output check

## Requirement

A contractor keeps its own unit-rate and crew-output library, prices a BOQ from it, and compares what its crews really did on site with that library. The owner's answer on 9 Dec was "Each company, private". So the library, the build-ups and the comparison are seen only by the company's own people. They never reach the owner, the consultant or another contractor.

Nothing here changes the tender bid, the daily report rules or any payment. Everything is information for the company itself.

## Acceptance criteria

- **Rate library** at `/dashboard/company/rates`, under "Rate library" in the sidebar for contractor companies.
  - **Each item has:**
    - a code (unique within the company), a description, a unit and a discipline;
    - a crew description and the crew output per day;
    - notes.
  - **Item parts.** Each item has up to 30 parts: material, labour or equipment. Each part has a name, a unit, a quantity per unit of the item, a waste % and a unit cost.
  - **Direct cost.** The direct cost of one unit is the sum of quantity × (1 + waste) × unit cost, shown split into materials, labour and equipment. The form shows it live while you type.
  - **Who can see it.**
    - Any member of the company reads.
    - The company administrator, the contractor director, the contracts manager and the estimator add, change or delete.
    - Changes are version-checked: an out-of-date version gets 409, and a code already used gets 409 "DUPLICATE_CODE".
  - **CSV.**
    - Saves as CSV, one row per part.
    - Imports the same CSV. Codes already in the library are skipped, not overwritten.
- **Price build-up** at `/dashboard/company/price-buildups`.
  - **Header:** a title, an optional tender or BOQ reference, a currency, and overhead % and profit %. A new build-up starts at 10% and 8% in EGP.
  - **Lines:** up to 500, each with an item number, description, unit and quantity. Lines are typed in, or brought in from a BOQ CSV (`item_code, description, unit, quantity`, the same file the BOQ upload uses).
  - **Pricing.** Each line is either linked to a library item or given a direct rate by hand.
    - Unit rate = direct cost × (1 + overhead) × (1 + profit).
    - Linked lines follow the library as it is today.
    - Lines with no price, and links to deleted items, are counted and shown.
  - **Output.**
    - Saves as CSV.
    - Prints on A4 with the company's own letterhead from its company profile.
    - The sheet says it is private to the company. It is for the contractor to attach to its own bid if it wants; the bid flow is unchanged.
- **Daily report work rows** (`activities`) gain four optional columns:
  - quantity done;
  - unit;
  - crews;
  - a library item.

  The library item picker shows only when the author's company has library items, and picking one fills in the unit. Older reports and rows without these columns still work.
- **Output check** at `/dashboard/company/rates/output`.
  - For each contract awarded to the company, it reads only the daily reports written by the company's own people.
  - For every work row linked to a library item, it shows:
    - the norm: output per day × crews;
    - the quantity done;
    - the difference in % (green at or above the norm, red at 15% or more below).
  - A summary for each item gives the output per crew-day over all days.
  - Another company asking for the check, or for a contract not awarded to it, gets 404.

## Privacy

- **Company-only reads.** Every read and write is limited to the signed-in person's own company. Asking for another company's item or build-up gets 404, so nothing leaks, not even whether it exists.
- **What others see on the daily report.** The owner and the consultant can read the daily report, but they see only an opaque item id in its data. The printed daily report shows activity, location and hours only. The norm and the rates are never sent to them.

## Not changed

- The sealed bid, the BOQ, the daily report issue rules, inspections and payments.
- No rates are shared with the owner or the consultant, and none are copied from the Excel templates. The practice values were written for the practice contractor only.

## Built

- **API** (`apps/api`):
  - `app/Modules/CompanyRates/`: `RateLibraryValues` (checks and maths), `CompanyRateLibrary` and `Http/CompanyRateLibraryController`.
  - Migration `2026_12_09_070000_create_company_rate_library_tables`: tables `company_rate_items` and `company_price_buildups`.
  - Routes `company/rate-items*` and `company/price-buildups*`.
  - `DailyReportSheets`: optional activity columns.
  - Unit tests in `tests/Unit/CompanyRates/RateLibraryValuesTest.php`.
- **Contract:**
  - New `contracts/openapi/company-rate-library.yaml`, referenced from `v1.yaml` and registered in both validator scripts.
  - Optional activity properties in `site-forms.yaml`.
  - 10 fixture routes.
- **Web** (`apps/web`):
  - `lib/company/rates.ts` and `server/company-rates.ts`.
  - Same-origin routes under `app/api/company/`.
  - Pages under `dashboard/company/rates` and `dashboard/company/price-buildups`, including the print page.
  - Daily report sheet columns in `lib/site/daily-report-sheet.ts` and `daily-report-sheet-fields.tsx`.
  - Sidebar items in English and Arabic.

## Checked (9 Dec, practice data)

- **Automated checks.**
  - API unit tests: 6 passed (55 assertions). phpstan is clean.
  - The 4 contract validators pass.
  - `tsc` and Biome are clean on the new files.
- **Practice library.** 8 items were added for Sahm as its estimator. The director then changed one item's notes, which moved it to version 2.
- **Who can see what.**
  - Sahm's site engineer reads but cannot edit (403).
  - Qantara, the owner PM and the resident engineer see only their own empty libraries, and get 404 on Sahm's item, Sahm's build-up and Sahm's output check.
  - An out-of-date save gets 409, and a duplicate code gets 409 "DUPLICATE_CODE".
- **In the browser** (Arabic, then English):
  - The estimator changed a block price and the item's cost updated live (325.58 → 344.89), then saved.
  - The estimator created a build-up for TND-20261209-002, brought in 6 BOQ lines from CSV, linked 5 to library items and gave 1 a direct rate.
    - Total: EGP 2,624,923.06.
    - Hand check of line 1: 46.72 × 1.10 × 1.08 = 55.50.
    - The print matches the screen.
- **Daily report.** Sahm's site engineer issued a daily report with two work rows linked to library items, and picking an item filled in the unit. In the output check:
  - paving: 520 m² with 2 crews against a norm of 160, +225%;
  - kerbs: 70 m with 1 crew against a norm of 45, +55.6%.
- **Sample:** `status/sample-price-buildup.pdf`.
