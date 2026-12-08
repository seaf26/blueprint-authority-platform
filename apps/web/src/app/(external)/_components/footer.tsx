import Link from "next/link";

import { ArrowUp, ArrowUpRight } from "lucide-react";

import { APP_CONFIG } from "@/config/app-config";
import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { LandingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { twoDigits } from "./format";
import { LandingLocaleButton } from "./landing-locale-button";
import { CallToAction, type ContactTarget, FigureLabel } from "./section-parts";
import { sitePages } from "./site-header";

const MARKS = [styles.markTopLeft, styles.markTopRight, styles.markBottomLeft, styles.markBottomRight];
const LANGUAGES = [
  { locale: "en", name: "English", style: styles.languageEn },
  { locale: "ar", name: "العربية", style: styles.languageAr },
] as const;

/** Blue registration cross at each corner of the sheet. */
function RegistrationMark({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      className={`${styles.mark} ${className}`}
      fill="none"
      focusable="false"
      stroke="currentColor"
      viewBox="0 0 17 17"
    >
      <path d="M8.5 0v17M0 8.5h17" />
      <circle cx="8.5" cy="8.5" r="3" />
    </svg>
  );
}

export type FooterLink = { name: string; href: string };

/** The footer of every public page: `index` lists this page's sections and the other pages; `sheet` names this page. */
export function Footer({
  copy,
  locale,
  target,
  index,
  sheet: page,
  labels,
}: {
  copy: LandingCopy;
  locale: DashboardLocale;
  target: ContactTarget;
  index: FooterLink[];
  sheet: { title: string; number: number };
  /** Page-specific wording that replaces the homepage's contact label and note. */
  labels?: { contact: string; note: string };
}) {
  const { footer } = copy;
  const { email, phone, location } = APP_CONFIG.contact;
  const sheetNumber = footer.sheet.sheetValue
    .replace("{number}", twoDigits(page.number, locale))
    .replace("{total}", twoDigits(sitePages(copy).length, locale));
  const sheet = [
    { label: footer.sheet.project, value: APP_CONFIG.name },
    { label: footer.sheet.sheet, value: sheetNumber },
    { label: footer.sheet.title, value: page.title },
    { label: footer.sheet.scale, value: footer.sheet.scaleValue },
    { label: footer.sheet.revision, value: "A" },
    { label: footer.sheet.year, value: String(APP_CONFIG.year) },
  ];

  return (
    <footer className={styles.footer}>
      <div className={styles.sheet}>
        {MARKS.map((mark) => (
          <RegistrationMark className={mark} key={mark} />
        ))}
        <div className={styles.contactRow}>
          {email ? (
            <div className={styles.contactMain}>
              <span className={`${styles.label} ${styles.muted}`}>{footer.write}</span>
              <a className={`${styles.contactLine} ${styles.link}`} dir="ltr" href={`mailto:${email}`}>
                {email}
              </a>
            </div>
          ) : (
            <div className={styles.contactMain}>
              <span className={`${styles.label} ${styles.muted}`}>{footer.invited}</span>
              <Link className={`${styles.contactLine} ${styles.link}`} href="/auth/v2/login" prefetch={false}>
                {copy.signIn}
              </Link>
              <p className={styles.contactNote}>{copy.hero.invitationNote}</p>
            </div>
          )}
          <CallToAction target={target} />
        </div>
        <div aria-hidden="true" className={styles.wordmark}>
          {APP_CONFIG.name}
        </div>
        <div className={styles.footerGrid}>
          <div className={styles.footerCol}>
            <FigureLabel label={labels?.contact ?? footer.contact} sub={footer.contactSub} />
            {location ? <span className={styles.label}>{location}</span> : null}
            {phone ? (
              <a className={`${styles.label} ${styles.link}`} dir="ltr" href={`tel:${phone.replace(/[^+\d]/g, "")}`}>
                {phone}
              </a>
            ) : null}
            <a className={`${styles.label} ${styles.link} ${styles.topLink}`} href="#top">
              <ArrowUp aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
              {footer.top}
            </a>
          </div>
          <nav aria-label={footer.index} className={styles.footerCol}>
            <span className={`${styles.label} ${styles.muted}`}>{footer.index}</span>
            <ul className={styles.indexList}>
              {index.map((item, position) => (
                <li key={item.href}>
                  {item.href.startsWith("#") ? (
                    <a className={`${styles.label} ${styles.link} ${styles.indexLink}`} href={item.href}>
                      <span className={styles.muted}>{twoDigits(position, locale)}</span>
                      {item.name}
                    </a>
                  ) : (
                    <Link
                      className={`${styles.label} ${styles.link} ${styles.indexLink}`}
                      href={item.href}
                      prefetch={false}
                    >
                      <span className={styles.muted}>{twoDigits(position, locale)}</span>
                      {item.name}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          <div className={styles.footerCol}>
            <span className={`${styles.label} ${styles.muted}`}>{footer.language}</span>
            {LANGUAGES.map((language) =>
              language.locale === locale ? (
                <span
                  aria-current="true"
                  className={`${styles.languageButton} ${language.style}`}
                  key={language.locale}
                  lang={language.locale}
                >
                  {language.name}
                </span>
              ) : (
                <LandingLocaleButton
                  className={`${styles.languageButton} ${styles.link} ${language.style}`}
                  key={language.locale}
                  target={language.locale}
                >
                  {language.name}
                  <ArrowUpRight aria-hidden="true" className="size-3 rtl:-scale-x-100" strokeWidth={1.75} />
                </LandingLocaleButton>
              ),
            )}
            <p className={styles.footerNote}>
              <span aria-hidden="true" className={styles.noteMark} />
              {labels?.note ?? footer.note}
            </p>
          </div>
        </div>
        <dl className={styles.titleBlock}>
          {sheet.map((cell) => (
            <div className={styles.titleCell} key={cell.label}>
              <dt className={`${styles.label} ${styles.muted}`}>{cell.label}</dt>
              <dd className={styles.label}>{cell.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className={`${styles.label} ${styles.rights}`}>
        <span dir="ltr">{APP_CONFIG.copyright}</span> {footer.rights}
      </p>
    </footer>
  );
}
