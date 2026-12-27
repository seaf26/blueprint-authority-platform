import { DELIVERY_EN } from "./delivery";
import { DESIGN_EN } from "./design";
import { REFERENCE_EN } from "./reference";
import { START_EN } from "./start";
import { TENDER_EN } from "./tender";

export const DOCS_EN: Record<string, string> = {
  ...START_EN,
  ...DESIGN_EN,
  ...TENDER_EN,
  ...DELIVERY_EN,
  ...REFERENCE_EN,
};
