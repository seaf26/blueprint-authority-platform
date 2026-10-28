export function hasActiveDashboardSession(
  sessionHandle: string | null | undefined,
  validateSession: (handle: string) => Promise<boolean>,
): Promise<boolean>;
