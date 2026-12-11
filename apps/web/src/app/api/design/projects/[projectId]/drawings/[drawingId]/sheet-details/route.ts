import { NextResponse } from "next/server";

import {
  readCookie,
  requestHasTrustedOrigin,
  requestHasValidCsrf,
  SESSION_COOKIE,
  saveProjectDesignDrawingSheetDetails,
} from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECTIONS = new Set(["first-angle", "third-angle"]);
type RouteContext = { params: Promise<{ projectId: string; drawingId: string }> };

const STATUS: Record<string, number> = {
  saved: 200,
  unauthenticated: 401,
  forbidden: 403,
  inaccessible: 404,
  frozen: 409,
  stale: 409,
  invalid: 422,
  unavailable: 502,
};

function text(value: unknown, max: number): string | null | false {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || value.trim().length > max) return false;
  return value.trim() === "" ? null : value.trim();
}

/** The designer saves a drawing's optional sheet details (owner decision 10 Dec 2026). */
export async function PUT(request: Request, { params }: RouteContext) {
  if (!requestHasTrustedOrigin(request) || !requestHasValidCsrf(request)) {
    return NextResponse.json({ status: "invalid" }, { status: 403 });
  }
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId, drawingId } = await params;
  if (!UUID.test(projectId) || !UUID.test(drawingId))
    return NextResponse.json({ status: "inaccessible" }, { status: 404 });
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
  const allowed = new Set(["expected_record_version", "scale", "sheet_size", "projection", "cad_reference"]);
  const scale = text(input.scale, 64);
  const sheetSize = text(input.sheet_size, 32);
  const cadReference = text(input.cad_reference, 128);
  const projection =
    input.projection === undefined || input.projection === null || input.projection === "" ? null : input.projection;
  if (
    Object.keys(input).some((key) => !allowed.has(key)) ||
    !Number.isSafeInteger(input.expected_record_version) ||
    (input.expected_record_version as number) < 1 ||
    scale === false ||
    sheetSize === false ||
    cadReference === false ||
    !(projection === null || (typeof projection === "string" && PROJECTIONS.has(projection)))
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  const result = await saveProjectDesignDrawingSheetDetails(handle, {
    projectId,
    drawingId,
    expectedRecordVersion: input.expected_record_version as number,
    scale,
    sheetSize,
    projection: projection as "first-angle" | "third-angle" | null,
    cadReference,
  });
  return NextResponse.json(result, { status: STATUS[result.status] ?? 502 });
}
