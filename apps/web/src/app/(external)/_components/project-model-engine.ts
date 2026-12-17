/**
 * Canvas drawing for the homepage's project model: point-cloud sample projects that move through
 * Design, Tender, Contract, Site and Payment. On the hero two sample projects take turns, a
 * residential block and a university campus, and between turns the dots fly from one to the other.
 * Everything shown is sample data.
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
  /** Which sample project is shown, in the hero's order: 0 AOU Egypt, 1 the E-JUST campus, 2 the residential block (hero only). */
  project: number;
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
/** How long the dots take to fly from one sample project to the next. */
const MORPH_DURATION = 3200;
/** Each dot flies for this share of the morph; the rest is its start delay, so they leave in a wave. */
const MORPH_TRAVEL = 0.55;

const FLOORS = 6;
const FLOOR_HEIGHT = 0.74;
const HALF_X = 3.0;
const HALF_Z = 1.7;
const TOP = FLOORS * FLOOR_HEIGHT;
const CRANE_HEIGHT = 4.95;
const CAMERA_DISTANCE = 26;
const PITCH_COS = Math.cos(0.5);
const PITCH_SIN = Math.sin(0.5);
const TAU = Math.PI * 2;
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
/** The road behind every sample project; the delivery truck keeps driving while they change. */
const ROAD = { z: 7.4, half: 0.6, fromX: -9.4, toX: 9.4 } as const;
const TRUCK_LOOP = 26000;

/*
 * The second sample project: a university campus in the spirit of a new campus near Alexandria.
 * Front (towards the viewer) is -z. Two gate pylons open onto a paved axis lined with palms that
 * leads to a central hall with a glass front; a wing with two tall glass panels stands on one
 * side, a tower and a low wing on the other, and courtyard buildings with solar chimneys behind.
 */
const GATE = { z: -2.3, pylonX: 0.5, pylonHalf: 0.13, height: 2.6, lodgeX: 1.7 } as const;
const AXIS = { half: 0.45, from: -2.1, to: 2.3 } as const;
const CAMPUS_FENCE = { minX: -4.3, maxX: 6.0, maxZ: 6.8 } as const;
const COURTYARDS = {
  xs: [-4.0, -1.4, 1.2],
  z: 5.4,
  halfX: 1.05,
  halfZ: 1.1,
  innerX: 0.45,
  innerZ: 0.5,
  floors: 3,
} as const;

/**
 * A curved building's plan: an elliptical band from angle `from` to `to` (0 towards +x, a quarter
 * turn towards the viewer at -z), `depth` thick inwards from its outer face.
 */
type Arc = { rx: number; rz: number; depth: number; from: number; to: number };
/** A building that goes through the stages: crisp floor lines and corners are drawn for it. A curved one has an arc. */
type Box = { x: number; z: number; hx: number; hz: number; floors: number; arc?: Arc };
const BLOCK_BOXES: ReadonlyArray<Box> = [{ x: 0, z: 0, hx: HALF_X, hz: HALF_Z, floors: FLOORS }];
const CAMPUS_HALL: Box = { x: 0, z: 3.0, hx: 1.6, hz: 0.7, floors: 2 };
const CAMPUS_WEST: Box = { x: -3.6, z: 1.1, hx: 1.5, hz: 1.1, floors: 3 };
const CAMPUS_TOWER: Box = { x: 2.8, z: 1.1, hx: 0.6, hz: 0.6, floors: 6 };
const CAMPUS_EAST: Box = { x: 4.45, z: 1.3, hx: 1.05, hz: 1.1, floors: 2 };
const CAMPUS_BOXES: ReadonlyArray<Box> = [CAMPUS_HALL, CAMPUS_WEST, CAMPUS_TOWER, CAMPUS_EAST];

/*
 * The first sample project: a university branch in the spirit of a campus in El Shorouk City, east
 * of Cairo. Its main building is a curved three-storey drum facing the viewer: the ground floor sits
 * back behind a ring of columns, the floors above have long strip windows under a deep top band,
 * and a tall entrance with four columns carries the university's initials. A newer faculty wing
 * stands behind it, an older building beside that, and a paved forecourt with steps, palms and
 * street lamps lies in front.
 */
const DRUM_ARC: Arc = { rx: 3.3, rz: 2.3, depth: 1.05, from: -0.35, to: Math.PI + 0.35 };
const AOU_DRUM: Box = { x: 0, z: 1.6, hx: 3.3, hz: 2.3, floors: 3, arc: DRUM_ARC };
const AOU_WING: Box = { x: 3.7, z: 4.6, hx: 1.05, hz: 0.85, floors: 3 };
const AOU_BOXES: ReadonlyArray<Box> = [AOU_DRUM, AOU_WING];
/** The entrance in the middle of the drum's front: half its width, its front and back, and its height. */
const AOU_PORTAL = { half: 0.85, front: -1.15, back: -0.55, top: 3 * FLOOR_HEIGHT + 0.92 } as const;
const AOU_OLD = { x: -3.7, z: 4.6, halfX: 1.25, halfZ: 0.9, floors: 4 } as const;
const AOU_FENCE = { minX: -5.4, maxX: 5.4, minZ: -2.9, maxZ: 5.9, gate: 1.0 } as const;
const AOU_PALMS: ReadonlyArray<readonly [number, number]> = [
  [-2.2, -2.3],
  [2.2, -2.3],
  [3.9, -1.6],
  [4.6, -0.2],
  [-4.5, 0.9],
];
const AOU_LAMPS: ReadonlyArray<readonly [number, number]> = [
  [-1.35, -2.1],
  [1.35, -2.1],
  [-3.1, -1.2],
  [3.1, -1.2],
];
/** Steps a curved outline is drawn with. */
const ARC_STEPS = 32;

/** A point on the drum's outer face, at an angle as in Arc. */
function drumFace(angle: number) {
  return [AOU_DRUM.x + DRUM_ARC.rx * Math.cos(angle), AOU_DRUM.z - DRUM_ARC.rz * Math.sin(angle)] as const;
}

type ProjectKind = "campus" | "block" | "aou";
/** The hero's sample projects in the order they take turns; the figures show the block only. */
const HERO_PROJECTS: ReadonlyArray<ProjectKind> = ["aou", "campus", "block"];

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

