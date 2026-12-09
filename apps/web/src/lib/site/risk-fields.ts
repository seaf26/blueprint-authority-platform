/** Field checks shared by the risk routes (spec 344); the API checks every value again. */

const text = (max: number) => (value: unknown) => value === null || (typeof value === "string" && value.length <= max);
const scale = (value: unknown) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5;

export const RISK_FIELDS = {
  title: { check: (value: unknown) => typeof value === "string" && value.trim().length > 0 && value.length <= 200 },
  description: { check: text(4000) },
  category: { check: (value: unknown) => typeof value === "string" && value.length <= 40 },
  discipline: { check: (value: unknown) => value === null || (typeof value === "string" && value.length <= 40) },
  likelihood: { check: scale },
  impact: { check: scale },
  ownerAccountId: { check: (value: unknown) => value === null || (typeof value === "string" && value.length <= 36) },
  response: { check: (value: unknown) => typeof value === "string" && value.length <= 20 },
  actions: { check: text(4000) },
  reviewDate: {
    check: (value: unknown) => value === null || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)),
  },
  status: { check: (value: unknown) => value === "open" || value === "watching" || value === "closed" },
};
