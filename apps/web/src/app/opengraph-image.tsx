import { ImageResponse } from "next/og";

import { APP_CONFIG } from "@/config/app-config";

export const alt = "Blueprint Authority: one shared record for construction projects, from design to final payment";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const STAGES = ["Setup", "Design", "Tender", "Contract", "Site", "Payment"];

/** Social share card. English only: the image renderer has no Arabic font bundled. */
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
        background: "#ffffff",
        color: "#0a0a0a",
        backgroundImage:
          "linear-gradient(to right, #ececec 1px, transparent 1px), linear-gradient(to bottom, #ececec 1px, transparent 1px)",
        backgroundSize: "40px 40px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20, fontSize: 36, fontWeight: 600 }}>
        {/* biome-ignore lint/a11y/noSvgWithoutTitle: Rendered into a PNG; the image alt text describes it. */}
        <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="1.75">
          <rect height="18" rx="2.5" width="18" x="3" y="3" />
          <path d="M10 3v7.5H3" />
          <path d="M10 14.5V21" />
          <path d="M14 10.5h7" />
          <rect fill="#0a0a0a" height="3.5" rx="0.75" stroke="none" width="3.5" x="14.5" y="14.5" />
        </svg>
        {APP_CONFIG.name}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
        <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.1, letterSpacing: -1.5, maxWidth: 980 }}>
          One project. One record. From first drawing to final payment.
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          {STAGES.map((stage) => (
            <div
              key={stage}
              style={{
                display: "flex",
                padding: "10px 20px",
                border: "2px solid #0a0a0a",
                borderRadius: 999,
                fontSize: 26,
                background: "#ffffff",
              }}
            >
              {stage}
            </div>
          ))}
        </div>
      </div>
    </div>,
    size,
  );
}
