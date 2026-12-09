export type TwoStepStatus = {
  enabled: boolean;
  requiredByCompany: boolean;
  requiredAsPlatform: boolean;
  canManageCompany: boolean;
  companyRequired: boolean;
};

export function parseTwoStepStatus(data: unknown): TwoStepStatus | null;
export function twoStepForced(status: TwoStepStatus): boolean;
