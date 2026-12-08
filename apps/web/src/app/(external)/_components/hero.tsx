import { ArrowUpRight } from "lucide-react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { LandingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { ProjectModel } from "./project-model";
import { CallToAction, type ContactTarget } from "./section-parts";

export function Hero({ copy, locale, target }: { copy: LandingCopy; locale: DashboardLocale; target: ContactTarget }) {
  return (
    <section aria-labelledby="hero-title" className={`${styles.hero} ${styles.anchor}`} id="top">
      <div className={styles.heroText}>
        <p className={`${styles.label} ${styles.accent}`}>{copy.hero.kicker}</p>
        <h1 className={`${styles.display} ${styles.h1}`} id="hero-title">
          {copy.hero.titleLead} <span className={styles.second}>{copy.hero.titleRest}</span>
        </h1>
        <p className={styles.heroBody}>{copy.hero.body}</p>
        <div className={styles.heroActions}>
          <CallToAction target={target} />
          <a className={`${styles.label} ${styles.link} ${styles.underlineLink}`} href="#platform">
            {copy.hero.secondary}
            <ArrowUpRight aria-hidden="true" className="size-3.5 rtl:-scale-x-100" strokeWidth={1.75} />
          </a>
        </div>
      </div>
      <ProjectModel copy={copy.model} locale={locale} variant="hero" />
    </section>
  );
}
