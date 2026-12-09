/**
 * Canvas drawing for the homepage's project model: a point-cloud building that moves through
 * Design, Tender, Contract, Site and Payment. Everything shown is sample data.
 * Plain TypeScript (no React) so the animation loop never re-renders the page.
 */

export type ModelFlagLabels = {
  approved: string;
  inReview: string;
  signed: string;
  handedOver: string;
  closed: string;
  requested: string;
  paid: string;
  waiting: string;
  sealed: string;
  opened: string;
  awarded: string;
  /** Bid names in order A, B, C. */
  bids: string[];
  site: string;
};

export type ProjectModelState = {
  scene: number;
  paused: boolean;
  /** Show one representative frame and never move (reduced motion, until the visitor presses play). */
  still: boolean;
};

export type ProjectModelOptions = {
  hero: boolean;
  rtl: boolean;
  labels: ModelFlagLabels;
  /** Read on every frame, so the page can change stage or pause without restarting the model. */
  read: () => ProjectModelState;
  /** Called when the hero's current stage has played through. */
  onStageEnd?: () => void;
  /** Receives 0..1 for the hero's stage timer. */
  onProgress?: (value: number) => void;
  /** The label strip above and the caption and stage bar below; on a small screen the model fits between them. */
  overlays?: { top: HTMLElement | null; bottom: HTMLElement | null };
};

export type ProjectModel = {
  destroy: () => void;
};

/** How long the hero stays on one stage, in milliseconds. */
export const STAGE_DURATION = 8000;
const FIGURE_LOOP = 10000;

const FLOORS = 6;
const FLOOR_HEIGHT = 0.74;
const HALF_X = 3.0;
const HALF_Z = 1.7;
const TOP = FLOORS * FLOOR_HEIGHT;
const CRANE_X = -0.6;
const CRANE_Z = 2.9;
const CRANE_HEIGHT = 4.95;
const CAMERA_DISTANCE = 26;
const PITCH_COS = Math.cos(0.5);
const PITCH_SIN = Math.sin(0.5);
const TAU = Math.PI * 2;
const FOOTPRINT: ReadonlyArray<readonly [number, number]> = [
  [-HALF_X, -HALF_Z],
  [HALF_X, -HALF_Z],
  [HALF_X, HALF_Z],
  [-HALF_X, HALF_Z],
];
const BID_POSITIONS: ReadonlyArray<readonly [number, number]> = [
  [-2.2, 1.4],
  [0, 2.7],
  [2.2, 1.4],
];
/*
 * The rest of the site around the main block (hero only), in left-to-right coordinates;
 * x is mirrored for Arabic. A finished neighbour tower behind, a second block still at frame
 * stage, site cabins by the gate, the hoarding, and a road with trees along the back.
 */
