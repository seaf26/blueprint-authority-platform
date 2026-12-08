import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { LandingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { twoDigits } from "./format";
import { ProjectModel } from "./project-model";
import { SectionHead } from "./section-parts";

/** The five stages, each beside the model showing that stage. */
export function Platform({ copy, locale }: { copy: LandingCopy; locale: DashboardLocale }) {
  const { platform } = copy;
  return (
    <section aria-labelledby="platform-title" className={`${styles.section} ${styles.anchor}`} id="platform">
      <SectionHead
        body={platform.body}
        id="platform"
        label={platform.label}
        lead={platform.titleLead}
        rest={platform.titleRest}
        sub={platform.sub}
      />
      {platform.stages.map((stage, index) => (
        <div className={styles.stageRow} key={stage.name}>
          <div className={styles.stageText}>
            <p className={`${styles.label} ${styles.stageKicker}`}>
              <span className={styles.accent}>{twoDigits(index + 1, locale)}</span>
              <span aria-hidden="true" className={styles.rule} />
              {stage.name}
            </p>
            <h3 className={`${styles.display} ${styles.h3}`}>
              {stage.titleLead} <span className={styles.second}>{stage.titleRest}</span>
            </h3>
            <p className={styles.stageBody}>{stage.body}</p>
            <ul className={styles.points}>
              {stage.points.map((point) => (
                <li className={`${styles.label} ${styles.point}`} key={point}>
                  {point}
                </li>
              ))}
            </ul>
          </div>
          <div className={styles.stageFigure}>
            <ProjectModel copy={copy.model} locale={locale} stage={index} variant="figure" />
          </div>
        </div>
      ))}
    </section>
  );
}
