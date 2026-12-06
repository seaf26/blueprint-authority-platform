// Stitch daily digest switch. Owner decision 2026-12-06: opt-in, counts and titles only, 08:00 project time,
// never sent on a day with nothing new or waiting, English and Arabic together.

/** The switch as the API returns it, or null when the answer is not what the API promises. */
export function parseDailyDigestPreference(data) {
  if (!data || typeof data !== "object") return null;
  if (typeof data.enabled !== "boolean" || typeof data.email_on_file !== "boolean") return null;
  if (!Number.isSafeInteger(data.record_version) || data.record_version < 0) return null;
  if (!Number.isSafeInteger(data.send_hour) || data.send_hour < 0 || data.send_hour > 23) return null;
  return {
    enabled: data.enabled,
    version: data.record_version,
    emailOnFile: data.email_on_file,
    sendHour: data.send_hour,
  };
}

/** "08:00" in the reader's digits. */
export function sendTimeLabel(hour, locale) {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "UTC",
  }).format(Date.UTC(2026, 0, 1, hour, 0));
}