const TOWER = { x: 1.8, z: 5.3, halfX: 1.1, halfZ: 0.9, floors: 7 } as const;
const FRAME = { x: -5.0, z: 3.4, halfX: 1.5, halfZ: 1.1, floors: 2 } as const;
const CABINS: ReadonlyArray<readonly [number, number, number]> = [
  // x, z, level (0 on the ground, 1 stacked)
  [-5.2, 0.9, 0],
  [-5.2, 0.9, 1],
  [-5.2, -0.1, 0],
];
const CABIN_HALF = [0.38, 0.26, 0.42] as const;
/** The site hoarding; the gate is in its left side (minX), facing the cabins. */
const HOARDING = { minX: -4.0, maxX: 3.9, minZ: -2.7, maxZ: 3.7, gateFrom: -0.2, gateTo: 1.3 } as const;
const ROAD = { z: 7.4, half: 0.6, fromX: -9.4, toX: 9.4 } as const;
const TRUCK_LOOP = 26000;
const CUBE_EDGES: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 3],
  [3, 2],
  [2, 0],
  [4, 5],
  [5, 7],
  [7, 6],
  [6, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

type Palette = {
  background: string;
  ink: string;
  muted: string;
  lineStrong: string;
  info: string;
  success: string;
  warning: string;
};

type Flag = {
  x: number;
  y: number;
  z: number;
  id: string;
  text: string;
  tone: string;
  dx: number;
  dy: number;
  /** The id is a word in the page language, not a record code. */
  idIsWord?: boolean;
};

type Bucket = { alpha: number; color: string; size: number; buffer: Float32Array; count: number };

function seededRandom(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function ease(t: number) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

/**
 * Points are stored as x, y, z, key, class. "key" is how early the point gets built (0..1);
 * class is 0 ground scatter, 1 site grid, 3 structure, 4 facade, 5 slab fill,
 * 6 the rest of the site (neighbour buildings, cabins), 7 trees.
 */
function buildPoints(quality: number, site: boolean, mirror: number) {
  const random = seededRandom(11);
  const points: number[] = [];
  const add = (x: number, y: number, z: number, key: number, cls: number) => {
    points.push(x, y, z, key, cls);
  };

  for (let i = 0; i < 9000 * quality; i++) {
    const angle = random() * TAU;
    const radius = random() ** 1.35 * 9;
    add(Math.cos(angle) * radius * 1.15, 0, Math.sin(angle) * radius * 0.95, 0, 0);
  }
  for (let i = 0; i < 2200 * quality; i++) {
    const side = random();
    const spill = (random() - 0.5) * 1.1;
    if (side < 0.64) add(-HALF_X + random() * 2 * HALF_X, 0, (random() < 0.5 ? -HALF_Z : HALF_Z) + spill, 0, 0);
    else add((random() < 0.5 ? -HALF_X : HALF_X) + spill, 0, -HALF_Z + random() * 2 * HALF_Z, 0, 0);
  }
  for (let x = -6; x <= 6.01; x += 1.5) for (let z = -4.5; z <= 4.51; z += 0.24) add(x, 0, z, 0, 1);
  for (let z = -4.5; z <= 4.51; z += 1.5) for (let x = -6; x <= 6.01; x += 0.24) add(x, 0, z, 0, 1);

  const columnStep = 0.034 / quality;
  for (let x = -HALF_X; x <= HALF_X + 0.01; x += 1.2) {
    for (let z = -HALF_Z; z <= HALF_Z + 0.01; z += HALF_Z) {
      for (let y = 0; y <= TOP; y += columnStep) add(x, y, z, (y / TOP) * 0.8, 3);
    }
  }
  for (let floor = 1; floor <= FLOORS; floor++) {
    const y = floor * FLOOR_HEIGHT;
    const key = (y / TOP) * 0.8;
    for (let x = -HALF_X; x <= HALF_X + 0.01; x += 0.04 / quality) {
      add(x, y, -HALF_Z, key, 3);
      add(x, y, HALF_Z, key, 3);
      add(x, y, 0, key, 3);
    }
    for (let z = -HALF_Z; z <= HALF_Z + 0.01; z += 0.04 / quality) {
      add(-HALF_X, y, z, key, 3);
      add(HALF_X, y, z, key, 3);
    }
    for (let x = -HALF_X + 1.2; x < HALF_X - 0.01; x += 1.2) {
      for (let z = -HALF_Z; z <= HALF_Z + 0.01; z += 0.09 / quality) add(x, y, z, key, 3);
    }
    for (let i = 0; i < 520 * quality; i++) {
      add(-HALF_X + random() * 2 * HALF_X, y, -HALF_Z + random() * 2 * HALF_Z, key, 5);
    }
  }
  // Facade, with openings left empty so the floors read as windows.
  for (let i = 0; i < 21000 * quality; i++) {
    const y = random() * TOP;
    const inFloor = (y - Math.floor(y / FLOOR_HEIGHT) * FLOOR_HEIGHT) / FLOOR_HEIGHT;
    const windowBand = inFloor > 0.28 && inFloor < 0.84;
    if (random() < 0.64) {
      const x = -HALF_X + random() * 2 * HALF_X;
      const bay = ((x + HALF_X) % 1.2) / 1.2;
      if (bay > 0.2 && bay < 0.8 && windowBand && random() < 0.93) continue;
      add(x, y, random() < 0.5 ? -HALF_Z : HALF_Z, 0.2 + (y / TOP) * 0.8, 4);
    } else {
      const z = -HALF_Z + random() * 2 * HALF_Z;
      const bay = ((z + HALF_Z) % HALF_Z) / HALF_Z;
      if (bay > 0.22 && bay < 0.78 && windowBand && random() < 0.93) continue;
      add(random() < 0.5 ? -HALF_X : HALF_X, y, z, 0.2 + (y / TOP) * 0.8, 4);
    }
  }
  // Lift core.
  for (let i = 0; i < 1500 * quality; i++) {
    const y = random() * (TOP + 0.3);
    const side = Math.floor(random() * 4);
    const along = random();
    let x = 0.6;
    if (side < 2) x = -0.6 + along * 1.2;
    else if (side === 2) x = -0.6;
    let z = -0.5 + along;
    if (side === 0) z = -0.5;
    else if (side === 1) z = 0.5;
    add(-1.2 + x, y, z, Math.min(0.8, (y / TOP) * 0.8), 3);
  }
  if (site) addSite(add, random, quality, mirror);
  return new Float32Array(points);
}

type AddPoint = (x: number, y: number, z: number, key: number, cls: number) => void;

/** Dots along the twelve edges of a box. */
function addBoxEdges(add: AddPoint, x: number, y: number, z: number, hx: number, hy: number, hz: number, step: number) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let v = -hy; v <= hy + 0.001; v += step) add(x + sx * hx, y + v, z + sz * hz, 0, 6);
    }
  }
  for (const sy of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let u = -hx; u <= hx + 0.001; u += step) add(x + u, y + sy * hy, z + sz * hz, 0, 6);
    }
    for (const sx of [-1, 1]) {
      for (let w = -hz; w <= hz + 0.001; w += step) add(x + sx * hx, y + sy * hy, z + w, 0, 6);
    }
  }
}

function addSite(add: AddPoint, random: () => number, quality: number, mirror: number) {
  // Finished neighbour tower: facade with window bands, like the main block.
  const towerTop = TOWER.floors * FLOOR_HEIGHT;
  const tx = TOWER.x * mirror;
  for (let i = 0; i < 6500 * quality; i++) {
    const y = random() * towerTop;
    const inFloor = (y % FLOOR_HEIGHT) / FLOOR_HEIGHT;
    const windowBand = inFloor > 0.3 && inFloor < 0.82;
    if (random() < 0.55) {
      const u = (random() * 2 - 1) * TOWER.halfX;
      const bay = ((u + TOWER.halfX) % 0.55) / 0.55;
      if (windowBand && bay > 0.2 && bay < 0.8 && random() < 0.94) continue;
      add(tx + u, y, TOWER.z + (random() < 0.5 ? -TOWER.halfZ : TOWER.halfZ), 0, 6);
    } else {
      const w = (random() * 2 - 1) * TOWER.halfZ;
      const bay = ((w + TOWER.halfZ) % 0.6) / 0.6;
      if (windowBand && bay > 0.2 && bay < 0.8 && random() < 0.94) continue;
      add(tx + (random() < 0.5 ? -TOWER.halfX : TOWER.halfX), y, TOWER.z + w, 0, 6);
    }
  }
  for (let i = 0; i < 700 * quality; i++) {
    add(tx + (random() * 2 - 1) * TOWER.halfX, towerTop, TOWER.z + (random() * 2 - 1) * TOWER.halfZ, 0, 6);
  }

  // Second block at frame stage: columns, two slabs, starter bars above.
  const fx = FRAME.x * mirror;
  const frameTop = FRAME.floors * FLOOR_HEIGHT;
  const step = 0.045 / quality;
  for (let cx = -FRAME.halfX; cx <= FRAME.halfX + 0.01; cx += FRAME.halfX) {
    for (let cz = -FRAME.halfZ; cz <= FRAME.halfZ + 0.01; cz += FRAME.halfZ) {
      for (let y = 0; y <= frameTop + 0.35; y += step) add(fx + cx, y, FRAME.z + cz, 0, 6);
    }
  }
  for (let floor = 1; floor <= FRAME.floors; floor++) {
    const y = floor * FLOOR_HEIGHT;
    for (let u = -FRAME.halfX; u <= FRAME.halfX + 0.01; u += step) {
      add(fx + u, y, FRAME.z - FRAME.halfZ, 0, 6);
      add(fx + u, y, FRAME.z + FRAME.halfZ, 0, 6);
    }
    for (let w = -FRAME.halfZ; w <= FRAME.halfZ + 0.01; w += step) {
      add(fx - FRAME.halfX, y, FRAME.z + w, 0, 6);
      add(fx + FRAME.halfX, y, FRAME.z + w, 0, 6);
    }
    for (let i = 0; i < 260 * quality; i++) {
      add(fx + (random() * 2 - 1) * FRAME.halfX, y, FRAME.z + (random() * 2 - 1) * FRAME.halfZ, 0, 6);
    }
  }

  // Site cabins by the gate.
  for (const [x, z, level] of CABINS) {
    const [hx, hy, hz] = CABIN_HALF;
    addBoxEdges(add, x * mirror, hy + level * hy * 2, z, hx, hy, hz, 0.05);
  }

  // Trees along the road at the back (the road itself is drawn as lines).
  for (let x = ROAD.fromX + 0.8; x <= ROAD.toX - 0.8; x += 1.55) {
    if (Math.abs(x - TOWER.x) < TOWER.halfX + 0.7) continue;
    const treeX = x * mirror;
    const treeZ = ROAD.z - ROAD.half - 0.55;
    const crown = 0.42 + random() * 0.18;
    for (let y = 0; y < 0.5; y += 0.06) add(treeX, y, treeZ, 0, 7);
    for (let i = 0; i < 170 * quality; i++) {
      const a = random() * TAU;
      const b = Math.acos(random() * 2 - 1);
      const r = crown * (0.75 + random() * 0.25);
      add(
        treeX + r * Math.sin(b) * Math.cos(a),
        0.5 + crown + r * Math.cos(b),
        treeZ + r * Math.sin(b) * Math.sin(a),
        0,
        7,
      );
    }
  }
}

