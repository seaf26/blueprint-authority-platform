export const PRIVATE_FILE_PREVIEW_MAX_BYTES: number;

export type PrivateFilePreviewReadResult =
  | { status: "unsupported" }
  | { status: "ready"; format: "pdf"; bytes: ArrayBuffer }
  | { status: "ready"; format: "image"; bytes: ArrayBuffer; mediaType: "image/png" | "image/jpeg" | "image/webp" }
  | { status: "ready"; format: "text"; text: string };

/** Zip or old-Excel bytes, read by SpreadsheetPreview. Only when called with { spreadsheets: true }. */
export type PrivateFilePreviewWithSpreadsheetResult =
  | PrivateFilePreviewReadResult
  | { status: "ready"; format: "spreadsheet"; bytes: ArrayBuffer };

export function readBoundedPrivateFilePreview(
  response: Response,
  maximumBytes: number | undefined,
  options: { spreadsheets: true },
): Promise<PrivateFilePreviewWithSpreadsheetResult>;
export function readBoundedPrivateFilePreview(
  response: Response,
  maximumBytes?: number,
  options?: { spreadsheets?: false },
): Promise<PrivateFilePreviewReadResult>;
