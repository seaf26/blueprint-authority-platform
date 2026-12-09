# More site quality forms, a BOQ-line field, and meeting minutes print

## Requirement

Site teams fill in many more paper forms than the first batch covered. The forms engine must carry the common quality, test and permit forms in English and Arabic, let a form point at the BOQ line it covers, and print the existing meeting minutes on the same letterhead paper as the other records.

Field lists come from common site practice (a folder of engineering Excel templates was used only as a guide to which fields matter). No template file, company name or branding is copied.

## Acceptance criteria

- A new field kind `workItem` picks one line of the contract's current BOQ (`contract_work_items`). It stores `{id, code}`.
  - The API rejects an id that is not a line of this contract (422 `invalid`) and replaces the code with the line's real `item_code`.
  - The field is optional on: pour permit, material delivery inspection, pre-concrete and post-concrete inspection, casting report, cube test report, and every new test form.
  - `GET contracts/{id}/site/work-items` lists the lines (code, description, unit, discipline, quantity) to anyone who can read the site forms.
- 17 new form types, paper numbers 40–56, each with an opener, a responder (where one exists), and signature lines by step:
  - Advice of defects (consultant → contractor; the consultant closes it)
  - Request for coring
  - Handover between contractors
  - Ceiling space closure
  - Pressure test certificate
  - Duct leakage test
  - Airflow test (airflow and deviation worked out)
  - Drainage pipe water test
  - Electrical conduits
  - Block work
  - Survey works
  - HVAC checklist
  - Mortar cube test
  - Sieve analysis (% passing worked out)
  - Field density (compaction % worked out from the maximum dry density)
  - Excavation permit
  - Daily work programme (contractor only, no reply)
- Worked-out columns are calculated the same way on screen and on paper. They are never typed in.
- Meeting minutes:
  - `GET contracts/{id}/site/registers/meeting-minutes` returns each issued set of minutes with its number, type, date, agenda, decisions, attendee names, actions (owner, due date, done date), and who issued it (name, company, signature).
  - The records-to-print page lists them as MOM-nnn.
  - The print shows attendees, agenda, decisions and actions in tables. It carries the issuer's in-system signature, with blank owner and contractor signature lines.
- Nothing in the existing form flows, numbering or permissions changes.

## Owned implementation

- API:
  - `Site/Forms/SiteFormBuilders.php` (shared builders)
  - `SiteFormCatalogueQuality.php` (the 17 forms)
  - `SiteFormCatalogue.php` (`workItem` on existing forms)
  - `SiteFormValues.php` (`workItem` value)
  - `Services/SiteForms.php` (contract check, `workItems()`)
  - `Services/SiteRecordPapers.php` (`meetingMinutes()`)
  - `SiteFormController` (two reads)
  - `routes/api.php`
- Contracts:
  - Two paths in `contracts/openapi/site-forms.yaml`, with `$ref`s in `v1.yaml`
  - Route fixture entries
- Web:
  - `lib/site/forms/site-forms.ts` (`workItem` kind, computed columns)
  - `form-fields.tsx` (BOQ picker)
  - `form-paper.tsx`
  - `server/site-forms.ts`
  - The form page and editor
  - `record-papers.ts` (`meeting` kind)
  - `server/site-records.ts`
  - The records page and records print page
- Tests: `tests/Unit/Site/SiteFormValuesTest.php` (36 form types, BOQ values, new definitions).

## Evidence

- Unit tests, phpstan and pint pass in the practice copy. The contract validators pass. Web type check and Biome pass.
- Browser checks on the New Cairo practice contract:
  - All 17 forms are listed, and the BOQ picker loads 42 lines.
  - PTC-001 was raised by the contractor site engineer with line I-02, then answered "accepted" by the resident engineer. The paper shows the BOQ code and both signatures.
  - An unknown BOQ id was rejected with 422, and a wrong code was corrected.
  - Advice of defects ADV-001 was raised by the resident engineer.
  - MOM-001 was issued and printed.
- Sample PDFs: `status/sample-pressure-test.pdf` and `status/sample-meeting-minutes.pdf`.
