/** k: field key; v: value; c: changed from what the form first showed. */
export type DraftFieldValue = { k: string; v: string | boolean; c?: boolean };
export type FormDraft = {
  account: string;
  path: string;
  form: string;
  title: string;
  savedAt: number;
  fields: DraftFieldValue[];
  total: number;
};
export type ListedDraft = FormDraft & { key: string; filled: number };

export declare const DRAFT_PREFIX: string;
export declare const DRAFT_MAX_AGE_MS: number;
export declare function isSensitiveField(field: {
  type?: string | null;
  name?: string | null;
  id?: string | null;
  autocomplete?: string | null;
}): boolean;
export declare function draftKey(accountId: string, path: string, formKey: string): string;
export declare function parseDraft(raw: string | null, accountId: string, now: number): FormDraft | null;
export declare function filledCount(fields: readonly DraftFieldValue[]): number;
export declare function serializeDraft(input: {
  accountId: string;
  path: string;
  formKey: string;
  title: string;
  fields: readonly DraftFieldValue[];
  total: number;
  now: number;
}): string | null;
export declare function sameAsForm(
  draftFields: readonly DraftFieldValue[],
  currentFields: readonly DraftFieldValue[],
): boolean;
export declare function listDrafts(
  entries: readonly (readonly [string, string])[],
  accountId: string,
  now: number,
): ListedDraft[];
export declare function expiredDraftKeys(entries: readonly (readonly [string, string])[], now: number): string[];
