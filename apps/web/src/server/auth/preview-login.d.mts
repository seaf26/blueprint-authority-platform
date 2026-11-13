export type PreviewLoginRole =
  | "owner"
  | "design-consultant"
  | "design-project-director"
  | "design-document-controller"
  | "design-owner-reviewer"
  | "design-owner-ceo"
  | "design-owner-document-controller"
  | "owner-finance"
  | "owner-technical-evaluator"
  | "platform-tender-operations"
  | "contractor"
  | "qualified-contractor"
  | "tender-consultant-evaluator"
  | "committee"
  | "site-consultant"
  | "site-quantity-surveyor"
  | "site-resident-engineer";

export function isLocalPreviewHost(host: string | null | undefined): boolean;
export function isLocalPreviewApiBase(value: string | undefined): boolean;
export function isPreviewLoginEnabled(environment: NodeJS.ProcessEnv): boolean;
export function previewLoginRoles(environment: NodeJS.ProcessEnv, host: string | null | undefined): PreviewLoginRole[];
export function previewLoginCredentials(
  role: unknown,
  environment: NodeJS.ProcessEnv,
  host: string | null | undefined,
): { email: string; password: string } | null;
