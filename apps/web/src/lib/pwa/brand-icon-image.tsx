import { ImageResponse } from "next/og";

import { PWA_COLORS } from "./install-config";

/**
 * Renders the Blueprint Authority mark (same geometry as `src/components/brand-mark.tsx`) as a square
 * PNG app icon: light mark on a full-bleed ink tile. `markScale` is the share of the tile the mark's
 * 24×24 box takes up.
 */
export function brandIconImage(size: number, markScale: number) {
  const markSize = Math.round(size * markScale);
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: PWA_COLORS.ink,
      }}
    >
      {/* biome-ignore lint/a11y/noSvgWithoutTitle: Rendered into a PNG app icon; the manifest names the app. */}
      <svg
        width={markSize}
        height={markSize}
        viewBox="0 0 24 24"
        fill="none"
        stroke={PWA_COLORS.paper}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.75"
      >
        <rect height="18" rx="2.5" width="18" x="3" y="3" />
        <path d="M10 3v7.5H3" />
        <path d="M10 14.5V21" />
        <path d="M14 10.5h7" />
        <rect fill={PWA_COLORS.paper} height="3.5" rx="0.75" stroke="none" width="3.5" x="14.5" y="14.5" />
      </svg>
    </div>,
    { width: size, height: size },
  );
}
