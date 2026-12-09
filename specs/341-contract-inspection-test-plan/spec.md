# Inspection and Test Plan (ITP) per contract

## Requirement

Each contract can have an Inspection and Test Plan. The plan says what must be inspected or tested, on which part of the work, how often, and whether it is a hold, witness or review point. The system compares it with what was recorded and tells the contractor when a check is overdue.

It is information only. Nothing is blocked, and no grace period is decided for anyone.

## Acceptance criteria

- **Who:**
  - The appointed consultant's site or resident engineer writes a draft and issues it.
  - Every party who reads the site forms (owner, awarded contractor, appointed consultant) reads the issued plan and the compliance view.
  - Only the consultant side sees the draft. There is at most one draft per contract.
  - Issuing marks the previous issued version superseded and keeps it. It can still be printed.
- **A line has:**
  - a discipline (the five site disciplines)
  - a scope: one BOQ line (checked against the contract's current BOQ; its code is stored), a code prefix (for example `C-`), or the whole discipline
  - an activity
  - a check: an inspection request, or any site form type
  - a frequency: once, each pour, every N m³ poured ("or part of it"), or every N days from the first work on the scope
  - a hold, witness or review point
  - a specification reference, acceptance criteria and the responsible party
  - an optional "overdue after N days"
  - Bad lines are refused (422).
- **Compliance:**
  - For each line it shows how many checks are needed so far, how many are done, and how many are waiting. Status is done, missing or not started. A line is overdue only when it sets "overdue after N days" and that time has passed since the check fell due.
  - What counts as done:
    - inspection requests: accepted ones
    - forms: answered or closed ones, or submitted ones for a form nobody answers
    - pours: submitted casting reports with the volume of trucks not marked rejected
  - What counts as waiting:
    - inspection requests: submitted, claimed or sent back
    - forms: submitted ones still waiting for the other side
  - Scope matching:
    - BOQ lines match by code, so a match survives a new contract version.
    - A discipline scope also covers inspection requests of that discipline, casting reports without a BOQ line (Structural), and, when counting checks, forms of the checked type that name no BOQ line.
- **Notices:**
  - `site:itp:scan-overdue` runs hourly. It sends one in-app "overdue" notice per missing check to the contractor's site manager and site engineers. Running it again sends nothing new.
  - The notice links to the ITP page. No email.
- **Pages:**
  - `/dashboard/site/itp` has the summary tiles, the compliance table, the draft editor (consultant only) and the versions list. It is in the sidebar under Workflow.
  - The printed plan (`/dashboard/site/records/print?kind=itp&id=…`) is A4 on letterhead, with the H/W/R key and the issuer's in-system signature. The contractor and owner signature lines are left blank.
  - English and Arabic.

## Owned implementation

- **API:**
  - migration `2026_12_09_030000_create_contract_itp_plans_table` (one row per version; lines stored as JSON)
  - `Site/Itp/SiteItpLines.php` (line checks)
  - `Site/Itp/SiteItpRequirement.php` (how many checks are needed, overdue)
  - `Services/SiteItps.php`
  - `Services/SiteItpCompliance.php`
  - `Services/ScanSiteItpOverdue.php`
  - `SiteItpController`
  - six routes in `routes/api.php`
  - the console command and hourly schedule
  - `RecordSiteNotification` now allows notices that link to `/dashboard/site/itp?`
  - `SiteForms` access helpers made public so they can be reused
- **Contracts:**
  - six paths in `contracts/openapi/site-forms.yaml`, with `$ref`s in `v1.yaml`
  - route fixture entries (384 routes)
- **Web:**
  - `lib/site/itp.ts`
  - `server/site-itp.ts`
  - three same-origin routes under `api/contracts/[contractId]/site-itp`
  - the ITP page and its workspace
  - the `itp` kind in `record-papers.ts` and on the records print page
  - the sidebar item, with English and Arabic labels
- **Tests:** `tests/Unit/Site/SiteItpTest.php`, 5 tests covering line checks, each pour, per-volume blocks, once, every N days, and overdue.

## Evidence

- Unit tests pass (46 assertions). phpstan is clean on the new files, and pint is applied. validate-contracts, lint-openapi, route/OpenAPI coverage and phase integration pass. Web type check and Biome pass.
- Browser, New Cairo practice contract, as the resident engineer:
  - Started the plan, added a line in the editor, saved, and issued version 1 with 10 lines.
  - The compliance view showed 6 done, 2 missing, 1 overdue (setting-out survey, due 8 Dec) and 2 not started.
  - An old-version BOQ id was refused with 422.
- Running the overdue scan twice gave exactly one notice each to the contractor's site manager and site engineer.
- Service check:
  - The contractor site engineer and the project owner read the plan, with `canEdit` false. Starting a draft was denied, and they cannot see the draft.
  - An owner from another project gets "inaccessible".
- Sample PDF: `status/sample-itp.pdf`.

## Left open

- How long after a pour a check counts as late is set per line by the consultant. Nothing is set by default.
- What a missing or overdue ITP check leads to (for example holding a payment) is not decided. It is shown only.
