import { Lock } from "lucide-react";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { LandingCopy } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import { formatCount, formatPercent, interpolate } from "./format";
import { FigureLabel, SectionHead } from "./section-parts";

type Access = keyof LandingCopy["evidence"]["access"]["values"];

/** Sample records only. They match the flags on the model so the page tells one story. */
const TENDER_ID = "TND-019";
const COMMITTEE = { present: 2, total: 4, needed: 3 };
const ACCESS_ROWS: ReadonlyArray<readonly [Access, Access, Access]> = [
  ["sees", "hidden", "hidden"],
  ["hidden", "hidden", "own"],
  ["sees", "sees", "sees"],
  ["sees", "sees", "own"],
  ["all", "company", "company"],
];
const ACCESS_STYLE: Record<Access, string> = {
  sees: styles.cellFull,
  all: styles.cellFull,
  own: styles.cellPart,
  company: styles.cellPart,
  hidden: styles.cellNone,
};
const HISTORY = [
  { at: "2026-12-08 09:42", id: "IR-118" },
  { at: "2026-12-08 09:15", id: "NCR-031" },
  { at: "2026-12-07 16:05", id: "IPC-004" },
  { at: "2026-11-02 11:20", id: "CON-007" },
  { at: "2026-10-14 11:05", id: TENDER_ID },
] as const;
const CLAIM_ID = "IPC-004";
const SHARES = { paid: 0.46, certified: 0.12, inReview: 0.09, open: 0.33 };

function CardHead({ id, label, sub, sample }: { id: string; label: string; sub: string; sample: string }) {
  return (
    <div className={styles.cardHead}>
      <FigureLabel as="h3" id={id} label={label} sub={sub} />
      <span className={`${styles.label} ${styles.tag}`}>{sample}</span>
    </div>
  );
}

export function Evidence({ copy, locale }: { copy: LandingCopy; locale: DashboardLocale }) {
  const { evidence, sample } = copy;
  const { tender, access, history, payment } = evidence;
  return (
    <section aria-labelledby="evidence-title" className={`${styles.section} ${styles.anchor}`} id="evidence">
      <SectionHead
        body={evidence.body}
        id="evidence"
        label={evidence.label}
        lead={evidence.titleLead}
        rest={evidence.titleRest}
        sub={evidence.sub}
      />
      <div className={styles.evidenceGrid}>
        <article aria-labelledby="evidence-tender" className={styles.card}>
          <CardHead
            id="evidence-tender"
            label={tender.label}
            sample={sample}
            sub={interpolate(tender.sub, { tender: TENDER_ID })}
          />
          <div className={styles.bigNumberRow}>
            <span className={styles.bigNumber}>{formatCount(tender.bidders.length, locale)}</span>
            <div className={styles.figure}>
              <span className={styles.label}>{tender.count}</span>
              <span className={`${styles.label} ${styles.muted}`}>{tender.countNote}</span>
            </div>
          </div>
          <table className={styles.bidTable}>
            <thead>
              <tr>
                {tender.columns.map((column) => (
                  <th className={`${styles.label} ${styles.muted}`} key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tender.bidders.map((bidder) => (
                <tr key={bidder}>
                  <th scope="row">{bidder}</th>
                  <td>
                    <span className="sr-only">{tender.hidden}</span>
                    <span aria-hidden="true" className={styles.mask} />
                  </td>
                  <td>
                    <span className={`${styles.label} ${styles.sealed}`}>
                      <Lock aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
                      {tender.sealed}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={`${styles.label} ${styles.quorum}`}>
            <span aria-hidden="true" className={styles.quorumMarks}>
              {Array.from({ length: COMMITTEE.total }, (_, seat) => (
                <span
                  className={`${styles.quorumMark} ${seat < COMMITTEE.present ? styles.quorumPresent : ""}`}
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed row of identical seats.
                  key={seat}
                />
              ))}
            </span>
            {interpolate(tender.quorum, {
              present: formatCount(COMMITTEE.present, locale),
              total: formatCount(COMMITTEE.total, locale),
              needed: formatCount(COMMITTEE.needed, locale),
            })}
          </p>
        </article>

        <article aria-labelledby="evidence-access" className={styles.card}>
          <CardHead id="evidence-access" label={access.label} sample={sample} sub={access.sub} />
          <table className={styles.matrix}>
            <thead>
              <tr>
                <th className={`${styles.label} ${styles.muted}`} scope="col">
                  {access.record}
                </th>
                {access.columns.map((column) => (
                  <th className={`${styles.label} ${styles.muted}`} key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {access.rows.map((row, rowIndex) => (
                <tr key={row}>
                  <th className={styles.matrixName} scope="row">
                    {row}
                  </th>
                  {ACCESS_ROWS[rowIndex].map((value, column) => (
                    <td className={`${styles.cell} ${ACCESS_STYLE[value]}`} key={access.columns[column]}>
                      {access.values[value]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </article>

        <article aria-labelledby="evidence-history" className={styles.card}>
          <CardHead id="evidence-history" label={history.label} sample={sample} sub={history.sub} />
          <ol className={styles.log}>
            {history.rows.map((row, index) => (
              <li className={styles.logRow} key={HISTORY[index].id}>
                <span className={`${styles.mono} ${styles.logTime}`}>{HISTORY[index].at}</span>
                <span className={styles.logText}>
                  {row.what} <span className={styles.muted}>· {row.who}</span>
                </span>
                <span className={`${styles.mono} ${styles.logId}`}>{HISTORY[index].id}</span>
              </li>
            ))}
          </ol>
          <p className={`${styles.label} ${styles.footnote}`}>
            <Lock aria-hidden="true" className="size-3.5" strokeWidth={1.75} />
            {history.note}
          </p>
        </article>

        <article aria-labelledby="evidence-payment" className={styles.card}>
          <CardHead id="evidence-payment" label={payment.label} sample={sample} sub={payment.sub} />
          <div className={styles.treemap}>
            <div className={`${styles.block} ${styles.blockPaid}`}>
              <span className={styles.label}>{payment.paid}</span>
              <span className={styles.blockValue}>{formatPercent(SHARES.paid, locale)}</span>
            </div>
            <div className={styles.treemapSide}>
              <div className={styles.treemapTop}>
                <div className={`${styles.block} ${styles.blockCertified}`}>
                  <span className={styles.label}>{payment.certified}</span>
                  <span className={styles.blockValue}>{formatPercent(SHARES.certified, locale)}</span>
                </div>
                <div className={`${styles.block} ${styles.blockReview}`}>
                  <span className={styles.label}>
                    {payment.inReview} · <span className={styles.mono}>{CLAIM_ID}</span>
                  </span>
                  <span className={styles.blockValue}>{formatPercent(SHARES.inReview, locale)}</span>
                </div>
              </div>
              <div className={`${styles.block} ${styles.blockOpen}`}>
                <span className={styles.label}>{payment.open}</span>
                <span className={styles.blockValue}>{formatPercent(SHARES.open, locale)}</span>
              </div>
            </div>
          </div>
        </article>
      </div>
    </section>
  );
}
