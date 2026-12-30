type Answer<T> = { ok: true; data: T } | { ok: false; status: number; code?: string };

/** Sends one Purchasing change from the browser: same origin, CSRF token, JSON. Never throws. */
export function sendPurchasing<T>(url: string, method: "POST" | "PUT", body: unknown): Promise<Answer<T>> {
  return send<T>(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

/** The same with one file. The id keeps a repeated press from filing it twice. */
export function sendPurchasingFile<T>(url: string, file: File): Promise<Answer<T>> {
  const body = new FormData();
  body.set("commandId", crypto.randomUUID());
  body.set("file", file);
  return send<T>(url, { method: "POST", body });
}

async function send<T>(url: string, init: RequestInit): Promise<Answer<T>> {
  const token = document.cookie.match(/(?:^|; )blueprint-csrf=([^;]+)/)?.[1] ?? "";
  try {
    const response = await fetch(url, {
      ...init,
      credentials: "same-origin",
      headers: { ...init.headers, "X-CSRF-Token": decodeURIComponent(token) },
    });
    const answer = (await response.json().catch(() => null)) as { code?: string; data?: T } | null;
    if (response.ok && answer?.data) return { ok: true, data: answer.data };
    return { ok: false, status: response.status, code: answer?.code };
  } catch {
    // No answer at all: the network, not the server, said no.
    return { ok: false, status: 0 };
  }
}
