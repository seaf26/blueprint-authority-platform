import type { FieldDrawingMarkup, MarkupShape } from "@/server/auth/field-drawing-markups";

export const COLORS: Record<"red" | "blue" | "green" | "orange" | "black", string>;
export function toPixels(point: [number, number], width: number, height: number): [number, number];
export function toPage(point: [number, number], width: number, height: number): [number, number];
export function cloudPath(from: [number, number], to: [number, number], scallop?: number): string;
export function arrowHead(from: [number, number], to: [number, number], size?: number): string;
export type SvgElement = {
  tag: "polyline" | "line" | "path" | "rect" | "circle" | "text";
  attributes: Record<string, string | number>;
  text?: string;
};
export function shapeElements(shape: MarkupShape, width: number, height: number): SvgElement[];
export function visibleMarkups(
  markups: FieldDrawingMarkup[],
  fileVersionId: string,
  page: number,
): FieldDrawingMarkup[];
export function clampZoom(zoom: number): number;
export function safePixelRatio(cssWidth: number, cssHeight: number, devicePixelRatio: number): number;
