export type SearchDiscipline = "architectural" | "structural" | "mep" | "low-current" | "civil";
export type SearchGroup<T> = { available: boolean; more: boolean; complete: boolean; items: T[] };
export type DrawingHit = { drawingId: string; drawingNumber: string; title: string; discipline: SearchDiscipline };
export type CommentHit = {
  commentId: string;
  drawingId: string;
  drawingNumber: string;
  discipline: SearchDiscipline;
  classification: string;
  state: string;
  text: string;
};
export type TransmittalHit = {
  transmittalId: string;
  issueNumber: string | null;
  stage: "draft" | "awaiting-receipt" | "under-review" | "decided";
  consultantLabel: string;
  recipientLabel: string;
  disciplines: SearchDiscipline[];
};
export type ProjectSearch = {
  projectId: string;
  query: string;
  drawings: SearchGroup<DrawingHit>;
  comments: SearchGroup<CommentHit>;
  transmittals: SearchGroup<TransmittalHit>;
};

export declare const SEARCH_MIN: number;
export declare const SEARCH_MAX: number;
export declare function normaliseSearch(value: unknown): string | null;
export declare function projectIdFromPath(pathname: string | null | undefined): string | null;
export declare function projectSearchHref(projectId: string, query?: string | null): string;
export declare function projectSearchApiPath(projectId: string, query: string): string;
export declare function parseProjectSearch(value: unknown): ProjectSearch | null;
export declare function excerpt(text: string, query: string, size?: number): string;
