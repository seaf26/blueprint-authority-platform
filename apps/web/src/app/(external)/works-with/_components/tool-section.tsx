import type { ReactNode } from "react";

import type { WorksWithCopy, WorksWithTool } from "@/lib/i18n/works-with-copy";

import styles from "../../landing.module.css";
import site from "../../site.module.css";

/** One tool: what it does on the left, and a picture of it on the right. */
export function ToolSection({ tool, copy, visual }: { tool: WorksWithTool; copy: WorksWithCopy; visual: ReactNode }) {
  return (
    <section aria-labelledby={`${tool.id}-title`} className={`${styles.section} ${styles.anchor}`} id={tool.id}>
      <div className={site.caseRow}>
        <div className={`${site.caseText} ${site.toolText}`}>
          <p className={`${styles.label} ${styles.stageKicker}`}>
            <span className={styles.accent}>{tool.letter}</span>
            <span aria-hidden="true" className={styles.rule} />
            {tool.name}
            {tool.soon ? <span className={`${styles.badge} ${styles.badgeWait}`}>{copy.soon}</span> : null}
          </p>
          <h2 className={`${styles.display} ${site.caseTitle}`} id={`${tool.id}-title`}>
            {tool.titleLead} <span className={styles.second}>{tool.titleRest}</span>
          </h2>
          <p className={site.caseSummary}>{tool.body}</p>
          <ul className={site.toolPoints}>
            {tool.points.map((point) => (
              <li className={styles.label} key={point}>
                {point}
              </li>
            ))}
          </ul>
        </div>
        <div className={site.toolVisual}>{visual}</div>
      </div>
    </section>
  );
}
