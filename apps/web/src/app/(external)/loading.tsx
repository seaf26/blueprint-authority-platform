import type { CSSProperties } from "react";

import { cookies } from "next/headers";

import { BrandMark } from "@/components/brand-mark";
import { APP_CONFIG } from "@/config/app-config";
import { resolveDashboardLocale } from "@/lib/i18n/dashboard-locale";
import { landingCopy } from "@/lib/i18n/landing-copy";

import styles from "./landing.module.css";
import loader from "./loading.module.css";

/*
 * A small dotted building, drawn in isometric view: each floor rises in turn while the five
 * stages tick along underneath. Plain SVG and CSS, so it shows at once with no script.
 */
const FLOORS = 6;
const FLOOR = 15;
const HALF_X = 46;
const HALF_Z = 28;
const COS = Math.cos(Math.PI / 6);
const SIN = 0.5;
const CENTRE_X = 130;
const GROUND_Y = 150;

function point(x: number, y: number, z: number) {
  return `${(CENTRE_X + (x - z) * COS).toFixed(1)},${(GROUND_Y + (x + z) * SIN - y).toFixed(1)}`;
}

function outline(y: number) {
  return [
    point(-HALF_X, y, -HALF_Z),
    point(HALF_X, y, -HALF_Z),
    point(HALF_X, y, HALF_Z),
    point(-HALF_X, y, HALF_Z),
  ].join(" ");
}

const CORNERS: ReadonlyArray<readonly [number, number]> = [
  [-HALF_X, -HALF_Z],
  [HALF_X, -HALF_Z],
  [HALF_X, HALF_Z],
  [-HALF_X, HALF_Z],
  [0, -HALF_Z],
  [0, HALF_Z],
];

function Building() {
  return (
    <svg aria-hidden="true" className={loader.building} focusable="false" viewBox="0 0 260 200">
      {/* Ground: survey ring and the plot. */}
      <ellipse className={loader.ring} cx={CENTRE_X} cy={GROUND_Y} rx="118" ry="44" />
      <polygon className={loader.plot} points={outline(0)} />
      {/* Crane mast and jib behind the block. */}
      <g className={loader.crane}>
        <polyline points={`${point(-HALF_X - 14, 0, HALF_Z + 12)} ${point(-HALF_X - 14, 132, HALF_Z + 12)}`} />
        <polyline points={`${point(-HALF_X - 44, 132, HALF_Z + 12)} ${point(-HALF_X + 30, 132, HALF_Z + 12)}`} />
      </g>
      {Array.from({ length: FLOORS }, (_, index) => {
        const base = index * FLOOR;
        const top = base + FLOOR;
        return (
          <g className={loader.floor} key={top}>
            {CORNERS.map(([x, z]) => (
              <polyline key={`${x}:${z}`} points={`${point(x, base, z)} ${point(x, top, z)}`} />
            ))}
            <polygon className={loader.slab} points={outline(top)} />
          </g>
        );
      })}
    </svg>
  );
}

export default async function Loading() {
  const locale = resolveDashboardLocale((await cookies()).get("ba_locale")?.value);
  const copy = landingCopy[locale];
  return (
    <div className={`${styles.landing} ${loader.page}`} data-landing-page>
      <div className={loader.brand} lang="en">
        <BrandMark className="size-[22px] shrink-0" />
        {APP_CONFIG.name}
      </div>
      <div className={loader.stage}>
        <span className={`${styles.label} ${loader.figure}`}>{copy.loading.figure}</span>
        <Building />
        <ol className={loader.stages}>
          {copy.model.stages.map((stage, index) => (
            <li className={styles.label} key={stage} style={{ "--step": index } as CSSProperties}>
              {stage}
            </li>
          ))}
        </ol>
        <div aria-hidden="true" className={loader.track}>
          <span className={loader.bar} />
        </div>
        <p className={`${styles.label} ${loader.status}`} role="status">
          {copy.loading.status}
        </p>
      </div>
    </div>
  );
}
