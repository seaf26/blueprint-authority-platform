import type { FieldDrawingMarkup, MarkupShape } from "@/server/auth/field-drawing-markups";

/** Spec 348: browser calls to the same-origin markup routes. The server decides every rule. */

export type MarkupCallResult =
  | { ok: true; markup: FieldDrawingMarkup | null }
  | { ok: false; reason: "offline" | "conflict" | "invalid" | "denied" | "failed" };

function csrfToken(): string | null {
  const cookie = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("blueprint-csrf="));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice("blueprint-csrf=".length));
  } catch {
    return null;
  }
}

const base = (contractId: string, shopDrawingId: string) =>
  `/api/contracts/${encodeURIComponent(contractId)}/field-documents/${encodeURIComponent(shopDrawingId)}/markups`;

async function send(url: string, method: "POST" | "PUT", body: unknown): Promise<MarkupCallResult> {
  const csrf = csrfToken();
  if (!csrf) return { ok: false, reason: "denied" };
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      cache: "no-store",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, reason: navigator.onLine === false ? "offline" : "failed" };
  }
  if (response.status === 409) return { ok: false, reason: "conflict" };
  if (response.status === 422) return { ok: false, reason: "invalid" };
  if (response.status === 401 || response.status === 403) return { ok: false, reason: "denied" };
  if (!response.ok) return { ok: false, reason: "failed" };
  const json = await response.json().catch(() => null);
  const markup = json?.markup;
  return { ok: true, markup: markup && typeof markup === "object" && "state" in markup ? markup : null };
}

export const markupApi = {
  create: (
    contractId: string,
    shopDrawingId: string,
    body: {
      markupId: string;
      fileVersionId: string;
      page: number;
      shapes: MarkupShape[];
      replacesMarkupId: string | null;
    },
  ) => send(base(contractId, shopDrawingId), "POST", body),
  update: (contractId: string, shopDrawingId: string, markupId: string, recordVersion: number, shapes: MarkupShape[]) =>
    send(`${base(contractId, shopDrawingId)}/${encodeURIComponent(markupId)}`, "PUT", { recordVersion, shapes }),
  share: (contractId: string, shopDrawingId: string, markupId: string, recordVersion: number) =>
    send(`${base(contractId, shopDrawingId)}/${encodeURIComponent(markupId)}/commands/share`, "POST", {
      recordVersion,
    }),
  discard: (contractId: string, shopDrawingId: string, markupId: string, recordVersion: number) =>
    send(`${base(contractId, shopDrawingId)}/${encodeURIComponent(markupId)}/commands/discard`, "POST", {
      recordVersion,
    }),
};
