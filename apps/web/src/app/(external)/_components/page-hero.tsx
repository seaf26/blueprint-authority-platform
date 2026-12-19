import styles from "../landing.module.css";
import site from "../site.module.css";

/** The opening of an inner website page: blue figure label, two-tone headline and a short paragraph. */
export function PageHero({
  id,
  label,
  sub,
  titleLead,
  titleRest,
  body,
  wide = false,
}: {
  id: string;
  label: string;
  sub: string;
  titleLead: string;
  titleRest: string;
  body: string;
  /** A wider headline column, for a two-line title that would otherwise wrap to three. */
  wide?: boolean;
}) {
  return (
    <section aria-labelledby={`${id}-title`} className={`${site.pageHero} ${styles.anchor}`} id="top">
      <div className={`${site.pageHeroInner} ${wide ? site.pageHeroWide : ""}`}>
        <div className={styles.figure}>
          <p className={`${styles.label} ${styles.accent}`}>{label}</p>
          <p className={`${styles.label} ${styles.muted}`}>{sub}</p>
        </div>
        <h1 className={`${styles.display} ${site.pageTitle}`} id={`${id}-title`}>
          {titleLead} <span className={styles.second}>{titleRest}</span>
        </h1>
        <p className={site.pageBody}>{body}</p>
      </div>
    </section>
  );
}
