// Solvable arrow-block levels. Arrows are assigned by peeling the shape
// in layers (reverse of a legal play order), so a level can never jam.

export const DIR_LIST = [
  { id: "+x", x: 1, y: 0, z: 0 },
  { id: "-x", x: -1, y: 0, z: 0 },
  { id: "+y", x: 0, y: 1, z: 0 },
  { id: "-y", x: 0, y: -1, z: 0 },
  { id: "+z", x: 0, y: 0, z: 1 },
  { id: "-z", x: 0, y: 0, z: -1 },
];

export const DIRS = Object.fromEntries(DIR_LIST.map((d) => [d.id, d]));

export const DIR_COLOR = {
  "+x": "#d86a4e",
  "-x": "#2f8f82",
  "+y": "#e0a31a",
  "-y": "#6e5aa8",
  "+z": "#3f74d4",
  "-z": "#c44e7e",
};

const WAVE = ["easy", "easy", "medium", "easy", "medium", "hard", "easy", "medium"];

const cache = new Map();

export function cellKey(x, y, z) {
  return x + "," + y + "," + z;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pathClear(x, y, z, dir, occupied) {
  const d = typeof dir === "string" ? DIRS[dir] : dir;
  let cx = x + d.x;
  let cy = y + d.y;
  let cz = z + d.z;
  for (let i = 0; i < 48; i++) {
    if (occupied.has(cellKey(cx, cy, cz))) return false;
    cx += d.x;
    cy += d.y;
    cz += d.z;
  }
  return true;
}

export function tryRemove(remaining, key) {
  const block = remaining.find((b) => cellKey(b.x, b.y, b.z) === key);
  if (!block) return { ok: false, reason: "missing" };
  const occ = new Set(remaining.map((b) => cellKey(b.x, b.y, b.z)));
  if (!pathClear(block.x, block.y, block.z, block.dir, occ)) {
    return { ok: false, reason: "blocked", block };
  }
  return {
    ok: true,
    block,
    remaining: remaining.filter((b) => b !== block),
  };
}

export function freeBlocks(remaining) {
  const occ = new Set(remaining.map((b) => cellKey(b.x, b.y, b.z)));
  return remaining.filter((b) => pathClear(b.x, b.y, b.z, b.dir, occ));
}

export function bestHint(remaining) {
  const options = freeBlocks(remaining);
  if (!options.length) return null;
  const occ = new Set(remaining.map((b) => cellKey(b.x, b.y, b.z)));
  let best = options[0];
  let bestScore = -1;
  for (const b of options) {
    const next = new Set(occ);
    next.delete(cellKey(b.x, b.y, b.z));
    let score = 0;
    for (const o of remaining) {
      if (o === b) continue;
      const was = pathClear(o.x, o.y, o.z, o.dir, occ);
      const now = pathClear(o.x, o.y, o.z, o.dir, next);
      if (!was && now) score++;
    }
    if (score > bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return best;
}

/** Greedy legal play. Succeeds iff some solution exists. */
export function clearableOrder(blocks) {
  const occ = new Set(blocks.map((b) => cellKey(b.x, b.y, b.z)));
  const left = blocks.slice();
  const order = [];
  while (left.length) {
    const idx = left.findIndex((b) => pathClear(b.x, b.y, b.z, b.dir, occ));
    if (idx < 0) return null;
    const b = left[idx];
    occ.delete(cellKey(b.x, b.y, b.z));
    left.splice(idx, 1);
    order.push(b);
  }
  return order;
}

export function playRandom(blocks, rng) {
  let left = blocks.slice();
  let guard = 0;
  while (left.length && guard++ < 5000) {
    const options = freeBlocks(left);
    if (!options.length) return false;
    const pick = options[Math.floor(rng() * options.length)];
    left = left.filter((b) => b !== pick);
  }
  return left.length === 0;
}

export function starsFor(levelNumber, bumps, par) {
  if (levelNumber <= 4) return 3;
  if (bumps <= 0) return 3;
  if (par == null || bumps <= par) return 2;
  return 1;
}

export function moodLabel(mood) {
  if (mood === "hard") return "Tricky";
  if (mood === "medium") return "Medium";
  return "Easy";
}

export function moodFor(n) {
  const level = buildLevel(n);
  return level.mood;
}

export function nearestEasy(from) {
  for (let d = 1; d < 40; d++) {
    if (moodFor(from + d) === "easy") return from + d;
    if (from - d >= 1 && moodFor(from - d) === "easy") return from - d;
  }
  return 1;
}

export function getLevel(n) {
  const id = Math.max(1, n | 0);
  if (cache.has(id)) return cache.get(id);
  const level = buildLevel(id);
  cache.set(id, level);
  return level;
}

export function buildLevel(n) {
  const id = Math.max(1, n | 0);
  const level = id <= AUTHORED.length ? authoredLevel(id) : procedural(id);
  const order = clearableOrder(level.blocks);
  if (!order) throw new Error("Unsolvable level " + id);
  const seen = new Set();
  for (const b of level.blocks) {
    const k = cellKey(b.x, b.y, b.z);
    if (seen.has(k)) throw new Error("Duplicate cell in level " + id);
    seen.add(k);
    if (!DIRS[b.dir]) throw new Error("Bad direction in level " + id);
  }
  return level;
}

function finalize(number, name, mood, blocks, view) {
  return {
    number,
    name,
    mood,
    blocks: blocks.map((b) => Object.freeze({ x: b.x, y: b.y, z: b.z, dir: b.dir })),
    view: view || null,
    par: parFor(number, blocks.length, mood),
  };
}

function parFor(number, count, mood) {
  if (number <= 4) return null;
  if (mood === "easy") return Math.max(4, Math.round(count * 0.45));
  if (mood === "medium") return Math.max(3, Math.round(count * 0.22));
  return Math.max(2, Math.round(count * 0.1));
}

function waveMood(n) {
  return WAVE[(n - 1) % WAVE.length];
}

const AUTHORED = [
  {
    name: "Pair",
    mood: "easy",
    view: { theta: 0.18, phi: 1.05 },
    blocks: [
      { x: 0, y: 0, z: 0, dir: "-x" },
      { x: 1, y: 0, z: 0, dir: "-x" },
    ],
  },
  {
    name: "Line",
    mood: "easy",
    view: { theta: 0.2, phi: 1.02 },
    blocks: [
      { x: -1, y: 0, z: 0, dir: "-x" },
      { x: 0, y: 0, z: 0, dir: "+x" },
      { x: 1, y: 0, z: 0, dir: "+x" },
    ],
  },
  {
    name: "Court",
    mood: "easy",
    view: { theta: 0.55, phi: 0.9 },
    blocks: [
      { x: 0, y: 0, z: 0, dir: "-x" },
      { x: 1, y: 0, z: 0, dir: "+x" },
      { x: 0, y: 0, z: 1, dir: "-z" },
      { x: 1, y: 0, z: 1, dir: "+z" },
    ],
  },
  {
    name: "Stack",
    mood: "easy",
    view: { theta: 0.45, phi: 1.28 },
    blocks: [
      { x: 0, y: 0, z: 0, dir: "-y" },
      { x: 0, y: 1, z: 0, dir: "-y" },
      { x: 0, y: 2, z: 0, dir: "+y" },
    ],
  },
  {
    name: "Elbow",
    mood: "easy",
    view: { theta: 0.7, phi: 1.05 },
    blocks: [
      { x: 0, y: 0, z: 0, dir: "-x" },
      { x: 1, y: 0, z: 0, dir: "+x" },
      { x: 2, y: 0, z: 0, dir: "+x" },
      { x: 2, y: 1, z: 0, dir: "+y" },
    ],
  },
  {
    name: "Plus",
    mood: "medium",
    view: { theta: 0.4, phi: 0.95 },
    blocks: [
      { x: -1, y: 0, z: 0, dir: "-x" },
      { x: 1, y: 0, z: 0, dir: "-x" },
      { x: 0, y: 0, z: 0, dir: "+y" },
      { x: 0, y: 0, z: -1, dir: "-z" },
      { x: 0, y: 0, z: 1, dir: "-z" },
    ],
  },
];

function authoredLevel(n) {
  const spec = AUTHORED[n - 1];
  if (spec.blocks) return finalize(n, spec.name, spec.mood, spec.blocks, spec.view);
  const rng = mulberry32(5000 + n * 17);
  const built = spec.build(rng);
  return finalize(n, spec.name, spec.mood, built.blocks, spec.view || built.view);
}

// Shapes appended after the hand-placed lessons. Each builder returns cells.
AUTHORED.push(
  {
    name: "Slab",
    mood: "easy",
    view: { theta: 0.42, phi: 0.78 },
    build: () => ({ blocks: assignArrows(slab(3, 3), mulberry32(71), "easy") }),
  },
  {
    name: "Steps",
    mood: "easy",
    view: { theta: 0.85, phi: 1.05 },
    build: () => ({ blocks: assignArrows(stairs(3, 2), mulberry32(81), "easy") }),
  },
  {
    name: "Little Cube",
    mood: "easy",
    view: { theta: 0.6, phi: 1.02 },
    build: () => ({ blocks: assignArrows(box(2, 2, 2), mulberry32(91), "easy") }),
  },
  {
    name: "Pyramid",
    mood: "easy",
    view: { theta: 0.62, phi: 0.92 },
    build: () => ({ blocks: assignArrows(pyramid(3), mulberry32(101), "easy") }),
  },
  {
    name: "Letter T",
    mood: "easy",
    view: { theta: 0.28, phi: 1.12 },
    build: () => ({ blocks: assignArrows(glyph(GLYPHS.T, 1), mulberry32(111), "easy") }),
  },
  {
    name: "Heart",
    mood: "easy",
    view: { theta: 0.3, phi: 1.08 },
    build: () => ({ blocks: assignArrows(glyph(GLYPHS.heart, 1), mulberry32(121), "easy") }),
  },
  {
    name: "Cube",
    mood: "medium",
    view: { theta: 0.62, phi: 1.0 },
    build: () => ({ blocks: assignArrows(box(3, 3, 3), mulberry32(131), "medium") }),
  },
  {
    name: "Letter L",
    mood: "easy",
    view: { theta: 0.35, phi: 1.12 },
    build: () => ({ blocks: assignArrows(glyph(GLYPHS.L, 1), mulberry32(141), "easy") }),
  },
  {
    name: "Frame",
    mood: "medium",
    view: { theta: 0.4, phi: 0.95 },
    build: () => ({ blocks: assignArrows(frame(4, 1), mulberry32(151), "medium") }),
  },
  {
    name: "Well",
    mood: "medium",
    view: { theta: 0.55, phi: 0.85 },
    build: () => ({ blocks: assignArrows(well(4, 2), mulberry32(161), "medium") }),
  },
);

const EASY_KINDS = ["slab3", "slab43", "plus", "steps", "frame", "pyramid", "heart", "letter", "cube2", "wide"];
const MEDIUM_KINDS = ["cube3", "pyramid4", "stairs", "letter2", "diamond", "well", "cross", "heart2", "frame2", "ring"];
const HARD_KINDS = ["cube3", "shell", "tower", "grove", "diamond", "cross", "well3", "stairs4"];

function procedural(n) {
  const mood = waveMood(n);
  const rng = mulberry32(n * 10007 + 91);
  const kind = pickKind(n, mood);
  const shape = makeShape(kind, rng);
  const blocks = assignArrows(shape.cells, rng, mood);
  return finalize(n, shape.name, mood, blocks, viewFor(kind));
}

function makeShape(kind, rng) {
  if (kind === "letter" || kind === "letter2") {
    const glyphName = LETTER_CYCLE[Math.floor(rng() * LETTER_CYCLE.length)];
    const depth = kind === "letter2" ? 2 : 1;
    return { cells: glyph(GLYPHS[glyphName], depth), name: "Letter " + glyphName };
  }
  return { cells: shapeCells(kind, rng), name: shapeName(kind) };
}

function pickKind(n, mood) {
  const list = mood === "easy" ? EASY_KINDS : mood === "medium" ? MEDIUM_KINDS : HARD_KINDS;
  return list[(n * 3 + (mood === "hard" ? 1 : 0)) % list.length];
}

function shapeName(kind) {
  const names = {
    slab3: "Slab",
    slab43: "Wide Slab",
    plus: "Plus",
    steps: "Steps",
    frame: "Frame",
    pyramid: "Pyramid",
    heart: "Heart",
    letter: "Letter",
    cube2: "Little Cube",
    wide: "Plinth",
    cube3: "Cube",
    pyramid4: "Spire",
    stairs: "Staircase",
    letter2: "Letter",
    diamond: "Diamond",
    well: "Well",
    cross: "Cross",
    heart2: "Big Heart",
    frame2: "Picture Frame",
    ring: "Ring",
    shell: "Shell",
    tower: "Tower",
    grove: "Grove",
    well3: "Deep Well",
    stairs4: "Long Steps",
  };
  return names[kind] || "Shape";
}

function viewFor(kind) {
  if (kind === "letter" || kind === "letter2" || kind === "heart" || kind === "heart2") {
    return { theta: 0.32, phi: 1.12 };
  }
  if (kind.startsWith("slab") || kind === "wide" || kind === "frame" || kind === "plus" || kind === "plinth") {
    return { theta: 0.48, phi: 0.8 };
  }
  if (kind === "tower" || kind === "stairs" || kind === "stairs4") {
    return { theta: 0.78, phi: 1.08 };
  }
  return { theta: 0.58, phi: 0.98 };
}

const GLYPHS = {
  T: ["###", ".#.", ".#."],
  L: ["#..", "#..", "###"],
  U: ["#.#", "#.#", "###"],
  H: ["#.#", "###", "#.#"],
  E: ["###", "##.", "###"],
  A: [".#.", "#.#", "###", "#.#"],
  C: ["###", "#..", "###"],
  heart: ["#.#", "###", ".#."],
  heart2: [".#.#.", "#####", ".###.", "..#.."],
};

const LETTER_CYCLE = ["T", "L", "U", "H", "E", "A", "C"];

function shapeCells(kind, rng) {
  switch (kind) {
    case "slab3":
      return slab(3, 3);
    case "slab43":
      return slab(4, 3);
    case "wide":
      return slab(4, 4);
    case "plus":
      return plus(1);
    case "steps":
      return stairs(3, 2);
    case "frame":
      return frame(4, 1);
    case "pyramid":
      return pyramid(3);
    case "heart":
      return glyph(GLYPHS.heart, 1);
    case "letter":
      return glyph(GLYPHS[LETTER_CYCLE[Math.floor(rng() * LETTER_CYCLE.length)]], 1);
    case "cube2":
      return box(2, 2, 2);
    case "cube3":
      return box(3, 3, 3);
    case "pyramid4":
      return pyramid(4);
    case "stairs":
      return stairs(4, 2);
    case "letter2":
      return glyph(GLYPHS[LETTER_CYCLE[Math.floor(rng() * LETTER_CYCLE.length)]], 2);
    case "diamond":
      return diamond(2);
    case "well":
      return well(4, 2);
    case "cross":
      return cross(2);
    case "heart2":
      return glyph(GLYPHS.heart2, 1);
    case "frame2":
      return frame(4, 2);
    case "ring":
      return ring(2);
    case "shell":
      return shell(3);
    case "tower":
      return box(3, 4, 3);
    case "grove":
      return sculpture(rng, 18, 2);
    case "well3":
      return well(4, 3);
    case "stairs4":
      return stairs(4, 3);
    default:
      return slab(3, 3);
  }
}

function assignArrows(cells, rng, mood) {
  const list = unique(cells);
  const bbox = bounds(list);
  const remaining = new Map(list.map((c) => [cellKey(c.x, c.y, c.z), c]));
  const occ = new Set(remaining.keys());
  const used = { "+x": 0, "-x": 0, "+y": 0, "-y": 0, "+z": 0, "-z": 0 };
  const assigned = [];

  while (remaining.size) {
    const exposed = [];
    for (const c of remaining.values()) {
      const dirs = DIR_LIST.filter((d) => pathClear(c.x, c.y, c.z, d, occ));
      if (dirs.length) exposed.push({ c, dirs });
    }
    if (!exposed.length) throw new Error("Shape has no exposed block");
    const batch = chooseBatch(exposed, mood, rng);
    for (const item of batch) {
      item.chosen = chooseDir(item.c, item.dirs, used, rng, mood, bbox);
      used[item.chosen.id]++;
    }
    for (const item of batch) {
      const k = cellKey(item.c.x, item.c.y, item.c.z);
      occ.delete(k);
      remaining.delete(k);
      assigned.push({ x: item.c.x, y: item.c.y, z: item.c.z, dir: item.chosen.id });
    }
  }
  return assigned;
}

function chooseBatch(exposed, mood, rng) {
  if (mood === "easy") return exposed.slice();
  const order = shuffled(exposed, rng);
  if (mood === "hard") {
    let best = order[0];
    for (const item of order) {
      if (item.dirs.length < best.dirs.length) best = item;
    }
    return [best];
  }
  const n = Math.max(2, Math.round(exposed.length * 0.28));
  return order.slice(0, Math.min(order.length, n));
}

function chooseDir(cell, dirs, used, rng, mood, bbox) {
  let pool = dirs;
  if (mood === "easy") {
    let best = Infinity;
    for (const d of dirs) best = Math.min(best, exitSteps(cell, d, bbox));
    pool = dirs.filter((d) => exitSteps(cell, d, bbox) === best);
  }
  return weighted(
    pool,
    pool.map((d) => 1 / (1 + used[d.id])),
    rng,
  );
}

function exitSteps(cell, dir, bbox) {
  let cx = cell.x;
  let cy = cell.y;
  let cz = cell.z;
  for (let n = 1; n <= 40; n++) {
    cx += dir.x;
    cy += dir.y;
    cz += dir.z;
    if (cx < bbox.minX || cx > bbox.maxX || cy < bbox.minY || cy > bbox.maxY || cz < bbox.minZ || cz > bbox.maxZ) {
      return n;
    }
  }
  return 40;
}

function bounds(cells) {
  const b = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  for (const c of cells) {
    b.minX = Math.min(b.minX, c.x);
    b.minY = Math.min(b.minY, c.y);
    b.minZ = Math.min(b.minZ, c.z);
    b.maxX = Math.max(b.maxX, c.x);
    b.maxY = Math.max(b.maxY, c.y);
    b.maxZ = Math.max(b.maxZ, c.z);
  }
  return b;
}

function weighted(items, weights, rng) {
  let sum = 0;
  for (const w of weights) sum += w;
  let t = rng() * sum;
  for (let i = 0; i < items.length; i++) {
    t -= weights[i];
    if (t <= 0) return items[i];
  }
  return items[items.length - 1];
}

function shuffled(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

function unique(cells) {
  const map = new Map();
  for (const c of cells) {
    const x = c.x | 0;
    const y = c.y | 0;
    const z = c.z | 0;
    map.set(cellKey(x, y, z), { x, y, z });
  }
  return [...map.values()];
}

function box(w, h, d) {
  const cells = [];
  const x0 = -Math.floor(w / 2);
  const y0 = -Math.floor(h / 2);
  const z0 = -Math.floor(d / 2);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      for (let z = 0; z < d; z++) cells.push({ x: x0 + x, y: y0 + y, z: z0 + z });
    }
  }
  return cells;
}

function slab(w, d) {
  return box(w, 1, d);
}

function pyramid(base) {
  const cells = [];
  let y = 0;
  for (let s = base; s >= 1; s--) {
    const x0 = -Math.floor(s / 2);
    const z0 = -Math.floor(s / 2);
    for (let x = 0; x < s; x++) {
      for (let z = 0; z < s; z++) cells.push({ x: x0 + x, y, z: z0 + z });
    }
    y++;
  }
  return cells;
}

function stairs(steps, width) {
  const cells = [];
  for (let s = 0; s < steps; s++) {
    for (let y = 0; y <= s; y++) {
      for (let x = 0; x < width; x++) cells.push({ x, y, z: s });
    }
  }
  return cells;
}

function frame(n, depth) {
  const cells = [];
  const half = Math.floor(n / 2);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (x !== 0 && y !== 0 && x !== n - 1 && y !== n - 1) continue;
      for (let z = 0; z < depth; z++) cells.push({ x: x - half, y: y - half, z });
    }
  }
  return cells;
}

