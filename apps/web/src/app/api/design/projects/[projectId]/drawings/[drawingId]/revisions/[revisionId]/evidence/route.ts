import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  downloadDesignRevisionEvidence,
  retryProjectDesignRevisionEvidenceAttach,
  SESSION_COOKIE,
  submitProjectDesignRevisionEvidence,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ projectId: string; drawingId: string; revisionId: string }>;
};

function responseFor(result: { status: string; [key: string]: unknown }): NextResponse {
  const status =
    {
      attached: 200,
      uploaded: 202,
      unauthenticated: 401,
      inaccessible: 404,
      conflict: 409,
      invalid: 422,
      unavailable: 502,
    }[result.status] ?? 502;

  return NextResponse.json(result, { status });
}

function validUuid(value: FormDataEntryValue | null): value is string {
  return typeof value === "string" && UUID.test(value);
}

export async function GET(request: Request, { params }: RouteContext) {
  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const { projectId, drawingId, revisionId } = await params;
  if (![projectId, drawingId, revisionId].every((value) => UUID.test(value))) {
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  }

  const result = await downloadDesignRevisionEvidence(sessionHandle, projectId, drawingId, revisionId);
  if (result.status !== "ready") {
    const status = { unauthenticated: 401, denied: 403, inaccessible: 404, unavailable: 502 }[result.status] ?? 502;
    return NextResponse.json({ status: result.status }, { status });
  }

  return new Response(result.response.body, {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": "attachment; filename=design-revision-evidence",
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function POST(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  }

  const sessionHandle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!sessionHandle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });

  const { projectId, drawingId, revisionId } = await params;
  if (![projectId, drawingId, revisionId].every((value) => UUID.test(value))) {
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.toLowerCase().startsWith("multipart/form-data")) {
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ status: "invalid" }, { status: 422 });
    }

    const keys = [...form.keys()];
    if (keys.length !== 3 || keys.some((key) => !["upload_command_id", "attach_command_id", "file"].includes(key))) {
      return NextResponse.json({ status: "invalid" }, { status: 422 });
    }

    const uploadCommandId = form.get("upload_command_id");
    const attachCommandId = form.get("attach_command_id");
    const file = form.get("file");
    if (!validUuid(uploadCommandId) || !validUuid(attachCommandId) || !(file instanceof File)) {
      return NextResponse.json({ status: "invalid" }, { status: 422 });
    }

    return responseFor(
      await submitProjectDesignRevisionEvidence(sessionHandle, {
        projectId,
        drawingId,
        revisionId,
        uploadCommandId,
        attachCommandId,
        file,
      }),
    );
  }

  if (!contentType.toLowerCase().startsWith("application/json")) {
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
  if (
    Object.keys(input).some((key) => !["attach_command_id", "file_version_id"].includes(key)) ||
    typeof input.attach_command_id !== "string" ||
    !UUID.test(input.attach_command_id) ||
    typeof input.file_version_id !== "string" ||
    !UUID.test(input.file_version_id)
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  return responseFor(
    await retryProjectDesignRevisionEvidenceAttach(sessionHandle, {
      projectId,
      drawingId,
      revisionId,
      attachCommandId: input.attach_command_id,
      fileVersionId: input.file_version_id,
    }),
  );
}
