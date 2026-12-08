import "server-only";

import { getSessionCredentials, refreshTokens, rotateSession } from "./bff";
import { requestWithCurrentSession } from "./dashboard-data.mjs";

/** Spec 301: server-side calls to the Site Assistant API. The browser never talks to Anthropic. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type SiteAssistantDraft = {
  workItem: { workItemId: string; discipline: string } | null;
  drawing: { id: string; businessVersion: number } | null;
  locationGrid: string | null;
  activity: string | null;
  inspectionType: "standard" | "complex" | null;
  inspectionWindow: { startDate: string; endDate: string } | null;
};

type Failure = { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };

function apiUrl(path: string) {
  const base = process.env.IDENTITY_API_BASE_URL;
  if (!base) throw new Error("IDENTITY_API_BASE_URL must be configured.");
  return new URL(path, base);
}

const dependencies = { getSessionCredentials, refreshTokens, rotateSession } as Parameters<
  typeof requestWithCurrentSession
>[1];

export async function siteInspectionAssistantAvailability(
  handle: string,
  contractId: string,
): Promise<Failure | { status: "ready"; available: boolean; remainingThisMonth: number }> {
  if (!UUID.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`/api/v1/contracts/${encodeURIComponent(contractId)}/site/inspection-assistant`), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  const body = (await result.response.json().catch(() => null))?.data;
  if (typeof body?.available !== "boolean" || !Number.isSafeInteger(body?.remainingThisMonth))
    return { status: "unavailable" };
  return { status: "ready", available: body.available, remainingThisMonth: body.remainingThisMonth };
}

function parseDraft(value: unknown): SiteAssistantDraft | null {
  if (!value || typeof value !== "object") return null;
  const draft = value as Record<string, unknown>;
  const workItem = draft.workItem as Record<string, unknown> | null;
  const drawing = draft.drawing as Record<string, unknown> | null;
  const window = draft.inspectionWindow as Record<string, unknown> | null;
  if (workItem !== null && (!UUID.test(String(workItem?.workItemId)) || typeof workItem?.discipline !== "string"))
    return null;
  if (drawing !== null && (!UUID.test(String(drawing?.id)) || !Number.isSafeInteger(drawing?.businessVersion)))
    return null;
  if (window !== null && (!DATE.test(String(window?.startDate)) || !DATE.test(String(window?.endDate)))) return null;
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  return {
    workItem: workItem ? { workItemId: String(workItem.workItemId), discipline: String(workItem.discipline) } : null,
    drawing: drawing ? { id: String(drawing.id), businessVersion: Number(drawing.businessVersion) } : null,
    locationGrid: text(draft.locationGrid),
    activity: text(draft.activity),
    inspectionType:
      draft.inspectionType === "standard" || draft.inspectionType === "complex" ? draft.inspectionType : null,
    inspectionWindow: window ? { startDate: String(window.startDate), endDate: String(window.endDate) } : null,
  };
}

export async function draftSiteInspectionWithAssistant(
  handle: string,
  contractId: string,
  input: { message: string; history: string; locale: "en" | "ar"; photo: File | null },
): Promise<
  | Failure
  | { status: "declined" | "limit-reached" | "busy" | "disabled" }
  | {
      status: "ready";
      reply: string;
      draft: SiteAssistantDraft;
      observations: string[];
      remainingThisMonth: number;
    }
> {
  if (!UUID.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) => {
    const body = new FormData();
    body.append("message", input.message);
    body.append("history", input.history);
    body.append("locale", input.locale);
    if (input.photo) body.append("photo", input.photo, input.photo.name || "photo.jpg");
    return fetch(apiUrl(`/api/v1/contracts/${encodeURIComponent(contractId)}/site/inspection-assistant/drafts`), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      body,
    });
  });
  if (result.status !== "response") return result;
  const response = result.response;
  const payload = await response.json().catch(() => null);
  const code = payload?.error?.code;
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "denied" };
  if (code === "ASSISTANT_DISABLED") return { status: "disabled" };
  if (response.status === 404) return { status: "inaccessible" };
  if (code === "ASSISTANT_DECLINED") return { status: "declined" };
  if (code === "ASSISTANT_LIMIT_REACHED") return { status: "limit-reached" };
  if (response.status === 429 || code === "ASSISTANT_UNAVAILABLE") return { status: "busy" };
  if (!response.ok) return { status: "unavailable" };
  const data = payload?.data;
  const draft = parseDraft(data?.draft);
  if (typeof data?.reply !== "string" || !draft || !Array.isArray(data?.observations)) return { status: "unavailable" };
  return {
    status: "ready",
    reply: data.reply,
    draft,
    observations: data.observations.filter((note: unknown): note is string => typeof note === "string").slice(0, 3),
    remainingThisMonth: Number.isSafeInteger(data.remainingThisMonth) ? data.remainingThisMonth : 0,
  };
}
