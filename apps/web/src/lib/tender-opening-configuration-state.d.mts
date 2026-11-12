export type TenderOpeningConfigurationDraft = {
  memberAccountIds: readonly string[];
  chairAccountId: string;
  openingAt: string;
  requiredAttendance: string | number;
};

export function tenderOpeningConfigurationFingerprint(draft: TenderOpeningConfigurationDraft): string;