function buildCrane() {
  const mast: number[] = [];
  const jib: number[] = [];
  for (let y = 0; y <= CRANE_HEIGHT + 0.6; y += 0.06) {
    mast.push(-0.12, y, -0.12, 0.12, y, -0.12, 0.12, y, 0.12, -0.12, y, 0.12);
  }
  for (let y = 0; y < CRANE_HEIGHT; y += 0.36) {
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      mast.push(-0.12 + 0.24 * t, y + 0.36 * t, 0.12, 0.12, y + 0.36 * t, 0.12 - 0.24 * t);
    }
  }
  for (let u = -1.7; u <= 5.4; u += 0.05) {
    jib.push(u, CRANE_HEIGHT, -0.1, u, CRANE_HEIGHT, 0.1);
    if (u >= 0) jib.push(u, CRANE_HEIGHT + 0.34 * (1 - u / 5.4), 0);
  }
  for (let u = 0; u < 5.3; u += 0.34) {
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      jib.push(u + 0.34 * t, CRANE_HEIGHT + 0.34 * (1 - (u + 0.34 * t) / 5.4) * (1 - t), 0.1 - 0.1 * (1 - t));
    }
  }
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    jib.push(3.4 * t, CRANE_HEIGHT + 0.6 - (0.6 - 0.34 * (1 - 3.4 / 5.4)) * t, 0);
    jib.push(-1.7 * t, CRANE_HEIGHT + 0.6 - 0.6 * t, 0);
  }
  for (let i = 0; i < 60; i++) {
    jib.push(-1.7 + (i % 6) * 0.07, CRANE_HEIGHT - 0.08 - Math.floor(i / 6) * 0.045, -0.1 + ((i * 7) % 5) * 0.05);
  }
  return { mast: new Float32Array(mast), jib: new Float32Array(jib) };
}

function readPalette(canvas: HTMLCanvasElement): Palette {
  const style = getComputedStyle(canvas);
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    background: token("--background", "#121211"),
    ink: token("--foreground", "#f5f5f2"),
    muted: token("--muted-foreground", "#a8a8a1"),
    lineStrong: token("--landing-line-strong", "#444441"),
    info: token("--info", "#9bb8ff"),
    success: token("--success", "#7fd49b"),
    warning: token("--warning", "#f0b95a"),
  };
}

function readFonts(canvas: HTMLCanvasElement, rtl: boolean) {
  const style = getComputedStyle(canvas);
  const monoFamily = style.getPropertyValue("--font-geist-mono").trim();
  const arabicFamily = style.getPropertyValue("--font-arabic").trim();
  const mono = `500 11px ${monoFamily ? `${monoFamily}, ` : ""}ui-monospace, monospace`;
  const text = rtl ? `500 13px ${arabicFamily ? `${arabicFamily}, ` : ""}Tahoma, sans-serif` : mono;
  return { mono, text };
}

function setLetterSpacing(ctx: CanvasRenderingContext2D, value: string) {
  // Not in every browser yet; labels simply sit a little tighter without it.
  if ("letterSpacing" in ctx) ctx.letterSpacing = value;
}