/** Everything the drawing needs to know about one sample project, in page coordinates (x already mirrored). */
type Shape = {
  boxes: ReadonlyArray<Box>;
  /** The design-stage review plane sweeps x across ±reviewHalf, spanning z from reviewFrom to reviewTo. */
  reviewHalf: number;
  reviewFrom: number;
  reviewTo: number;
  /** Tower crane position and the jib's resting angle (left-to-right). */
  crane: { x: number; z: number; swing: number };
  /** The spot that lights up as a closed non-conformance at the site stage. */
  ncr: readonly [number, number, number];
  /** Payment stage: 0 paid, 1 claimed and in review, 2 not yet claimed. */
  pay: (x: number, y: number, z: number) => number;
  /** How far the camera turns from its usual angle towards this project's front (radians). */
  turn: number;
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

const structureKey = (y: number) => Math.min(0.8, (y / TOP) * 0.8);
const facadeKey = (y: number) => 0.2 + (y / TOP) * 0.8;

/** Ground dots shared by every sample project, which stay put: a wide scatter and the site grid. Stored as x, z, class. */
function buildGround(quality: number) {
  const random = seededRandom(11);
  const ground: number[] = [];
  for (let i = 0; i < 9000 * quality; i++) {
    const angle = random() * TAU;
    const radius = random() ** 1.35 * 9;
    ground.push(Math.cos(angle) * radius * 1.15, Math.sin(angle) * radius * 0.95, 0);
  }
  for (let x = -6; x <= 6.01; x += 1.5) for (let z = -4.5; z <= 4.51; z += 0.24) ground.push(x, z, 1);
  for (let z = -4.5; z <= 4.51; z += 1.5) for (let x = -6; x <= 6.01; x += 0.24) ground.push(x, z, 1);
  return new Float32Array(ground);
}

/**
 * Points are stored as x, y, z, key, class. "key" is how early the point gets built (0..1);
 * class is 0 ground scatter, 3 structure, 4 facade, 5 slab fill,
 * 6 the rest of the site (neighbour buildings, cabins), 7 trees, 8 sign lettering.
 */
function buildBlock(quality: number, site: boolean, mirror: number) {
  const random = seededRandom(13);
  const points: number[] = [];
  const add = (x: number, y: number, z: number, key: number, cls: number) => {
    points.push(x, y, z, key, cls);
  };

  for (let i = 0; i < 2200 * quality; i++) {
    const side = random();
    const spill = (random() - 0.5) * 1.1;
    if (side < 0.64) add(-HALF_X + random() * 2 * HALF_X, 0, (random() < 0.5 ? -HALF_Z : HALF_Z) + spill, 0, 0);
    else add((random() < 0.5 ? -HALF_X : HALF_X) + spill, 0, -HALF_Z + random() * 2 * HALF_Z, 0, 0);
  }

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

type Wall = { x: number; z: number; hx: number; hz: number; top: number };
/** A glass panel on a wall's front (-z) face, across u (from the wall's centre) and up y, with mullion and transom spacing. */
type Glass = { x0: number; x1: number; y0: number; y1: number; mullion: number; transom: number };

/**
 * Dots on the four walls of a box. With a bay width the floors get window openings, as on the
 * block; glass panels on the front wall are left out here and drawn as a mullion grid instead.
 */
function addWalls(
  add: AddPoint,
  random: () => number,
  count: number,
  wall: Wall,
  cls: number,
  key: (y: number) => number,
  bay: number,
  glass: ReadonlyArray<Glass> = [],
) {
  const { x, z, hx, hz, top } = wall;
  const widthShare = hx / (hx + hz);
  for (let i = 0; i < count; i++) {
    const y = random() * top;
    const inFloor = (y % FLOOR_HEIGHT) / FLOOR_HEIGHT;
    const windowBand = bay > 0 && inFloor > 0.28 && inFloor < 0.84;
    if (random() < widthShare) {
      const u = (random() * 2 - 1) * hx;
      const front = random() < 0.5;
      if (front && glass.some((panel) => u >= panel.x0 && u <= panel.x1 && y >= panel.y0 && y <= panel.y1)) continue;
      if (windowBand) {
        const bayAt = ((u + hx) % bay) / bay;
        if (bayAt > 0.2 && bayAt < 0.8 && random() < 0.93) continue;
      }
      add(x + u, y, z + (front ? -hz : hz), key(y), cls);
    } else {
      const w = (random() * 2 - 1) * hz;
      if (windowBand) {
        const bayAt = ((w + hz) % bay) / bay;
        if (bayAt > 0.2 && bayAt < 0.8 && random() < 0.93) continue;
      }
      add(x + (random() < 0.5 ? -hx : hx), y, z + w, key(y), cls);
    }
  }
}

/** Mullions and transoms of a glass panel on a box's front wall. */
function addGlass(add: AddPoint, box: Box, panel: Glass, step: number) {
  const z = box.z - box.hz;
  for (let u = panel.x0; u <= panel.x1 + 0.001; u += panel.mullion) {
    for (let y = panel.y0; y <= panel.y1; y += step) add(box.x + u, y, z, facadeKey(y), 4);
  }
  for (let y = panel.y0; y <= panel.y1 + 0.001; y += panel.transom) {
    for (let u = panel.x0; u <= panel.x1; u += step) add(box.x + u, y, z, facadeKey(y), 4);
  }
}

/** Columns round the edge of a building, slab edges and slab fill on every floor. */
function addFrame(add: AddPoint, random: () => number, quality: number, box: Box, slabDots: number) {
  const top = box.floors * FLOOR_HEIGHT;
  const step = 0.04 / quality;
  const spansX = Math.max(1, Math.round((2 * box.hx) / 1.2));
  const spansZ = Math.max(1, Math.round((2 * box.hz) / 1.2));
  for (let i = 0; i <= spansX; i++) {
    for (let j = 0; j <= spansZ; j++) {
      if (i > 0 && i < spansX && j > 0 && j < spansZ) continue;
      const columnX = box.x - box.hx + (2 * box.hx * i) / spansX;
      const columnZ = box.z - box.hz + (2 * box.hz * j) / spansZ;
      for (let y = 0; y <= top; y += 0.034 / quality) add(columnX, y, columnZ, structureKey(y), 3);
    }
  }
  for (let floor = 1; floor <= box.floors; floor++) {
    const y = floor * FLOOR_HEIGHT;
    const key = structureKey(y);
    for (let u = -box.hx; u <= box.hx + 0.001; u += step) {
      add(box.x + u, y, box.z - box.hz, key, 3);
      add(box.x + u, y, box.z + box.hz, key, 3);
    }
    for (let w = -box.hz; w <= box.hz + 0.001; w += step) {
      add(box.x - box.hx, y, box.z + w, key, 3);
      add(box.x + box.hx, y, box.z + w, key, 3);
    }
    for (let i = 0; i < slabDots * quality; i++) {
      add(box.x + (random() * 2 - 1) * box.hx, y, box.z + (random() * 2 - 1) * box.hz, key, 5);
    }
  }
}

/** The university campus (hero only), in the same x, y, z, key, class layout as the block. */
function buildCampus(quality: number, mirror: number) {
  const random = seededRandom(29);
  const points: number[] = [];
  const add: AddPoint = (x, y, z, key, cls) => {
    points.push(x * mirror, y, z, key, cls);
  };
  const wallOf = (box: Box, parapet: number): Wall => ({
    x: box.x,
    z: box.z,
    hx: box.hx,
    hz: box.hz,
    top: box.floors * FLOOR_HEIGHT + parapet,
  });

  // Lawns either side of the axis and verges round the buildings.
  for (let i = 0; i < 2200 * quality; i++) {
    if (random() < 0.45) {
      const side = random() < 0.5 ? -1 : 1;
      add(side * (AXIS.half + 0.2 + random() ** 1.6 * 1.7), 0, AXIS.from + random() * (AXIS.to - AXIS.from), 0, 0);
      continue;
    }
    const box = CAMPUS_BOXES[Math.floor(random() * CAMPUS_BOXES.length)];
    const spill = (random() - 0.5) * 0.9;
    if (random() < 0.6) {
      add(box.x + (random() * 2 - 1) * box.hx, 0, box.z + (random() < 0.5 ? -box.hz : box.hz) + spill, 0, 0);
    } else {
      add(box.x + (random() < 0.5 ? -box.hx : box.hx) + spill, 0, box.z + (random() * 2 - 1) * box.hz, 0, 0);
    }
  }

  // Central hall: blank stone walls and a glass front facing the axis.
  const hallGlass: Glass[] = [{ x0: -1.3, x1: 1.3, y0: 0.08, y1: 1.4, mullion: 0.26, transom: 0.33 }];
  addFrame(add, random, quality, CAMPUS_HALL, 360);
  addWalls(add, random, 4200 * quality, wallOf(CAMPUS_HALL, 0.12), 4, facadeKey, 0, hallGlass);
  for (const panel of hallGlass) addGlass(add, CAMPUS_HALL, panel, 0.03 / quality);

  // West wing: two tall glass panels on its front, small windows elsewhere.
  const westGlass: Glass[] = [
    { x0: -0.95, x1: -0.35, y0: 0.15, y1: 2.1, mullion: 0.12, transom: 0.18 },
    { x0: 0.25, x1: 0.85, y0: 0.15, y1: 2.1, mullion: 0.12, transom: 0.18 },
  ];
  addFrame(add, random, quality, CAMPUS_WEST, 420);
  addWalls(add, random, 6500 * quality, wallOf(CAMPUS_WEST, 0.12), 4, facadeKey, 0.6, westGlass);
  for (const panel of westGlass) addGlass(add, CAMPUS_WEST, panel, 0.03 / quality);

  // Tower with punched windows on every floor, and the low east wing.
  addFrame(add, random, quality, CAMPUS_TOWER, 130);
  addWalls(add, random, 6200 * quality, wallOf(CAMPUS_TOWER, 0.15), 4, facadeKey, 0.3);
  addFrame(add, random, quality, CAMPUS_EAST, 360);
  addWalls(add, random, 3600 * quality, wallOf(CAMPUS_EAST, 0.1), 4, facadeKey, 0.45);

  // Courtyard buildings behind, already in use: outer and inner walls, roofs and solar chimneys.
  const courtTop = COURTYARDS.floors * FLOOR_HEIGHT;
  const restOfSite = () => 0;
  for (const courtX of COURTYARDS.xs) {
    const outer = { x: courtX, z: COURTYARDS.z, hx: COURTYARDS.halfX, hz: COURTYARDS.halfZ, top: courtTop };
    const inner = { x: courtX, z: COURTYARDS.z, hx: COURTYARDS.innerX, hz: COURTYARDS.innerZ, top: courtTop };
    addWalls(add, random, 2300 * quality, outer, 6, restOfSite, 0.42);
    addWalls(add, random, 700 * quality, inner, 6, restOfSite, 0.42);
    for (let i = 0; i < 520 * quality; i++) {
      const u = (random() * 2 - 1) * COURTYARDS.halfX;
      const w = (random() * 2 - 1) * COURTYARDS.halfZ;
      if (Math.abs(u) < COURTYARDS.innerX && Math.abs(w) < COURTYARDS.innerZ) continue;
      add(courtX + u, courtTop, COURTYARDS.z + w, 0, 6);
    }
    addBoxEdges(add, courtX + 0.72, courtTop + 0.45, COURTYARDS.z - 0.78, 0.12, 0.45, 0.12, 0.05);
  }

  // The gate: two tall pylons, with a lodge on either side.
  for (const side of [-1, 1]) {
    const pylonX = side * GATE.pylonX;
    const half = GATE.height / 2;
    addBoxEdges(add, pylonX, half, GATE.z, GATE.pylonHalf, half, GATE.pylonHalf, 0.03);
    for (let i = 0; i < 380 * quality; i++) {
      const y = random() * GATE.height;
      const u = (random() * 2 - 1) * GATE.pylonHalf;
      const face = random();
      if (face < 0.5) add(pylonX + u, y, GATE.z + (face < 0.25 ? -1 : 1) * GATE.pylonHalf, 0, 6);
      else add(pylonX + (face < 0.75 ? -1 : 1) * GATE.pylonHalf, y, GATE.z + u, 0, 6);
    }
    const lodgeX = side * GATE.lodgeX;
    addBoxEdges(add, lodgeX, 0.32, GATE.z, 0.55, 0.32, 0.3, 0.05);
    for (let i = 0; i < 160 * quality; i++) {
      add(lodgeX + (random() * 2 - 1) * 0.72, 0.7, GATE.z + (random() * 2 - 1) * 0.45, 0, 6);
    }
  }

  // Palms along the axis.
  const frondStep = 0.07 / Math.sqrt(quality);
  for (const side of [-1, 1]) {
    for (let z = AXIS.from + 0.5; z <= AXIS.to - 0.5; z += 0.66) {
      addPalm(add, random, side * (AXIS.half + 0.5), z, frondStep);
    }
  }
  return new Float32Array(points);
}

/** A palm: a slightly leaning trunk and seven drooping fronds. */
function addPalm(add: AddPoint, random: () => number, x: number, z: number, frondStep: number) {
  for (let y = 0; y < 1; y += 0.05) add(x + 0.04 * y * y, y, z, 0, 7);
  for (let frond = 0; frond < 7; frond++) {
    const angle = (frond / 7) * TAU + random() * 0.5;
    for (let t = 0.08; t <= 1; t += frondStep) {
      const reach = 0.42 * t;
      const y = 1 + 0.16 * Math.sin(Math.PI * t * 0.9) - 0.22 * t * t;
      add(x + 0.04 + Math.cos(angle) * reach, y, z + Math.sin(angle) * reach, 0, 7);
    }
  }
}

/** A street lamp: a post with a crossbar and a lantern at each end. */
function addLamp(add: AddPoint, x: number, z: number) {
  for (let y = 0; y < 1.12; y += 0.03) add(x, y, z, 0, 6);
  for (let u = -0.16; u <= 0.161; u += 0.025) add(x + u, 1.12, z, 0, 6);
  for (const side of [-1, 1]) addBoxEdges(add, x + side * 0.16, 1.2, z, 0.035, 0.06, 0.035, 0.02);
}

/** Dot letters, five wide and seven high (top row first), for the sign over the AOU entrance. */
const SIGN_GLYPHS: Readonly<Record<string, ReadonlyArray<string>>> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
};

/**
 * A word in dot letters on a front (-z) face, centred on x, bottom at y. The letters read left to
 * right in both languages: the offsets are multiplied by `mirror`, which undoes the mirroring `add`
 * applies for Arabic.
 */
function addSign(add: AddPoint, word: string, x: number, y: number, z: number, pitch: number, mirror: number) {
  const width = (word.length * 6 - 1) * pitch;
  const nudge = pitch * 0.35;
  const cluster: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [nudge, 0],
    [0, nudge],
    [nudge, nudge],
  ];
  [...word].forEach((letter, index) => {
    (SIGN_GLYPHS[letter] ?? []).forEach((row, rowIndex) => {
      for (let column = 0; column < row.length; column++) {
        if (row[column] !== "#") continue;
        const u = -width / 2 + (index * 6 + column) * pitch;
        const v = y + (6 - rowIndex) * pitch;
        // Four dots per letter dot, so the letters stand out from the wall.
        for (const [du, dv] of cluster) add(x + (u + du) * mirror, v + dv, z, facadeKey(v + dv), 8);
      }
    });
  });
}

