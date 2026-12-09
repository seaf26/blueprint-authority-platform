import type { MarkupShape } from "@/server/auth/field-drawing-markups";

import { type SvgElement, shapeElements } from "./markup-geometry.mjs";

/** Spec 348 phase 5: a JPEG of the marked area: the drawing as shown, with the marks drawn on top. */

const MAX_SIDE = 1600;

function drawElement(context: CanvasRenderingContext2D, element: SvgElement) {
  const a = element.attributes;
  const number = (key: string) => Number(a[key] ?? 0);
  context.save();
  context.lineCap = a["stroke-linecap"] === "round" ? "round" : "butt";
  context.lineJoin = a["stroke-linejoin"] === "round" ? "round" : "miter";
  context.lineWidth = number("stroke-width") || 1;
  const stroke = typeof a.stroke === "string" ? a.stroke : null;
  const fill = typeof a.fill === "string" && a.fill !== "none" ? a.fill : null;
  let path: Path2D | null = null;
  switch (element.tag) {
    case "polyline": {
      path = new Path2D();
      String(a.points)
        .split(" ")
        .forEach((pair, index) => {
          const [x, y] = pair.split(",").map(Number);
          if (index === 0) path?.moveTo(x, y);
          else path?.lineTo(x, y);
        });
      break;
    }
    case "line":
      path = new Path2D();
      path.moveTo(number("x1"), number("y1"));
      path.lineTo(number("x2"), number("y2"));
      break;
    case "path":
      path = new Path2D(String(a.d));
      break;
    case "rect":
      path = new Path2D();
      path.rect(number("x"), number("y"), number("width"), number("height"));
      break;
    case "circle":
      path = new Path2D();
      path.arc(number("cx"), number("cy"), number("r"), 0, Math.PI * 2);
      break;
    case "text": {
      const size = number("font-size") || 14;
      context.font = `${a["font-weight"] ?? 400} ${size}px system-ui, sans-serif`;
      context.textAlign = a["text-anchor"] === "middle" ? "center" : "left";
      context.textBaseline = a["dominant-baseline"] === "central" ? "middle" : "alphabetic";
      const text = element.text ?? "";
      if (a["paint-order"] === "stroke" && stroke) {
        context.strokeStyle = stroke;
        context.strokeText(text, number("x"), number("y"));
      }
      context.fillStyle = String(a.fill ?? "#000");
      context.fillText(text, number("x"), number("y"));
      context.restore();
      return;
    }
  }
  if (path) {
    if (fill) {
      context.fillStyle = fill;
      context.fill(path);
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.stroke(path);
    }
  }
  context.restore();
}

type Box = { x: number; y: number; width: number; height: number };

/** The area as shown on screen, when the sheet cannot be drawn again sharper. */
export function screenArea(
  pageCanvas: HTMLCanvasElement,
  sheet: { width: number },
  box: Box,
): HTMLCanvasElement | null {
  const ratio = pageCanvas.width / sheet.width;
  const area = document.createElement("canvas");
  area.width = Math.max(1, Math.round(box.width * ratio));
  area.height = Math.max(1, Math.round(box.height * ratio));
  const context = area.getContext("2d");
  if (!context) return null;
  context.drawImage(
    pageCanvas,
    box.x * ratio,
    box.y * ratio,
    box.width * ratio,
    box.height * ratio,
    0,
    0,
    area.width,
    area.height,
  );
  return area;
}

/**
 * Draws `shapes` over `area`, a picture of exactly `box` (sheet CSS pixels), and returns it as a JPEG. Null when the
 * browser cannot make the picture; the NCR or RFI is then started without one.
 */
export async function markedAreaPicture(
  area: HTMLCanvasElement,
  sheet: { width: number; height: number },
  box: Box,
  shapes: MarkupShape[],
): Promise<Blob | null> {
  try {
    const scale = Math.min(area.width / box.width, MAX_SIDE / Math.max(box.width, box.height));
    const out = document.createElement("canvas");
    out.width = Math.max(1, Math.round(box.width * scale));
    out.height = Math.max(1, Math.round(box.height * scale));
    const context = out.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, out.width, out.height);
    context.drawImage(area, 0, 0, out.width, out.height);
    context.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale);
    for (const shape of shapes)
      for (const element of shapeElements(shape, sheet.width, sheet.height)) drawElement(context, element);
    return await new Promise((resolve) => out.toBlob((blob) => resolve(blob), "image/jpeg", 0.85));
  } catch {
    return null;
  }
}

export function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}
