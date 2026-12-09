import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import type { ContractLetterhead } from "@/components/print/letterhead";
import { type DashboardLocale, resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import {
  type FormDefinition,
  isDefinitionList,
  isSiteForm,
  type SiteForm,
  type SiteFormSummary,
  type WorkItemOption,
} from "@/lib/site/forms/site-forms";
import { permittedProjectDetails, SESSION_COOKIE } from "@/server/auth/bff";
import { onboardingSessionRequest } from "@/server/onboarding/onboarding-api";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SiteFormsContext = {
  handle: string;
  locale: DashboardLocale;
  timeZone: string;
  projectId: string | null;
  contractId: string | null;
  definitions: FormDefinition[];
};

/** Session, project language, chosen project and contract, and the form definitions. Redirects to sign-in if needed. */
export async function siteFormsContext(query: {
  projectId?: string | string[];
  contractId?: string | string[];
}): Promise<SiteFormsContext> {
  const cookieStore = await cookies();
  const handle = cookieStore.get(SESSION_COOKIE)?.value;
  if (!handle) redirect("/auth/v2/login");
  let locale = resolveDashboardLocale(cookieStore.get("ba_locale")?.value);
  let timeZone = "Africa/Cairo";
  const projectId = typeof query.projectId === "string" && UUID.test(query.projectId) ? query.projectId : null;
  const contractId = typeof query.contractId === "string" && UUID.test(query.contractId) ? query.contractId : null;
  const [project, definitions] = await Promise.all([
    projectId ? permittedProjectDetails(handle, projectId) : Promise.resolve(null),
    onboardingSessionRequest(handle, "GET", "/api/v1/site/form-definitions"),
  ]);
  if (definitions.status === "unauthenticated") redirect("/auth/v2/login");
  if (project?.status === "ready") {
    locale = project.project.settings.uiLocale ?? locale;
    timeZone = project.project.settings.timezone ?? timeZone;
  }
  const list = definitions.status === "ok" ? (definitions.data as { forms?: unknown } | null)?.forms : null;
  return { handle, locale, timeZone, projectId, contractId, definitions: isDefinitionList(list) ? list : [] };
}

export async function siteFormList(
  handle: string,
  contractId: string,
): Promise<{ forms: SiteFormSummary[]; canOpen: { contractor: boolean; consultant: boolean } } | null> {
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/forms`);
  if (result.status !== "ok") return null;
  const data = result.data as { forms?: unknown; canOpen?: { contractor?: unknown; consultant?: unknown } } | null;
  if (!Array.isArray(data?.forms)) return null;
  return {
    forms: data.forms as SiteFormSummary[],
    canOpen: { contractor: data.canOpen?.contractor === true, consultant: data.canOpen?.consultant === true },
  };
}

export async function siteFormRead(handle: string, contractId: string, formId: string): Promise<SiteForm | null> {
  if (!UUID.test(formId)) return null;
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/forms/${formId}`);
  return result.status === "ok" && isSiteForm(result.data) ? result.data : null;
}

/** The contract's BOQ lines for the BOQ item picker (spec 340); empty when they cannot be read. */
export async function contractWorkItems(handle: string, contractId: string): Promise<WorkItemOption[]> {
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/site/work-items`);
  const items = result.status === "ok" ? (result.data as { items?: unknown } | null)?.items : null;
  return Array.isArray(items)
    ? items.filter(
        (item): item is WorkItemOption =>
          item !== null && typeof item === "object" && typeof (item as WorkItemOption).id === "string",
      )
    : [];
}

export async function contractLetterhead(handle: string, contractId: string): Promise<ContractLetterhead | null> {
  const result = await onboardingSessionRequest(handle, "GET", `/api/v1/contracts/${contractId}/letterhead`);
  return result.status === "ok" ? (result.data as ContractLetterhead) : null;
}

/** Every submitted change request of the contract, read in full (spec 344); empty when none or not readable. */
export async function changeRequests(handle: string, contractId: string): Promise<SiteForm[]> {
  const list = await siteFormList(handle, contractId);
  const ids = (list?.forms ?? [])
    .filter((form) => form.formType === "scope-change-request" && form.state !== "draft")
    .sort((a, b) => (a.formNumber ?? 0) - (b.formNumber ?? 0))
    .slice(0, 200)
    .map((form) => form.id);
  const forms = await Promise.all(ids.map((id) => siteFormRead(handle, contractId, id)));
  return forms.filter((form): form is SiteForm => form !== null);
}