/** The university branch (hero only), in the same x, y, z, key, class layout as the block. */
function buildAou(quality: number, mirror: number) {
  const random = seededRandom(37);
  const points: number[] = [];
  const add: AddPoint = (x, y, z, key, cls) => {
    points.push(x * mirror, y, z, key, cls);
  };
  const { rx, rz, depth, from, to } = DRUM_ARC;
  const span = to - from;
  const top = AOU_DRUM.floors * FLOOR_HEIGHT;
  const bandTop = top + 0.38;
  // A point on the drum's plan at an angle, `inset` in from its outer face.
  const plan = (angle: number, inset: number) =>
    [AOU_DRUM.x + (rx - inset) * Math.cos(angle), AOU_DRUM.z - (rz - inset) * Math.sin(angle)] as const;
  // Roughly the distance round the outer face, and the radius round the middle of the band.
  const outerLength = (span * (rx + rz)) / 2;
  const middleRadius = (rx + rz - depth) / 2;
  const step = 0.04 / quality;

  // Forecourt paving in front, and verges round the drum and the new wing.
  for (let i = 0; i < 3400 * quality; i++) {
    const pick = random();
    if (pick < 0.38) {
      add((random() * 2 - 1) * 2.9, 0, -2.75 + random() * 1.75, 0, 0);
    } else if (pick < 0.85) {
      const [x, z] = plan(from + random() * span, -0.15 - random() ** 1.6 * 0.8);
      add(x, 0, z, 0, 0);
    } else {
      const spill = (random() - 0.5) * 0.9;
      const { x, z, hx, hz } = AOU_WING;
      if (random() < 0.6) add(x + (random() * 2 - 1) * hx, 0, z + (random() < 0.5 ? -hz : hz) + spill, 0, 0);
      else add(x + (random() < 0.5 ? -hx : hx) + spill, 0, z + (random() * 2 - 1) * hz, 0, 0);
    }
  }

  // The drum's frame: columns round the outer face (and every other one round the inner face),
  // slab edges on both faces and across both ends, and slab fill on every floor.
  const columns = Math.round(outerLength / 0.75);
  for (let i = 0; i <= columns; i++) {
    const angle = from + (span * i) / columns;
    for (const inset of i % 2 ? [0] : [0, depth]) {
      const [x, z] = plan(angle, inset);
      for (let y = 0; y <= top; y += 0.034 / quality) add(x, y, z, structureKey(y), 3);
    }
  }
  const arcSteps = Math.round(outerLength / step);
  for (let floor = 1; floor <= AOU_DRUM.floors; floor++) {
    const y = floor * FLOOR_HEIGHT;
    const key = structureKey(y);
    for (let i = 0; i <= arcSteps; i++) {
      const angle = from + (span * i) / arcSteps;
      for (const inset of [0, depth]) {
        const [x, z] = plan(angle, inset);
        add(x, y, z, key, 3);
      }
    }
    for (const angle of [from, to]) {
      for (let inset = 0; inset <= depth + 0.001; inset += step) {
        const [x, z] = plan(angle, inset);
        add(x, y, z, key, 3);
      }
    }
    for (let i = 0; i < 560 * quality; i++) {
      const [x, z] = plan(from + random() * span, random() * depth);
      add(x, y, z, key, 5);
    }
  }

  // Outer face. The ground floor sits back behind the columns and is mostly glass; above it, strip
  // windows run in long stretches between short solid piers, under a deep top band.
  for (let i = 0; i < 14000 * quality; i++) {
    const angle = from + random() * span;
    const y = random() * bandTop;
    if (y < FLOOR_HEIGHT) {
      if (random() < 0.55) continue;
      const [x, z] = plan(angle, 0.35);
      add(x, y, z, facadeKey(y), 4);
      continue;
    }
    const inFloor = (y % FLOOR_HEIGHT) / FLOOR_HEIGHT;
    const along = (angle - from) * middleRadius;
    if (y < top && inFloor > 0.3 && inFloor < 0.8 && along % 1.95 < 1.6) {
      const mullion = along % 0.32 < 0.035;
      if (!mullion && random() < 0.96) continue;
    }
    const [x, z] = plan(angle, 0);
    add(x, y, z, facadeKey(y), 4);
  }
  // Inner face onto the courtyard, with punched windows, and the two solid ends.
  for (let i = 0; i < 4600 * quality; i++) {
    const angle = from + random() * span;
    const y = random() * (top + 0.2);
    const inFloor = (y % FLOOR_HEIGHT) / FLOOR_HEIGHT;
    const bayAt = (((angle - from) * (middleRadius - depth / 2)) % 0.6) / 0.6;
    if (inFloor > 0.28 && inFloor < 0.84 && bayAt > 0.2 && bayAt < 0.8 && random() < 0.93) continue;
    const [x, z] = plan(angle, depth);
    add(x, y, z, facadeKey(y), 4);
  }
  for (let i = 0; i < 1000 * quality; i++) {
    const [x, z] = plan(random() < 0.5 ? from : to, random() * depth);
    const y = random() * bandTop;
    add(x, y, z, facadeKey(y), 4);
  }

  // The entrance: two piers, four tall columns in front of a glass wall, and the sign on top.
  const { half, front, back } = AOU_PORTAL;
  const portalTop = AOU_PORTAL.top;
  // The sign sits above the drum's top band, so its letters read against open sky.
  const signBottom = bandTop;
  for (const side of [-1, 1]) {
    const pier = { x: side * half, z: (front + back) / 2, hx: 0.09, hz: (back - front) / 2, top: portalTop };
    addWalls(add, random, 900 * quality, pier, 4, facadeKey, 0);
  }
  for (const u of [-0.57, -0.19, 0.19, 0.57]) {
    for (let y = 0; y <= signBottom; y += 0.03 / quality) {
      for (let k = 0; k < 5; k++) {
        const around = (k / 5) * TAU + y * 3;
        add(u + Math.cos(around) * 0.06, y, front + 0.1 + Math.sin(around) * 0.06, structureKey(y), 3);
      }
    }
  }
  const glassWall: Box = { x: 0, z: front + 0.3, hx: half, hz: 0, floors: AOU_DRUM.floors };
  const glass: Glass = { x0: -0.76, x1: 0.76, y0: 0.08, y1: signBottom - 0.06, mullion: 0.25, transom: 0.36 };
  addGlass(add, glassWall, glass, 0.03 / quality);
  for (let u = -half; u <= half + 0.001; u += step) {
    for (const y of [signBottom, portalTop]) add(u, y, front, facadeKey(y), 4);
  }
  for (let i = 0; i < 70 * quality; i++) {
    add((random() * 2 - 1) * half, portalTop, front + random() * (back - front), facadeKey(portalTop), 4);
  }
  addSign(add, "AOU", 0, signBottom + 0.07, front - 0.02, 0.06, mirror);

  // The new faculty wing behind, which goes up with the drum.
  addFrame(add, random, quality, AOU_WING, 360);
  const wingWall = { x: AOU_WING.x, z: AOU_WING.z, hx: AOU_WING.hx, hz: AOU_WING.hz, top: top + 0.12 };
  addWalls(add, random, 5800 * quality, wingWall, 4, facadeKey, 0.5);

  // The older building beside it, already in use.
  const oldTop = AOU_OLD.floors * FLOOR_HEIGHT;
  const oldWall = { x: AOU_OLD.x, z: AOU_OLD.z, hx: AOU_OLD.halfX, hz: AOU_OLD.halfZ, top: oldTop };
  addWalls(add, random, 3800 * quality, oldWall, 6, () => 0, 0.42);
  for (let i = 0; i < 460 * quality; i++) {
    add(AOU_OLD.x + (random() * 2 - 1) * AOU_OLD.halfX, oldTop, AOU_OLD.z + (random() * 2 - 1) * AOU_OLD.halfZ, 0, 6);
  }

  // Palms and street lamps round the forecourt.
  const frondStep = 0.07 / Math.sqrt(quality);
  for (const [x, z] of AOU_PALMS) addPalm(add, random, x, z, frondStep);
  for (const [x, z] of AOU_LAMPS) addLamp(add, x, z);
  return new Float32Array(points);
}

