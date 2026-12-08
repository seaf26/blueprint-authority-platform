import type { LandingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { ReadingLines } from "./reading-lines";
import { FigureLabel } from "./section-parts";

/** The problem in grey, then our answer in full ink; each line lights up as the visitor scrolls. */
export function Manifesto({ copy }: { copy: LandingCopy["manifesto"] }) {
  return (
    <section aria-labelledby="manifesto-label" className={`${styles.section} ${styles.manifesto}`}>
      <FigureLabel as="h2" id="manifesto-label" label={copy.label} sub={copy.sub} />
      <ReadingLines
        as="p"
        className={styles.manifestoText}
        lead={copy.problem}
        rest={copy.answer}
        restClassName={styles.manifestoAnswer}
      />
    </section>
  );
}
