import Link from "next/link";

import { ArrowUpRight } from "lucide-react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { FeaturesCopy } from "@/lib/i18n/features-copy";
import type { LandingCopy } from "@/lib/i18n/landing-copy";
import { sitePath } from "@/lib/site-paths";

import { twoDigits } from "../../_components/format";
import { ScreenFigure } from "../../_components/screen-figure";
import { SectionHead } from "../../_components/section-parts";
import styles from "../../landing.module.css";
import site from "../../site.module.css";

/** Autodesk and Primavera P6: the outside tools the record opens. */
export function ToolsBand({
  copy,
  screen,
  locale,
}: {
  copy: FeaturesCopy;
  screen: LandingCopy["screen"];
  locale: DashboardLocale;
}) {
  const { tools } = copy;
  return (
    <section aria-labelledby="tools-title" className={`${styles.section} ${styles.anchor}`} id="tools">
      <SectionHead
        body={tools.body}
        id="tools"
        label={tools.label}
        lead={tools.titleLead}
        rest={tools.titleRest}
        sub={tools.sub}
      />
      <div className={site.toolRow}>
        {tools.cards.map((card) => (
          <article className={site.toolCard} key={card.label}>
            <p className={`${styles.label} ${styles.accent}`}>{card.label}</p>
            <p className={styles.label}>
              {card.name}
              {card.soon ? (
                <span className={`${styles.badge} ${styles.badgeWait} ${site.chip}`}>{copy.soon}</span>
              ) : null}
            </p>
            <h3 className={`${styles.display} ${styles.h3}`}>
              {card.titleLead} <span className={styles.second}>{card.titleRest}</span>
            </h3>
            <p className={site.toolBody}>{card.body}</p>
            <ul className={site.toolPoints}>
              {card.points.map((point) => (
                <li className={styles.label} key={point}>
                  {point}
                </li>
              ))}
            </ul>
            <Link
              className={`${styles.label} ${styles.link} ${styles.underlineLink} self-start`}
              href={sitePath(locale, "/works-with")}
              prefetch={false}
            >
              {tools.more}
              <ArrowUpRight aria-hidden="true" className="size-3.5 rtl:-scale-x-100" strokeWidth={1.75} />
            </Link>
          </article>
        ))}
      </div>
      <div className={site.toolFigure}>
        <ScreenFigure
          caption={tools.programme.caption}
          copy={screen}
          figure={tools.label.split(" / ")[0] ?? tools.label}
          locale={locale}
          shot="programme"
          viewer={tools.programme.viewer}
        />
      </div>
    </section>
  );
}

/** What is planned and not built yet, said plainly. */
export function Roadmap({ copy, locale }: { copy: FeaturesCopy; locale: DashboardLocale }) {
  const { roadmap } = copy;
  return (
    <section aria-labelledby="next-title" className={`${styles.section} ${styles.anchor}`} id="next">
      <SectionHead
        body={roadmap.body}
        id="next"
        label={roadmap.label}
        lead={roadmap.titleLead}
        rest={roadmap.titleRest}
        sub={roadmap.sub}
      />
      <div className={site.roadmap}>
        <ul className={site.roadmapList}>
          {roadmap.items.map((item, index) => (
            <li className={site.roadmapRow} key={item.name}>
              <span className={`${styles.label} ${site.roadmapNumber}`}>{twoDigits(index + 1, locale)}</span>
              <h3 className={site.roadmapName}>{item.name}</h3>
              <p className={site.roadmapBody}>{item.body}</p>
              <span className={site.chipPlain}>{copy.planned}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