/** Room for this many dots per project in orderAcross. */
const DOT_SLOTS = 1 << 20;

/**
 * The given dots in order across the page (by x, from the reading-start side). Each entry packs
 * the position and the dot's index into one number, so a plain numeric sort does the work.
 */
function orderAcross(points: Float32Array, count: number, dotAt: (i: number) => number, mirror: number) {
  const packed = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const dot = dotAt(i);
    packed[i] = Math.round((points[dot * 5] * mirror + 50) * 1000) * DOT_SLOTS + dot;
  }
  packed.sort();
  const order = new Uint32Array(count);
  for (let i = 0; i < count; i++) order[i] = packed[i] % DOT_SLOTS;
  return order;
}

/**
 * One project's dots laid out in the order every project shares: across the page, from the
 * reading-start side. Dot i of each project then sits at about the same place along the page, so
 * the dots flow sideways from one project to the next instead of criss-crossing. A project with
 * more or fewer dots than the shared count is thinned or repeated at random.
 */
function layOut(points: Float32Array, count: number, mirror: number, seed: number) {
  const own = points.length / 5;
  let dotAt = (i: number) => i;
  if (own !== count) {
    const random = seededRandom(seed);
    const pool = new Uint32Array(own);
    for (let i = 0; i < own; i++) pool[i] = i;
    for (let i = own - 1; i > 0; i--) {
      const swap = Math.floor(random() * (i + 1));
      const held = pool[i];
      pool[i] = pool[swap];
      pool[swap] = held;
    }
    dotAt = (i) => pool[i % own];
  }
  const order = orderAcross(points, count, dotAt, mirror);
  const dots = new Float32Array(count * 5);
  for (let i = 0; i < count; i++) dots.set(points.subarray(order[i] * 5, order[i] * 5 + 5), i * 5);
  return dots;
}

/** For each dot in the shared order: when it sets off (a wave from the reading-start side, with some scatter) and how high it arcs. */
function planFlight(count: number) {
  const random = seededRandom(23);
  const delay = new Float32Array(count);
  const lift = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    delay[i] = (i / count) * 0.28 + random() * 0.17;
    lift[i] = 0.3 + random() * 1.5;
  }
  return { delay, lift };
}

