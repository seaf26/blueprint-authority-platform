import { getImageProps } from "next/image";

import type { DashboardLocale } from "@/lib/i18n/dashboard-locale";
import type { LandingCopy, ScreenShot } from "@/lib/i18n/landing-copy";

import styles from "../landing.module.css";
import site from "../site.module.css";

/** The same screen taken on three devices, each at two sharpness steps (files made by the capture script). */
const DEVICES = {
  desktop: { widths: [1440, 2880], height: 1800 },
  tablet: { widths: [1024, 2048], height: 1536 },
  phone: { widths: [780, 1170], height: 1560 },
} as const;
type Device = keyof typeof DEVICES;
const PHONE = "(max-width: 720px)";
const TABLET = "(max-width: 1100px)";
const SIZES = "(max-width: 1100px) 100vw, 1330px";

/** A real screen from the app, framed and labelled as practice data. */
export function ScreenFigure({
  shot,
  locale,
  viewer,
  caption,
  figure,
  copy,
}: {
  shot: ScreenShot;
  locale: DashboardLocale;
  viewer: string;
  caption: string;
  figure: string;
  copy: LandingCopy["screen"];
}) {
  const base = `/website/screens/${shot}-${locale}`;
  const set = (device: Device) =>
    DEVICES[device].widths.map((width) => `${base}-${device}-${width}.webp ${width}w`).join(", ");
  const full = `${base}-desktop-${DEVICES.desktop.widths.at(-1)}.webp`;
  const { props: image } = getImageProps({
    alt: copy.alt.replace("{caption}", caption),
    className: site.screenImage,
    height: DEVICES.desktop.height,
    sizes: SIZES,
    src: full,
    unoptimized: true,
    width: DEVICES.desktop.widths.at(-1) ?? 0,
  });
  return (
    <figure className={site.screen}>
      <div className={site.screenFrame}>
        <div className={site.screenBar}>
          <span className={`${styles.label} ${site.screenLive}`}>
            <span aria-hidden="true" className={site.screenDot} />
            {copy.real}
          </span>
          <span className={`${styles.label} ${styles.muted}`}>{copy.seenBy.replace("{viewer}", viewer)}</span>
        </div>
        {/* Each device gets the app as it looks on that device: phone, tablet or desktop. Tap for the full desktop screen. */}
        <a aria-label={copy.open} className={site.screenLink} href={full} rel="noopener" target="_blank">
          <picture>
            <source media={PHONE} sizes={SIZES} srcSet={set("phone")} />
            <source media={TABLET} sizes={SIZES} srcSet={set("tablet")} />
            <source sizes={SIZES} srcSet={set("desktop")} />
            <img {...image} alt={image.alt} loading="lazy" />
          </picture>
        </a>
      </div>
      <figcaption className={`${styles.label} ${site.screenCaption}`}>
        <span className={site.screenCaptionMain}>
          {figure} / {caption}
        </span>
        <span>{copy.practice}</span>
      </figcaption>
    </figure>
  );
}
