import { DELIVERY_AR } from "./delivery";
import { DESIGN_AR } from "./design";
import { REFERENCE_AR } from "./reference";
import { START_AR } from "./start";
import { TENDER_AR } from "./tender";

export const DOCS_AR: Record<string, string> = {
  ...START_AR,
  ...DESIGN_AR,
  ...TENDER_AR,
  ...DELIVERY_AR,
  ...REFERENCE_AR,
};
