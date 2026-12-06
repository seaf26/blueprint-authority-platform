export type DailyDigestPreference = { enabled: boolean; version: number; emailOnFile: boolean; sendHour: number };

export function parseDailyDigestPreference(data: unknown): DailyDigestPreference | null;
export function sendTimeLabel(hour: number, locale: "en" | "ar"): string;
