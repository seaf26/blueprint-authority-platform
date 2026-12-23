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

/* ---------------------------------------------------------------------------------------------------------------- */
/* Spec 350: daily report by voice. Same rules as the inspection assistant: drafts only, key stays on the server.   */
/* ---------------------------------------------------------------------------------------------------------------- */

type Cell = string | number | null;
export type DailyReportAssistantDraft = {
  reportDate: string | null;
  weather: string | null;
  labourCount: number | null;
  equipment: string[];
  completedActivities: string[];
  ongoingActivities: string[];
  issues: string[];
  delays: string[];
  sheet: {
    weatherCondition: "very-good" | "good" | "moderate" | "rainy" | "unworkable" | null;
    temperature: string | null;
    humidity: string | null;
    notes: string | null;
    activities: Record<string, Cell>[];
    materials: Record<string, Cell>[];
    staff: Record<string, Cell>[];
    workers: Record<string, Cell>[];
    equipment: Record<string, Cell>[];
  };
};

const DAILY_REPORT_WEATHER = new Set(["very-good", "good", "moderate", "rainy", "unworkable"]);
const DAILY_REPORT_TABLES = {
  activities: ["activity", "location", "hours", "quantityDone", "unit", "crews"],
  materials: ["material", "quantity", "notes"],
  staff: ["role", "count"],
  workers: ["trade", "count", "notes"],
  equipment: ["name", "count", "location", "notes"],
} as const;

function parseDailyReportDraft(value: unknown): DailyReportAssistantDraft | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const draft = value as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  const lines = (v: unknown) =>
    Array.isArray(v)
      ? v.filter((line): line is string => typeof line === "string" && line.trim() !== "").slice(0, 20)
      : [];
  const sheet = draft.sheet as Record<string, unknown> | null;
  if (!sheet || typeof sheet !== "object") return null;
  const cell = (v: unknown): Cell =>
    typeof v === "string" || (typeof v === "number" && Number.isFinite(v)) ? v : null;
  const table = (rows: unknown, columns: readonly string[]) =>
    Array.isArray(rows)
      ? rows
          .filter((row): row is Record<string, unknown> => Boolean(row) && typeof row === "object")
          .slice(0, 40)
          .map((row) => Object.fromEntries(columns.map((column) => [column, cell(row[column])])))
      : [];
  return {
    reportDate: typeof draft.reportDate === "string" && DATE.test(draft.reportDate) ? draft.reportDate : null,
    weather: text(draft.weather),
    labourCount: Number.isSafeInteger(draft.labourCount) ? Number(draft.labourCount) : null,
    equipment: lines(draft.equipment),
    completedActivities: lines(draft.completedActivities),
    ongoingActivities: lines(draft.ongoingActivities),
    issues: lines(draft.issues),
    delays: lines(draft.delays),
    sheet: {
      weatherCondition: DAILY_REPORT_WEATHER.has(String(sheet.weatherCondition))
        ? (sheet.weatherCondition as DailyReportAssistantDraft["sheet"]["weatherCondition"])
        : null,
      temperature: text(sheet.temperature),
      humidity: text(sheet.humidity),
      notes: text(sheet.notes),
      activities: table(sheet.activities, DAILY_REPORT_TABLES.activities),
      materials: table(sheet.materials, DAILY_REPORT_TABLES.materials),
      staff: table(sheet.staff, DAILY_REPORT_TABLES.staff),
      workers: table(sheet.workers, DAILY_REPORT_TABLES.workers),
      equipment: table(sheet.equipment, DAILY_REPORT_TABLES.equipment),
    },
  };
}

export async function siteDailyReportAssistantAvailability(
  handle: string,
  contractId: string,
): Promise<Failure | { status: "ready"; available: boolean; remainingThisMonth: number }> {
  if (!UUID.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`/api/v1/contracts/${encodeURIComponent(contractId)}/site/daily-report-assistant`), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  // An older API without spec 350 also answers 404: the form then simply has no assistant.
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  const body = (await result.response.json().catch(() => null))?.data;
  if (typeof body?.available !== "boolean" || !Number.isSafeInteger(body?.remainingThisMonth))
    return { status: "unavailable" };
  return { status: "ready", available: body.available, remainingThisMonth: body.remainingThisMonth };
}