export function startProjectModel(canvas: HTMLCanvasElement, options: ProjectModelOptions): ProjectModel {
  const { hero, rtl, labels } = options;
  const context = canvas.getContext("2d");
  if (!context) return { destroy: () => undefined };
  const ctx: CanvasRenderingContext2D = context;
  const mirror = rtl ? -1 : 1;
  const palette = readPalette(canvas);
  let fonts = readFonts(canvas, rtl);
  // Phones and small tablets get fewer dots: lighter to draw, and at that size more would blur together.
  const compact = canvas.clientWidth > 0 && canvas.clientWidth < 700;
  const points = buildPoints(hero && !compact ? 1 : 0.6, hero, mirror);
  const crane = buildCrane();
  const pointCount = points.length / 5;

  const bucketStyles: ReadonlyArray<readonly [number, string, number]> = [
    [0.5, palette.muted, 1.15], // 0 ground scatter
    [0.22, palette.muted, 1], // 1 site grid
    [0.1, palette.ink, 1.1], // 2 not built yet (ghost)
    [0.5, palette.ink, 1.2], // 3 built, far side
    [0.8, palette.ink, 1.45], // 4 built, middle
    [1, palette.ink, 1.75], // 5 built, near side
    [1, palette.info, 1.9], // 6 being worked on or reviewed
    [1, palette.warning, 1.75], // 7 claimed, in review
    [1, palette.ink, 1.6], // 8 paid
    [0.5, palette.ink, 1.3], // 9 not yet claimed
    [0.3, palette.ink, 1.05], // 10 rest of the site, far
    [0.48, palette.ink, 1.25], // 11 rest of the site, near
    [0.5, palette.muted, 1.25], // 12 trees
  ];
  const buckets: Bucket[] = bucketStyles.map(([alpha, color, size]) => ({
    alpha,
    color,
    size,
    buffer: new Float32Array(pointCount * 2),
    count: 0,
  }));

  let { scene, paused, still } = options.read();
  let clock = 0;
  let sceneStart = 0;
  let lastFrame = 0;
  let lastDraw = 0;
  let built = 0;
  let ghost = 0.07;
  let craneAlpha = 0;
  let settled = false;
  let dragYaw = 0;
  let dragging = false;
  let lastPointerX = 0;
  let visible = true;
  let dirty = true;
  let raf = 0;
  let destroyed = false;
  let stageEnded = false;

  const onPointerDown = (event: PointerEvent) => {
    dragging = true;
    lastPointerX = event.clientX;
    canvas.setPointerCapture(event.pointerId);
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!dragging) return;
    dragYaw += (event.clientX - lastPointerX) * 0.006;
    lastPointerX = event.clientX;
    dirty = true;
  };
  const onPointerUp = () => {
    dragging = false;
  };
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);

  const observer =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
          visible = entries.some((entry) => entry.isIntersecting);
          dirty = true;
        })
      : null;
  observer?.observe(canvas);

  // How much of the canvas the page's own labels cover, top and bottom.
  let insetTop = 0;
  let insetBottom = 0;
  const overlayTop = options.overlays?.top ?? null;
  const overlayBottom = options.overlays?.bottom ?? null;
  const measureInsets = () => {
    const box = canvas.getBoundingClientRect();
    insetTop = overlayTop ? Math.max(0, overlayTop.getBoundingClientRect().bottom - box.top) : 0;
    insetBottom = overlayBottom ? Math.max(0, box.bottom - overlayBottom.getBoundingClientRect().top) : 0;
    dirty = true;
  };
  const sizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(measureInsets) : null;
  sizeObserver?.observe(canvas);
  if (overlayTop) sizeObserver?.observe(overlayTop);
  if (overlayBottom) sizeObserver?.observe(overlayBottom);
  measureInsets();

  // Canvas text falls back until the web fonts arrive; draw once more when they do.
  void document.fonts.ready.then(() => {
    if (destroyed) return;
    fonts = readFonts(canvas, rtl);
    dirty = true;
  });

  function draw(now: number) {
    if (!visible) return;
    // The motion is slow (the whole model drifts about 14 px a second), so it does not need every
    // frame: 30 a second on a wide hero, 20 on phones and for the small figures. Dragging stays
    // smooth. A time gap, not every Nth frame, so 120 Hz screens save as much as 60 Hz ones.
    const slowGap = hero && !compact ? 30 : 48;
    if (now - lastDraw < (dragging ? 0 : slowGap)) return;
    lastDraw = now;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      dirty = true;
    }
    const wanted = options.read();
    if (wanted.scene !== scene) {
      scene = wanted.scene;
      sceneStart = clock;
      stageEnded = false;
      dirty = true;
      if (hero) options.onProgress?.(0);
    }
    if (wanted.paused !== paused || wanted.still !== still) {
      paused = wanted.paused;
      still = wanted.still;
      lastFrame = 0;
      dirty = true;
    }
    const delta = lastFrame ? Math.min(now - lastFrame, 120) : 16;
    lastFrame = now;
    const moving = !paused && !still;
    if (moving) clock += delta;
    let elapsed = clock - sceneStart;
    if (moving && hero) {
      options.onProgress?.(Math.min(1, elapsed / STAGE_DURATION));
      if (elapsed >= STAGE_DURATION && !stageEnded) {
        // Ask once; the page answers by moving to the next stage, which restarts the timer.
        stageEnded = true;
        options.onStageEnd?.();
      }
    } else if (moving && elapsed >= FIGURE_LOOP) {
      sceneStart = clock;
      elapsed = 0;
    }
    if (!moving && !dirty) return;
    if (still) elapsed = 6000;
    dirty = false;

    let builtTarget = 0.72;
    let ghostTarget = 0.12;
    let craneTarget = 1;
    if (scene === 0) {
      builtTarget = 0;
      ghostTarget = 0.42;
      craneTarget = 0;
    } else if (scene === 1) {
      builtTarget = 0;
      ghostTarget = 0.06;
      craneTarget = 0;
    } else if (scene === 2) {
      builtTarget = 0.02 + 0.115 * ease(elapsed / 3500);
      ghostTarget = 0.13;
    } else if (scene === 3) {
      builtTarget = 0.36 + 0.52 * ease(elapsed / (hero ? 7000 : 8000));
    }
    if (!moving || !settled) {
      built = builtTarget;
      ghost = ghostTarget;
      craneAlpha = craneTarget;
      settled = true;
    } else {
      const blend = Math.min(1, delta * 0.004);
      built += (builtTarget - built) * blend;
      ghost += (ghostTarget - ghost) * blend;
      craneAlpha += (craneTarget - craneAlpha) * blend;
    }

    const wide = width >= 900;
    let scale = Math.min(width * 0.07, height * 0.098);
    let centreX = width * 0.5;
    let centreY = height * 0.76;
    if (hero && wide) {
      // A little further back than the single block, so the whole site fits.
      scale = Math.min(width * 0.05, height * 0.082);
      centreX = width * (rtl ? 0.35 : 0.65);
      centreY = height * 0.68;
    } else if (hero) {
      // Small screen: the model (about 6 units above its centre, 2.2 below) fits between the overlays.
      const free = Math.max(160, height - insetTop - insetBottom);
      scale = Math.min(width * 0.072, 42, free / 8.2);
      centreY = insetTop + (free - scale * 8.2) / 2 + scale * 6;
    }
    // On a wide hero the headline sits beside the model, so flags stay out of that half.
    const flagMin = hero && wide && !rtl ? width * 0.38 : 8;
    const flagMax = hero && wide && rtl ? width * 0.62 : width - 8;
    let flagTop = 70;
    let flagBottom = height - 24;
    if (hero && wide) {
      flagBottom = height - 150;
    } else if (hero) {
      flagTop = insetTop + 16;
      flagBottom = height - insetBottom - 18;
    }
    const sway = still ? 0 : 0.3 * Math.sin(clock * 0.00016);
    const yaw = (rtl ? 0.62 : -0.62) + dragYaw + sway;
    const yawCos = Math.cos(yaw);
    const yawSin = Math.sin(yaw);
    let screenX = 0;
    let screenY = 0;
    const project = (x: number, y: number, z: number) => {
      const turnedX = x * yawCos - z * yawSin;
      const turnedZ = x * yawSin + z * yawCos;
      const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE + turnedZ * PITCH_COS - y * PITCH_SIN);
      screenX = centreX + turnedX * scale * perspective;
      screenY = centreY - (y * PITCH_COS + turnedZ * PITCH_SIN) * scale * perspective;
    };
    const tracePath = (corners: ReadonlyArray<readonly [number, number, number]>) => {
      corners.forEach(([x, y, z], index) => {
        project(x, y, z);
        if (index) ctx.lineTo(screenX, screenY);
        else ctx.moveTo(screenX, screenY);
      });
    };
    const traceFootprint = (y: number) => {
      tracePath(FOOTPRINT.map(([x, z]) => [x, y, z] as const));
      ctx.closePath();
    };

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Survey rings and ticks on the ground.
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.lineStrong;
    [5.3, 7.6].forEach((radius, ring) => {
      ctx.setLineDash(ring ? [2, 6] : [1, 4]);
      ctx.globalAlpha = ring ? 0.9 : 0.7;
      ctx.beginPath();
      project(radius * 1.12, 0, 0);
      ctx.moveTo(screenX, screenY);
      for (let step = 1; step <= 96; step++) {
        const angle = (step / 96) * TAU;
        project(Math.cos(angle) * radius * 1.12, 0, Math.sin(angle) * radius * 0.95);
        ctx.lineTo(screenX, screenY);
      }
      ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    for (let step = 0; step < 36; step++) {
      const angle = (step / 36) * TAU;
      const outer = step % 3 ? 7.78 : 8.05;
      project(Math.cos(angle) * 7.6 * 1.12, 0, Math.sin(angle) * 7.6 * 0.95);
      ctx.moveTo(screenX, screenY);
      project(Math.cos(angle) * outer * 1.12, 0, Math.sin(angle) * outer * 0.95);
      ctx.lineTo(screenX, screenY);
    }
    ctx.stroke();

    // Building footprint.
    ctx.strokeStyle = scene === 1 || scene === 2 ? palette.ink : palette.lineStrong;
    ctx.globalAlpha = 0.9;
    if (scene === 1) ctx.globalAlpha = 0.8;
    else if (scene === 2) ctx.globalAlpha = 0.5;
    ctx.beginPath();
    traceFootprint(0);
    ctx.stroke();

    if (hero) drawSite();

    // Points, sorted into a few styles so each style is one fill.
    for (const bucket of buckets) bucket.count = 0;
    const reviewPlaneX = scene === 0 ? Math.sin(clock * 0.0007) * (HALF_X + 0.7) : 99;
    const ncrX = HALF_X * mirror;
    for (let i = 0; i < points.length; i += 5) {
      const x = points[i];
      const y = points[i + 1];
      const z = points[i + 2];
      const key = points[i + 3];
      const cls = points[i + 4];
      const turnedX = x * yawCos - z * yawSin;
      const turnedZ = x * yawSin + z * yawCos;
      const depth = turnedZ * PITCH_COS - y * PITCH_SIN;
      let index = 4;
      if (depth < -1.2) index = 5;
      else if (depth >= 1.6) index = 3;
      if (cls < 2) index = cls;
      else if (cls === 6) index = depth < 0 ? 11 : 10;
      else if (cls === 7) index = 12;
      else if (key > built) {
        if (scene === 0 && Math.abs(x - reviewPlaneX) < 0.075) index = 6;
        else if (ghost > 0.02) index = 2;
        else continue;
      } else if (scene === 4) {
        const floor = y / FLOOR_HEIGHT;
        index = 9;
        if (floor < 3) index = 8;
        else if (floor < 4) index = 7;
      } else if ((scene === 3 || scene === 2) && key > built - 0.03) index = 6;
      else if (scene === 3 && (x - ncrX) ** 2 + (y - FLOOR_HEIGHT) ** 2 + (z - 0.8) ** 2 < 0.3) index = 6;
      const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE + depth);
      const bucket = buckets[index];
      bucket.buffer[bucket.count++] = centreX + turnedX * scale * perspective;
      bucket.buffer[bucket.count++] = centreY - (y * PITCH_COS + turnedZ * PITCH_SIN) * scale * perspective;
    }
    const sizeFactor = hero ? 1 : 0.86;
    // On a small screen the rest of the site packs into fewer pixels; keep it lighter there.
    const siteFade = Math.min(1, Math.max(0.4, (scale - 20) / 50));
    buckets.forEach((bucket, index) => {
      if (!bucket.count) return;
      const size = bucket.size * sizeFactor;
      const half = size / 2;
      ctx.globalAlpha = index === 2 ? Math.min(0.5, ghost) : bucket.alpha * (index >= 10 ? siteFade : 1);
      ctx.fillStyle = bucket.color;
      ctx.beginPath();
      for (let i = 0; i < bucket.count; i += 2)
        ctx.rect(bucket.buffer[i] - half, bucket.buffer[i + 1] - half, size, size);
      ctx.fill();
    });

    // Crisp outlines for what is built (and the whole drawing at the design stage).
    const builtHeight = Math.min(TOP, (built / 0.8) * TOP);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1;
    const outlineAlpha = (floor: number, y: number) => {
      if (scene === 0) return 0.3;
      if ((y / TOP) * 0.8 > built) return 0;
      return scene === 4 && floor > 4 ? 0.3 : 0.55;
    };
    for (let floor = 1; floor <= FLOORS; floor++) {
      const y = floor * FLOOR_HEIGHT;
      const alpha = outlineAlpha(floor, y);
      if (alpha === 0) continue;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      traceFootprint(y);
      ctx.stroke();
    }
    const cornerHeight = scene === 0 ? TOP : builtHeight;
    if (cornerHeight > 0.05) {
      ctx.globalAlpha = scene === 0 ? 0.3 : 0.55;
      ctx.beginPath();
      for (const [x, z] of FOOTPRINT) {
        project(x, 0, z);
        ctx.moveTo(screenX, screenY);
        project(x, cornerHeight, z);
        ctx.lineTo(screenX, screenY);
      }
      ctx.stroke();
    }

    // Tower crane, standing behind the block.
    if (craneAlpha > 0.03) {
      const craneX = CRANE_X * mirror;
      const swing = (rtl ? -1.25 : -1.9) + (still ? 0 : 0.55 * Math.sin(clock * 0.00033));
      const swingCos = Math.cos(swing);
      const swingSin = Math.sin(swing);
      ctx.globalAlpha = 0.85 * craneAlpha;
      ctx.fillStyle = palette.ink;
      ctx.beginPath();
      for (let i = 0; i < crane.mast.length; i += 3) {
        project(craneX + crane.mast[i], crane.mast[i + 1], CRANE_Z + crane.mast[i + 2]);
        ctx.rect(screenX - 0.65, screenY - 0.65, 1.3, 1.3);
      }
      for (let i = 0; i < crane.jib.length; i += 3) {
        const along = crane.jib[i];
        const across = crane.jib[i + 2];
        project(
          craneX + along * swingCos - across * swingSin,
          crane.jib[i + 1],
          CRANE_Z + along * swingSin + across * swingCos,
        );
        ctx.rect(screenX - 0.65, screenY - 0.65, 1.3, 1.3);
      }
      ctx.fill();
      const reach = 2.9 + (still ? 0 : 0.8 * Math.sin(clock * 0.0005));
      const hookX = craneX + reach * swingCos;
      const hookZ = CRANE_Z + reach * swingSin;
      ctx.strokeStyle = palette.ink;
      ctx.globalAlpha = 0.6 * craneAlpha;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      project(hookX, CRANE_HEIGHT, hookZ);
      ctx.moveTo(screenX, screenY);
      project(hookX, Math.max(1.1, builtHeight + 0.5), hookZ);
      ctx.lineTo(screenX, screenY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.95 * craneAlpha;
      ctx.strokeRect(screenX - 5, screenY, 10, 7);
    }

    // The rest of the site: hoarding, crisp edges on the neighbours, and a truck on the road.
    function drawSite() {
      ctx.lineWidth = 1;
      ctx.strokeStyle = palette.muted;
      ctx.globalAlpha = 0.55;
      ctx.setLineDash([3, 4]);
      const { minX, maxX, minZ, maxZ, gateFrom, gateTo } = HOARDING;
      const m = (x: number) => x * mirror;
      ctx.beginPath();
      tracePath([
        [m(minX), 0, gateTo],
        [m(minX), 0, maxZ],
        [m(maxX), 0, maxZ],
        [m(maxX), 0, minZ],
        [m(minX), 0, minZ],
        [m(minX), 0, gateFrom],
      ]);
      ctx.stroke();
      ctx.setLineDash([]);
      // Gate posts.
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      for (const gz of [gateFrom, gateTo]) {
        project(m(minX), 0, gz);
        ctx.moveTo(screenX, screenY);
        project(m(minX), 0.55, gz);
        ctx.lineTo(screenX, screenY);
      }
      ctx.stroke();

      // The road: two kerbs and a dashed centre line.
      ctx.strokeStyle = palette.lineStrong;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      for (const edge of [-ROAD.half, ROAD.half]) {
        tracePath([
          [m(ROAD.fromX), 0, ROAD.z + edge],
          [m(ROAD.toX), 0, ROAD.z + edge],
        ]);
      }
      ctx.stroke();
      ctx.strokeStyle = palette.muted;
      ctx.globalAlpha = 0.6;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      tracePath([
        [m(ROAD.fromX), 0, ROAD.z],
        [m(ROAD.toX), 0, ROAD.z],
      ]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Floor lines on the finished tower and the frame.
      ctx.strokeStyle = palette.ink;
      const box = (cx: number, cz: number, hx: number, hz: number, y: number) => {
        tracePath([
          [cx - hx, y, cz - hz],
          [cx + hx, y, cz - hz],
          [cx + hx, y, cz + hz],
          [cx - hx, y, cz + hz],
        ]);
        ctx.closePath();
      };
      ctx.globalAlpha = 0.2;
      ctx.beginPath();
      for (let floor = 0; floor <= TOWER.floors; floor++)
        box(m(TOWER.x), TOWER.z, TOWER.halfX, TOWER.halfZ, floor * FLOOR_HEIGHT);
      for (let floor = 0; floor <= FRAME.floors; floor++)
        box(m(FRAME.x), FRAME.z, FRAME.halfX, FRAME.halfZ, floor * FLOOR_HEIGHT);
      ctx.stroke();
      ctx.globalAlpha = 0.32;
      ctx.beginPath();
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          tracePath([
            [m(TOWER.x) + sx * TOWER.halfX, 0, TOWER.z + sz * TOWER.halfZ],
            [m(TOWER.x) + sx * TOWER.halfX, TOWER.floors * FLOOR_HEIGHT, TOWER.z + sz * TOWER.halfZ],
          ]);
        }
      }
      ctx.stroke();

      // Delivery truck driving along the road.
      const run = still ? 0.38 : (clock % TRUCK_LOOP) / TRUCK_LOOP;
      const fade = Math.min(1, run * 10, (1 - run) * 10);
      if (fade <= 0.02) return;
      const truckX = m(ROAD.fromX + (ROAD.toX - ROAD.fromX) * run);
      const lane = ROAD.z - ROAD.half / 2;
      const parts: ReadonlyArray<readonly [number, number, number, number]> = [
        // offset along the road, half length, height, half width
        [-0.25, 0.5, 0.42, 0.24],
        [0.45, 0.18, 0.34, 0.22],
      ];
      ctx.globalAlpha = 0.75 * fade;
      ctx.strokeStyle = palette.ink;
      ctx.beginPath();
      for (const [offset, hx, h, hz] of parts) {
        const corners: Array<[number, number]> = [];
        for (let corner = 0; corner < 8; corner++) {
          project(
            truckX + m(offset + (corner & 1 ? hx : -hx)),
            0.08 + (corner & 2 ? h : 0),
            lane + (corner & 4 ? hz : -hz),
          );
          corners.push([screenX, screenY]);
        }
        for (const [from, to] of CUBE_EDGES) {
          ctx.moveTo(corners[from][0], corners[from][1]);
          ctx.lineTo(corners[to][0], corners[to][1]);
        }
      }
      ctx.stroke();
    }

    // Review plane (design) and work front (site).
    const fillPlane = (corners: ReadonlyArray<readonly [number, number, number]>, fillAlpha: number) => {
      ctx.beginPath();
      tracePath(corners);
      ctx.closePath();
      ctx.globalAlpha = fillAlpha;
      ctx.fillStyle = palette.info;
      ctx.fill();
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = palette.info;
      ctx.stroke();
    };
    if (scene === 0) {
      fillPlane(
        [
          [reviewPlaneX, 0, -HALF_Z - 0.6],
          [reviewPlaneX, 0, HALF_Z + 0.6],
          [reviewPlaneX, TOP + 0.7, HALF_Z + 0.6],
          [reviewPlaneX, TOP + 0.7, -HALF_Z - 0.6],
        ],
        0.08,
      );
    }
    if (scene === 3) {
      fillPlane(
        [
          [-HALF_X - 0.4, builtHeight, -HALF_Z - 0.4],
          [HALF_X + 0.4, builtHeight, -HALF_Z - 0.4],
          [HALF_X + 0.4, builtHeight, HALF_Z + 0.4],
          [-HALF_X - 0.4, builtHeight, HALF_Z + 0.4],
        ],
        0.05,
      );
    }

    const flags: Flag[] = [];
    let tenderPhase = 2;
    if (elapsed < 3000) tenderPhase = 0;
    else if (elapsed < 5200) tenderPhase = 1;

    if (scene === 0) {
      flags.push({
        x: 0.6 * mirror,
        y: 3.2,
        z: -HALF_Z,
        id: "A-201 REV C",
        text: labels.approved,
        tone: palette.success,
        dx: 96,
        dy: -92,
      });
      flags.push({
        x: HALF_X * mirror,
        y: 1.3,
        z: 0.4,
        id: "S-104 REV B",
        text: labels.inReview,
        tone: palette.warning,
        dx: 60,
        dy: 64,
      });
    }
    if (scene === 1) {
      // Three bids: sealed boxes, opened together, then one awarded.
      BID_POSITIONS.forEach(([offsetX, baseY], bidIndex) => {
        const bidX = offsetX * mirror;
        const bidY = baseY + (still ? 0 : 0.07 * Math.sin(clock * 0.002 + bidIndex * 2));
        const half = 0.58;
        const won = tenderPhase === 2 && bidIndex === 1;
        const corners: Array<[number, number]> = [];
        for (let corner = 0; corner < 8; corner++) {
          project(bidX + (corner & 1 ? half : -half), bidY + (corner & 2 ? half : -half), corner & 4 ? half : -half);
          corners.push([screenX, screenY]);
        }
        ctx.setLineDash([1, 4]);
        ctx.strokeStyle = palette.muted;
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        project(bidX, bidY - half, 0);
        ctx.moveTo(screenX, screenY);
        project(bidX, 0, 0);
        ctx.lineTo(screenX, screenY);
        ctx.stroke();
        if (won) {
          ctx.globalAlpha = 0.12;
          ctx.fillStyle = palette.success;
          ctx.beginPath();
          [0, 1, 5, 7, 6, 2].forEach((corner, order) => {
            if (order) ctx.lineTo(corners[corner][0], corners[corner][1]);
            else ctx.moveTo(corners[corner][0], corners[corner][1]);
          });
          ctx.fill();
        }
        let boxColor = palette.ink;
        if (won) boxColor = palette.success;
        else if (tenderPhase === 0) boxColor = palette.muted;
        ctx.setLineDash(tenderPhase === 0 ? [4, 4] : []);
        ctx.lineWidth = won ? 1.5 : 1;
        ctx.strokeStyle = boxColor;
        ctx.globalAlpha = tenderPhase === 2 && !won ? 0.5 : 1;
        ctx.beginPath();
        for (const [from, to] of CUBE_EDGES) {
          ctx.moveTo(corners[from][0], corners[from][1]);
          ctx.lineTo(corners[to][0], corners[to][1]);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.lineWidth = 1;
        if (tenderPhase === 0) {
          // Padlock while the bid is sealed.
          project(bidX, bidY, 0);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = palette.ink;
          ctx.fillStyle = palette.background;
          ctx.fillRect(screenX - 7, screenY - 3, 14, 11);
          ctx.strokeRect(screenX - 7, screenY - 3, 14, 11);
          ctx.beginPath();
          ctx.arc(screenX, screenY - 3, 4.5, Math.PI, 0);
          ctx.stroke();
        }
        let text = labels.opened;
        let tone = palette.info;
        if (tenderPhase === 0) {
          text = labels.sealed;
          tone = palette.muted;
        } else if (won) {
          text = labels.awarded;
          tone = palette.success;
        }
        flags.push({
          x: bidX,
          y: bidY + half,
          z: 0,
          id: labels.bids[bidIndex] ?? "",
          text,
          tone,
          dx: bidIndex === 0 ? -44 : 44,
          dy: bidIndex === 1 ? -64 : -44,
          idIsWord: true,
        });
      });
    }
    if (scene === 2) {
      flags.push({
        x: HALF_X * mirror,
        y: 0,
        z: -HALF_Z,
        id: "CON-007 V3",
        text: labels.signed,
        tone: palette.success,
        dx: 64,
        dy: 48,
      });
      if (elapsed > 2600) {
        flags.push({
          x: 0.6 * mirror,
          y: 0,
          z: HALF_Z,
          id: labels.site,
          text: labels.handedOver,
          tone: palette.success,
          dx: 96,
          dy: -84,
          idIsWord: true,
        });
      }
    }
    if (scene === 3) {
      if (built > 0.33) {
        flags.push({
          x: 1.8 * mirror,
          y: 2 * FLOOR_HEIGHT,
          z: -HALF_Z,
          id: "IR-118",
          text: labels.approved,
          tone: palette.success,
          dx: 110,
          dy: 96,
        });
      }
      if (built > 0.3) {
        flags.push({
          x: HALF_X * mirror,
          y: FLOOR_HEIGHT,
          z: 0.8,
          id: "NCR-031",
          text: labels.closed,
          tone: palette.success,
          dx: 84,
          dy: 40,
        });
      }
      flags.push({
        x: 0.6 * mirror,
        y: builtHeight,
        z: HALF_Z,
        id: "IR-119",
        text: labels.requested,
        tone: palette.warning,
        dx: 70,
        dy: -70,
      });
    }
    if (scene === 4) {
      flags.push({
        x: HALF_X * mirror,
        y: 1.5 * FLOOR_HEIGHT,
        z: -0.6,
        id: "IPC-003",
        text: labels.paid,
        tone: palette.success,
        dx: 84,
        dy: 70,
      });
      flags.push({
        x: mirror,
        y: 3.5 * FLOOR_HEIGHT,
        z: -HALF_Z,
        id: "IPC-004",
        text: labels.waiting,
        tone: palette.warning,
        dx: 120,
        dy: -150,
      });
    }

    ctx.textBaseline = "middle";
    for (const flag of flags) {
      project(flag.x, flag.y, flag.z);
      const anchorX = screenX;
      const anchorY = screenY;
      const offsetX = rtl ? -flag.dx : flag.dx;
      const wordId = Boolean(flag.idIsWord) && rtl;
      const idFont = wordId ? fonts.text : fonts.mono;
      const idSpacing = wordId ? "0px" : "0.9px";
      const idText = wordId ? flag.id : flag.id.toUpperCase();
      const statusText = rtl ? flag.text : flag.text.toUpperCase();
      ctx.font = idFont;
      setLetterSpacing(ctx, idSpacing);
      const idWidth = ctx.measureText(idText).width;
      ctx.font = fonts.text;
      setLetterSpacing(ctx, rtl ? "0px" : "0.9px");
      const statusWidth = ctx.measureText(statusText).width;
      const boxWidth = 10 + 6 + 8 + idWidth + 9 + statusWidth + 10;
      const elbowX = anchorX + (offsetX > 0 ? 1 : -1) * Math.abs(flag.dy);
      const boxY = Math.max(flagTop, Math.min(flagBottom, anchorY + flag.dy));
      const preferredX = offsetX > 0 ? anchorX + offsetX : anchorX + offsetX - boxWidth;
      const boxX = Math.max(flagMin, Math.min(flagMax - boxWidth, preferredX));

      ctx.globalAlpha = 1;
      ctx.strokeStyle = flag.tone;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(anchorX, anchorY);
      ctx.lineTo(elbowX, boxY);
      ctx.lineTo(offsetX > 0 ? boxX : boxX + boxWidth, boxY);
      ctx.stroke();
      ctx.fillStyle = palette.background;
      ctx.fillRect(anchorX - 3.5, anchorY - 3.5, 7, 7);
      ctx.strokeRect(anchorX - 3, anchorY - 3, 6, 6);
      ctx.globalAlpha = 0.92;
      ctx.fillRect(boxX, boxY - 13, boxWidth, 26);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = palette.lineStrong;
      ctx.strokeRect(boxX + 0.5, boxY - 12.5, boxWidth - 1, 25);

      if (rtl) {
        let cursor = boxX + boxWidth - 10;
        ctx.fillStyle = flag.tone;
        ctx.fillRect(cursor - 6, boxY - 3, 6, 6);
        cursor -= 14;
        ctx.textAlign = "right";
        ctx.direction = wordId ? "rtl" : "ltr";
        ctx.font = idFont;
        setLetterSpacing(ctx, idSpacing);
        ctx.fillStyle = palette.info;
        ctx.fillText(idText, cursor, boxY + 0.5);
        cursor -= idWidth + 9;
        ctx.direction = "rtl";
        ctx.font = fonts.text;
        setLetterSpacing(ctx, "0px");
        ctx.fillStyle = palette.ink;
        ctx.fillText(statusText, cursor, boxY + 0.5);
      } else {
        let cursor = boxX + 10;
        ctx.fillStyle = flag.tone;
        ctx.fillRect(cursor, boxY - 3, 6, 6);
        cursor += 14;
        ctx.textAlign = "left";
        ctx.direction = "ltr";
        ctx.font = fonts.mono;
        ctx.fillStyle = palette.info;
        ctx.fillText(idText, cursor, boxY + 0.5);
        cursor += idWidth + 9;
        ctx.fillStyle = palette.ink;
        ctx.fillText(statusText, cursor, boxY + 0.5);
      }
    }
    ctx.globalAlpha = 1;
  }

  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    draw(now);
  };
  raf = requestAnimationFrame(loop);

  return {
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      observer?.disconnect();
      sizeObserver?.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
    },
  };
}
