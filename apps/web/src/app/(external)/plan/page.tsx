import { cookies } from "next/headers";
import Link from "next/link";

import { ArrowRight, Check } from "lucide-react";
import type { Metadata } from "next";

import { APP_CONFIG } from "@/config/app-config";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { landingCopy } from "@/lib/i18n/landing-copy";
import { type PlanCell, type PricingCopy, pricingCopy } from "@/lib/i18n/pricing-copy";
import { sitePath } from "@/lib/site-paths";

import { Footer } from "../_components/footer";
import { twoDigits } from "../_components/format";
import { PageHero } from "../_components/page-hero";
import { pageMetadata, StructuredData } from "../_components/page-metadata";
import { ReadingLines } from "../_components/reading-lines";
import { CallToAction, type ContactTarget, FigureLabel, SectionHead } from "../_components/section-parts";
import { contactTarget, SiteHeader } from "../_components/site-header";
import styles from "../landing.module.css";
import site from "../site.module.css";
import { BillCalculator } from "./_components/bill-calculator";
import { PeriodProvider, PeriodText, PeriodToggle, PlanPrice } from "./_components/period";
import plan from "./plan.module.css";
import { PLAN_PRICES, SUGGESTED_PLAN } from "./prices";

async function currentLocale() {
  return resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  const copy = pricingCopy[locale];
  return pageMetadata({
    path: "/plan",
    title: `${copy.metaTitle} | ${APP_CONFIG.name}`,
    description: copy.metaDescription,
    locale,
  });
}

/** The monthly price of a plan in the wording file, from the one price list. */
function monthlyPrice(id: string) {
  const price = PLAN_PRICES.find((item) => item.id === id);
  if (!price) throw new Error(`No price for plan "${id}"`);
  return price;
}

function SoonChip({ label }: { label: string }) {
  return <span className={`${styles.badge} ${styles.badgeWait} ${site.chip}`}>{label}</span>;
}

/** The button on a plan card: sign in (or book a demo once a contact address is set). */
function PlanButton({ target, label, main }: { target: ContactTarget; label: string; main: boolean }) {
  const text = target.external ? target.label : label;
  if (main) {
    return (
      <div className={plan.planButtonMain}>
        <CallToAction target={{ ...target, label: text }} />
      </div>
    );
  }
  const content = (
    <>
      {text}
      <ArrowRight aria-hidden="true" className="size-4 rtl:-scale-x-100" strokeWidth={1.75} />
    </>
  );
  const className = `${styles.label} ${plan.planButton}`;
  return target.external ? (
    <a className={className} href={target.href}>
      {content}
    </a>
  ) : (
    <Link className={className} href={target.href} prefetch={false}>
      {content}
    </Link>
  );
}

function CompareCell({ cell, copy }: { cell: PlanCell; copy: PricingCopy }) {
  if (cell === "yes") {
    return (
      <>
        <Check aria-hidden="true" className={plan.tableCheck} strokeWidth={2} />
        <span className="sr-only">{copy.compare.yes}</span>
      </>
    );
  }
  if (cell === "no") {
    return (
      <>
        <span aria-hidden="true" className={plan.dash}>
          —
        </span>
        <span className="sr-only">{copy.compare.no}</span>
      </>
    );
  }
  if (cell === "soon") return <SoonChip label={copy.soon} />;
  return <>{cell.text}</>;
}

/**
 * Pricing (owner decisions 19 Dec 2026): a price per person, each company pays for its own people, bidders are free.
 * The monthly / yearly switch changes the card prices and the bill calculator together.
 */
