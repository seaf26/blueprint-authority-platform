/**
 * Ask Identity to validate the opaque server-side session before rendering a dashboard route.
 *
 * @param {string | null | undefined} sessionHandle
 * @param {(handle: string) => Promise<boolean>} validateSession
 */
export async function hasActiveDashboardSession(sessionHandle, validateSession) {
  if (!sessionHandle) return false;

  try {
    return await validateSession(sessionHandle);
  } catch {
    return false;
  }
}
