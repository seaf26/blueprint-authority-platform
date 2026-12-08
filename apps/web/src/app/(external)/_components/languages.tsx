import { Clock } from "lucide-react";

import type { LandingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { SectionHead } from "./section-parts";

/**
 * The same sample record written both ways. These two blocks are deliberately fixed, one per language,
 * whatever language the page is in, so they are not part of the page dictionary.
 */
const CLAIM_ID = "IPC-004";
const SPECIMENS = [
  {
    lang: "en",
    dir: "ltr",
    style: styles.specimenEn,
    caption: "EN / Left to right",
    word: "Payment claim",
    status: "Waiting for the Consultant",
  },
  {
    lang: "ar",
    dir: "rtl",
    style: styles.specimenAr,
    caption: "AR / من اليمين إلى اليسار",
    word: "مستخلص دفعة",
    status: "بانتظار الاستشاري",
  },
] as const;

export function Languages({ copy }: { copy: LandingCopy["languages"] }) {
  return (
    <section aria-labelledby="language-title" className={styles.section}>
      <SectionHead
        body={copy.body}
        id="language"
        label={copy.label}
        lead={copy.titleLead}
        rest={copy.titleRest}
        sub={copy.sub}
      />
      <div className={styles.specimens}>
        {SPECIMENS.map((specimen) => (
          <div className={styles.specimenCell} key={specimen.lang}>
            <div className={`${styles.specimen} ${specimen.style}`} dir={specimen.dir} lang={specimen.lang}>
              <span className={`${styles.label} ${styles.muted}`}>{specimen.caption}</span>
              <span className={styles.specimenWord}>{specimen.word}</span>
              <span className={`${styles.badge} ${styles.badgeWait} ${styles.specimenBadge}`}>
                <Clock aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                {specimen.status}
              </span>
              <span className={`${styles.mono} ${styles.specimenId}`}>{CLAIM_ID}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
