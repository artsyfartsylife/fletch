import { createView } from "./render.js";
import { attachPointers } from "./input.js";
import { createAudio, vibrate } from "./audio.js";
import { loadSave, writeSave } from "./storage.js";
import {
  bestHint,
  cellKey,
  freeBlocks,
  getLevel,
  moodFor,
  moodLabel,
  nearestEasy,
  starsFor,
  tryRemove,
} from "./levels.js";

const VERSION = "fletch-3";
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

const els = {
  boot: document.getElementById("boot"),
  kicker: document.getElementById("kicker"),
  name: document.getElementById("level-name"),
  mood: document.getElementById("mood"),
  easier: document.getElementById("btn-easier"),
  left: document.getElementById("left-num"),
  bumps: document.getElementById("bump-num"),
  bumpLabel: document.getElementById("bump-label"),
  undo: document.getElementById("btn-undo"),
  hint: document.getElementById("btn-hint"),
  mute: document.getElementById("btn-mute"),
  muteLabel: document.getElementById("mute-label"),
  music: document.getElementById("btn-music"),
  musicLabel: document.getElementById("music-label"),
  intro: document.getElementById("intro"),
  win: document.getElementById("win"),
  winKicker: document.getElementById("win-kicker"),
  winTitle: document.getElementById("win-title"),
  winStars: document.getElementById("win-stars"),
  winNote: document.getElementById("win-note"),
  next: document.getElementById("btn-next"),
  strict: document.getElementById("strict"),
  strictNote: document.getElementById("strict-note"),
  levels: document.getElementById("levels"),
  grid: document.getElementById("grid"),
  lede: document.getElementById("levels-lede"),
  strictBtn: document.getElementById("btn-strict"),
  strictValue: document.getElementById("strict-value"),
  reset: document.getElementById("btn-reset"),
  view: document.getElementById("view"),
};

const audio = createAudio();
const view = createView(els.view, { reduced });

const state = {
  number: 1,
  level: null,
  remaining: [],
  undo: [],
  bumps: 0,
  won: false,
  strictWaived: false,
};

let listLimit = 36;
let listFilter = "all";
let resetArmed = false;

function saveNow(mutator) {
  const save = loadSave();
  mutator(save);
  writeSave(save);
  return save;
}

function blockKey(b) {
  return cellKey(b.x, b.y, b.z);
}

function startLevel(n, resume) {
  closeSheet(els.win);
  closeSheet(els.strict);
  const level = getLevel(n);
  state.number = level.number;
  state.level = level;
  state.won = false;
  state.bumps = resume?.bumps || 0;
  state.strictWaived = !!resume?.strictWaived;
  const removed = new Set();
  if (resume?.undo) {
    for (const b of resume.undo) {
      if (b && DIRS_OK(b) && level.blocks.some((x) => blockKey(x) === blockKey(b))) removed.add(blockKey(b));
    }
  }
  state.undo = (resume?.undo || [])
    .filter((b) => b && removed.has(blockKey(b)))
    .map((b) => ({ x: b.x, y: b.y, z: b.z, dir: b.dir }));
  state.remaining = level.blocks.filter((b) => !removed.has(blockKey(b))).map((b) => ({ ...b }));
  view.setLevel(level.blocks, removed, level.view);
  if (!state.remaining.length) {
    state.remaining = level.blocks.map((b) => ({ ...b }));
    state.undo = [];
    view.setLevel(level.blocks, new Set(), level.view);
  }
  paint();
  saveNow((save) => {
    save.current = level.number;
    save.resume = snapshotResume();
  });
}

function DIRS_OK(b) {
  return b.dir === "+x" || b.dir === "-x" || b.dir === "+y" || b.dir === "-y" || b.dir === "+z" || b.dir === "-z";
}

function snapshotResume() {
  if (state.won) return null;
  return {
    level: state.number,
    bumps: state.bumps,
    strictWaived: state.strictWaived,
    undo: state.undo.map((b) => ({ x: b.x, y: b.y, z: b.z, dir: b.dir })),
  };
}

function paint() {
  const level = state.level;
  const mood = level.mood;
  els.kicker.textContent = "Level " + level.number;
  els.name.textContent = level.name;
  els.mood.textContent = moodLabel(mood);
  els.mood.className = "pill " + mood;
  els.easier.hidden = mood === "easy";
  els.left.textContent = String(state.remaining.length);
  els.bumps.textContent = String(state.bumps);
  const par = level.par;
  if (level.mood === "hard" && par != null) {
    els.bumpLabel.textContent = "/ " + par + " mistakes";
  } else {
    els.bumpLabel.textContent = par == null ? "bumps" : "bumps · par " + par;
  }
  els.bumps.classList.toggle("over", par != null && state.bumps > par);
  els.undo.disabled = state.undo.length === 0 || state.won;
  els.hint.disabled = state.won || freeBlocks(state.remaining).length === 0;
  const save = loadSave();
  els.mute.setAttribute("aria-pressed", save.muted ? "true" : "false");
  els.muteLabel.textContent = save.muted ? "Muted" : "Sound";
  els.music.setAttribute("aria-pressed", save.music ? "true" : "false");
  els.musicLabel.textContent = save.music ? "Music" : "No music";
  els.strictBtn.setAttribute("aria-checked", save.strict ? "true" : "false");
  els.strictValue.textContent = save.strict ? "On" : "Off";
}

