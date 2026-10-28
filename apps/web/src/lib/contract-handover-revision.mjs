function isDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function revisionText(value) {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Validates a Resident Engineer's proposed correction before it becomes a
 * session-bound, idempotent request. The API remains authoritative.
 *
 * @param {{contractRecordVersion:number,contractBusinessVersion:number,handoverVersion:number,inspectionDate:string,effectiveDate:string,siteConditions:string,constraints:string,observations:string}} input
 */
export function buildHandoverRevisionPayload(input) {
  if (
    !input ||
    ![input.contractRecordVersion, input.contractBusinessVersion, input.handoverVersion].every(
      (value) => Number.isSafeInteger(value) && value > 0,
    ) ||
    !isDate(input.inspectionDate) ||
    !isDate(input.effectiveDate) ||
    input.inspectionDate > input.effectiveDate
  )
    return { status: "invalid" };

  const siteConditions = revisionText(input.siteConditions);
  const constraints = revisionText(input.constraints);
  const observations = revisionText(input.observations);
  if (![siteConditions, constraints, observations].every((value) => value.length > 0 && value.length <= 10000))
    return { status: "invalid" };

  return {
    status: "ready",
    payload: {
      expectedContractRecordVersion: input.contractRecordVersion,
      contractBusinessVersion: input.contractBusinessVersion,
      expectedHandoverVersion: input.handoverVersion,
      inspectionDate: input.inspectionDate,
      effectiveDate: input.effectiveDate,
      siteConditions,
      constraints,
      observations,
    },
  };
}
