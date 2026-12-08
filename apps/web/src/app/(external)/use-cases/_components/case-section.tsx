import { Check } from "lucide-react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { LandingCopy } from "@/lib/i18n/landing-copy";
import type { UseCase, UseCasesCopy } from "@/lib/i18n/use-cases-copy";

import { formatPlural, twoDigits } from "../../_components/format";
import { ScreenFigure } from "../../_components/screen-figure";
import { SectionHead } from "../../_components/section-parts";
import styles from "../../landing.module.css";
import site from "../../site.module.css";

/** One story from the practice project: what happened, step by step, and the real screen it left behind. */
export function CaseSection({
  item,
  position,
  copy,
  screen,
  locale,
}: {
  item: UseCase;
  position: number;
  copy: UseCasesCopy;
  screen: LandingCopy["screen"];
  locale: DashboardLocale;
}) {
  const number = twoDigits(position, locale);
  const label = copy.caseLabel.replace("{number}", number).replace("{who}", item.who);
  return (
    <section aria-labelledby={`${item.id}-title`} className={`${styles.section} ${styles.anchor}`} id={item.id}>
      <div className={site.caseRow}>
        <div className={site.caseText}>
          <div className={styles.figure}>
            <p className={`${styles.label} ${styles.accent}`}>{label}</p>
            <p className={`${styles.label} ${styles.muted}`}>{copy.caseSub}</p>
          </div>
          <h2 className={`${styles.display} ${site.caseTitle}`} id={`${item.id}-title`}>
            {item.titleLead} <span className={styles.second}>{item.titleRest}</span>
          </h2>
          <p className={site.caseSummary}>{item.summary}</p>
          <div className={site.outcome}>
            <p className={`${styles.label} ${styles.muted}`}>{copy.outcomeLabel}</p>
            <p className={site.outcomeText}>{item.outcome}</p>
          </div>
        </div>
        <div className={site.caseSteps}>
          <p className={`${styles.label} ${styles.muted} ${site.stepsHead}`}>
            {copy.stepsLabel.replace("{steps}", formatPlural(item.steps.length, copy.stepCount, locale))}
          </p>
          <ol className={site.steps}>
            {item.steps.map((step) => (
              <li className={site.step} key={`${step.when}-${step.action}`}>
                <span className={`${styles.label} ${styles.muted}`}>{step.when}</span>
                <div className={site.stepBody}>
                  <p className={styles.label}>
                    {step.actor} <span className={styles.muted}>· {step.company}</span>
                  </p>
                  <p className={site.stepAction}>{step.action}</p>
                  <p className={`${styles.label} ${site.stepRecorded}`}>
                    <Check aria-hidden="true" className="size-3 shrink-0" strokeWidth={2} />
                    {copy.recorded.replace("{what}", step.recorded)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className={site.caseFigure}>
        <ScreenFigure
          caption={item.caption}
          copy={screen}
          figure={copy.caseFigure.replace("{number}", number)}
          locale={locale}
          shot={item.shot}
          viewer={item.viewer}
        />
      </div>
    </section>
  );
}

/** Three columns: what the owner, consultant and contractor each do on the record. */
export function RolesBlock({ copy }: { copy: UseCasesCopy["roles"] }) {
  return (
    <section aria-labelledby="by-role-title" className={`${styles.section} ${styles.anchor}`} id="by-role">
      <SectionHead
        body={copy.body}
        id="by-role"
        label={copy.label}
        lead={copy.titleLead}
        rest={copy.titleRest}
        sub={copy.sub}
      />
      <div className={site.roleRow}>
        <div className={site.roleRowInner}>
          {copy.items.map((role) => (
            <article className={site.roleCard} key={role.name}>
              <h3 className={`${styles.display} ${site.roleTitle}`}>{role.name}</h3>
              <p className={`${styles.label} ${styles.muted}`}>{role.does}</p>
              <ul className={site.rolePoints}>
                {role.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
