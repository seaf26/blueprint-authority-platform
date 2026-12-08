import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { LandingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { twoDigits } from "./format";
import { SectionHead } from "./section-parts";

export function Roles({ copy, locale }: { copy: LandingCopy["roles"]; locale: DashboardLocale }) {
  return (
    <section aria-labelledby="roles-title" className={`${styles.section} ${styles.anchor}`} id="roles">
      <SectionHead
        body={copy.body}
        id="roles"
        label={copy.label}
        lead={copy.titleLead}
        rest={copy.titleRest}
        sub={copy.sub}
      />
      <div className={styles.roleList}>
        {copy.items.map((role, index) => (
          <div className={styles.role} key={role.name}>
            <span className={`${styles.label} ${styles.roleNumber}`}>{twoDigits(index + 1, locale)}</span>
            <h3 className={`${styles.display} ${styles.roleName}`}>{role.name}</h3>
            <p className={`${styles.label} ${styles.roleDoes}`}>
              {role.does} <span className={styles.muted}>· {role.result}</span>
            </p>
            <p className={styles.roleBody}>{role.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
