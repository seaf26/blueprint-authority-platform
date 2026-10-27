import { NextResponse } from "next/server";
import { authorizationRequest } from "@/server/auth/bff";

export async function GET(request: Request) {
  const authorization = await authorizationRequest(request);
  const response = NextResponse.redirect(authorization.url);
  response.cookies.set(authorization.cookie.name, authorization.cookie.value, authorization.cookie.options);

  return response;
}
