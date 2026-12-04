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
  for (let i = 0; i < 80; i++) {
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
  return getLevel(n).mood;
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
  const level = makeLevel(id);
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
  if (mood === "easy") return Math.max(12, Math.round(count * 0.4));
  if (mood === "medium") return Math.max(8, Math.round(count * 0.16));
  return Math.max(6, Math.round(count * 0.07));
}

const KINDS = [
  { id: "block", name: "Block", view: { theta: 0.62, phi: 1.0 } },
  { id: "pyramid", name: "Pyramid", view: { theta: 0.55, phi: 0.92 } },
  { id: "ell", name: "Ell", view: { theta: 0.72, phi: 1.05 } },
  { id: "tee", name: "Tee", view: { theta: 0.42, phi: 1.02 } },
  { id: "plus", name: "Plus", view: { theta: 0.5, phi: 0.95 } },
  { id: "tower", name: "Tower", view: { theta: 0.78, phi: 1.12 } },
  { id: "ring", name: "Ring", view: { theta: 0.48, phi: 0.86 } },
  { id: "stairs", name: "Stairs", view: { theta: 0.84, phi: 1.06 } },
  { id: "well", name: "Well", view: { theta: 0.52, phi: 0.84 } },
];

function makeLevel(n) {
  const mood = WAVE[(n - 1) % WAVE.length];
  const rng = mulberry32(n * 10007 + 91);
  const target = targetCount(n, mood);
  const shape = cluster(target, mood, rng, n);
  const blocks = assignArrows(shape.cells, rng, mood);
  return finalize(n, shape.name, mood, blocks, shape.view);
}

function targetCount(n, mood) {
  let lo;
  let hi;
  if (n <= 8) {
    lo = 60;
    hi = 90;
  } else if (n <= 28) {
    lo = 120;
    hi = 200;
  } else {
    lo = 180;
    hi = 250;
  }
  const moodT = mood === "easy" ? 0.18 : mood === "medium" ? 0.52 : 0.88;
  const ramp = ((n * 3) % 5) / 4;
  const t = Math.min(1, moodT * 0.72 + ramp * 0.28);
  return Math.round(Math.min(250, lo + (hi - lo) * t));
}

function cluster(target, mood, rng, n) {
  const shift = mood === "hard" ? 4 : mood === "medium" ? 2 : 0;
  const kind = KINDS[(n * 2 + shift) % KINDS.length];
  const thick = mood === "hard" ? 4 + Math.floor(rng() * 2) : 3 + (rng() < 0.6 ? 0 : 1);
  const made = makeKind(kind.id, target, thick);
  const boxed = sizedBox(target, thick);
  const madeErr = made ? Math.abs(made.length - target) : Infinity;
  const boxErr = Math.abs(boxed.length - target);
  if (made && made.length >= 48 && made.length <= 250 && minSpan(made) >= 3 && madeErr <= boxErr + target * 0.14) {
    return { cells: made, name: kind.name, view: kind.view };
  }
  return { cells: boxed, name: "Block", view: KINDS[0].view };
}

function makeKind(id, target, thick) {
  if (id === "block") return sizedBox(target, thick);
  if (id === "pyramid") return closest(target, pyramidVariants(thick));
  if (id === "ell") return closest(target, ellVariants(thick));
  if (id === "tee") return closest(target, teeVariants(thick));
  if (id === "plus") return closest(target, plusVariants(thick));
  if (id === "tower") return closest(target, towerVariants(thick));
  if (id === "ring") return closest(target, ringVariants(thick));
  if (id === "stairs") return closest(target, stairVariants());
  if (id === "well") return closest(target, wellVariants(thick));
  return null;
}

function closest(target, lists) {
  let best = null;
  let err = Infinity;
  for (const cells of lists) {
    if (!cells || cells.length < 48 || cells.length > 250) continue;
    if (minSpan(cells) < 3) continue;
    const e = Math.abs(cells.length - target);
    if (e < err) {
      err = e;
      best = cells;
    }
  }
  return best;
}

function minSpan(cells) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (const c of cells) {
    minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
    minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
    minZ = Math.min(minZ, c.z); maxZ = Math.max(maxZ, c.z);
  }
  return Math.min(maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1);
}

