# Risk register and change log for each contract

## Requirement

Each contract keeps a risk register that every party on the contract can see (owner answer, 9 Dec). The site gets a change request form, and changes are kept in one change log with the variation orders. When the consultant answers a change request "proceed", the contractor can open a variation order proposal with its details already filled in. The variation order rules are not changed.

Both are information only. Nothing is blocked.

## Acceptance criteria

- **Risk register: who**
  - Everyone who reads the contract's site forms can see the whole register: the owner, the awarded contractor and the appointed consultant. Other people get 404.
  - Any of them can raise a risk. A risk cannot be raised as closed.
  - A risk can be changed by the person who raised it, its risk owner, the owner's CEO or project manager, or the consultant's resident engineer. Others get 403.
  - Only the owner's CEO or project manager, or the resident engineer, can close or reopen a risk.
  - Changes are version-checked (409 on a stale version).
- **Risk register: fields**
  - Each risk has a number (RSK-001…), title, description, category (design, site conditions, safety, quality, schedule, cost, procurement, approvals, environment, other), discipline, likelihood 1–5 and impact 1–5.
  - It also has a risk owner (a person on the contract), a response (avoid, reduce, transfer, accept), actions, a review date and a status (open, watching, closed).
  - Score = likelihood × impact. Bands: low 1–4, medium 5–9, high 10–16, extreme 20–25.
  - A risk past its review date is marked "review due".
  - Every change is kept in its history (raised, changed, closed, reopened), with who made it, when, and which fields changed.
- **Risk register: page** `/dashboard/site/risks`
  - A 5×5 heat map of open and watched risks.
  - The list, with closed risks hidden unless asked for.
  - Raise and change forms, and each risk's history.
- **Risk register: print** `/dashboard/site/records/print?kind=risks&id=all`
  - The heat map and every risk on the contract letterhead.
  - Signature lines for the contractor, the resident engineer and the owner's project manager are left blank.
- **Change request:** new site form 57 "Change Request" (CHR).
  - The contractor opens it with the change, the reason (owner request, design change, site condition, error or omission, authority requirement, other), a BOQ line, a description, a drawing or instruction reference, the estimated cost in EGP and the time impact in days.
  - The consultant answers: proceed to a variation order, more information needed, or rejected, with comments.
  - When the answer is "proceed", the form shows "Open a variation order proposal".
- **Variation order from a change request**
  - The button opens the contract's payments page on the variations tab, at the proposal form.
  - The form is filled in from the change request: the BOQ line (the current version of the same item code), the origin ("CHR-001 …"), the reason and reference, the changed scope, the value in EGP and the days.
  - A notice says the details came from the change request and that nothing is sent yet.
  - The person still checks the fields, adds evidence and sends. Who may propose, and the approval steps, are unchanged.
  - Any other form, or an answer other than "proceed", fills nothing.
- **Change log** `/dashboard/site/changes`, with the same print as `kind=change-log`
  - Change requests: number, date, change, reason, BOQ line, cost, days, decision, and the linked variation order.
  - Variation orders: number, BOQ line, origin, changed scope, value, time and state.
  - A variation order is linked to a change request when its origin starts with that request's number.
- English and Arabic. Codes, numbers and dates print on one line from left to right.

## Owned implementation

- **API:**
  - migration `2026_12_09_050000_create_contract_risks_tables` (`contract_risks` and `contract_risk_events`)
  - `Site/Risks/RiskInput.php`
  - `Services/ContractRisks.php`
  - `Http/Controllers/ContractRiskController.php`
  - routes `site.risks.index`, `site.risks.store` and `site.risks.update`
  - the `scope-change-request` definition in `SiteFormCatalogueQuality.php`
- **Contracts:**
  - three paths, `ContractRiskInput` and `ContractRiskRegisterEnvelope` in `contracts/openapi/site-forms.yaml`, with `$ref`s in `v1.yaml`
  - route fixture entries (390 routes)
- **Web:**
  - `lib/site/risks.ts`, `lib/site/risk-fields.ts` and `lib/site/change-log.ts`
  - `server/site-risks.ts`, and `changeRequests` in `server/site-forms.ts`
  - the same-origin routes `api/contracts/[contractId]/site-risks` and `site-risks/[riskId]`
  - the risks page and workspace, and the change log page
  - the `risks` and `change-log` kinds on the records print page
  - the button on the site form page
  - the `prefill` on `VariationOrders` and the `fromChange` read on the payments page
  - two sidebar items, with English and Arabic labels
- **Tests:**
  - `tests/Unit/Site/RiskInputTest.php`: fields, score and bands
  - `SiteFormValuesTest`: 37 definitions, including the change request

## Evidence

- 37 site unit tests pass. phpstan is clean on the new files, and pint is applied. The four contract validators pass. Web type check and Biome pass.
- **Service check:**
  - The contractor and the owner each raised a risk. Raising as closed was denied, and an outsider got inaccessible.
  - The raiser's change was saved and a stale version gave a conflict. The raiser could not close the risk, but the resident engineer could.
  - The history reads raised → changed → closed.
- **Browser (Arabic):**
  - The resident engineer raised RSK-003, "deep excavation next to the boundary wall", at 4 × 5 = 20, extreme, with the contractor's site manager as owner. It showed in the heat map at likelihood 4, impact 5.
  - Change requests CHR-001 (raise the raft at zone 2, EGP 186,500, 6 days, "proceed") and CHR-002 (waterproofing, "more information") were entered through the forms service.
  - CHR-001's button opened the variations tab with every field filled in and the notice shown.
  - A proposal raised from it by the contractor's site manager shows in the change log as VO-001, linked to CHR-001.
- Sample PDFs: `status/sample-risk-register.pdf` and `status/sample-change-log.pdf`.

## Left open

- What a high or extreme risk leads to, and whether risks need sign-off, are for the parties to decide. The register shows only.
- Change requests do not fill in evidence files. The person adds them on the variation order form, as before.
