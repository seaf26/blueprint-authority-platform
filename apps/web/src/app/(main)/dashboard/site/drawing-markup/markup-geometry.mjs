/**
 * Spec 348: turns saved markup shapes (page coordinates 0..1) into SVG drawing instructions for a sheet shown at
 * `width` x `height` CSS pixels. Pure, so it is tested without a browser.
 */

export const COLORS = { red: "#d92d20", blue: "#1570ef", green: "#079455", orange: "#dc6803", black: "#101828" };

const round = (value) => Math.round(value * 10) / 10;

/** Page point (0..1) to sheet pixels. */
export function toPixels([x, y], width, height) {
  return [round(x * width), round(y * height)];
}

/** Sheet pixels to page point (0..1), clamped to the sheet. */
export function toPage([px, py], width, height) {
  const clamp = (value) => Math.min(1, Math.max(0, value));
  return [Math.round(clamp(px / width) * 1e5) / 1e5, Math.round(clamp(py / height) * 1e5) / 1e5];
}

/** A revision cloud: scallops along each side of the rectangle. */
export function cloudPath([x1, y1], [x2, y2], scallop = 14) {
  const left = Math.min(x1, x2);
  const right = Math.max(x1, x2);
  const top = Math.min(y1, y2);
  const bottom = Math.max(y1, y2);
  const corners = [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
  let path = `M${round(left)} ${round(top)}`;
  for (let side = 0; side < 4; side += 1) {
    const [ax, ay] = corners[side];
    const [bx, by] = corners[(side + 1) % 4];
    const length = Math.hypot(bx - ax, by - ay);
    const count = Math.max(1, Math.round(length / scallop));
    for (let index = 1; index <= count; index += 1) {
      const x = ax + ((bx - ax) * index) / count;
      const y = ay + ((by - ay) * index) / count;
      const radius = round(length / count / 2);
      path += ` A${radius} ${radius} 0 0 1 ${round(x)} ${round(y)}`;
    }
  }
  return `${path} Z`;
}

/** The two short strokes of an arrow head at `to`. */
export function arrowHead([fx, fy], [tx, ty], size = 12) {
  const angle = Math.atan2(ty - fy, tx - fx);
  const wing = (offset) => [round(tx - size * Math.cos(angle + offset)), round(ty - size * Math.sin(angle + offset))];
  const [ax, ay] = wing(Math.PI / 7);
  const [bx, by] = wing(-Math.PI / 7);
  return `M${ax} ${ay} L${round(tx)} ${round(ty)} L${bx} ${by}`;
}

/** Short marks across both ends of a dimension line, as on a drawing. */
export function endTicks([fx, fy], [tx, ty], size = 7) {
  const angle = Math.atan2(ty - fy, tx - fx) + Math.PI / 2;
  const dx = size * Math.cos(angle);
  const dy = size * Math.sin(angle);
  const tick = (x, y) => `M${round(x - dx)} ${round(y - dy)} L${round(x + dx)} ${round(y + dy)}`;
  return `${tick(fx, fy)} ${tick(tx, ty)}`;
}

/**
 * One saved shape as a list of SVG elements: `{ tag, attributes, text? }`. Stroke widths scale with the sheet so a
 * mark looks the same at any zoom relative to the drawing.
 */
export function shapeElements(shape, width, height) {
  const color = COLORS[shape.color ?? "red"] ?? COLORS.red;
  const scale = width / 1000;
  const stroke = { stroke: color, "stroke-width": round((shape.width ?? 2) * Math.max(scale, 0.5)), fill: "none" };
  const points = shape.points.map((point) => toPixels(point, width, height));
  const [first, second] = points;
  switch (shape.type) {
    case "pen":
      return [
        {
          tag: "polyline",
          attributes: {
            ...stroke,
            points: points.map(([x, y]) => `${x},${y}`).join(" "),
            "stroke-linecap": "round",
            "stroke-linejoin": "round",
          },
        },
      ];
    case "measure":
      return [
        { tag: "line", attributes: { ...stroke, x1: first[0], y1: first[1], x2: second[0], y2: second[1] } },
        { tag: "path", attributes: { ...stroke, d: endTicks(first, second, 7 * Math.max(scale, 0.6)) } },
        ...(shape.text
          ? [
              // Beside an up-and-down line, above a sideways one, so the label never sits on the line.
              Math.abs(second[0] - first[0]) < Math.abs(second[1] - first[1])
                ? label(
                    shape.text,
                    (first[0] + second[0]) / 2 + 8 * Math.max(scale, 0.6),
                    (first[1] + second[1]) / 2,
                    color,
                    scale,
                  )
                : label(
                    shape.text,
                    (first[0] + second[0]) / 2,
                    (first[1] + second[1]) / 2 - 6 * Math.max(scale, 0.6),
                    color,
                    scale,
                  ),
            ]
          : []),
      ];
    case "line":
      return [
        { tag: "line", attributes: { ...stroke, x1: first[0], y1: first[1], x2: second[0], y2: second[1] } },
        ...(shape.text
          ? [
              label(
                shape.text,
                (first[0] + second[0]) / 2,
                (first[1] + second[1]) / 2 - 6 * Math.max(scale, 0.6),
                color,
                scale,
              ),
            ]
          : []),
      ];
    case "arrow":
      return [
        { tag: "line", attributes: { ...stroke, x1: first[0], y1: first[1], x2: second[0], y2: second[1] } },
        { tag: "path", attributes: { ...stroke, d: arrowHead(first, second, 12 * Math.max(scale, 0.6)) } },
      ];
    case "rect":
      return [
        {
          tag: "rect",
          attributes: {
            ...stroke,
            x: Math.min(first[0], second[0]),
            y: Math.min(first[1], second[1]),
            width: round(Math.abs(second[0] - first[0])),
            height: round(Math.abs(second[1] - first[1])),
          },
        },
      ];
    case "cloud":
      return [{ tag: "path", attributes: { ...stroke, d: cloudPath(first, second, 14 * Math.max(scale, 0.6)) } }];
    case "text":
      return [label(shape.text ?? "", first[0], first[1], color, scale)];
    case "pin": {
      const radius = round(11 * Math.max(scale, 0.7));
      return [
        {
          tag: "circle",
          attributes: { cx: first[0], cy: first[1], r: radius, fill: color, stroke: "#ffffff", "stroke-width": 2 },
        },
        {
          tag: "text",
          attributes: {
            x: first[0],
            y: first[1],
            fill: "#ffffff",
            "font-size": round(radius * 1.1),
            "font-weight": 700,
            "text-anchor": "middle",
            "dominant-baseline": "central",
          },
          text: String(shape.number ?? ""),
        },
      ];
    }
    default:
      return [];
  }
}

function label(text, x, y, color, scale) {
  return {
    tag: "text",
    attributes: {
      x: round(x),
      y: round(y),
      fill: color,
      "font-size": round(14 * Math.max(scale, 0.7)),
      "font-weight": 600,
      "paint-order": "stroke",
      stroke: "#ffffff",
      "stroke-width": 3,
    },
    text,
  };
}

/**
 * The markups to show on one page: the current file version only, never a shared markup already replaced by a newer
 * shared one, shared ones first (oldest first) then the caller's own company's drafts.
 */
export function visibleMarkups(markups, fileVersionId, page) {
  return markups
    .filter((markup) => markup.fileVersionId === fileVersionId && markup.page === page && !markup.replacedByMarkupId)
    .sort((a, b) => (a.state === b.state ? a.createdAt.localeCompare(b.createdAt) : a.state === "shared" ? -1 : 1));
}

/** Zoom kept between a whole sheet and 8x. */
export function clampZoom(zoom) {
  return Math.min(8, Math.max(1, Math.round(zoom * 100) / 100));
}

/** Canvas pixel ratio that keeps a rendered page under ~16 million pixels, so phones do not run out of memory. */
export function safePixelRatio(cssWidth, cssHeight, devicePixelRatio) {
  const limit = 16_000_000;
  const wanted = Math.max(1, devicePixelRatio || 1);
  const pixels = cssWidth * cssHeight * wanted * wanted;
  return pixels <= limit ? wanted : Math.max(0.5, Math.sqrt(limit / (cssWidth * cssHeight)));
}

/** Server limits (spec 348 phase 1), kept here so the tools stop before the server would refuse. */
export const LIMITS = { shapes: 300, points: 20_000, penPoints: 2000, text: 500, pin: 999 };

/** A two-point shape (arrow, rectangle, cloud) from a drag; null when the drag is too small to be meant. */
export function shapeFromDrag(type, from, to, color, width = 3) {
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.008) return null;
  return { type, points: [from, to], color, width };
}

