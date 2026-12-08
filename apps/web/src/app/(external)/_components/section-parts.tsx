import Link from "next/link";

import { ArrowRight } from "lucide-react";

import styles from "../landing.module.css";
import { ReadingLines } from "./reading-lines";

/** Where the main button leads: an email to book a demo, or sign-in until a contact address is set. */
export type ContactTarget = { href: string; label: string; external: boolean };

type HeadingTag = "h2" | "h3";

/** The two-line technical label above a section: "Fig. 03 / Platform" and a quieter second line. */
export function FigureLabel({
  label,
  sub,
  as: Tag,
  id,
}: {
  label: string;
  sub?: string;
  as?: HeadingTag;
  id?: string;
}) {
  return (
    <div className={styles.figure}>
      {Tag ? (
        <Tag className={styles.label} id={id}>
          {label}
        </Tag>
      ) : (
        <p className={styles.label} id={id}>
          {label}
        </p>
      )}
      {sub ? <p className={`${styles.label} ${styles.muted}`}>{sub}</p> : null}
    </div>
  );
}

export function SectionHead({
  id,
  label,
  sub,
  lead,
  rest,
  body,
}: {
  id: string;
  label: string;
  sub: string;
  lead: string;
  rest: string;
  body: string;
}) {
  return (
    <div className={styles.head}>
      <div className={styles.headMain}>
        <FigureLabel label={label} sub={sub} />
        <ReadingLines
          as="h2"
          className={`${styles.display} ${styles.h2}`}
          id={`${id}-title`}
          lead={lead}
          rest={rest}
          restClassName={styles.second}
        />
      </div>
      <p className={styles.headBody}>{body}</p>
    </div>
  );
}

export function CallToAction({ target }: { target: ContactTarget }) {
  const content = (
    <>
      <span className={`${styles.ctaText} ${styles.label}`}>{target.label}</span>
      <span className={styles.ctaArrow}>
        <ArrowRight aria-hidden="true" className="size-4 rtl:-scale-x-100" strokeWidth={1.75} />
      </span>
    </>
  );
  if (target.external) {
    return (
      <a className={styles.cta} href={target.href}>
        {content}
      </a>
    );
  }
  return (
    <Link className={styles.cta} href={target.href} prefetch={false}>
      {content}
    </Link>
  );
}
