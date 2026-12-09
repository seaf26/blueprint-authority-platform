# Concrete poured against planned, per BOQ line

## Requirement

The contract shows, for each BOQ line measured in m³, how much concrete the contract allows, how much pour permits asked for and permitted, how much casting reports poured, and how much inspections accepted. It also checks each pour against its permit. This replaces the "pour comparison" spreadsheet. The volume on the pour permit is the takeoff.

It is information only. Nothing is blocked.

## Acceptance criteria

- **Who:**
  - Everyone who reads the contract's site forms can see the view: the owner, the awarded contractor and the appointed consultant. Other people get 404.
  - Only the consultant's site or resident engineer can set the tolerance. Others get 403.
- **Lines:**
  - The lines are the current BOQ lines in m³ (m3, m³, cum, cu.m, م3, م٣) whose description mentions concrete, plus any line that a pour permit or casting report names. Lines are matched across versions by item code.
  - For each line the view shows:
    - the contract quantity
    - asked for: all submitted permits
    - permitted: permits answered "pouring permitted"
    - poured: casting-report trucks not marked rejected
    - accepted: quantities in m³ accepted on graded inspections
    - % used and what is left
- **Pours:**
  - Each casting report is matched to the permitted permits for the same BOQ line on its cast date. A pour without a line matches permits without a line.
  - The view shows the poured and rejected volume and the permit numbers.
  - A pour is marked "over permit" when it poured more than was permitted, and "no permit" when nothing matches.
  - Pours without a BOQ line are counted.
- **Over contract:**
  - Poured above the contract quantity is marked only after the consultant sets a tolerance (0–100 %) for the contract. Until then the figures are shown without a mark. The tolerance starts empty, and clearing it returns to figures only.
  - Saving is version-checked (409 on a stale version).
- **Page:** `/dashboard/site/concrete` has five tiles, the tolerance form (consultant) or the current setting (others), and the A4 sheet. It is in the sidebar under Workflow.
- **Print:** `/dashboard/site/records/print?kind=concrete&id=all`. BOQ codes print on one line from left to right, and descriptions print in the page's language. Signature lines for the contractor's site engineer, the consultant's QS or site engineer and the resident engineer are left blank.
- English and Arabic.

## Owned implementation

- **API:**
  - migration `2026_12_09_040000_create_contract_concrete_settings_table`
  - `Services/ConcreteQuantityTracker.php`
  - `Http/Controllers/ConcreteQuantityController.php`
  - routes `site.concrete.show` and `site.concrete.tolerance`
- **Contracts:**
  - two paths and `SiteConcreteEnvelope` in `contracts/openapi/site-forms.yaml`, with `$ref`s in `v1.yaml`
  - route fixture entries (387 routes)
- **Web:**
  - `lib/site/concrete.ts`
  - `server/site-concrete.ts`
  - the same-origin route `api/contracts/[contractId]/site-concrete/tolerance`
  - the page and its tolerance form
  - the `concrete` kind on the records print page
  - the sidebar item, with English and Arabic labels
- **Tests:** `tests/Unit/Site/ConcreteQuantityTrackerTest.php` (cubic units).

## Evidence

- 34 site unit tests pass. phpstan is clean on the new files, and pint is applied. The four contract validators pass. Web type check and Biome pass.
- New Cairo practice contract, with practice permits and casting reports entered through the site forms service by the contractor's site engineer and answered by the resident engineer:
  - C-02 raft: 310 m³ permitted, 296 m³ poured, 8 m³ rejected. Two duplicate permits were refused and are shown under "asked for".
  - C-04 columns: 24 m³ permitted, 26.5 m³ poured, marked over permit.
  - C-01 blinding: 12 m³ poured, no permit.
  - Total: 352.5 m³ poured against 2,171 m³ of concrete lines.
- Tolerance:
  - The resident engineer set 5 % on the page.
  - The contractor's attempt was denied. 150 % was refused, and a stale version gave a conflict.
  - The contractor and the owner see the setting, read-only. An owner from another project cannot see the page.
- Sample PDF: `status/sample-concrete.pdf`.

## Left open

- The tolerance value, and what an over-permit pour or an over-contract line leads to, are for the parties to decide. They are shown only.
