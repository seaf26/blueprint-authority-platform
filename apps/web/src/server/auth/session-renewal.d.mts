export function shareRenewal<T>(
  renewals: Map<string, Promise<T | null>>,
  keepMs?: number,
): (key: string, renew: () => Promise<T | null>) => Promise<T | null>;

export function rememberSession<T>(
  sessions: Map<string, Promise<T>>,
  handle: string,
  read: () => Promise<T>,
): Promise<T>;
