import { NextResponse } from "next/server";

import {
  readCookie,
  receiveProjectDesignTransmittal,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RouteContext = { params: Promise<{ projectId: string; transmittalId: string }> };

function responseFor(result: { status: string; [key: string]: unknown }): NextResponse {
  const status =
    {
      received: 201,
      unauthenticated: 401,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;
  return NextResponse.json(result, { status });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  }

  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const { projectId, transmittalId } = await params;
  if (!UUID.test(projectId) || !UUID.test(transmittalId)) {
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  }

  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ status: "invalid" }, { status: 415 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  const input = body as Record<string, unknown>;
  const reviewerCustomerAccountIds = input.reviewer_customer_account_ids;
  if (
    Object.keys(input).some(
      (key) => !["command_id", "business_version", "concurrency_version", "reviewer_customer_account_ids"].includes(key),
    ) ||
    typeof input.command_id !== "string" ||
    !UUID.test(input.command_id) ||
    !Number.isSafeInteger(input.business_version) ||
    (input.business_version as number) < 1 ||
    !Number.isSafeInteger(input.concurrency_version) ||
    (input.concurrency_version as number) < 1 ||
    !Array.isArray(reviewerCustomerAccountIds) ||
    reviewerCustomerAccountIds.length === 0 ||
    reviewerCustomerAccountIds.some((id) => typeof id !== "string" || !UUID.test(id)) ||
    new Set(reviewerCustomerAccountIds).size !== reviewerCustomerAccountIds.length
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  return responseFor(
    await receiveProjectDesignTransmittal(sessionHandle, {
      projectId,
      transmittalId,
      commandId: input.command_id,
      businessVersion: input.business_version as number,
      concurrencyVersion: input.concurrency_version as number,
      reviewerCustomerAccountIds: reviewerCustomerAccountIds as string[],
    }),
  );
}
