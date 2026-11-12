export const PRIVATE_FILE_PREVIEW_MAX_BYTES: number;

export type PrivateFilePreviewReadResult =
  | { status: "unsupported" }
  | { status: "ready"; format: "pdf"; bytes: ArrayBuffer }
  | { status: "ready"; format: "image"; bytes: ArrayBuffer; mediaType: "image/png" | "image/jpeg" | "image/webp" }
  | { status: "ready"; format: "text"; text: string };

export function readBoundedPrivateFilePreview(
  response: Response,
  maximumBytes?: number,
): Promise<PrivateFilePreviewReadResult>;
