// Stitch M1 "Project setup" profile: type, location, budget envelope, site area and GFA. Owner decision 2026-12-06:
// the type comes from a fixed list and only the Owner's company sees the budget (the API leaves it out for everyone
// else). These helpers check the API's answer and read what a person types into the edit form.

export const PROJECT_TYPES = [
  "residential",
  "commercial",
  "mixed-use",
  "hospitality",
  "healthcare",
  "education",
  "industrial",
  "infrastructure",
  "other",
];
export const LOCATION_MAX = 200;
export const MAX_AREA_M2 = 100_000_000;
export const MAX_BUDGET_MINOR = 1_000_000_000_000_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isArea = (value) =>
  value === null || (typeof value === "number" && Number.isFinite(value) && value > 0 && value <= MAX_AREA_M2);

/** The profile as the API returns it, or null when the answer is not what the API promises. */
export function parseProjectProfile(data, projectId) {
  if (!data || typeof data !== "object" || typeof data.project_id !== "string" || !UUID.test(data.project_id))
    return null;
  if (typeof projectId !== "string" || data.project_id.toLowerCase() !== projectId.toLowerCase()) return null;
  if (!Number.isSafeInteger(data.profile_version) || data.profile_version < 1) return null;
  if (data.project_type !== null && !PROJECT_TYPES.includes(data.project_type)) return null;
  if (data.location !== null && (typeof data.location !== "string" || data.location.length > LOCATION_MAX)) return null;
  if (typeof data.budget_visible !== "boolean" || typeof data.can_edit !== "boolean") return null;
  const budget = data.budget;
  if (budget !== null) {
    if (!data.budget_visible || !budget || typeof budget !== "object") return null;
    if (!Number.isSafeInteger(budget.amount_minor) || budget.amount_minor < 0) return null;
    if (typeof budget.currency !== "string" || !/^[A-Z]{3}$/.test(budget.currency)) return null;
  }
  if (!isArea(data.site_area_m2) || !isArea(data.gfa_m2)) return null;
  return {
    version: data.profile_version,
    type: data.project_type,
    location: data.location,
    budgetVisible: data.budget_visible,
    budget: budget === null ? null : { minor: budget.amount_minor, currency: budget.currency },
    siteArea: data.site_area_m2,
    gfa: data.gfa_m2,
    canEdit: data.can_edit,
  };
}

/** Latin digits for Arabic-Indic and Persian digits, and "٫" as the decimal point, so either keyboard works. */
function latinDigits(text) {
  return text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".")
    .replace(/[,٬\s]/g, "");
}

/** Square metres typed in the form: null when empty, undefined when not a positive number with at most two decimals. */
export function parseAreaInput(text) {
  const value = latinDigits(String(text ?? "")).trim();
  if (value === "") return null;
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value)) return undefined;
  const number = Number(value);
  return number > 0 && number <= MAX_AREA_M2 ? number : undefined;
}

/** A budget typed in the form, in minor units: null when empty, undefined when not an amount with at most two decimals. */
export function parseMoneyInput(text) {
  const value = latinDigits(String(text ?? "")).trim();
  if (value === "") return null;
  const match = /^(\d{1,16})(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) return undefined;
  const minor = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(minor) && minor <= MAX_BUDGET_MINOR ? minor : undefined;
}

/** What the edit form starts with: plain numbers, no grouping, so they can be typed over. */
export function areaInputValue(value) {
  return value === null ? "" : String(value);
}

export function moneyInputValue(minor) {
  if (minor === null) return "";
  const whole = Math.trunc(minor / 100);
  const cents = minor % 100;
  return cents === 0 ? String(whole) : `${whole}.${String(cents).padStart(2, "0")}`;
}

/** "124,500 m²" (Arabic digits on Arabic pages). */
export function formatArea(value, locale) {
  return `${new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en-GB", { maximumFractionDigits: 2 }).format(value)} m²`;
}

/** "125,000,000 EGP"; decimals only when there are piastres. */
export function formatBudget(minor, currency, locale) {
  const whole = minor % 100 === 0;
  const value = (minor / 100).toLocaleString(locale === "ar" ? "ar-EG" : "en-GB", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return `${value} ${currency}`;
}

/** The PUT body: every field, null for empty. */
export function profileRequest(version, { type, location, budgetMinor, currency, siteArea, gfa }) {
  const place = typeof location === "string" ? location.trim() : "";
  return {
    expected_profile_version: version,
    project_type: type || null,
    location: place === "" ? null : place,
    budget: budgetMinor === null ? null : { amount_minor: budgetMinor, currency },
    site_area_m2: siteArea,
    gfa_m2: gfa,
  };
}