export async function draftSiteDailyReportWithAssistant(
  handle: string,
  contractId: string,
  input: { message: string; history: string; current: string; locale: "en" | "ar"; photo: File | null },
): Promise<
  | Failure
  | { status: "declined" | "limit-reached" | "busy" | "disabled" }
  | {
      status: "ready";
      reply: string;
      draft: DailyReportAssistantDraft;
      observations: string[];
      remainingThisMonth: number;
    }
> {
  if (!UUID.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) => {
    const body = new FormData();
    body.append("message", input.message);
    body.append("history", input.history);
    body.append("current", input.current);
    body.append("locale", input.locale);
    if (input.photo) body.append("photo", input.photo, input.photo.name || "photo.jpg");
    return fetch(apiUrl(`/api/v1/contracts/${encodeURIComponent(contractId)}/site/daily-report-assistant/drafts`), {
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
  const draft = parseDailyReportDraft(data?.draft);
  if (typeof data?.reply !== "string" || !draft || !Array.isArray(data?.observations)) return { status: "unavailable" };
  return {
    status: "ready",
    reply: data.reply,
    draft,
    observations: data.observations.filter((note: unknown): note is string => typeof note === "string").slice(0, 3),
    remainingThisMonth: Number.isSafeInteger(data.remainingThisMonth) ? data.remainingThisMonth : 0,
  };
}

/** Spec 351: the RFI and NCR forms' assistants. Every value is re-checked here before it reaches the browser. */
export type SiteIssueKind = "rfi" | "ncr";
export type RfiAssistantDraft = { drawingId: string | null; subject: string | null; question: string | null };
export type NcrAssistantDraft = {
  discipline: string | null;
  severity: string | null;
  location: string | null;
  description: string | null;
  correctiveAction: string | null;
  deadline: string | null;
};
const NCR_DISCIPLINES = new Set(["Architectural", "Structural", "Mechanical", "Electrical", "Plumbing"]);
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function issueText(value: unknown, max: number): string | null | undefined {
  if (value === null) return null;
  return typeof value === "string" && value.length <= max ? value : undefined;
}

function parseIssueDraft(kind: SiteIssueKind, value: unknown): RfiAssistantDraft | NcrAssistantDraft | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const draft = value as Record<string, unknown>;
  if (kind === "rfi") {
    const drawingId =
      draft.drawingId === null || (typeof draft.drawingId === "string" && UUID.test(draft.drawingId))
        ? draft.drawingId
        : undefined;
    const subject = issueText(draft.subject, 255);
    const question = issueText(draft.question, 10000);
    if (drawingId === undefined || subject === undefined || question === undefined) return null;
    return { drawingId: drawingId as string | null, subject, question };
  }
  const discipline =
    draft.discipline === null || (typeof draft.discipline === "string" && NCR_DISCIPLINES.has(draft.discipline))
      ? (draft.discipline as string | null)
      : undefined;
  const deadline =
    draft.deadline === null || (typeof draft.deadline === "string" && LOCAL_DATE_TIME.test(draft.deadline))
      ? (draft.deadline as string | null)
      : undefined;
  const severity = issueText(draft.severity, 32);
  const location = issueText(draft.location, 255);
  const description = issueText(draft.description, 10000);
  const correctiveAction = issueText(draft.correctiveAction, 10000);
  if ([discipline, deadline, severity, location, description, correctiveAction].includes(undefined)) return null;
  return {
    discipline: discipline ?? null,
    severity: severity ?? null,
    location: location ?? null,
    description: description ?? null,
    correctiveAction: correctiveAction ?? null,
    deadline: deadline ?? null,
  };
}

export async function siteIssueAssistantAvailability(
  handle: string,
  kind: SiteIssueKind,
  contractId: string,
): Promise<Failure | { status: "ready"; available: boolean; remainingThisMonth: number }> {
  if (!UUID.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`/api/v1/contracts/${encodeURIComponent(contractId)}/site/${kind}-assistant`), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  // An older API without spec 351 also answers 404: the form then simply has no assistant.
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  const body = (await result.response.json().catch(() => null))?.data;
  if (typeof body?.available !== "boolean" || !Number.isSafeInteger(body?.remainingThisMonth))
    return { status: "unavailable" };
  return { status: "ready", available: body.available, remainingThisMonth: body.remainingThisMonth };
}

export async function draftSiteIssueWithAssistant(
  handle: string,
  kind: SiteIssueKind,
  contractId: string,
  input: { message: string; history: string; current: string; locale: "en" | "ar"; photo: File | null },
): Promise<
  | Failure
  | { status: "declined" | "limit-reached" | "busy" | "disabled" }
  | {
      status: "ready";
      reply: string;
      draft: RfiAssistantDraft | NcrAssistantDraft;
      observations: string[];
      remainingThisMonth: number;
    }
> {
  if (!UUID.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) => {
    const body = new FormData();
    body.append("message", input.message);
    body.append("history", input.history);
    body.append("current", input.current);
    body.append("locale", input.locale);
    if (input.photo) body.append("photo", input.photo, input.photo.name || "photo.jpg");
    return fetch(apiUrl(`/api/v1/contracts/${encodeURIComponent(contractId)}/site/${kind}-assistant/drafts`), {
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
  const draft = parseIssueDraft(kind, data?.draft);
  if (typeof data?.reply !== "string" || !draft || !Array.isArray(data?.observations)) return { status: "unavailable" };
  return {
    status: "ready",
    reply: data.reply,
    draft,
    observations: data.observations.filter((note: unknown): note is string => typeof note === "string").slice(0, 3),
    remainingThisMonth: Number.isSafeInteger(data.remainingThisMonth) ? data.remainingThisMonth : 0,
  };
}

/** Spec 353: "Ask your project" (managers; read-only answers about site and progress records). */
export type ProjectAnswerSource = {
  kind: "ncr" | "inspection" | "rfi" | "meeting" | "daily-report" | "task" | "programme";
  id: string;
  contractId: string;
  label: string;
  open: boolean;
};
export type ProjectAskTurn = { role: "person" | "assistant"; text: string };

const SOURCE_KINDS = new Set(["ncr", "inspection", "rfi", "meeting", "daily-report", "task", "programme"]);

function parseSources(value: unknown): ProjectAnswerSource[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is ProjectAnswerSource =>
        typeof item === "object" &&
        item !== null &&
        SOURCE_KINDS.has(item.kind) &&
        UUID.test(String(item.id)) &&
        UUID.test(String(item.contractId)) &&
        typeof item.label === "string" &&
        typeof item.open === "boolean",
    )
    .slice(0, 8)
    .map((item) => ({
      kind: item.kind,
      id: item.id,
      contractId: item.contractId,
      label: item.label.slice(0, 120),
      open: item.open,
    }));
}

export async function projectAskAvailability(
  handle: string,
  projectId: string,
): Promise<Failure | { status: "ready"; available: boolean; remainingThisMonth: number; roles: string[] }> {
  if (!UUID.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`/api/v1/projects/${encodeURIComponent(projectId)}/ask`), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  // Not a manager on this project, or an older API without spec 353: the page simply has no box.
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  const body = (await result.response.json().catch(() => null))?.data;
  if (typeof body?.available !== "boolean" || !Number.isSafeInteger(body?.remainingThisMonth))
    return { status: "unavailable" };
  return {
    status: "ready",
    available: body.available,
    remainingThisMonth: body.remainingThisMonth,
    roles: Array.isArray(body.roles)
      ? body.roles.filter((role: unknown): role is string => typeof role === "string")
      : [],
  };
}

export async function askYourProject(
  handle: string,
  projectId: string,
  input: { question: string; history: ProjectAskTurn[]; locale: "en" | "ar" },
): Promise<
  | Failure
  | { status: "declined" | "limit-reached" | "busy" | "disabled" }
  | { status: "ready"; answer: string; sources: ProjectAnswerSource[]; remainingThisMonth: number }
> {
  if (!UUID.test(projectId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`/api/v1/projects/${encodeURIComponent(projectId)}/ask`), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
    }),
  );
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
  if (typeof data?.answer !== "string" || !data.answer.trim()) return { status: "unavailable" };
  return {
    status: "ready",
    answer: data.answer.slice(0, 2500),
    sources: parseSources(data.sources),
    remainingThisMonth: Number.isSafeInteger(data.remainingThisMonth) ? data.remainingThisMonth : 0,
  };
}

export type PrequalSummary = { overview: string; facts: string[]; gaps: string[]; remainingThisMonth: number };

function textList(value: unknown, max: number): string[] {
  return Array.isArray(value)
    ? value
        .filter((line): line is string => typeof line === "string" && line.trim() !== "")
        .slice(0, max)
        .map((line) => line.slice(0, 300))
    : [];
}

/** Spec 354: whether the AI summary of pre-qualification answers is on for this evaluator and tender. */
export async function prequalSummaryAvailability(
  handle: string,
  tenderId: string,
): Promise<Failure | { status: "ready"; available: boolean; remainingThisMonth: number }> {
  if (!UUID.test(tenderId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`/api/v1/tenders/${encodeURIComponent(tenderId)}/prequalification/summary`), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  // Not the technical evaluator, or an older API without spec 354: the page simply has no button.
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  const body = (await result.response.json().catch(() => null))?.data;
  if (typeof body?.available !== "boolean" || !Number.isSafeInteger(body?.remainingThisMonth))
    return { status: "unavailable" };
  return { status: "ready", available: body.available, remainingThisMonth: body.remainingThisMonth };
}

/** Spec 354: summarises one contractor's pre-qualification answers. Describes only; nothing is kept. */
export async function summarisePrequalAnswers(
  handle: string,
  tenderId: string,
  input: { registrationId: string; locale: "en" | "ar" },
): Promise<
  | Failure
  | { status: "declined" | "limit-reached" | "busy" | "disabled" | "no-answers" }
  | ({ status: "ready" } & PrequalSummary)
> {
  if (!UUID.test(tenderId) || !UUID.test(input.registrationId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`/api/v1/tenders/${encodeURIComponent(tenderId)}/prequalification/summary`), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
    }),
  );
  if (result.status !== "response") return result;
  const response = result.response;
  const payload = await response.json().catch(() => null);
  const code = payload?.error?.code;
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "denied" };
  if (code === "ASSISTANT_DISABLED") return { status: "disabled" };
  if (response.status === 404) return { status: "inaccessible" };
  if (code === "PREQUAL_SUMMARY_NO_ANSWERS") return { status: "no-answers" };
  if (code === "ASSISTANT_DECLINED") return { status: "declined" };
  if (code === "ASSISTANT_LIMIT_REACHED") return { status: "limit-reached" };
  if (response.status === 429 || code === "ASSISTANT_UNAVAILABLE") return { status: "busy" };
  if (!response.ok) return { status: "unavailable" };
  const data = payload?.data;
  if (typeof data?.overview !== "string") return { status: "unavailable" };
  return {
    status: "ready",
    overview: data.overview.slice(0, 900),
    facts: textList(data.facts, 12),
    gaps: textList(data.gaps, 30),
    remainingThisMonth: Number.isSafeInteger(data.remainingThisMonth) ? data.remainingThisMonth : 0,
  };
}