function plus(arm) {
  const cells = [];
  for (let i = -arm; i <= arm; i++) {
    cells.push({ x: i, y: 0, z: 0 });
    if (i !== 0) cells.push({ x: 0, y: 0, z: i });
  }
  return cells;
}

function well(n, h) {
  const cells = [];
  const x0 = -Math.floor(n / 2);
  const z0 = -Math.floor(n / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < n; x++) {
      for (let z = 0; z < n; z++) {
        const wall = x === 0 || z === 0 || x === n - 1 || z === n - 1;
        if (y === 0 || wall) cells.push({ x: x0 + x, y, z: z0 + z });
      }
    }
  }
  return cells;
}

function diamond(r) {
  const cells = [];
  for (let x = -r; x <= r; x++) {
    for (let y = -r; y <= r; y++) {
      for (let z = -r; z <= r; z++) {
        if (Math.abs(x) + Math.abs(y) + Math.abs(z) <= r) cells.push({ x, y, z });
      }
    }
  }
  return cells;
}

function cross(arm) {
  const cells = [];
  const seen = new Set();
  function add(x, y, z) {
    const k = cellKey(x, y, z);
    if (seen.has(k)) return;
    seen.add(k);
    cells.push({ x, y, z });
  }
  for (let i = -arm; i <= arm; i++) {
    add(i, 0, 0);
    add(0, i, 0);
    add(0, 0, i);
  }
  return cells;
}

