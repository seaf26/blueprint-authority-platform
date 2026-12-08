import type { LandingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { FigureLabel } from "./section-parts";

export function Closing({ copy }: { copy: LandingCopy["closing"] }) {
  return (
    <section aria-labelledby="demo-title" className={`${styles.section} ${styles.closing} ${styles.anchor}`} id="demo">
      <FigureLabel label={copy.label} sub={copy.sub} />
      <h2 className={styles.mega} id="demo-title">
        {copy.titleLead} <span className={styles.second}>{copy.titleRest}</span>
      </h2>
    </section>
  );
}
