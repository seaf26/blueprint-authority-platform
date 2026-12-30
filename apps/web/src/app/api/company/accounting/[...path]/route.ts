import { NextResponse } from "next/server";

import { readCookie, SESSION_COOKIE } from "@/server/auth/bff";
import { accountingCommand, isMonthlyFile, isPaper, isPaperUpload } from "@/server/company-accounting-fields";
import { onboardingSessionDownload } from "@/server/onboarding/onboarding-api";
import { sessionCommand, sessionMultipartCommand, sessionRead } from "@/server/onboarding/route-helpers";

/** Spec 370: the company's own books. Only the addresses listed in company-accounting-fields pass. */
const API = "/api/v1/company/accounting";
const MAX_BYTES = 10 * 1024 * 1024;
const notFound = () => NextResponse.json({ status: "failed", code: "NOT_FOUND" }, { status: 404 });

type Context = { params: Promise<{ path: string[] }> };
const pathOf = async (context: Context) => (await context.params).path.join("/");

async function command(request: Request, path: string, method: "POST" | "PUT") {
  const found = accountingCommand(method, path);
  return found ? sessionCommand(request, found.path, found.fields, method) : notFound();
}

export async function GET(request: Request, context: Context) {
  const path = await pathOf(context);
  if (isMonthlyFile(path)) return sessionRead(request, `${API}/${path}`);
  if (!isPaper(path)) return notFound();
  const handle = readCookie(request.headers.get("cookie"), SESSION_COOKIE);
  if (!handle) return NextResponse.json({ status: "unauthenticated" }, { status: 401 });
  return onboardingSessionDownload(handle, `${API}/${path}`);
}

export async function POST(request: Request, context: Context) {
  const path = await pathOf(context);
  if (isPaperUpload(path)) return sessionMultipartCommand(request, `${API}/${path}`, "file", MAX_BYTES, {});
  return command(request, path, "POST");
}

export async function PUT(request: Request, context: Context) {
  return command(request, await pathOf(context), "PUT");
}