function freeKeySet() {
  return new Set(freeBlocks(state.remaining).map(blockKey));
}

function showMiss(x, y) {
  const pip = document.getElementById("miss");
  if (!pip) return;
  pip.style.left = x + "px";
  pip.style.top = y + "px";
  pip.classList.remove("show");
  void pip.offsetWidth;
  pip.classList.add("show");
}

function onTap(x, y) {
  if (state.won || sheetOpen(els.intro) || sheetOpen(els.levels) || sheetOpen(els.win)) return;
  audio.unlock();
  view.clearHover();
  const key = view.pick(x, y, freeKeySet(), true);
  if (!key) return;
  const result = tryRemove(state.remaining, key);
  if (!result.ok) {
    if (result.reason === "blocked") {
      state.bumps += 1;
      audio.bump();
      vibrate(12);
      view.bump(result.block);
      showMiss(x, y);
      paint();
      persist();
      const save = loadSave();
      const par = state.level.par;
      const hardBudget = state.level.mood === "hard";
      const punish = state.level.mood !== "easy" && (hardBudget || save.strict);
      if (punish && par != null && state.bumps > par && !state.strictWaived) openStrict();
    }
    return;
  }
  state.remaining = result.remaining;
  state.undo.push({ ...result.block });
  audio.pop(state.remaining.length, state.level.blocks.length);
  const flying = result.block;
  view.fly(flying, () => {
    if (state.remaining.length === 0 && view.flights() === 0 && !state.won) win();
  });
  paint();
  persist();
  if (state.remaining.length === 0 && view.flights() === 0) win();
}

function persist() {
  saveNow((save) => {
    save.current = state.number;
    save.resume = snapshotResume();
  });
}

function win() {
  if (state.won) return;
  state.won = true;
  const bumps = state.bumps;
  const stars = starsFor(state.number, bumps, state.level.par);
  const nextMood = moodFor(state.number + 1);
  saveNow((save) => {
    const prev = save.cleared[state.number];
    if (!prev || stars > prev.stars || (stars === prev.stars && bumps < prev.bumps)) {
      save.cleared[state.number] = { stars, bumps };
    }
    save.unlocked = Math.max(save.unlocked || 1, state.number + 1);
    save.current = state.number + 1;
    save.resume = null;
    save.introSeen = true;
  });
  audio.win();
  vibrate([8, 30, 12]);
  els.winKicker.textContent = "Level " + state.number + " · " + state.level.name;
  els.winTitle.textContent = "All clear";
  els.winStars.innerHTML = starRow(stars, 28);
  const par = state.level.par;
  const parText = par == null ? "" : " · par " + par;
  let note = bumps === 0 ? "No bumps." : bumps + " bump" + (bumps === 1 ? "" : "s") + parText + ".";
  if (nextMood === "easy" && state.level.mood !== "easy") note += " Next one eases off.";
  else if (nextMood === "hard") note += " Next one is tricky — you can skip to an easy level.";
  els.winNote.textContent = note;
  els.next.textContent = nextMood === "easy" ? "Next · Easy" : "Next · " + moodLabel(nextMood);
  openSheet(els.win);
  confetti();
  paint();
}

function undo() {
  if (state.won || !state.undo.length) return;
  const block = state.undo.pop();
  state.remaining = state.remaining.concat(block);
  view.restore(block);
  audio.undo();
  paint();
  persist();
}

function hint() {
  if (state.won) return;
  const block = bestHint(state.remaining);
  if (!block) return;
  view.showHint(blockKey(block));
  audio.hint();
}

function restart() {
  startLevel(state.number, null);
  saveNow((save) => {
    save.resume = null;
    save.current = state.number;
  });
}

function goEasier() {
  const n = nearestEasy(state.number);
  startLevel(n, null);
}

function openStrict() {
  const par = state.level.par;
  els.strictNote.textContent = "Par for this level is " + par + " bumps. You can retry, or keep going.";
  openSheet(els.strict);
}

function sheetOpen(el) {
  return el.classList.contains("open");
}

function openSheet(el) {
  el.classList.add("open");
}

function closeSheet(el) {
  el.classList.remove("open");
}