export default async function PlanPage() {
  const locale = await currentLocale();
  const shared = landingCopy[locale];
  const copy = pricingCopy[locale];
  const target = contactTarget(shared);
  const plans = copy.plans.list.map((card) => ({ ...card, ...monthlyPrice(card.id) }));
  const index = [
    { name: shared.pages.home, href: sitePath(locale, "/") },
    { name: shared.pages.features, href: sitePath(locale, "/features") },
    { name: shared.pages.useCases, href: sitePath(locale, "/use-cases") },
    { name: shared.pages.worksWith, href: sitePath(locale, "/works-with") },
    { name: shared.pages.security, href: sitePath(locale, "/security") },
    { name: shared.pages.pricing, href: "#top" },
  ];

  return (
    <div className={styles.landing} data-landing-page>
      <StructuredData
        crumbs={[
          { name: shared.pages.home, path: sitePath(locale, "/") },
          { name: shared.pages.pricing, path: sitePath(locale, "/plan") },
        ]}
        description={copy.metaDescription}
      />
      <a className={styles.skip} href="#main">
        {shared.skipToContent}
      </a>
      <div aria-hidden="true" className={styles.ruler} />
      <SiteHeader copy={shared} current="plan" locale={locale} target={target} />
      <main id="main">
        <PageHero
          body={copy.hero.body}
          id="plan"
          label={copy.hero.label}
          sub={copy.hero.sub}
          titleLead={copy.hero.titleLead}
          titleRest={copy.hero.titleRest}
          wide
        />
        <PeriodProvider>
          <section aria-labelledby="plans-title" className={`${styles.section} ${styles.anchor}`} id="plans">
            <div className={plan.plansBar}>
              <FigureLabel as="h2" id="plans-title" label={copy.plans.label} sub={copy.plans.sub} />
              <PeriodToggle labels={copy.plans.period} />
            </div>
            <div className={plan.planGrid}>
              <div className={plan.planGridInner}>
                {plans.map((card, position) => {
                  const suggested = card.id === SUGGESTED_PLAN;
                  return (
                    <article
                      aria-labelledby={`plan-${card.id}`}
                      className={`${plan.plan} ${suggested ? plan.planSuggested : ""}`}
                      key={card.id}
                    >
                      <div className={plan.planTop}>
                        <span className={`${styles.label} ${styles.accent}`}>{twoDigits(position + 1, locale)}</span>
                        {suggested ? (
                          <span className={`${styles.label} ${plan.chipSuggested}`}>{copy.plans.suggested}</span>
                        ) : null}
                      </div>
                      <div className={plan.planHead}>
                        <h3 className={plan.planName} id={`plan-${card.id}`}>
                          {card.name}
                        </h3>
                        <p className={plan.planLead}>{card.lead}</p>
                      </div>
                      <PlanPrice locale={locale} month={card.month} note={copy.plans.note} unit={copy.plans.unit} />
                      <p className={`${styles.label} ${plan.limits}`}>{card.limits}</p>
                      <PlanButton label={copy.plans.start} main={suggested} target={target} />
                      <div className={plan.planListHead}>
                        <p className={styles.label}>{card.everything ?? copy.plans.included}</p>
                        <ul className={plan.planList}>
                          {card.items.map((item) => (
                            <li key={item.name}>
                              <Check aria-hidden="true" className={plan.check} strokeWidth={2} />
                              <span>
                                {item.name}
                                {item.soon ? <SoonChip label={copy.soon} /> : null}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
            <p className={plan.footnote}>{copy.plans.footnote}</p>
          </section>
          <section aria-labelledby="who-title" className={`${styles.section} ${styles.anchor}`} id="who">
            <SectionHead
              body={copy.who.head.body}
              id="who"
              label={copy.who.head.label}
              lead={copy.who.head.lead}
              rest={copy.who.head.rest}
              sub={copy.who.head.sub}
            />
            <div className={site.rules}>
              <ul className={site.rulesInner}>
                {copy.who.items.map((item) => (
                  <li className={site.ruleItem} key={item.role}>
                    <span className={`${styles.label} ${styles.accent}`}>{item.role}</span>
                    <h3 className={site.everydayName}>{item.title}</h3>
                    <p className={site.itemBody}>{item.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          <section aria-labelledby="bill-title" className={`${styles.section} ${styles.anchor}`} id="bill">
            <BillCalculator
              copy={copy.bill}
              intro={
                <>
                  <div className={styles.figure}>
                    <p className={styles.label}>{copy.bill.label}</p>
                    <p className={`${styles.label} ${styles.muted}`}>
                      <PeriodText text={copy.bill.sub} />
                    </p>
                  </div>
                  <ReadingLines
                    as="h2"
                    className={`${styles.display} ${styles.h2}`}
                    id="bill-title"
                    lead={copy.bill.lead}
                    rest={copy.bill.rest}
                    restClassName={styles.second}
                  />
                  <p className={plan.billBody}>{copy.bill.body}</p>
                </>
              }
              locale={locale}
              plans={plans.map(({ id, name, month, maxPeople }) => ({ id, name, month, maxPeople }))}
            />
          </section>
        </PeriodProvider>
        <section aria-labelledby="compare-title" className={`${styles.section} ${styles.anchor}`} id="compare">
          <SectionHead
            body={copy.compare.head.body}
            id="compare"
            label={copy.compare.head.label}
            lead={copy.compare.head.lead}
            rest={copy.compare.head.rest}
            sub={copy.compare.head.sub}
          />
          <div className={plan.tableWrap}>
            <p className={plan.tableHint}>{copy.compare.swipe}</p>
            {/* biome-ignore lint/a11y/noNoninteractiveTabindex: the table scrolls sideways on phones; keyboard users need to reach it. */}
            <section aria-label={copy.compare.tableLabel} className={plan.tableScroll} tabIndex={0}>
              <table className={plan.table}>
                <thead>
                  <tr>
                    <th className={`${styles.label} ${plan.featureColumn}`} scope="col">
                      {copy.compare.feature}
                    </th>
                    {plans.map((card) => (
                      <th
                        className={`${styles.label} ${plan.planColumn} ${card.id === SUGGESTED_PLAN ? plan.highlight : ""}`}
                        key={card.id}
                        scope="col"
                      >
                        {card.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {copy.compare.rows.map((row) => (
                    <tr key={row.name}>
                      <th scope="row">{row.name}</th>
                      {row.cells.map((cell, column) => (
                        <td
                          className={plans[column]?.id === SUGGESTED_PLAN ? plan.highlight : undefined}
                          key={plans[column]?.id ?? column}
                        >
                          <CompareCell cell={cell} copy={copy} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </div>
        </section>
        <section aria-labelledby="questions-title" className={`${styles.section} ${styles.anchor}`} id="questions">
          <SectionHead
            body={copy.questions.head.body}
            id="questions"
            label={copy.questions.head.label}
            lead={copy.questions.head.lead}
            rest={copy.questions.head.rest}
            sub={copy.questions.head.sub}
          />
          <div className={plan.questions}>
            <div className={plan.questionsInner}>
              {copy.questions.items.map((item) => (
                <article className={plan.question} key={item.question}>
                  <h3 className={site.itemName}>{item.question}</h3>
                  <p className={site.itemBody}>{item.answer}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section aria-labelledby="start-title" className={`${styles.section} ${styles.closing}`}>
          <FigureLabel label={copy.closing.label} sub={copy.closing.sub} />
          <h2 className={styles.mega} id="start-title">
            {copy.closing.titleLead} <span className={styles.second}>{copy.closing.titleRest}</span>
          </h2>
          <div className={site.closingActions}>
            <CallToAction target={target} />
            <Link
              className={`${styles.label} ${styles.link} ${styles.underlineLink}`}
              href={sitePath(locale, "/features")}
              prefetch={false}
            >
              {copy.closing.secondary}
            </Link>
          </div>
        </section>
      </main>
      <Footer
        copy={shared}
        index={index}
        labels={copy.footer}
        locale={locale}
        sheet={{ title: shared.pages.pricing, number: 6 }}
        target={target}
      />
    </div>
  );
}
