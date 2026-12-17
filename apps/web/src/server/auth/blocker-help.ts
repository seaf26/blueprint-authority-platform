import { getSessionCredentials, refreshTokens, rotateSession } from "@/server/auth/bff";

/** Owner decision 17 Dec 2026: who can clear a blocker; a link if it is you, else they are told (once a day). */
export type BlockerHelpItem = {
  kind: string;
  key: string;
  canFix: boolean;
  targetPath: string | null;
  fixers: string[];
  toldAt: string | null;
  /** Outside working hours: when the reminder will reach them. */
  scheduledFor: string | null;
  urgent: boolean;
  canUrgent: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function projectBlockerHelp(
  handle: string,
  projectId: string,
  input: { items: Array<{ kind: string; subjectId?: string }>; notify: boolean; urgent: boolean; locale: "en" | "ar" },
): Promise<{ status: "ready"; items: BlockerHelpItem[] } | { status: "unauthenticated" | "inaccessible" | "invalid" | "unavailable" }> {
  if (!UUID.test(projectId)) return { status: "inaccessible" };
  const session = await getSessionCredentials(handle);
  if (!session) return { status: "unauthenticated" };
  let accessToken = session.access_token;
  const expiry = Date.parse(session.access_token_expires_at);
  if (!Number.isFinite(expiry) || expiry <= Date.now() + 30_000) {
    const refreshed = await refreshTokens(session.refresh_token);
    if (!refreshed || !(await rotateSession(handle, session.refresh_token, refreshed))) return { status: "unauthenticated" };
    accessToken = refreshed.access_token;
  }
  const base = process.env.IDENTITY_API_BASE_URL;
  if (!base) return { status: "unavailable" };
  const response = await fetch(new URL(`/api/v1/projects/${encodeURIComponent(projectId)}/blocker-help`, base), {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(input),
  }).catch(() => null);
  if (!response) return { status: "unavailable" };
  if (response.status === 401) return { status: "unauthenticated" };
  if (response.status === 422) return { status: "invalid" };
  if (!response.ok) return { status: "inaccessible" };
  const body = (await response.json().catch(() => null)) as { data?: { items?: unknown } } | null;
  if (!Array.isArray(body?.data?.items)) return { status: "unavailable" };
  const items: BlockerHelpItem[] = [];
  for (const raw of body.data.items as Array<Record<string, unknown>>) {
    if (!raw || typeof raw.kind !== "string" || typeof raw.key !== "string" || typeof raw.canFix !== "boolean") continue;
    const target = typeof raw.targetPath === "string" && raw.targetPath.startsWith("/dashboard/") ? raw.targetPath : null;
    items.push({
      kind: raw.kind,
      key: raw.key,
      canFix: raw.canFix && target !== null,
      targetPath: raw.canFix ? target : null,
      fixers: Array.isArray(raw.fixers) ? raw.fixers.filter((name): name is string => typeof name === "string").slice(0, 5) : [],
      toldAt: typeof raw.toldAt === "string" && Number.isFinite(Date.parse(raw.toldAt)) ? raw.toldAt : null,
      scheduledFor: typeof raw.scheduledFor === "string" && Number.isFinite(Date.parse(raw.scheduledFor)) ? raw.scheduledFor : null,
      urgent: raw.urgent === true,
      canUrgent: raw.canUrgent === true,
    });
  }
  return { status: "ready", items };
}