export type BoqRateSuggestion = {
  line: number;
  rateItemId: string;
  code: string;
  description: string;
  unit: string;
  unitDiffers: boolean;
  reason: string;
};

/** Spec 355: whether AI rate-item suggestions are on for this build-up and person. */
export async function boqRateSuggestionAvailability(
  handle: string,
  buildupId: string,
): Promise<Failure | { status: "ready"; available: boolean; remainingThisMonth: number }> {
  if (!UUID.test(buildupId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`/api/v1/company/price-buildups/${encodeURIComponent(buildupId)}/rate-suggestions`), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  // Not an editor of this build-up, or an older API without spec 355: the page simply has no button.
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  const body = (await result.response.json().catch(() => null))?.data;
  if (typeof body?.available !== "boolean" || !Number.isSafeInteger(body?.remainingThisMonth))
    return { status: "unavailable" };
  return { status: "ready", available: body.available, remainingThisMonth: body.remainingThisMonth };
}

/** Spec 355: asks for rate-library suggestions for BOQ lines. Only wording and units are sent; nothing is saved. */
export async function suggestBoqRateItems(
  handle: string,
  buildupId: string,
  input: {
    lines: { line: number; ref: string | null; description: string; unit: string | null }[];
    locale: "en" | "ar";
  },
): Promise<
  | Failure
  | { status: "declined" | "limit-reached" | "busy" | "disabled" | "empty-library" }
  | {
      status: "ready";
      suggestions: BoqRateSuggestion[];
      noMatch: { line: number; reason: string }[];
      remainingThisMonth: number;
    }
> {
  if (!UUID.test(buildupId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`/api/v1/company/price-buildups/${encodeURIComponent(buildupId)}/rate-suggestions`), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
    }),
  );
  if (result.status !== "response") return result;
  const response = result.response;
  const payload = await response.json().catch(() => null);
  const code = payload?.error?.code;
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 403) return { status: "denied" };
  if (code === "ASSISTANT_DISABLED") return { status: "disabled" };
  if (response.status === 404) return { status: "inaccessible" };
  if (code === "RATE_LIBRARY_EMPTY") return { status: "empty-library" };
  if (code === "ASSISTANT_DECLINED") return { status: "declined" };
  if (code === "ASSISTANT_LIMIT_REACHED") return { status: "limit-reached" };
  if (response.status === 429 || code === "ASSISTANT_UNAVAILABLE") return { status: "busy" };
  if (!response.ok) return { status: "unavailable" };
  const data = payload?.data;
  if (!Array.isArray(data?.suggestions) || !Array.isArray(data?.noMatch)) return { status: "unavailable" };
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
  return {
    status: "ready",
    suggestions: data.suggestions
      .filter(
        (item: Record<string, unknown> | null): item is Record<string, unknown> =>
          Number.isSafeInteger(item?.line) && typeof item?.rateItemId === "string" && UUID.test(item.rateItemId),
      )
      .map((item: Record<string, unknown>) => ({
        line: item.line as number,
        rateItemId: item.rateItemId as string,
        code: text(item.code, 40),
        description: text(item.description, 300),
        unit: text(item.unit, 20),
        unitDiffers: item.unitDiffers === true,
        reason: text(item.reason, 200),
      })),
    noMatch: data.noMatch
      .filter((item: Record<string, unknown> | null): item is Record<string, unknown> =>
        Number.isSafeInteger(item?.line),
      )
      .map((item: Record<string, unknown>) => ({ line: item.line as number, reason: text(item.reason, 200) })),
    remainingThisMonth: Number.isSafeInteger(data.remainingThisMonth) ? data.remainingThisMonth : 0,
  };
}