/** Pen points with near-duplicates dropped and the server's per-stroke cap kept; null for a dot. */
export function penShape(points, color, width = 3) {
  const kept = [];
  for (const point of points) {
    const last = kept[kept.length - 1];
    if (!last || Math.hypot(point[0] - last[0], point[1] - last[1]) >= 0.002) kept.push(point);
  }
  const end = points[points.length - 1];
  if (end && kept[kept.length - 1] !== end) kept.push(end);
  if (kept.length < 2 || Math.hypot(end[0] - kept[0][0], end[1] - kept[0][1]) < 0.002) return null;
  const step = Math.ceil((kept.length - 1) / (LIMITS.penPoints - 1));
  const thinned = step > 1 ? kept.filter((_, index) => index % step === 0 || index === kept.length - 1) : kept;
  return { type: "pen", points: thinned, color, width };
}

/** The next pin number on a page: one more than any pin shown there (shared, drafts, and the shapes being drawn). */
export function nextPinNumber(markups, fileVersionId, page, workingShapes) {
  const shapes = [...visibleMarkups(markups, fileVersionId, page).flatMap((markup) => markup.shapes), ...workingShapes];
  const highest = shapes.reduce((max, shape) => (shape.type === "pin" ? Math.max(max, shape.number ?? 0) : max), 0);
  return Math.min(LIMITS.pin, highest + 1);
}

