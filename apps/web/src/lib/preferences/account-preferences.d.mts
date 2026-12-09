export type DisplayPreferenceKey =
  | "theme_mode"
  | "theme_preset"
  | "font"
  | "corner_style"
  | "sidebar_tone"
  | "content_layout"
  | "navbar_style"
  | "sidebar_variant"
  | "sidebar_collapsible";

export type DisplayPreferenceValues = Partial<Record<DisplayPreferenceKey, string>>;

export type AccountDisplayPreferences = {
  saved: boolean;
  version: number;
  preferences: DisplayPreferenceValues;
};

export declare const DISPLAY_PREFERENCE_KEYS: readonly DisplayPreferenceKey[];
export declare const LOOK_OWNER_COOKIE: string;
export declare function isDisplayPreferenceChanges(value: unknown): boolean;
export declare function parseAccountDisplayPreferences(data: unknown): AccountDisplayPreferences | null;
export declare function initialSyncPlan(
  account: AccountDisplayPreferences | null,
  ownerOnDevice: string | undefined,
  accountId: string,
): "apply" | "upload" | "reset";
export declare function changedPreferences(
  before: Record<string, string>,
  after: Record<string, string>,
): DisplayPreferenceValues;