export const ASSISTANT_HELPER_KEYS = [
  "daily-report",
  "inspection-request",
  "rfi",
  "ncr",
  "ask",
  "prequal-summary",
  "boq-suggestions",
] as const;
export type AssistantHelperKey = (typeof ASSISTANT_HELPER_KEYS)[number];
export type AssistantHelperPlace = {
  projectId: string | null;
  contractId: string | null;
  tenderId: string | null;
  projectLabel: string | null;
};

/** Spec 356: the AI helpers this person can use, for the row on Home. Empty while the AI is switched off. */
export async function assistantHelpers(handle: string): Promise<
  | Failure
  | {
      status: "ready";
      available: boolean;
      remainingThisMonth: number;
      helpers: { key: AssistantHelperKey; places: AssistantHelperPlace[] }[];
    }
> {
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl("/api/v1/assistant/helpers"), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (result.response.status === 403) return { status: "denied" };
  // An older API without spec 356: Home simply has no AI row.
  if (result.response.status === 404) return { status: "inaccessible" };
  if (!result.response.ok) return { status: "unavailable" };
  const body = (await result.response.json().catch(() => null))?.data;
  if (
    typeof body?.available !== "boolean" ||
    !Number.isSafeInteger(body?.remainingThisMonth) ||
    !Array.isArray(body?.helpers)
  )
    return { status: "unavailable" };
  const id = (value: unknown) => (typeof value === "string" && UUID.test(value) ? value : null);
  const helpers = (body.helpers as unknown[])
    .filter(
      (helper): helper is { key: AssistantHelperKey; places: unknown[] } =>
        typeof helper === "object" &&
        helper !== null &&
        ASSISTANT_HELPER_KEYS.includes((helper as { key: AssistantHelperKey }).key) &&
        Array.isArray((helper as { places: unknown }).places),
    )
    .map((helper) => ({
      key: helper.key,
      places: helper.places.slice(0, 3).map((place) => {
        const row = (typeof place === "object" && place !== null ? place : {}) as Record<string, unknown>;
        return {
          projectId: id(row.projectId),
          contractId: id(row.contractId),
          tenderId: id(row.tenderId),
          projectLabel: typeof row.projectLabel === "string" ? row.projectLabel.slice(0, 200) : null,
        };
      }),
    }))
    .filter((helper) => helper.places.length > 0);
  return { status: "ready", available: body.available, remainingThisMonth: body.remainingThisMonth, helpers };
}

