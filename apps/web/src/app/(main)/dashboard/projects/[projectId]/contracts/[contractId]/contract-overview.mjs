// Read-only summary of one contract's road to site release (Stitch W-04). Every state comes from the contract
// draft record (signatures) and the site handover record (contract state, handover signatures, site activation).
// A gate whose record the viewer cannot read is "unknown", never guessed.

/** The two gates that release the site. The baseline programme is shown beside them as a warning only. */
export const SITE_GATES = ["signedContract", "siteHandover"];
export const SIGNING_ROLES = ["owner-ceo", "contractor-director"];
export const HANDOVER_ROLES = ["owner-project-manager", "contractor-site-manager", "execution-resident-engineer"];

/**
 * @param {{ state: "Draft" | "Active"; programmeStatus: string; siteActivation: "Locked" | "Available" } | null} contract
 *   from the site handover read
 * @param {{ state: "Draft" | "Active" } | null} draft from the contract draft read
 */
export function contractGates(contract, draft) {
  const state = contract?.state ?? draft?.state ?? null;
  let signedContract = "unknown";
  if (state === "Active") signedContract = "complete";
  else if (state === "Draft") signedContract = "current";

  let siteHandover = "unknown";
  if (contract) {
    if (contract.siteActivation === "Available") siteHandover = "complete";
    else siteHandover = contract.state === "Active" ? "current" : "upcoming";
  }

  let baselineProgramme = "unknown";
  if (contract) baselineProgramme = contract.programmeStatus === "BaselineLocked" ? "complete" : "current";

  return { signedContract, siteHandover, baselineProgramme };
}

/** Where the contract stands, for the header pill; null when the viewer cannot tell. */
export function contractPhase(gates) {
  if (gates.signedContract === "current") return "signing";
  if (gates.siteHandover === "current" || gates.siteHandover === "upcoming") return "handover";
  if (gates.siteHandover === "complete") return gates.baselineProgramme === "complete" ? "siteOpenProgrammeApproved" : "siteOpen";
  return null;
}

/** How many of the two site gates are passed, out of the gates the viewer can see. */
export function passedGates(gates) {
  const known = SITE_GATES.filter((gate) => gates[gate] !== "unknown");
  return { passed: known.filter((gate) => gates[gate] === "complete").length, known: known.length };
}

/** Signature time per signing role, counting only signatures on the current content. */
export function contractSignatures(draft) {
  /** @type {Record<string, string | null>} */
  const byRole = Object.fromEntries(SIGNING_ROLES.map((role) => [role, null]));
  for (const signature of draft?.signatures ?? []) {
    if (signature.matches_current_content && signature.role in byRole) byRole[signature.role] = signature.confirmed_at;
  }
  return byRole;
}

/** Signature time per handover role on the current handover version. */
export function handoverSignatures(handover) {
  /** @type {Record<string, string | null>} */
  const byRole = Object.fromEntries(HANDOVER_ROLES.map((role) => [role, null]));
  for (const signature of handover?.signatures ?? []) {
    if (signature.roleId in byRole) byRole[signature.roleId] = signature.recordedAt;
  }
  const signed = Object.values(byRole).filter((value) => value !== null).length;
  return { byRole, signed, total: HANDOVER_ROLES.length };
}
