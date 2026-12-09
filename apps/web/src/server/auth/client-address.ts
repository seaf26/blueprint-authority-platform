import { isIP } from "node:net";

/**
 * Spec 349 phase 5. The visitor's address as the server in front of the web app reports it, passed on to the API so its
 * sign-in limits are per visitor and not shared by everyone behind this server. Only the first (client) entry of
 * X-Forwarded-For is used and only if it is a real IP address; the API believes it only together with the shared secret.
 * In production the proxy or load balancer in front must overwrite this header, never append a visitor-supplied one.
 */
export function clientAddress(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip")?.trim() ?? "";
  return forwarded !== "" && isIP(forwarded) !== 0 ? forwarded : null;
}

/** Headers that carry the visitor address to the API's public endpoints. */
export function clientAddressHeaders(address: string | null): Record<string, string> {
  const secret = process.env.IDENTITY_ACCESS_BFF_SHARED_SECRET;
  return address && secret ? { "X-Identity-Bff-Secret": secret, "X-Client-Address": address } : {};
}
