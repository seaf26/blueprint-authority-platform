import { Camera, Mic, Sparkles } from "lucide-react";

import type { LandingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { SectionHead } from "./section-parts";

/** Sample request shown on the phone. The voice note stays in Arabic in both languages: that is how it is spoken on site. */
const REQUEST_ID = "IR-119";
const VOICE_NOTE = "جاهز لصب البلاطة، الحديد مركّب";
const VOICE_LENGTH = "0:12";
/** The Site Assistant is built but not switched on yet. */
const ASSISTANT_FEATURE = 3;

export function OnSite({ copy }: { copy: LandingCopy }) {
  const { site } = copy;
  const { phone } = site;
  return (
    <section aria-labelledby="site-title" className={`${styles.section} ${styles.anchor}`} id="site">
      <SectionHead
        body={site.body}
        id="site"
        label={site.label}
        lead={site.titleLead}
        rest={site.titleRest}
        sub={site.sub}
      />
      <div className={styles.siteRow}>
        <figure className={styles.phoneStage}>
          <figcaption className="sr-only">{phone.alt}</figcaption>
          <div aria-hidden="true" className={styles.phone}>
            <div className={styles.phoneScreen}>
              <div className={styles.phoneBar}>
                <span>{phone.title}</span>
                <span className={`${styles.mono} ${styles.logId}`}>{REQUEST_ID}</span>
              </div>
              <div className={styles.phoneBody}>
                <div className={styles.field}>
                  <span className={styles.fieldLabel}>{phone.location}</span>
                  <span className={styles.fieldValue}>{phone.locationValue}</span>
                </div>
                <span className={styles.photo}>
                  <Camera className="size-4" strokeWidth={1.75} />
                  {phone.photo}
                </span>
                <span className={styles.voice}>
                  <Mic className="size-[18px] shrink-0" strokeWidth={1.75} />
                  <span className={styles.voiceText} dir="rtl" lang="ar">
                    {VOICE_NOTE}
                  </span>
                  <span className={`${styles.mono} ${styles.voiceTime}`}>{VOICE_LENGTH}</span>
                </span>
                <span className={styles.draft}>
                  <span className={`${styles.badge} ${styles.badgeInfo}`}>
                    <Sparkles className="size-3" strokeWidth={1.75} />
                    {phone.assistant}
                  </span>
                  {phone.draft}
                </span>
                <span className={styles.phoneSubmit}>{phone.submit}</span>
              </div>
            </div>
          </div>
        </figure>
        <div className={styles.features}>
          {site.features.map((feature, index) => (
            <div className={styles.feature} key={feature.name}>
              <span className={`${styles.mono} ${styles.featureCode}`}>{`S-0${index + 1}`}</span>
              <h3 className={styles.featureName}>
                {feature.name}
                {index === ASSISTANT_FEATURE ? (
                  <span className={`${styles.badge} ${styles.badgeWait} ${styles.featureBadge}`}>
                    {copy.comingSoon}
                  </span>
                ) : null}
              </h3>
              <p className={styles.featureBody}>{feature.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
