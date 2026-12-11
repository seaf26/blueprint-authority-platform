import "server-only";

import { getSessionCredentials, refreshTokens, rotateSession } from "./bff";
import { requestWithCurrentSession } from "./dashboard-data.mjs";

/** Staff tasks (owner decision 11 Dec 2026): server-side file calls. JSON calls go through route-helpers. */

type Failure = { status: "unauthenticated" | "denied" | "inaccessible" | "unavailable" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function apiUrl(path: string) {
  const base = process.env.IDENTITY_API_BASE_URL;
  if (!base) throw new Error("IDENTITY_API_BASE_URL must be configured.");
  return new URL(path, base);
}

const dependencies = { getSessionCredentials, refreshTokens, rotateSession } as Parameters<
  typeof requestWithCurrentSession
>[1];

const filesPath = (contractId: string, taskId: string) =>
  `/api/v1/contracts/${encodeURIComponent(contractId)}/site/staff-tasks/${encodeURIComponent(taskId)}/files`;

function failure(status: number): Failure {
  if (status === 401) return { status: "unauthenticated" };
  if (status === 403) return { status: "denied" };
  if (status === 404) return { status: "inaccessible" };
  return { status: "unavailable" };
}

export async function uploadStaffTaskFile(
  handle: string,
  contractId: string,
  taskId: string,
  commandId: string,
  file: File,
): Promise<
  Failure | { status: "ready"; fileVersionId: string } | { status: "invalid" | "limit-reached" | "conflict" }
> {
  const result = await requestWithCurrentSession(handle, dependencies, (token) => {
    const body = new FormData();
    body.append("file", file, file.name || "file");
    return fetch(apiUrl(filesPath(contractId, taskId)), {
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}`, "Idempotency-Key": commandId },
      body,
    });
  });
  if (result.status !== "response") return result;
  if (result.response.status === 409) return { status: "conflict" };
  if (result.response.status === 422) {
    const code = (await result.response.json().catch(() => null))?.error?.code;
    return { status: code === "TASK_FILE_LIMIT_REACHED" ? "limit-reached" : "invalid" };
  }
  if (!result.response.ok) return failure(result.response.status);
  const fileVersionId = (await result.response.json().catch(() => null))?.data?.fileVersionId;
  return UUID.test(String(fileVersionId)) ? { status: "ready", fileVersionId } : { status: "unavailable" };
}

export async function openStaffTaskFile(
  handle: string,
  contractId: string,
  taskId: string,
  fileVersionId: string,
): Promise<Failure | { status: "ready"; response: Response }> {
  const result = await requestWithCurrentSession(handle, dependencies, (token) =>
    fetch(apiUrl(`${filesPath(contractId, taskId)}/${encodeURIComponent(fileVersionId)}`), {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      headers: { Authorization: `Bearer ${token}` },
    }),
  );
  if (result.status !== "response") return result;
  if (!result.response.ok) return failure(result.response.status);
  return { status: "ready", response: result.response };
}
