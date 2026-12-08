import { ImageResponse } from "next/og";

import { APP_CONFIG } from "@/config/app-config";

export const alt = "Blueprint Authority: one shared record for construction projects, from design to final payment";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const STAGES = ["Design", "Tender", "Contract", "Site", "Payment"];
const INK = "#f5f5f2";
const MUTED = "#a8a8a1";
const LINE = "#2c2c2a";
const BLUE = "#9bb8ff";

/** Social share card in the website's dark drawing-sheet look. English only: the image renderer has no Arabic font bundled. */
export default function Image() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        background: "#121211",
        color: INK,
        backgroundImage: `linear-gradient(to right, ${LINE} 1px, transparent 1px), linear-gradient(to bottom, ${LINE} 1px, transparent 1px)`,
        backgroundSize: "60px 60px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div
          style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 30, fontWeight: 600, letterSpacing: 5 }}
        >
          {/* biome-ignore lint/a11y/noSvgWithoutTitle: Rendered into a PNG; the image alt text describes it. */}
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke={INK} strokeWidth="1.75">
            <rect height="18" rx="2.5" width="18" x="3" y="3" />
            <path d="M10 3v7.5H3" />
            <path d="M10 14.5V21" />
            <path d="M14 10.5h7" />
            <rect fill={INK} height="3.5" rx="0.75" stroke="none" width="3.5" x="14.5" y="14.5" />
          </svg>
          {APP_CONFIG.name.toUpperCase()}
        </div>
        <div style={{ display: "flex", fontSize: 20, letterSpacing: 4, color: BLUE }}>FIG. 01 / ONE RECORD</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 92, fontWeight: 600, lineHeight: 1.02, letterSpacing: -3 }}>One project,</div>
        <div style={{ fontSize: 92, fontWeight: 600, lineHeight: 1.02, letterSpacing: -3, color: MUTED }}>
          one record.
        </div>
        <div style={{ display: "flex", marginTop: 18, fontSize: 28, color: MUTED }}>
          Owners, consultants and contractors, from the first drawing to the final payment.
        </div>
      </div>
      <div style={{ display: "flex", borderTop: `1px solid ${MUTED}` }}>
        {STAGES.map((stage, index) => (
          <div
            key={stage}
            style={{
              display: "flex",
              flex: 1,
              gap: 14,
              paddingTop: 22,
              fontSize: 22,
              letterSpacing: 4,
              color: index === 3 ? INK : MUTED,
              borderTop: index === 3 ? `3px solid ${BLUE}` : "3px solid transparent",
            }}
          >
            <span style={{ color: index === 3 ? BLUE : MUTED }}>0{index + 1}</span>
            {stage.toUpperCase()}
          </div>
        ))}
      </div>
    </div>,
    size,
  );
}