function starRow(filled, size) {
  let html = "";
  for (let i = 0; i < 3; i++) {
    const on = i < filled;
    html += `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path fill="${on ? "#e0a31a" : "none"}" stroke="${on ? "#e0a31a" : "#c8b8a4"}" stroke-width="1.6" d="M12 3.2l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6L12 15.8 6.9 18.4 8.1 12.8 3.9 9l5.6-.6L12 3.2z"/></svg>`;
  }
  return html;
}

function renderLevels() {
  const save = loadSave();
  const cleared = Object.keys(save.cleared).length;
  els.lede.textContent = cleared
    ? cleared + " cleared · tricky rounds come and go"
    : "Big blocks. Tap the ones that can leave.";
  const items = [];
  let n = 1;
  while (items.length < listLimit && n < 400) {
    if (listFilter === "all" || moodFor(n) === listFilter) items.push(n);
    n++;
  }
  els.grid.innerHTML = "";
  for (const num of items) {
    const level = getLevel(num);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lvl" + (num === state.number ? " current" : "");
    btn.dataset.level = String(num);
    const record = save.cleared[num];
    btn.innerHTML = `<span class="n">${num}</span><span class="m">${moodLabel(level.mood)}</span><span class="mini">${record ? starRow(record.stars, 10) : ""}</span>`;
    btn.addEventListener("click", () => {
      audio.tap();
      closeSheet(els.levels);
      if (num === state.number && !state.won) return;
      startLevel(num, null);
    });
    els.grid.appendChild(btn);
  }
  const current = els.grid.querySelector(".current");
  current?.scrollIntoView({ block: "center" });
}

function confetti() {
  if (reduced) return;
  const layer = document.createElement("div");
  layer.className = "confetti";
  const colors = ["#d86a4e", "#2f8f82", "#e0a31a", "#6e5aa8", "#3f74d4", "#c44e7e"];
  for (let i = 0; i < 26; i++) {
    const bit = document.createElement("i");
    bit.style.left = Math.random() * 100 + "%";
    bit.style.background = colors[i % colors.length];
    bit.style.animationDelay = Math.random() * 0.15 + "s";
    layer.appendChild(bit);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 1300);
}

function boot() {
  const save = loadSave();
  audio.setMuted(save.muted);
  audio.setMusic(save.music);
  let resume = null;
  if (save.resume && save.resume.level) resume = save.resume;
  const start = resume?.level || save.current || 1;
  try {
    startLevel(start, resume && resume.level === start ? resume : null);
  } catch (err) {
    els.boot.textContent = "This puzzle needs WebGL.";
    console.error(err);
    return;
  }
  els.boot.classList.add("gone");
  if (!save.introSeen) openSheet(els.intro);
  window.__FLETCH = api;
}

const api = {
  ready: true,
  version: VERSION,
  getState() {
    view.settle();
    return {
      level: state.number,
      name: state.level?.name,
      mood: state.level?.mood,
      left: state.remaining.length,
      bumps: state.bumps,
      won: state.won,
      blockPx: view.blockPx(),
      blocks: state.remaining.map((b) => {
        const key = blockKey(b);
        const pos = view.project(key);
        const free = freeBlocks(state.remaining).some((f) => blockKey(f) === key);
        return { key, x: b.x, y: b.y, z: b.z, dir: b.dir, free, sx: pos?.x, sy: pos?.y };
      }),
    };
  },
  load(n) {
    startLevel(n, null);
    view.settle();
  },
  settle() {
    view.settle();
  },
  view: () => view.snapshot(),
};

document.getElementById("btn-play").addEventListener("click", () => {
  audio.unlock();
  audio.tap();
  saveNow((save) => {
    save.introSeen = true;
  });
  closeSheet(els.intro);
});

document.getElementById("btn-levels").addEventListener("click", () => {
  audio.tap();
  renderLevels();
  openSheet(els.levels);
});

document.getElementById("btn-close-levels").addEventListener("click", () => closeSheet(els.levels));
document.getElementById("btn-win-levels").addEventListener("click", () => {
  closeSheet(els.win);
  renderLevels();
  openSheet(els.levels);
});

els.easier.addEventListener("click", () => {
  audio.tap();
  goEasier();
});

document.getElementById("btn-restart").addEventListener("click", () => {
  audio.tap();
  restart();
});

els.undo.addEventListener("click", () => undo());
els.hint.addEventListener("click", () => hint());

els.mute.addEventListener("click", () => {
  audio.unlock();
  const save = saveNow((data) => {
    data.muted = !data.muted;
  });
  audio.setMuted(save.muted);
  if (!save.muted) audio.tap();
  paint();
});

els.music.addEventListener("click", () => {
  const save = saveNow((data) => {
    data.music = !data.music;
  });
  audio.setMusic(save.music);
  audio.unlock();
  audio.tap();
  paint();
});

