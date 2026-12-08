import { Camera } from "lucide-react";

import type { WorksWithCopy } from "@/lib/i18n/works-with-copy";

import styles from "../../landing.module.css";
import site from "../../site.module.css";

/** A drawn panel, labelled "Sample": it shows how a tool works, not a captured screen. */
function Panel({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className={site.panel}>
      <div className={site.panelBar}>
        <span className={styles.label}>{title}</span>
        <span className={`${styles.label} ${styles.muted}`}>{sub}</span>
      </div>
      {children}
    </div>
  );
}

const COLUMNS = [60, 180, 300, 420];
const ROWS = [50, 160, 270];
const PINS = [
  { x: 240, y: 105, tone: "info" },
  { x: 360, y: 215, tone: "info" },
  { x: 120, y: 215, tone: "wait" },
] as const;

/** A structural plan with three site notes pinned on it, as the Autodesk viewer will show it. */
export function DrawingPanel({ copy, sample }: { copy: WorksWithCopy["drawing"]; sample: string }) {
  return (
    <Panel sub={sample} title={copy.title}>
      <div className={site.drawingBody}>
        <div className={site.drawingPlan}>
          <svg aria-label={copy.alt} className="block h-auto w-full" direction="ltr" role="img" viewBox="0 0 480 320">
            <defs>
              <pattern height="20" id="plan-grid" patternUnits="userSpaceOnUse" width="20">
                <path d="M20 0H0V20" fill="none" stroke="#2c2c2a" strokeWidth="1" />
              </pattern>
            </defs>
            <rect fill="url(#plan-grid)" height="320" width="480" />
            <g fill="none" stroke="#d6d6d0" strokeWidth="2">
              <rect height="220" width="360" x="60" y="50" />
              <path d="M180 50v220M300 50v220M60 160h360" />
            </g>
            <g fill="#d6d6d0">
              {COLUMNS.flatMap((x) =>
                ROWS.map((y) => <rect height="12" key={`${x}-${y}`} width="12" x={x - 6} y={y - 6} />),
              )}
            </g>
            <g fill="#a8a8a1" fontFamily="ui-monospace, monospace" fontSize="11">
              {["A", "B", "C", "D"].map((name, index) => (
                <text key={name} x={(COLUMNS[index] ?? 0) - 4} y="38">
                  {name}
                </text>
              ))}
              {["1", "2", "3"].map((name, index) => (
                <text key={name} x="36" y={(ROWS[index] ?? 0) + 4}>
                  {name}
                </text>
              ))}
            </g>
            <g fontSize="12" fontWeight="600">
              {PINS.map((pin, index) => (
                <g key={`${pin.x}-${pin.y}`}>
                  <circle cx={pin.x} cy={pin.y} fill={pin.tone === "info" ? "#9bb8ff" : "#f0b95a"} r="13" />
                  <text fill="#121211" textAnchor="middle" x={pin.x} y={pin.y + 4}>
                    {index + 1}
                  </text>
                </g>
              ))}
            </g>
          </svg>
        </div>
        <ol className={site.drawingNotes}>
          {copy.notes.map((note, index) => (
            <li key={note.tag}>
              <span className={`${styles.label} ${index === 2 ? site.toneWait : styles.accent}`}>{note.tag}</span>
              <span>{note.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </Panel>
  );
}

export function DownloadsPanel({ copy }: { copy: WorksWithCopy["downloads"] }) {
  return (
    <Panel sub={copy.sub} title={copy.title}>
      <ul>
        {copy.rows.map((row) => (
          <li className={site.downloadRow} key={row.name}>
            <span>{row.name}</span>
            <span className={`${styles.label} ${styles.muted}`}>{row.kind}</span>
          </li>
        ))}
      </ul>
      <p className={`${styles.label} ${styles.muted} ${site.panelNote}`}>{copy.note}</p>
    </Panel>
  );
}

/** The inspection request the Site Assistant drafts from one photo and a voice note. */
export function AssistantPanel({ copy, sample }: { copy: WorksWithCopy["assistant"]; sample: string }) {
  return (
    <Panel sub={sample} title={copy.title}>
      <div className={site.assistant}>
        <div className={site.assistantHead}>
          <span aria-hidden="true" className={site.assistantButton}>
            <Camera className="size-6" strokeWidth={1.75} />
          </span>
          <div className="flex flex-col gap-1">
            <span className={site.assistantName}>{copy.name}</span>
            <span className={`${styles.label} ${styles.muted}`}>{copy.hint}</span>
          </div>
        </div>
        <dl className={site.assistantFields}>
          {copy.fields.map((field) => (
            <div key={field.label}>
              <dt className={`${styles.label} ${styles.muted}`}>{field.label}</dt>
              <dd>{field.value}</dd>
            </div>
          ))}
        </dl>
        {/* A picture of the buttons, not working buttons. */}
        <div aria-hidden="true" className={site.assistantActions}>
          <span className={`${styles.label} ${site.assistantSend}`}>{copy.send}</span>
          <span className={`${styles.label} ${site.assistantHand}`}>{copy.byHand}</span>
        </div>
      </div>
    </Panel>
  );
}
