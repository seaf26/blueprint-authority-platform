import {
  ClipboardList,
  DraftingCompass,
  Handshake,
  HardHat,
  History,
  LayoutDashboard,
  type LucideIcon,
  Wallet,
} from "lucide-react";

import type { ProjectStageId } from "./project-route";

/**
 * One icon per project stage, shared by the side menu and the Home tiles so the two always match. None of them is
 * used by the menu's own entries (Home, Projects, Tenders, Company), so the folded icon rail never shows one twice.
 */
export const PROJECT_STAGE_ICONS: Record<ProjectStageId, LucideIcon> = {
  overview: LayoutDashboard,
  design: DraftingCompass,
  tender: ClipboardList,
  contract: Handshake,
  site: HardHat,
  payments: Wallet,
  records: History,
};