els.next.addEventListener("click", () => {
  audio.tap();
  closeSheet(els.win);
  startLevel(state.number + 1, null);
});

document.getElementById("btn-replay").addEventListener("click", () => {
  audio.tap();
  closeSheet(els.win);
  restart();
});

document.getElementById("btn-strict-retry").addEventListener("click", () => {
  closeSheet(els.strict);
  restart();
});

document.getElementById("btn-strict-keep").addEventListener("click", () => {
  state.strictWaived = true;
  closeSheet(els.strict);
  persist();
});

document.getElementById("filters").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-filter]");
  if (!btn) return;
  listFilter = btn.dataset.filter;
  document.querySelectorAll("#filters button").forEach((el) => {
    el.setAttribute("aria-pressed", el === btn ? "true" : "false");
  });
  renderLevels();
});

els.strictBtn.addEventListener("click", () => {
  const save = saveNow((data) => {
    data.strict = !data.strict;
  });
  audio.tap();
  paint();
  if (!save.strict) state.strictWaived = false;
});

document.getElementById("btn-how").addEventListener("click", () => {
  closeSheet(els.levels);
  openSheet(els.intro);
});

els.reset.addEventListener("click", () => {
  if (!resetArmed) {
    resetArmed = true;
    els.reset.textContent = "Tap again to erase";
    setTimeout(() => {
      resetArmed = false;
      els.reset.textContent = "Reset progress";
    }, 2500);
    return;
  }
  const { muted, music } = loadSave();
  writeSave({
    unlocked: 1,
    current: 1,
    cleared: {},
    muted,
    music,
    strict: false,
    introSeen: true,
    resume: null,
  });
  resetArmed = false;
  els.reset.textContent = "Reset progress";
  closeSheet(els.levels);
  startLevel(1, null);
});

document.getElementById("btn-more").addEventListener("click", () => {
  listLimit += 24;
  renderLevels();
});

attachPointers(els.view, {
  onDown(x, y) {
    audio.unlock();
    view.touch();
    els.view.classList.add("dragging");
    if (!sheetOpen(els.intro) && !sheetOpen(els.levels)) view.hover(x, y, freeKeySet());
  },
  onHover(x, y) {
    if (!sheetOpen(els.intro) && !sheetOpen(els.levels)) view.hover(x, y, freeKeySet());
  },
  onDrag(dx, dy) {
    view.clearHover();
    view.orbit(dx, dy);
  },
  onFling(vx, vy) {
    view.fling(vx, vy);
    view.clearHover();
    els.view.classList.remove("dragging");
  },
  onPinch(scale) {
    view.clearHover();
    view.zoomBy(1 / scale);
  },
  onPan(dx, dy) {
    view.clearHover();
    view.pan(dx, dy);
  },
  onTap(x, y) {
    els.view.classList.remove("dragging");
    onTap(x, y);
  },
});

els.view.addEventListener("wheel", (e) => {
  e.preventDefault();
  view.zoomBy(e.deltaY > 0 ? 1.07 : 0.94);
}, { passive: false });

els.view.addEventListener("pointerup", () => els.view.classList.remove("dragging"));
els.view.addEventListener("pointercancel", () => els.view.classList.remove("dragging"));

window.addEventListener("keydown", (e) => {
  if (e.key === "u" || e.key === "U") undo();
  else if (e.key === "h" || e.key === "H") hint();
  else if (e.key === "r" || e.key === "R") restart();
  else if (e.key === "m" || e.key === "M") els.mute.click();
  else if (e.key === "Escape") {
    closeSheet(els.levels);
    closeSheet(els.intro);
  } else if (e.key === "ArrowLeft") view.nudge(0.12, 0);
  else if (e.key === "ArrowRight") view.nudge(-0.12, 0);
  else if (e.key === "ArrowUp") view.nudge(0, -0.08);
  else if (e.key === "ArrowDown") view.nudge(0, 0.08);
  else if (e.key === "[") view.zoomBy(1.08);
  else if (e.key === "]") view.zoomBy(0.92);
});

document.addEventListener("touchmove", (e) => {
  if (e.target.closest("[data-scroll]")) return;
  e.preventDefault();
}, { passive: false });

document.addEventListener("gesturestart", (e) => e.preventDefault(), { passive: false });
document.addEventListener("gesturechange", (e) => e.preventDefault(), { passive: false });
window.addEventListener("contextmenu", (e) => e.preventDefault());

if ("serviceWorker" in navigator) {
  const had = !!navigator.serviceWorker.controller;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js?v=" + VERSION).then((reg) => {
      reg.addEventListener("updatefound", () => {
        const worker = reg.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "activated" && had) location.reload();
        });
      });
    }).catch(() => {});
  });
}

try {
  boot();
} catch (err) {
  els.boot.textContent = "This puzzle needs WebGL.";
  console.error(err);
}
