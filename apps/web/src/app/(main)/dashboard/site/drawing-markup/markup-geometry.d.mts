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
type Point = [number, number];
type Color = NonNullable<MarkupShape["color"]>;
export const LIMITS: { shapes: number; points: number; penPoints: number; text: number; pin: number };
export function shapeFromDrag(
  type: "arrow" | "rect" | "cloud",
  from: Point,
  to: Point,
  color: Color,
  width?: number,
): MarkupShape | null;
export function penShape(points: Point[], color: Color, width?: number): MarkupShape | null;
export function nextPinNumber(
  markups: FieldDrawingMarkup[],
  fileVersionId: string,
  page: number,
  workingShapes: MarkupShape[],
): number;
export function fitsLimits(shapes: MarkupShape[], extraPoints: number): boolean;
export function ownDraft(markups: FieldDrawingMarkup[], fileVersionId: string, page: number): FieldDrawingMarkup | null;
export function replaceableShared(
  markups: FieldDrawingMarkup[],
  fileVersionId: string,
  page: number,
): FieldDrawingMarkup | null;
export function withMarkup(markups: FieldDrawingMarkup[], markup: FieldDrawingMarkup): FieldDrawingMarkup[];
export const SHEET_SCALES: number[];
export function metresPerPointFromSheetScale(denominator: number): number | null;
export function sheetLength(from: Point, to: Point, pageWidth: number, pageHeight: number): number;
export function metresPerPointFromKnownLength(
  from: Point,
  to: Point,
  pageWidth: number,
  pageHeight: number,
  metres: number,
): number | null;
export function measureMetres(
  from: Point,
  to: Point,
  pageWidth: number,
  pageHeight: number,
  metresPerPoint: number,
): number;
export function formatMetres(metres: number): string;
export function parseMetres(input: string): number | null;
export function endTicks(from: Point, to: Point, size?: number): string;
export function pictureBox(
  shapes: MarkupShape[],
  pin: Point,
  width: number,
  height: number,
): { x: number; y: number; width: number; height: number };
export function pagePins(markups: FieldDrawingMarkup[]): Array<{ markup: FieldDrawingMarkup; shape: MarkupShape }>;