function shell(n) {
  const max = n - 1;
  const cells = [];
  const x0 = -Math.floor(n / 2);
  const y0 = -Math.floor(n / 2);
  const z0 = -Math.floor(n / 2);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) {
      for (let z = 0; z < n; z++) {
        if (x === 0 || y === 0 || z === 0 || x === max || y === max || z === max) {
          cells.push({ x: x0 + x, y: y0 + y, z: z0 + z });
        }
      }
    }
  }
  return cells;
}

function ring() {
  const cells = [];
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) {
      if (Math.max(Math.abs(x), Math.abs(z)) === 2) cells.push({ x, y: 0, z });
    }
  }
  return cells;
}

function sculpture(rng, target, limit) {
  const cells = [{ x: 0, y: 0, z: 0 }];
  const set = new Set(["0,0,0"]);
  let guard = 0;
  while (cells.length < target && guard++ < target * 50) {
    const base = cells[Math.floor(rng() * cells.length)];
    const d = DIR_LIST[Math.floor(rng() * DIR_LIST.length)];
    const n = { x: base.x + d.x, y: base.y + d.y, z: base.z + d.z };
    if (Math.abs(n.x) > limit || Math.abs(n.y) > limit || Math.abs(n.z) > limit) continue;
    const k = cellKey(n.x, n.y, n.z);
    if (set.has(k)) continue;
    set.add(k);
    cells.push(n);
  }
  return cells;
}

function glyph(rows, depth) {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const cells = [];
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < rows[r].length; c++) {
      if (rows[r][c] !== "#") continue;
      for (let z = 0; z < depth; z++) {
        cells.push({
          x: c - Math.floor(w / 2),
          y: h - 1 - r - Math.floor(h / 2),
          z: z - Math.floor(depth / 2),
        });
      }
    }
  }
  return cells;
}
