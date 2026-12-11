import { NextResponse } from "next/server";

import { readCookie, registerProjectDesignDrawing, requestHasTrustedOrigin, requestHasValidCsrf, SESSION_COOKIE } from "@/server/auth/bff";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DISCIPLINES = new Set(["architectural", "structural", "mep", "low-current", "civil"]);
type RouteContext = { params: Promise<{ projectId: string }> };

function responseFor(result: { status: string; [key: string]: unknown }) {
  const status = {
    created: 201,
    replayed: 200,
    unauthenticated: 401,
    forbidden: 403,
    inaccessible: 404,
    duplicate: 409,
    frozen: 409,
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
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  const { projectId } = await params;
  if (!UUID.test(projectId)) return NextResponse.json({ status: "inaccessible" }, { status: 404 });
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
  const allowedKeys = new Set(["command_id", "discipline", "drawing_number", "title", "drawing_type", "scale", "sheet_size", "projection", "cad_reference"]);
  const optionalText = (value: unknown, max: number) =>
    value === undefined || value === null || (typeof value === "string" && value.trim().length <= max);
  if (
    Object.keys(input).some((key) => !allowedKeys.has(key)) ||
    typeof input.command_id !== "string" || !UUID.test(input.command_id) ||
    typeof input.discipline !== "string" || !DISCIPLINES.has(input.discipline) ||
    typeof input.drawing_number !== "string" || input.drawing_number.length > 128 || !/\S/.test(input.drawing_number) ||
    typeof input.title !== "string" || input.title.length > 255 || !/\S/.test(input.title) ||
    typeof input.drawing_type !== "string" || input.drawing_type.length > 128 || !/\S/.test(input.drawing_type) ||
    !(input.scale === undefined || input.scale === null || (typeof input.scale === "string" && input.scale.length <= 64)) ||
    !optionalText(input.sheet_size, 32) ||
    !optionalText(input.cad_reference, 128) ||
    !(input.projection === undefined || input.projection === null || input.projection === "first-angle" || input.projection === "third-angle")
  ) {
    return NextResponse.json({ status: "invalid" }, { status: 422 });
  }

  return responseFor(await registerProjectDesignDrawing(handle, {
    projectId,
    commandId: input.command_id,
    discipline: input.discipline as "architectural" | "structural" | "mep" | "low-current" | "civil",
    drawingNumber: input.drawing_number,
    title: input.title,
    drawingType: input.drawing_type,
    scale: typeof input.scale === "string" ? input.scale : null,
    sheetSize: typeof input.sheet_size === "string" && input.sheet_size.trim() ? input.sheet_size.trim() : null,
    projection: input.projection === "first-angle" || input.projection === "third-angle" ? input.projection : null,
    cadReference: typeof input.cad_reference === "string" && input.cad_reference.trim() ? input.cad_reference.trim() : null,
  }));
}