/** Whether one more shape (with this many points) still fits the server's limits. */
export function fitsLimits(shapes, extraPoints) {
  const points = shapes.reduce((total, shape) => total + shape.points.length, 0);
  return shapes.length < LIMITS.shapes && points + extraPoints <= LIMITS.points;
}

/** The caller's own newest draft on this file and page, if any (it is reopened for more work). */
export function ownDraft(markups, fileVersionId, page) {
  return (
    markups
      .filter(
        (markup) =>
          markup.mine && markup.state === "draft" && markup.fileVersionId === fileVersionId && markup.page === page,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
  );
}

/** The newest shared markup of the caller's company on this page that has not been replaced: it can get a new version. */
export function replaceableShared(markups, fileVersionId, page) {
  const pending = new Set(markups.map((markup) => markup.replacesMarkupId).filter(Boolean));
  return (
    visibleMarkups(markups, fileVersionId, page)
      .filter((markup) => markup.state === "shared" && markup.ownCompany && !pending.has(markup.markupId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
  );
}

/** The list after the server answered with one markup: replaced in place or added; a shared replacement retires the old one. */
export function withMarkup(markups, markup) {
  const next = markups.some((item) => item.markupId === markup.markupId)
    ? markups.map((item) => (item.markupId === markup.markupId ? markup : item))
    : [...markups, markup];
  if (markup.state !== "shared" || !markup.replacesMarkupId) return next;
  return next.map((item) =>
    item.markupId === markup.replacesMarkupId ? { ...item, replacedByMarkupId: markup.markupId } : item,
  );
}

/** One PDF point is 1/72 inch on paper. */
const PAPER_METRES_PER_POINT = 0.0254 / 72;

/** Common drawing scales offered for "sheet scale" (1:N). */
export const SHEET_SCALES = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 200, 250, 500, 1000, 1250, 2000, 2500, 5000];

/** Real metres per PDF point when the sheet is drawn at 1:denominator and the PDF is at true paper size. */
export function metresPerPointFromSheetScale(denominator) {
  return Number.isFinite(denominator) && denominator > 0 ? denominator * PAPER_METRES_PER_POINT : null;
}

/** Length on the sheet, in PDF points, between two page points (0..1) on a page of pageWidth x pageHeight points. */
export function sheetLength(from, to, pageWidth, pageHeight) {
  return Math.hypot((to[0] - from[0]) * pageWidth, (to[1] - from[1]) * pageHeight);
}

/** Real metres per PDF point from a line drawn over a dimension whose real length is known. */
export function metresPerPointFromKnownLength(from, to, pageWidth, pageHeight, metres) {
  const length = sheetLength(from, to, pageWidth, pageHeight);
  return length > 0 && Number.isFinite(metres) && metres > 0 ? metres / length : null;
}

/** Real length in metres between two page points. */
export function measureMetres(from, to, pageWidth, pageHeight, metresPerPoint) {
  return sheetLength(from, to, pageWidth, pageHeight) * metresPerPoint;
}

/** The label saved on a measure mark: Western digits and "m" so every reader sees the same value. */
export function formatMetres(metres) {
  if (!Number.isFinite(metres)) return "";
  if (metres >= 1000) return `${Math.round(metres)} m`;
  if (metres >= 100) return `${metres.toFixed(1)} m`;
  return `${metres.toFixed(2)} m`;
}

/** Reads a typed length in metres; accepts Arabic-Indic digits and a comma or Arabic decimal separator. */
export function parseMetres(input) {
  const western = String(input)
    .trim()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, ".")
    .replace(/\s*(m|م)$/i, "");
  if (!/^\d+(\.\d+)?$/.test(western)) return null;
  const value = Number(western);
  return value > 0 && value <= 100000 ? value : null;
}

/**
 * The area to picture for a pin, in sheet pixels: the pin's whole markup (all its shapes) with a margin, never smaller
 * than a third of the sheet's shorter side so the place can be recognised, kept inside the sheet.
 */
export function pictureBox(shapes, pin, width, height) {
  const points = [pin, ...shapes.flatMap((shape) => shape.points)].map((point) => toPixels(point, width, height));
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const minimum = Math.min(width, height) / 3;
  const margin = Math.min(width, height) * 0.06;
  const span = (low, high, limit) => {
    const size = Math.min(limit, Math.max(minimum, high - low + margin * 2));
    const centre = (low + high) / 2;
    const start = Math.min(Math.max(0, centre - size / 2), limit - size);
    return [Math.round(start), Math.round(size)];
  };
  const [x, boxWidth] = span(Math.min(...xs), Math.max(...xs), width);
  const [y, boxHeight] = span(Math.min(...ys), Math.max(...ys), height);
  return { x, y, width: boxWidth, height: boxHeight };
}

/** Every pin shown on a page, with the markup it belongs to, for tapping. */
export function pagePins(markups) {
  return markups.flatMap((markup) =>
    markup.shapes
      .filter((shape) => shape.type === "pin" && shape.points.length === 1)
      .map((shape) => ({ markup, shape })),
  );
}