function sizedBox(target, thick) {
  let best = null;
  let err = Infinity;
  const t = Math.min(250, target);
  for (let w = 4; w <= 14; w++) {
    for (let d = 4; d <= 14; d++) {
      const count = w * thick * d;
      if (count > 250 || count < 48) continue;
      const e = Math.abs(count - t);
      if (e < err) {
        err = e;
        best = box(w, thick, d);
      }
    }
  }
  return best || box(4, 3, 4);
}

function pyramidVariants(thick) {
  const out = [];
  const height = Math.min(5, Math.max(3, thick));
  for (let base = height; base <= 12; base++) out.push(pyramid(base, height));
  return out;
}

function ellVariants(thick) {
  const out = [];
  for (let arm = 6; arm <= 14; arm++) {
    for (let bar = 3; bar <= Math.min(5, thick); bar++) out.push(ell(arm, bar, thick));
  }
  return out;
}

function teeVariants(thick) {
  const out = [];
  for (let span = 7; span <= 14; span++) {
    for (let bar = 3; bar <= Math.min(5, thick); bar++) out.push(tee(span, bar, thick));
  }
  return out;
}

function plusVariants(thick) {
  const out = [];
  for (let span = 7; span <= 15; span++) {
    for (let bar = 3; bar <= Math.min(5, thick); bar++) out.push(plusShape(span, bar, thick));
  }
  return out;
}

function towerVariants(thick) {
  const out = [];
  const side = Math.min(5, Math.max(3, thick));
  for (let h = side; h <= 14; h++) out.push(box(side, h, side));
  return out;
}

function ringVariants(thick) {
  const out = [];
  for (let outer = 7; outer <= 14; outer++) {
    for (let wall = 2; wall <= 3; wall++) {
      if (outer - 2 * wall < 2) continue;
      out.push(ring(outer, wall, Math.min(5, thick)));
    }
  }
  return out;
}

function stairVariants() {
  const out = [];
  for (let steps = 4; steps <= 10; steps++) {
    for (let width = 3; width <= 8; width++) out.push(stairs(steps, width));
  }
  return out;
}

function wellVariants(thick) {
  const out = [];
  const h = Math.min(5, Math.max(3, thick));
  for (let n = 6; n <= 12; n++) out.push(well(n, h));
  return out;
}