export const SITE_AGENT_FORMS = ["inspection-request", "rfi", "ncr", "daily-report"] as const;
export type SiteAgentForm = (typeof SITE_AGENT_FORMS)[number];
export type SiteAgentPlace = { projectId: string; contractId: string; projectLabel: string; forms: SiteAgentForm[] };
export type SiteAgentStep = {
  form: SiteAgentForm;
  request: string;
  status: "ready" | "failed" | "limit-reached";
  reply: string;
  draft: Record<string, unknown> | null;
  observations: string[];
};

const isAgentForm = (value: unknown): value is SiteAgentForm => SITE_AGENT_FORMS.includes(value as SiteAgentForm);

/** Spec 357: where this person can use the site agent. Empty while the AI is switched off. */
export async function siteAgentPlaces(
  handle: string,
): Promise<Failure | { status: "ready"; available: boolean; remainingThisMonth: number; contracts: SiteAgentPlace[] }> {
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl("/api/v1/agent"), {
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
  if (
    typeof body?.available !== "boolean" ||
    !Number.isSafeInteger(body?.remainingThisMonth) ||
    !Array.isArray(body?.contracts)
  )
    return { status: "unavailable" };
  const contracts = (body.contracts as Record<string, unknown>[])
    .filter(
      (row) =>
        typeof row?.projectId === "string" &&
        UUID.test(row.projectId) &&
        typeof row.contractId === "string" &&
        UUID.test(row.contractId) &&
        Array.isArray(row.forms),
    )
    .map((row) => ({
      projectId: row.projectId as string,
      contractId: row.contractId as string,
      projectLabel: typeof row.projectLabel === "string" ? row.projectLabel.slice(0, 200) : "",
      forms: (row.forms as unknown[]).filter(isAgentForm),
    }))
    .filter((row) => row.forms.length > 0);
  return { status: "ready", available: body.available, remainingThisMonth: body.remainingThisMonth, contracts };
}

/** Spec 357: asks the agent to split a request into site-form steps and draft each. Nothing is sent. */
export async function planSiteAgentRequest(
  handle: string,
  contractId: string,
  input: { request: string; locale: "en" | "ar"; photo: File | null },
): Promise<
  | Failure
  | { status: "declined" | "limit-reached" | "busy" | "disabled" }
  | { status: "ready"; reply: string; steps: SiteAgentStep[]; remainingThisMonth: number }
> {
  if (!UUID.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) => {
    const body = new FormData();
    body.append("request", input.request);
    body.append("locale", input.locale);
    if (input.photo) body.append("photo", input.photo, input.photo.name || "photo.jpg");
    return fetch(apiUrl(`/api/v1/contracts/${encodeURIComponent(contractId)}/agent/plans`), {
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
  if (typeof data?.reply !== "string" || !Array.isArray(data?.steps)) return { status: "unavailable" };
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
  const steps: SiteAgentStep[] = (data.steps as Record<string, unknown>[])
    .filter((step) => isAgentForm(step?.form))
    .slice(0, 4)
    .map((step) => ({
      form: step.form as SiteAgentForm,
      request: text(step.request, 1500),
      status: step.status === "ready" ? "ready" : step.status === "limit-reached" ? "limit-reached" : "failed",
      reply: text(step.reply, 1500),
      draft:
        step.status === "ready" && typeof step.draft === "object" && step.draft !== null && !Array.isArray(step.draft)
          ? (step.draft as Record<string, unknown>)
          : null,
      observations: Array.isArray(step.observations)
        ? step.observations.filter((note): note is string => typeof note === "string").slice(0, 8)
        : [],
    }));
  return {
    status: "ready",
    reply: data.reply.slice(0, 1000),
    steps,
    remainingThisMonth: Number.isSafeInteger(data.remainingThisMonth) ? data.remainingThisMonth : 0,
  };
}

/** Owner request 20 Dec 2026: the disciplines the current person may raise a manual NCR in; none hides the form. */
export async function siteNcrRaiseDisciplines(
  handle: string,
  contractId: string,
): Promise<Failure | { status: "ready"; disciplines: string[] }> {
  if (!UUID.test(contractId)) return { status: "inaccessible" };
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`/api/v1/contracts/${encodeURIComponent(contractId)}/site/ncr-raise-options`), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (result.response.status === 401) return { status: "unauthenticated" };
  if (!result.response.ok) return { status: "unavailable" };
  const list = (await result.response.json().catch(() => null))?.data?.disciplines;
  if (!Array.isArray(list) || list.some((name) => typeof name !== "string")) return { status: "unavailable" };
  return { status: "ready", disciplines: list as string[] };
}
