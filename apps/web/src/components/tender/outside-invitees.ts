/** Spec 360 part 2: contractors invited by email who may not be on the platform yet. */
export type OutsideInvitee = { email: string; companyName: string };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const isOutsideInvitee = (value: unknown): value is OutsideInvitee => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  const keys = Object.keys(row).sort();
  return (
    keys.length === 2 &&
    keys[0] === "companyName" &&
    keys[1] === "email" &&
    typeof row.email === "string" &&
    row.email.length <= 255 &&
    EMAIL.test(row.email.trim()) &&
    typeof row.companyName === "string" &&
    row.companyName.trim().length >= 2 &&
    row.companyName.length <= 255
  );
};

export const isInviteMessage = (value: unknown) =>
  value === null || (typeof value === "string" && value.length <= 2000);