function assignArrows(cells, rng, mood) {
  const list = unique(cells);
  const bbox = bounds(list);
  const remaining = new Map(list.map((c) => [cellKey(c.x, c.y, c.z), c]));
  const occ = new Set(remaining.keys());
  const original = new Set(occ);
  const used = { "+x": 0, "-x": 0, "+y": 0, "-y": 0, "+z": 0, "-z": 0 };
  const assigned = [];

  while (remaining.size) {
    const exposed = [];
    for (const c of remaining.values()) {
      const dirs = DIR_LIST.filter((d) => pathClear(c.x, c.y, c.z, d, occ));
      if (dirs.length) exposed.push({ c, dirs });
    }
    if (!exposed.length) throw new Error("Shape has no exposed block");
    const batch = chooseBatch(exposed, mood, rng, original, occ);
    for (const item of batch) {
      item.chosen = chooseDir(item.c, item.dirs, used, rng, mood, bbox, original, occ);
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

function chooseBatch(exposed, mood, rng, original, occ) {
  const dependent = [];
  const fresh = [];
  for (const item of exposed) {
    const locked = item.dirs.filter((d) => dependence(item.c, d, original, occ) > 0);
    if (locked.length) dependent.push({ c: item.c, dirs: locked });
    else fresh.push(item);
  }
  if (dependent.length) {
    const frac = mood === "easy" ? 0.5 : mood === "medium" ? 0.3 : 0.18;
    const floor = mood === "easy" ? 4 : mood === "medium" ? 3 : 2;
    const n = Math.min(dependent.length, Math.max(floor, Math.round(dependent.length * frac)));
    const pool = mood === "hard"
      ? dependent.slice().sort((a, b) => a.dirs.length - b.dirs.length).slice(0, Math.max(n * 2, n))
      : dependent;
    return shuffled(pool, rng).slice(0, n);
  }
  const keys = mood === "easy" ? 8 : mood === "medium" ? 5 : 4;
  return shuffled(fresh, rng).slice(0, Math.min(fresh.length, keys));
}

function chooseDir(cell, dirs, used, rng, mood, bbox, original, occ) {
  const scored = dirs.map((d) => ({ d, dep: dependence(cell, d, original, occ) }));
  const locked = scored.filter((s) => s.dep > 0);
  let pool;
  if (!locked.length) {
    let best = Infinity;
    for (const d of dirs) best = Math.min(best, exitSteps(cell, d, bbox));
    pool = dirs.filter((d) => exitSteps(cell, d, bbox) <= best + (mood === "hard" ? 2 : 0));
  } else if (mood === "hard") {
    const max = Math.max(...locked.map((s) => s.dep));
    pool = locked.filter((s) => s.dep >= max - 1).map((s) => s.d);
  } else if (mood === "medium") {
    pool = locked.map((s) => s.d);
  } else {
    const mild = locked.filter((s) => s.dep <= 2);
    pool = (mild.length ? mild : locked).map((s) => s.d);
  }
  return weighted(
    pool,
    pool.map((d) => 1 / (1 + used[d.id])),
    rng,
  );
}

function dependence(cell, dir, original, occ) {
  let n = 0;
  let cx = cell.x + dir.x;
  let cy = cell.y + dir.y;
  let cz = cell.z + dir.z;
  for (let i = 0; i < 48; i++) {
    const key = cellKey(cx, cy, cz);
    if (!original.has(key)) break;
    if (!occ.has(key)) n++;
    cx += dir.x;
    cy += dir.y;
    cz += dir.z;
  }
  return n;
}

function exitSteps(cell, dir, bbox) {
  let cx = cell.x;
  let cy = cell.y;
  let cz = cell.z;
  for (let n = 1; n <= 48; n++) {
    cx += dir.x;
    cy += dir.y;
    cz += dir.z;
    if (cx < bbox.minX || cx > bbox.maxX || cy < bbox.minY || cy > bbox.maxY || cz < bbox.minZ || cz > bbox.maxZ) {
      return n;
    }
  }
  return 48;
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

function pyramid(base, height) {
  const cells = [];
  for (let layer = 0; layer < height; layer++) {
    const s = base - layer;
    const x0 = -Math.floor(s / 2);
    const z0 = -Math.floor(s / 2);
    for (let x = 0; x < s; x++) {
      for (let z = 0; z < s; z++) cells.push({ x: x0 + x, y: layer, z: z0 + z });
    }
  }
  return cells;
}

function ell(arm, bar, depth) {
  const cells = [];
  for (let y = 0; y < depth; y++) {
    for (let x = 0; x < arm; x++) {
      for (let z = 0; z < bar; z++) cells.push({ x, y, z });
    }
    for (let z = bar; z < arm; z++) {
      for (let x = 0; x < bar; x++) cells.push({ x, y, z });
    }
  }
  return cells;
}

function tee(span, bar, depth) {
  const cells = [];
  const stem = Math.max(bar, Math.floor(span * 0.7));
  const x0 = Math.floor((span - bar) / 2);
  for (let y = 0; y < depth; y++) {
    for (let x = 0; x < span; x++) {
      for (let z = 0; z < bar; z++) cells.push({ x, y, z });
    }
    for (let z = bar; z < bar + stem; z++) {
      for (let x = x0; x < x0 + bar; x++) cells.push({ x, y, z });
    }
  }
  return cells;
}

function plusShape(span, bar, depth) {
  const cells = [];
  const start = Math.floor((span - bar) / 2);
  const seen = new Set();
  function add(x, y, z) {
    const k = cellKey(x, y, z);
    if (seen.has(k)) return;
    seen.add(k);
    cells.push({ x, y, z });
  }
  for (let y = 0; y < depth; y++) {
    for (let x = 0; x < span; x++) {
      for (let z = start; z < start + bar; z++) add(x, y, z);
    }
    for (let z = 0; z < span; z++) {
      for (let x = start; x < start + bar; x++) add(x, y, z);
    }
  }
  return cells;
}

function ring(outer, wall, depth) {
  const cells = [];
  for (let y = 0; y < depth; y++) {
    for (let x = 0; x < outer; x++) {
      for (let z = 0; z < outer; z++) {
        const hole = x >= wall && x < outer - wall && z >= wall && z < outer - wall;
        if (!hole) cells.push({ x, y, z });
      }
    }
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

function well(n, h) {
  const cells = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < n; x++) {
      for (let z = 0; z < n; z++) {
        const wall = x < 2 || z < 2 || x >= n - 2 || z >= n - 2;
        if (y < 2 || wall) cells.push({ x, y, z });
      }
    }
  }
  return cells;
}
