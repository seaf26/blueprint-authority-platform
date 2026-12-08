import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { FeatureGroup, FeaturesCopy } from "@/lib/i18n/features-copy";
import type { LandingCopy } from "@/lib/i18n/landing-copy";

import { formatPlural, twoDigits } from "../../_components/format";
import { ScreenFigure } from "../../_components/screen-figure";
import { SectionHead } from "../../_components/section-parts";
import styles from "../../landing.module.css";
import site from "../../site.module.css";

/** One group of features: its headline, a real screen, then every feature in the group. */
export function FeatureGroupSection({
  group,
  position,
  copy,
  screen,
  locale,
}: {
  group: FeatureGroup;
  position: number;
  copy: FeaturesCopy;
  screen: LandingCopy["screen"];
  locale: DashboardLocale;
}) {
  const number = twoDigits(position, locale);
  const figure = copy.groupLabel.replace("{number}", number).replace("{name}", group.name);
  return (
    <section aria-labelledby={`${group.id}-title`} className={`${styles.section} ${styles.anchor}`} id={group.id}>
      <SectionHead
        body={group.body}
        id={group.id}
        label={figure}
        lead={group.titleLead}
        rest={group.titleRest}
        sub={`${formatPlural(group.features.length, copy.featureCount, locale)} / ${group.who}`}
      />
      <div className={site.figureWrap}>
        <ScreenFigure
          caption={group.caption}
          copy={screen}
          figure={screen.figure.replace("{number}", number)}
          locale={locale}
          shot={group.shot}
          viewer={group.viewer}
        />
      </div>
      <div className={site.grid}>
        <ul className={site.gridInner}>
          {group.features.map((feature, index) => (
            <li className={site.item} key={feature.name}>
              <span className={`${styles.label} ${styles.mono} ${site.itemNumber}`}>
                {copy.itemNumber.replace("{group}", number).replace("{item}", twoDigits(index + 1, locale))}
              </span>
              <h3 className={site.itemName}>
                {feature.name}
                {feature.soon ? (
                  <span className={`${styles.badge} ${styles.badgeWait} ${site.chip}`}>{copy.soon}</span>
                ) : null}
              </h3>
              <p className={site.itemBody}>{feature.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