export function startProjectModel(canvas: HTMLCanvasElement, options: ProjectModelOptions): ProjectModel {
  const { hero, rtl, labels } = options;
  const context = canvas.getContext("2d");
  if (!context) return { destroy: () => undefined };
  const ctx: CanvasRenderingContext2D = context;
  const mirror = rtl ? -1 : 1;
  const m = (x: number) => x * mirror;
  const palette = readPalette(canvas);
  let fonts = readFonts(canvas, rtl);
  // Phones and small tablets get fewer dots: lighter to draw, and at that size more would blur together.
  const compact = canvas.clientWidth > 0 && canvas.clientWidth < 700;
  const quality = hero && !compact ? 1 : 0.6;
  const ground = buildGround(quality);
  const initial = options.read();
  // The hero's sample projects take turns; the figures show the residential block only.
  const kinds: ReadonlyArray<ProjectKind> = hero ? HERO_PROJECTS : ["block"];
  const buildKind = (kind: ProjectKind) => {
    if (kind === "campus") return buildCampus(quality, mirror);
    if (kind === "aou") return buildAou(quality, mirror);
    return buildBlock(quality, hero, mirror);
  };
  // Only the project on show is built at once; the others follow a few seconds after the page
  // settles, one per idle moment (or at once if a visitor asks for one first), so they add nothing
  // to the page's first load. Every project is laid out with the first one's number of dots.
  let project = Math.min(kinds.length - 1, Math.max(0, hero ? initial.project : 0));
  const firstDots = buildKind(kinds[project]);
  const count = firstDots.length / 5;
  const dots: Array<Float32Array | null> = kinds.map(() => null);
  dots[project] = layOut(firstDots, count, mirror, 23);
  const dotsFor = (which: number) => {
    let laidOut = dots[which];
    if (!laidOut) {
      laidOut = layOut(buildKind(kinds[which]), count, mirror, 23 + which);
      dots[which] = laidOut;
    }
    return laidOut;
  };
  const flight = planFlight(hero ? count : 0);
  const crane = buildCrane();
  const pointCount = ground.length / 3 + count;

  const [eastX, eastZ] = drumFace(0.62);
  const shapeOf: Record<ProjectKind, Shape> = {
    block: {
      boxes: BLOCK_BOXES,
      reviewHalf: HALF_X + 0.7,
      reviewFrom: -HALF_Z - 0.6,
      reviewTo: HALF_Z + 0.6,
      crane: { x: -0.6, z: 2.9, swing: -1.9 },
      ncr: [m(HALF_X), FLOOR_HEIGHT, 0.8],
      turn: 0,
      pay: (_x, y) => {
        const floor = y / FLOOR_HEIGHT;
        if (floor < 3) return 0;
        return floor < 4 ? 1 : 2;
      },
    },
    campus: {
      boxes: CAMPUS_BOXES,
      reviewHalf: 5.6,
      reviewFrom: -0.3,
      reviewTo: 4.2,
      crane: { x: 1.9, z: 2.45, swing: -2.2 },
      ncr: [m(1.6), FLOOR_HEIGHT, CAMPUS_HALL.z - CAMPUS_HALL.hz],
      turn: 0,
      pay: (x, y) => {
        const along = x * mirror;
        const floor = y / FLOOR_HEIGHT;
        // West wing paid; central hall paid downstairs and in review upstairs; the tower in bands; east wing not yet claimed.
        if (along < -2) return 0;
        if (along < 2) return floor < 1 ? 0 : 1;
        if (along >= CAMPUS_EAST.x - CAMPUS_EAST.hx) return 2;
        if (floor < 3) return 0;
        return floor < 4 ? 1 : 2;
      },
    },
    aou: {
      boxes: AOU_BOXES,
      reviewHalf: 4.8,
      reviewFrom: -1.4,
      reviewTo: 5.6,
      crane: { x: 1.6, z: 3.0, swing: -2.3 },
      ncr: [m(eastX), FLOOR_HEIGHT, eastZ],
      // Face the entrance and its sign more squarely.
      turn: 0.32,
      pay: (x, y, z) => {
        const along = x * mirror;
        const floor = y / FLOOR_HEIGHT;
        // The new wing behind is not yet claimed. The drum: the west side paid, the entrance paid
        // up to the first floor and in review above, the east side paid downstairs and in review above.
        if (z > AOU_WING.z - AOU_WING.hz - 0.2) return 2;
        if (along < -0.9) return 0;
        if (along < 0.9) return floor < 2 ? 0 : 1;
        return floor < 1 ? 0 : 1;
      },
    },
  };
  const shapes = kinds.map((kind) => shapeOf[kind]);
  const PAY_BUCKETS = [8, 7, 9] as const;
  const FLIGHT = 13;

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
    [0.62, palette.ink, 1.4], // 13 flying to the other project
  ];
  const buckets: Bucket[] = bucketStyles.map(([alpha, color, size]) => ({
    alpha,
    color,
    size,
    buffer: new Float32Array(pointCount * 2),
    count: 0,
  }));

  let { scene, paused, still } = initial;
  let morphFrom = project;
  let morphStart = 0;
  let morph = 1;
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
    // A wide hero draws every frame; phones and the small figures draw 30 a second, as before.
    // A time gap, not every Nth frame, so 120 Hz screens cost no more than 60 Hz ones.
    const slowGap = hero && !compact ? 0 : 30;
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
    if (wanted.paused !== paused || wanted.still !== still) {
      paused = wanted.paused;
      still = wanted.still;
      lastFrame = 0;
      dirty = true;
    }
    const moving = !paused && !still;
    if (wanted.scene !== scene) {
      scene = wanted.scene;
      sceneStart = clock;
      stageEnded = false;
      dirty = true;
      if (hero) options.onProgress?.(0);
    }
    const wantedProject = Math.min(kinds.length - 1, Math.max(0, hero ? wanted.project : 0));
    if (wantedProject !== project) {
      // The dots fly to the next project; with the animation stopped it simply swaps.
      dotsFor(wantedProject);
      morphFrom = project;
      project = wantedProject;
      morphStart = clock;
      morph = moving ? 0 : 1;
      sceneStart = clock;
      stageEnded = false;
      dirty = true;
      if (hero) options.onProgress?.(0);
    }
    const delta = lastFrame ? Math.min(now - lastFrame, 120) : 16;
    lastFrame = now;
    if (moving) clock += delta;
    if (morph < 1) morph = still ? 1 : Math.min(1, (clock - morphStart) / MORPH_DURATION);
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
    const builtHeight = Math.min(TOP, (built / 0.8) * TOP);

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
    // The camera eases round to each project's own angle while the dots fly.
    const turnFrom = shapes[morphFrom].turn;
    const turn = morph < 1 ? turnFrom + (shapes[project].turn - turnFrom) * ease(morph) : shapes[project].turn;
    const yaw = (rtl ? 0.62 - turn : -0.62 + turn) + dragYaw + sway;
    const yawCos = Math.cos(yaw);
    const yawSin = Math.sin(yaw);
    let screenX = 0;
    let screenY = 0;
    const project3d = (x: number, y: number, z: number) => {
      const turnedX = x * yawCos - z * yawSin;
      const turnedZ = x * yawSin + z * yawCos;
      const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE + turnedZ * PITCH_COS - y * PITCH_SIN);
      screenX = centreX + turnedX * scale * perspective;
      screenY = centreY - (y * PITCH_COS + turnedZ * PITCH_SIN) * scale * perspective;
    };
    const tracePath = (corners: ReadonlyArray<readonly [number, number, number]>) => {
      corners.forEach(([x, y, z], index) => {
        project3d(x, y, z);
        if (index) ctx.lineTo(screenX, screenY);
        else ctx.moveTo(screenX, screenY);
      });
    };
    const traceRect = (cx: number, cz: number, hx: number, hz: number, y: number) => {
      tracePath([
        [cx - hx, y, cz - hz],
        [cx + hx, y, cz - hz],
        [cx + hx, y, cz + hz],
        [cx - hx, y, cz + hz],
      ]);
      ctx.closePath();
    };
    // A building's plan at a height, padded out by `pad`: a rectangle, or for a curved building the
    // band between its outer and inner faces.
    const footprint = (box: Box, y: number, pad = 0) => {
      const boxX = m(box.x);
      const corners: Array<[number, number, number]> = [];
      if (!box.arc) {
        const hx = box.hx + pad;
        const hz = box.hz + pad;
        corners.push([boxX - hx, y, box.z - hz], [boxX + hx, y, box.z - hz]);
        corners.push([boxX + hx, y, box.z + hz], [boxX - hx, y, box.z + hz]);
        return corners;
      }
      const { rx, rz, depth, from, to } = box.arc;
      for (let s = 0; s <= 2 * ARC_STEPS + 1; s++) {
        const outer = s <= ARC_STEPS;
        const angle = from + ((to - from) * (outer ? s : 2 * ARC_STEPS + 1 - s)) / ARC_STEPS;
        const inset = outer ? -pad : depth + pad;
        corners.push([m(box.x + (rx - inset) * Math.cos(angle)), y, box.z - (rz - inset) * Math.sin(angle)]);
      }
      return corners;
    };
    const traceFootprint = (box: Box, y: number) => {
      tracePath(footprint(box, y));
      ctx.closePath();
    };
    // Where a building's corner lines stand: a rectangle's corners; a curved building's ends and
    // points every quarter of the way round each face.
    const cornerPosts = (box: Box) => {
      const plan = footprint(box, 0);
      return box.arc ? plan.filter((_, s) => s % (ARC_STEPS / 4) === 0 || s === ARC_STEPS + 1) : plan;
    };

    // While the dots fly, the old project's lines fade out first and the new one's fade in at the end.
    const morphing = morph < 1;
    const shape = shapes[project];
    const oldShape = shapes[morphFrom];
    const fadeOut = morphing ? 1 - Math.min(1, morph / 0.3) : 0;
    const fadeIn = morphing ? Math.max(0, (morph - 0.7) / 0.3) : 1;
    const reviewX = (target: Shape) => Math.sin(clock * 0.0007) * target.reviewHalf;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // Survey rings and ticks on the ground.
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.lineStrong;
    [5.3, 7.6].forEach((radius, ring) => {
      ctx.setLineDash(ring ? [2, 6] : [1, 4]);
      ctx.globalAlpha = ring ? 0.9 : 0.7;
      ctx.beginPath();
      project3d(radius * 1.12, 0, 0);
      ctx.moveTo(screenX, screenY);
      for (let step = 1; step <= 96; step++) {
        const angle = (step / 96) * TAU;
        project3d(Math.cos(angle) * radius * 1.12, 0, Math.sin(angle) * radius * 0.95);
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
      project3d(Math.cos(angle) * 7.6 * 1.12, 0, Math.sin(angle) * 7.6 * 0.95);
      ctx.moveTo(screenX, screenY);
      project3d(Math.cos(angle) * outer * 1.12, 0, Math.sin(angle) * outer * 0.95);
      ctx.lineTo(screenX, screenY);
    }
    ctx.stroke();

    // Building footprints, strongest at the tender and contract stages.
    const drawFootprints = (target: Shape, fade: number) => {
      if (fade <= 0.01) return;
      ctx.strokeStyle = scene === 1 || scene === 2 ? palette.ink : palette.lineStrong;
      let alpha = 0.9;
      if (scene === 1) alpha = 0.8;
      else if (scene === 2) alpha = 0.5;
      ctx.globalAlpha = alpha * fade;
      ctx.beginPath();
      for (const box of target.boxes) traceFootprint(box, 0);
      ctx.stroke();
    };
    if (morphing) drawFootprints(oldShape, fadeOut);
    drawFootprints(shape, fadeIn);

    if (hero) {
      drawRoad();
      if (morphing) drawProjectSite(morphFrom, fadeOut);
      drawProjectSite(project, fadeIn);
      drawTruck();
    }

    // Points, sorted into a few styles so each style is one fill.
    for (const bucket of buckets) bucket.count = 0;
    for (let i = 0; i < ground.length; i += 3) {
      const x = ground[i];
      const z = ground[i + 1];
      const turnedX = x * yawCos - z * yawSin;
      const turnedZ = x * yawSin + z * yawCos;
      const perspective = CAMERA_DISTANCE / (CAMERA_DISTANCE + turnedZ * PITCH_COS);
      const bucket = buckets[ground[i + 2]];
      bucket.buffer[bucket.count++] = centreX + turnedX * scale * perspective;
      bucket.buffer[bucket.count++] = centreY - turnedZ * PITCH_SIN * scale * perspective;
    }
    const planeX = scene === 0 ? reviewX(shape) : 99;
    const [ncrX, ncrY, ncrZ] = shape.ncr;
    const toDots = dotsFor(project);
    const fromDots = dotsFor(morphFrom);
    for (let i = 0; i < count; i++) {
      const at = i * 5;
      let x = toDots[at];
      let y = toDots[at + 1];
      let z = toDots[at + 2];
      let index = -1;
      if (morphing) {
        const travel = (morph - flight.delay[i]) / MORPH_TRAVEL;
        if (travel < 1) {
          // Still on its way: from the old position, arcing up and over, to the new one.
          const t = ease(travel);
          x = fromDots[at] + (x - fromDots[at]) * t;
          y = fromDots[at + 1] + (y - fromDots[at + 1]) * t + Math.sin(Math.PI * t) * flight.lift[i];
          z = fromDots[at + 2] + (z - fromDots[at + 2]) * t;
          index = FLIGHT;
        }
      }
      const turnedX = x * yawCos - z * yawSin;
      const turnedZ = x * yawSin + z * yawCos;
      const depth = turnedZ * PITCH_COS - y * PITCH_SIN;
      if (index < 0) {
        const key = toDots[at + 3];
        const cls = toDots[at + 4];
        index = 4;
        if (depth < -1.2) index = 5;
        else if (depth >= 1.6) index = 3;
        if (cls < 2) index = cls;
        else if (cls === 6) index = depth < 0 ? 11 : 10;
        else if (cls === 7) index = 12;
        else if (key > built) {
          if (scene === 0 && Math.abs(x - planeX) < 0.075) index = 6;
          else if (ghost > 0.02) index = 2;
          else continue;
        } else if (cls === 8) index = 5;
        else if (scene === 4) index = PAY_BUCKETS[shape.pay(x, y, z)];
        else if ((scene === 3 || scene === 2) && key > built - 0.03) index = 6;
        else if (scene === 3 && (x - ncrX) ** 2 + (y - ncrY) ** 2 + (z - ncrZ) ** 2 < 0.3) index = 6;
      }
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
      ctx.globalAlpha = index === 2 ? Math.min(0.5, ghost) : bucket.alpha * (index >= 10 && index <= 12 ? siteFade : 1);
      ctx.fillStyle = bucket.color;
      ctx.beginPath();
      for (let i = 0; i < bucket.count; i += 2)
        ctx.rect(bucket.buffer[i] - half, bucket.buffer[i + 1] - half, size, size);
      ctx.fill();
    });

    // Crisp outlines for what is built (and the whole drawing at the design stage).
    const drawOutlines = (target: Shape, fade: number) => {
      if (fade <= 0.01) return;
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1;
      for (const box of target.boxes) {
        const boxX = m(box.x);
        const boxTop = box.floors * FLOOR_HEIGHT;
        for (let floor = 1; floor <= box.floors; floor++) {
          const y = floor * FLOOR_HEIGHT;
          let alpha = 0.55;
          if (scene === 0) alpha = 0.3;
          else if ((y / TOP) * 0.8 > built) continue;
          else if (scene === 4 && target.pay(boxX, y - 0.01, box.z) === 2) alpha = 0.3;
          ctx.globalAlpha = alpha * fade;
          ctx.beginPath();
          traceFootprint(box, y);
          ctx.stroke();
        }
        const cornerHeight = scene === 0 ? boxTop : Math.min(builtHeight, boxTop);
        if (cornerHeight <= 0.05) continue;
        ctx.globalAlpha = (scene === 0 ? 0.3 : 0.55) * fade;
        ctx.beginPath();
        for (const [postX, , postZ] of cornerPosts(box)) {
          project3d(postX, 0, postZ);
          ctx.moveTo(screenX, screenY);
          project3d(postX, cornerHeight, postZ);
          ctx.lineTo(screenX, screenY);
        }
        ctx.stroke();
      }
    };
    if (morphing) drawOutlines(oldShape, fadeOut);
    drawOutlines(shape, fadeIn);

    // Tower crane, standing behind the buildings.
    const drawCrane = (target: Shape, fade: number) => {
      const strength = craneAlpha * fade;
      if (strength <= 0.03) return;
      const craneX = m(target.crane.x);
      const craneZ = target.crane.z;
      const rest = rtl ? -Math.PI - target.crane.swing : target.crane.swing;
      const swing = rest + (still ? 0 : 0.55 * Math.sin(clock * 0.00033));
      const swingCos = Math.cos(swing);
      const swingSin = Math.sin(swing);
      ctx.globalAlpha = 0.85 * strength;
      ctx.fillStyle = palette.ink;
      ctx.beginPath();
      for (let i = 0; i < crane.mast.length; i += 3) {
        project3d(craneX + crane.mast[i], crane.mast[i + 1], craneZ + crane.mast[i + 2]);
        ctx.rect(screenX - 0.65, screenY - 0.65, 1.3, 1.3);
      }
      for (let i = 0; i < crane.jib.length; i += 3) {
        const along = crane.jib[i];
        const across = crane.jib[i + 2];
        project3d(
          craneX + along * swingCos - across * swingSin,
          crane.jib[i + 1],
          craneZ + along * swingSin + across * swingCos,
        );
        ctx.rect(screenX - 0.65, screenY - 0.65, 1.3, 1.3);
      }
      ctx.fill();
      const reach = 2.9 + (still ? 0 : 0.8 * Math.sin(clock * 0.0005));
      const hookX = craneX + reach * swingCos;
      const hookZ = craneZ + reach * swingSin;
      ctx.strokeStyle = palette.ink;
      ctx.globalAlpha = 0.6 * strength;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      project3d(hookX, CRANE_HEIGHT, hookZ);
      ctx.moveTo(screenX, screenY);
      project3d(hookX, Math.max(1.1, builtHeight + 0.5), hookZ);
      ctx.lineTo(screenX, screenY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.95 * strength;
      ctx.strokeRect(screenX - 5, screenY, 10, 7);
    };
    if (morphing) drawCrane(oldShape, fadeOut);
    drawCrane(shape, fadeIn);

    // The road at the back, shared by both projects.
    function drawRoad() {
      ctx.lineWidth = 1;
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
    }

    // A delivery truck driving along the road.
    function drawTruck() {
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
          project3d(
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

    // The lines that belong to one project's site.
    function drawProjectSite(which: number, fade: number) {
      if (fade <= 0.01) return;
      const kind = kinds[which];
      if (kind === "block") drawBlockSite(fade);
      else if (kind === "campus") drawCampusSite(fade);
      else drawAouSite(fade);
    }

    // Block: the hoarding with its gate, and floor lines on the neighbour tower and the frame.
    function drawBlockSite(fade: number) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = palette.muted;
      ctx.globalAlpha = 0.55 * fade;
      ctx.setLineDash([3, 4]);
      const { minX, maxX, minZ, maxZ, gateFrom, gateTo } = HOARDING;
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
      ctx.globalAlpha = 0.8 * fade;
      ctx.beginPath();
      for (const gz of [gateFrom, gateTo]) {
        project3d(m(minX), 0, gz);
        ctx.moveTo(screenX, screenY);
        project3d(m(minX), 0.55, gz);
        ctx.lineTo(screenX, screenY);
      }
      ctx.stroke();

      ctx.strokeStyle = palette.ink;
      ctx.globalAlpha = 0.2 * fade;
      ctx.beginPath();
      for (let floor = 0; floor <= TOWER.floors; floor++)
        traceRect(m(TOWER.x), TOWER.z, TOWER.halfX, TOWER.halfZ, floor * FLOOR_HEIGHT);
      for (let floor = 0; floor <= FRAME.floors; floor++)
        traceRect(m(FRAME.x), FRAME.z, FRAME.halfX, FRAME.halfZ, floor * FLOOR_HEIGHT);
      ctx.stroke();
      ctx.globalAlpha = 0.32 * fade;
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
    }

    // Campus: the fence with the gate between the pylons, the paved axis, and floor lines on the courtyard buildings.
    function drawCampusSite(fade: number) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = palette.muted;
      ctx.globalAlpha = 0.55 * fade;
      ctx.setLineDash([3, 4]);
      const gateHalf = GATE.pylonX + 0.2;
      ctx.beginPath();
      tracePath([
        [m(-gateHalf), 0, GATE.z],
        [m(CAMPUS_FENCE.minX), 0, GATE.z],
        [m(CAMPUS_FENCE.minX), 0, CAMPUS_FENCE.maxZ],
        [m(CAMPUS_FENCE.maxX), 0, CAMPUS_FENCE.maxZ],
        [m(CAMPUS_FENCE.maxX), 0, GATE.z],
        [m(gateHalf), 0, GATE.z],
      ]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = palette.lineStrong;
      ctx.globalAlpha = fade;
      ctx.beginPath();
      for (const side of [-1, 1]) {
        tracePath([
          [m(side * AXIS.half), 0, AXIS.from],
          [m(side * AXIS.half), 0, AXIS.to],
        ]);
      }
      ctx.stroke();
      ctx.globalAlpha = 0.55 * fade;
      ctx.beginPath();
      for (let z = AXIS.from + 0.45; z < AXIS.to - 0.1; z += 0.45) {
        tracePath([
          [m(-AXIS.half), 0, z],
          [m(AXIS.half), 0, z],
        ]);
      }
      ctx.stroke();

      ctx.strokeStyle = palette.ink;
      ctx.globalAlpha = 0.2 * fade;
      ctx.beginPath();
      for (const courtX of COURTYARDS.xs) {
        for (let floor = 0; floor <= COURTYARDS.floors; floor++) {
          const y = floor * FLOOR_HEIGHT;
          traceRect(m(courtX), COURTYARDS.z, COURTYARDS.halfX, COURTYARDS.halfZ, y);
          traceRect(m(courtX), COURTYARDS.z, COURTYARDS.innerX, COURTYARDS.innerZ, y);
        }
      }
      ctx.stroke();
    }

    // AOU: the fence with its gate, steps curving round the forecourt, the walk up to them, a car
    // park, and floor lines on the older building.
    function drawAouSite(fade: number) {
      ctx.lineWidth = 1;
      ctx.strokeStyle = palette.muted;
      ctx.globalAlpha = 0.55 * fade;
      ctx.setLineDash([3, 4]);
      const { minX, maxX, minZ, maxZ, gate } = AOU_FENCE;
      ctx.beginPath();
      tracePath([
        [m(-gate), 0, minZ],
        [m(minX), 0, minZ],
        [m(minX), 0, maxZ],
        [m(maxX), 0, maxZ],
        [m(maxX), 0, minZ],
        [m(gate), 0, minZ],
      ]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.8 * fade;
      ctx.beginPath();
      for (const side of [-1, 1]) {
        tracePath([
          [m(side * gate), 0, minZ],
          [m(side * gate), 0.55, minZ],
        ]);
      }
      ctx.stroke();

      ctx.strokeStyle = palette.lineStrong;
      ctx.globalAlpha = fade;
      ctx.beginPath();
      const { rx, rz } = DRUM_ARC;
      for (const out of [0.6, 0.85, 1.1]) {
        const corners: Array<[number, number, number]> = [];
        for (let s = 0; s <= 24; s++) {
          const angle = 0.95 + (1.24 * s) / 24;
          corners.push([m(AOU_DRUM.x + (rx + out) * Math.cos(angle)), 0, AOU_DRUM.z - (rz + out) * Math.sin(angle)]);
        }
        tracePath(corners);
      }
      for (const side of [-1, 1]) {
        tracePath([
          [m(side * 0.6), 0, minZ],
          [m(side * 0.6), 0, AOU_DRUM.z - rz - 1.1],
        ]);
      }
      ctx.stroke();
      ctx.globalAlpha = 0.55 * fade;
      ctx.beginPath();
      tracePath([
        [m(-5.0), 0, -2.55],
        [m(-3.0), 0, -2.55],
      ]);
      for (let bay = 0; bay <= 5; bay++) {
        tracePath([
          [m(-5.0 + bay * 0.4), 0, -2.55],
          [m(-5.0 + bay * 0.4), 0, -1.85],
        ]);
      }
      ctx.stroke();

      ctx.strokeStyle = palette.ink;
      ctx.globalAlpha = 0.2 * fade;
      ctx.beginPath();
      for (let floor = 0; floor <= AOU_OLD.floors; floor++) {
        traceRect(m(AOU_OLD.x), AOU_OLD.z, AOU_OLD.halfX, AOU_OLD.halfZ, floor * FLOOR_HEIGHT);
      }
      ctx.stroke();
    }

    // Review plane (design) and work front (site).
    const fillPlane = (corners: ReadonlyArray<readonly [number, number, number]>, fillAlpha: number, fade: number) => {
      ctx.beginPath();
      tracePath(corners);
      ctx.closePath();
      ctx.globalAlpha = fillAlpha * fade;
      ctx.fillStyle = palette.info;
      ctx.fill();
      ctx.globalAlpha = 0.8 * fade;
      ctx.strokeStyle = palette.info;
      ctx.stroke();
    };
    const drawPlanes = (target: Shape, fade: number) => {
      if (fade <= 0.01) return;
      if (scene === 0) {
        const x = reviewX(target);
        fillPlane(
          [
            [x, 0, target.reviewFrom],
            [x, 0, target.reviewTo],
            [x, TOP + 0.7, target.reviewTo],
            [x, TOP + 0.7, target.reviewFrom],
          ],
          0.08,
          fade,
        );
      }
      if (scene === 3) {
        // The work front: a level sheet over each building that is still going up.
        for (const box of target.boxes) {
          if (box.floors * FLOOR_HEIGHT < builtHeight - 0.01) continue;
          fillPlane(footprint(box, builtHeight, 0.4), 0.05, fade);
        }
      }
    };
    if (morphing) drawPlanes(oldShape, fadeOut);
    drawPlanes(shape, fadeIn);

    const flags: Flag[] = [];
    let tenderPhase = 2;
    if (elapsed < 3000) tenderPhase = 0;
    else if (elapsed < 5200) tenderPhase = 1;

    // Status flags on the current project; they wait until its dots have landed.
    const pin = (
      x: number,
      y: number,
      z: number,
      id: string,
      text: string,
      tone: string,
      dx: number,
      dy: number,
      idIsWord = false,
    ) => {
      flags.push({ x: m(x), y, z, id, text, tone, dx, dy, idIsWord });
    };
    const kind = kinds[project];
    if (kind === "block") {
      if (scene === 0) {
        pin(0.6, 3.2, -HALF_Z, "A-201 REV C", labels.approved, palette.success, 96, -92);
        pin(HALF_X, 1.3, 0.4, "S-104 REV B", labels.inReview, palette.warning, 60, 64);
      }
      if (scene === 2) {
        pin(HALF_X, 0, -HALF_Z, "CON-007 V3", labels.signed, palette.success, 64, 48);
        if (elapsed > 2600) pin(0.6, 0, HALF_Z, labels.site, labels.handedOver, palette.success, 96, -84, true);
      }
      if (scene === 3) {
        if (built > 0.33) pin(1.8, 2 * FLOOR_HEIGHT, -HALF_Z, "IR-118", labels.approved, palette.success, 110, 96);
        if (built > 0.3) pin(HALF_X, FLOOR_HEIGHT, 0.8, "NCR-031", labels.closed, palette.success, 84, 40);
        pin(0.6, builtHeight, HALF_Z, "IR-119", labels.requested, palette.warning, 70, -70);
      }
      if (scene === 4) {
        pin(HALF_X, 1.5 * FLOOR_HEIGHT, -0.6, "IPC-003", labels.paid, palette.success, 84, 70);
        pin(1, 3.5 * FLOOR_HEIGHT, -HALF_Z, "IPC-004", labels.waiting, palette.warning, 120, -150);
      }
    } else if (kind === "campus") {
      const hallFront = CAMPUS_HALL.z - CAMPUS_HALL.hz;
      const westFront = CAMPUS_WEST.z - CAMPUS_WEST.hz;
      const towerFront = CAMPUS_TOWER.z - CAMPUS_TOWER.hz;
      if (scene === 0) {
        pin(0, 1.1, hallFront, "A-110 REV D", labels.approved, palette.success, 96, -110);
        pin(CAMPUS_TOWER.x, 3.6, towerFront, "S-214 REV A", labels.inReview, palette.warning, 60, 64);
      }
      if (scene === 2) {
        pin(
          CAMPUS_EAST.x + CAMPUS_EAST.hx,
          0,
          CAMPUS_EAST.z - CAMPUS_EAST.hz,
          "CON-012 V2",
          labels.signed,
          palette.success,
          64,
          48,
        );
        if (elapsed > 2600) pin(0, 0, AXIS.from, labels.site, labels.handedOver, palette.success, 96, -84, true);
      }
      if (scene === 3) {
        if (built > 0.33) pin(-3, 2 * FLOOR_HEIGHT, westFront, "IR-204", labels.approved, palette.success, 110, 96);
        if (built > 0.3) pin(1.6, FLOOR_HEIGHT, hallFront, "NCR-047", labels.closed, palette.success, 84, 40);
        pin(CAMPUS_TOWER.x, builtHeight, towerFront, "IR-205", labels.requested, palette.warning, 70, -70);
      }
      if (scene === 4) {
        pin(-3, 1.5 * FLOOR_HEIGHT, westFront, "IPC-005", labels.paid, palette.success, 84, 70);
        pin(0.6, 1.2, hallFront, "IPC-006", labels.waiting, palette.warning, 120, -150);
      }
    } else {
      const portalFront = AOU_PORTAL.front;
      const wingFront = AOU_WING.z - AOU_WING.hz;
      const [westX, westZ] = drumFace(2.6);
      const [endX, endZ] = drumFace(DRUM_ARC.from);
      if (scene === 0) {
        pin(0, AOU_PORTAL.top, portalFront, "A-305 REV B", labels.approved, palette.success, 96, -110);
        pin(AOU_WING.x, 1.8, wingFront, "S-322 REV A", labels.inReview, palette.warning, 60, 64);
      }
      if (scene === 2) {
        pin(endX, 0, endZ, "CON-019 V1", labels.signed, palette.success, 64, 48);
        if (elapsed > 2600) pin(0, 0, AOU_FENCE.minZ, labels.site, labels.handedOver, palette.success, 96, -84, true);
      }
      if (scene === 3) {
        if (built > 0.33) pin(westX, 2 * FLOOR_HEIGHT, westZ, "IR-311", labels.approved, palette.success, 110, 96);
        if (built > 0.3) pin(eastX, FLOOR_HEIGHT, eastZ, "NCR-052", labels.closed, palette.success, 84, 40);
        pin(0, builtHeight, portalFront, "IR-312", labels.requested, palette.warning, 70, -70);
      }
      if (scene === 4) {
        pin(westX, 1.5 * FLOOR_HEIGHT, westZ, "IPC-008", labels.paid, palette.success, 84, 70);
        pin(eastX, 1.2, eastZ, "IPC-009", labels.waiting, palette.warning, 120, -150);
      }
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
          project3d(bidX + (corner & 1 ? half : -half), bidY + (corner & 2 ? half : -half), corner & 4 ? half : -half);
          corners.push([screenX, screenY]);
        }
        ctx.setLineDash([1, 4]);
        ctx.strokeStyle = palette.muted;
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        project3d(bidX, bidY - half, 0);
        ctx.moveTo(screenX, screenY);
        project3d(bidX, 0, 0);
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
          project3d(bidX, bidY, 0);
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

    ctx.textBaseline = "middle";
    // Flags already drawn this frame (x, y, width), so a later one never covers an earlier one.
    const placed: Array<readonly [number, number, number]> = [];
    for (const flag of morphing ? [] : flags) {
      project3d(flag.x, flag.y, flag.z);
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
      const preferredX = offsetX > 0 ? anchorX + offsetX : anchorX + offsetX - boxWidth;
      const boxX = Math.max(flagMin, Math.min(flagMax - boxWidth, preferredX));
      // On a small screen flags can be pushed into the same row; step a clashing one up or down.
      const wantedY = Math.max(flagTop, Math.min(flagBottom, anchorY + flag.dy));
      const clashes = (y: number) =>
        placed.some(([x, other, w]) => Math.abs(other - y) < 30 && boxX < x + w && x < boxX + boxWidth);
      const boxY =
        [0, -32, 32, -64, 64, -96, 96]
          .map((shift) => wantedY + shift)
          .find((y) => y >= flagTop && y <= flagBottom && !clashes(y)) ?? wantedY;
      placed.push([boxX, boxY, boxWidth]);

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
  // Build the projects not on show yet, one per idle moment, starting a few seconds after load.
  const idle = typeof window.requestIdleCallback === "function";
  let idleHandle = 0;
  let laterTimer = 0;
  const prepareNext = () => {
    idleHandle = 0;
    if (destroyed) return;
    const missing = dots.indexOf(null);
    if (missing < 0) return;
    dotsFor(missing);
    if (dots.includes(null)) waitForIdle();
  };
  const waitForIdle = () => {
    if (idle) idleHandle = window.requestIdleCallback(prepareNext, { timeout: 4000 });
    else laterTimer = window.setTimeout(prepareNext, 250);
  };
  if (hero) laterTimer = window.setTimeout(waitForIdle, 6000);

  return {
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(laterTimer);
      if (idleHandle) window.cancelIdleCallback(idleHandle);
      observer?.disconnect();
      sizeObserver?.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
    },
  };
}
