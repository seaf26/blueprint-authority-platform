import { MORE_CONTRACT_AR } from "./contract";
import { MORE_DESIGN_AR } from "./design";
import { MORE_REFERENCE_AR } from "./reference";
import { MORE_SITE_AR } from "./site";
import { MORE_START_AR } from "./start";
import { MORE_TENDER_AR } from "./tender";

/** Extra detail per page, shown only to signed-in readers inside the system. */
export const MORE_AR: Record<string, string> = {
  ...MORE_START_AR,
  ...MORE_DESIGN_AR,
  ...MORE_TENDER_AR,
  ...MORE_CONTRACT_AR,
  ...MORE_SITE_AR,
  ...MORE_REFERENCE_AR,
};
