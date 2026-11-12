const LOCAL_MINUTE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** Validate a project timezone before saving it in regional settings. */
export function isValidProjectTimeZone(value) {
  if (typeof value !== "string" || value.trim() === "") return value === "";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value.trim() }).format(0);
    return true;
  } catch {
    return false;
  }
}

function zonedParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    calendar: "iso8601",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    month: "2-digit",
    numberingSystem: "latn",
    timeZone,
    year: "numeric",
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
}

function sameWallClock(parts, expected) {
  return (
    parts.year === expected.year &&
    parts.month === expected.month &&
    parts.day === expected.day &&
    parts.hour === expected.hour &&
    parts.minute === expected.minute
  );
}

/** Convert a datetime-local wall clock into the unique instant in an IANA zone. */
export function projectDateTimeInputToIso(value, timeZone) {
  const match = LOCAL_MINUTE.exec(value);
  if (!match || typeof timeZone !== "string" || timeZone.length === 0) return null;

  const expected = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
  };
  const wallClockAsUtc = Date.UTC(expected.year, expected.month - 1, expected.day, expected.hour, expected.minute);
  const normalized = new Date(wallClockAsUtc);
  if (
    normalized.getUTCFullYear() !== expected.year ||
    normalized.getUTCMonth() + 1 !== expected.month ||
    normalized.getUTCDate() !== expected.day ||
    expected.hour > 23 ||
    expected.minute > 59
  ) {
    return null;
  }

  try {
    const offsets = new Set();
    for (let hours = -36; hours <= 36; hours += 3) {
      const sample = wallClockAsUtc + hours * 60 * 60 * 1000;
      const sampleParts = zonedParts(new Date(sample), timeZone);
      const representedAsUtc = Date.UTC(
        sampleParts.year,
        sampleParts.month - 1,
        sampleParts.day,
        sampleParts.hour,
        sampleParts.minute,
      );
      offsets.add(representedAsUtc - sample);
    }

    const candidates = new Set();
    for (const offset of offsets) {
      const candidate = wallClockAsUtc - offset;
      if (sameWallClock(zonedParts(new Date(candidate), timeZone), expected)) candidates.add(candidate);
    }

    if (candidates.size !== 1) return null;
    return new Date([...candidates][0]).toISOString();
  } catch {
    return null;
  }
}

/** Display an instant as a datetime-local wall clock in an IANA project zone. */
export function projectDateTimeIsoToInput(value, timeZone) {
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime()) || typeof timeZone !== "string" || timeZone.length === 0) return "";
  try {
    const parts = zonedParts(instant, timeZone);
    return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}T${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`;
  } catch {
    return "";
  }
}
