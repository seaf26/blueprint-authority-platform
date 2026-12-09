// Spec 349: where a person stands on two-step sign-in, as the API returns it.

/** @returns {{enabled: boolean, requiredByCompany: boolean, requiredAsPlatform: boolean, canManageCompany: boolean, companyRequired: boolean} | null} */
export function parseTwoStepStatus(data) {
  if (!data || typeof data !== "object") return null;
  for (const key of ["enabled", "requiredByCompany", "requiredAsPlatform", "canManageCompany", "companyRequired"]) {
    if (typeof data[key] !== "boolean") return null;
  }
  const { enabled, requiredByCompany, requiredAsPlatform, canManageCompany, companyRequired } = data;
  return { enabled, requiredByCompany, requiredAsPlatform, canManageCompany, companyRequired };
}

/** Is the second step in force for this person whatever they choose? */
export function twoStepForced(status) {
  return status.requiredByCompany || status.requiredAsPlatform;
}
