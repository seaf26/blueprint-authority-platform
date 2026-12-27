import { MORE_CONTRACT_EN } from "./contract";
import { MORE_DESIGN_EN } from "./design";
import { MORE_REFERENCE_EN } from "./reference";
import { MORE_SITE_EN } from "./site";
import { MORE_START_EN } from "./start";
import { MORE_TENDER_EN } from "./tender";

/** Extra detail per page, shown only to signed-in readers inside the system. */
export const MORE_EN: Record<string, string> = {
  ...MORE_START_EN,
  ...MORE_DESIGN_EN,
  ...MORE_TENDER_EN,
  ...MORE_CONTRACT_EN,
  ...MORE_SITE_EN,
  ...MORE_REFERENCE_EN,
};
