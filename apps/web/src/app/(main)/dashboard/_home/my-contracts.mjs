const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads the contractor's contract list (the `data` array of the response), keeping only well-formed rows. Anything else is dropped, never guessed. */
export function parseMyContracts(payload) {
  const data = payload;
  if (!Array.isArray(data)) return [];
  const rows = [];
  for (const item of data) {
    if (!item || typeof item !== "object") continue;
    const {
      contract_id: contractId,
      project_id: projectId,
      project_label: label,
      project_timezone: timeZone,
      state,
      site_activation: siteActivation,
    } = item;
    if (typeof contractId !== "string" || !UUID.test(contractId)) continue;
    if (typeof projectId !== "string" || !UUID.test(projectId)) continue;
    if (state !== "Draft" && state !== "Active") continue;
    if (siteActivation !== "Locked" && siteActivation !== "Available") continue;
    rows.push({
      contractId,
      projectId,
      projectLabel: typeof label === "string" && label.trim() !== "" ? label : projectId.slice(0, 8),
      projectTimeZone: typeof timeZone === "string" && timeZone.trim() !== "" ? timeZone : null,
      state,
      siteActivation,
    });
  }
  return rows;
}
