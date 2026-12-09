// Owner decision 2026-12-09: hide links people cannot use. A single inspection request opens only for the
// contractor's and the consultant's site people (the API's ReadScopedSiteInspection: the submitting contractor,
// the claiming consultant, and the Grade D NCR handlers). An Owner or Client company is never one of those.

/** True when this company could open a single inspection request; `null` (not known) keeps the links. */
export function canOpenSiteInspections(companyTypes) {
  if (!Array.isArray(companyTypes)) return true;
  return companyTypes.includes("Contractor") || companyTypes.includes("Consultant");
}
