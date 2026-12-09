import type { MarkupShape } from "@/server/auth/field-drawing-markups";

import { shapeElements } from "./markup-geometry.mjs";

/** SVG attribute names as React expects them (stroke-width -> strokeWidth). */
const reactAttributes = (attributes: Record<string, string | number>) =>
  Object.fromEntries(
    Object.entries(attributes).map(([key, value]) => [
      key.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()),
      value,
    ]),
  );

/** Draws a list of shapes as SVG children. */
export function ShapeList({ shapes, width, height }: { shapes: MarkupShape[]; width: number; height: number }) {
  return shapes.flatMap((shape, index) =>
    shapeElements(shape, width, height).map((element, part) => {
      const Tag = element.tag;
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: shapes have no ids; the list only grows or shrinks at the end
        <Tag key={`${index}-${part}`} {...reactAttributes(element.attributes)}>
          {element.text}
        </Tag>
      );
    }),
  );
}
