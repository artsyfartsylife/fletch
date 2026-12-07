// Peaceful background music for Fletch, played on real recorded grand piano
// notes (Salamander Grand Piano by Alexander Holm, CC BY 3.0, in sounds/).
// Four slow pieces written for this game. Each bar is a chord played as a
// soft broken chord, with a simple tune on top. Each piece plays twice, then
// the next one starts, so the music keeps going quietly while you play.

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export function midi(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error("bad note " + name);
  return 12 * (Number(m[3]) + 1) + PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
}

// Bass note, then four chord notes for the broken chord.
export const CHORDS = {
  Cmaj7: [48, 55, 59, 64, 67],
  Am7: [45, 55, 60, 64, 67],
  Fmaj7: [41, 57, 60, 64, 69],
  Gadd9: [43, 55, 57, 62, 67],
  Em7: [40, 55, 59, 62, 67],
  Dmaj7: [38, 57, 61, 66, 69],
  Bm7: [47, 57, 62, 66, 69],
  Gmaj7: [43, 59, 62, 66, 71],
  Asus2: [45, 57, 59, 64, 69],
  Em9: [40, 59, 62, 66, 67],
  Dm7: [38, 57, 60, 65, 69],
  Bbmaj7: [46, 57, 62, 65, 69],
  Csus: [48, 55, 60, 65, 67],
  Gm7: [43, 58, 62, 65, 70],
  Dsus2: [38, 57, 62, 64, 69],
};

// Pattern: what plays on each eighth note of a bar, as indexes into the chord
// (0 = bass). An array plays notes together; null is a rest.
function piece(name, bpm, pattern, bars) {
  const rows = bars
    .trim()
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [chord, tune] = l.split(":");
      const tokens = tune.trim().split(/\s+/);
      if (tokens.length !== pattern.length) throw new Error(name + ": bar length " + l);
      return { chord: chord.trim(), tune: tokens.map((t) => (t === "-" ? null : midi(t))) };
    });
  for (const r of rows) if (!CHORDS[r.chord]) throw new Error(name + ": chord " + r.chord);
  return { name, bpm, pattern, bars: rows };
}

export const TRACKS = [
  piece(
    "Still Water",
    54,
    [0, 1, 2, 3, 4, 3, 2, 1],
    `
    Cmaj7: E5 - - - - - D5 -
    Am7: C5 - - - - - - -
    Fmaj7: A4 - - - C5 - - -
    Gadd9: D5 - - - - - - -
    Cmaj7: E5 - - - G5 - - -
    Em7: B4 - - - - - D5 -
    Fmaj7: C5 - - - A4 - - -
    Gadd9: G4 - - - - - - -
    Am7: C5 - - - E5 - - -
    Fmaj7: A5 - - - G5 - - -
    Cmaj7: G5 - - - E5 - - -
    Gadd9: D5 - - - - - - -
    Fmaj7: C5 - - - E5 - - -
    Em7: D5 - - - B4 - - -
    Fmaj7: A4 - - - - - G4 -
    Cmaj7: C5 - - - - - - -
    `,
  ),
  piece(
    "Slow Clouds",
    58,
    [0, 2, 4, 2, 3, 2, 4, 1],
    `
    Dmaj7: F#5 - - - E5 - - -
    Bm7: D5 - - - - - - -
    Gmaj7: B4 - - - D5 - - -
    Asus2: E5 - - - - - - -
    Dmaj7: A5 - - - F#5 - - -
    Gmaj7: G5 - - - F#5 - D5 -
    Em9: E5 - - - B4 - - -
    Asus2: A4 - - - - - - -
    Bm7: D5 - - - F#5 - - -
    Gmaj7: F#5 - - - D5 - - -
    Dmaj7: E5 - - - C#5 - - -
    Asus2: B4 - - - - - - -
    Gmaj7: B4 - - - D5 - - -
    Em9: F#5 - - - E5 - - -
    Asus2: E5 - - - - - - -
    Dmaj7: D5 - - - - - - -
    `,
  ),
  piece(
    "Lantern Light",
    56,
    [0, 2, 3, 4, 3, 2],
    `
    Fmaj7: A4 - - - C5 -
    Dm7: D5 - - - - -
    Bbmaj7: F5 - - - D5 -
    Csus: C5 - - - - -
    Fmaj7: E5 - - - F5 -
    Am7: E5 - - - C5 -
    Bbmaj7: D5 - - - A4 -
    Csus: G4 - - - - -
    Dm7: F5 - - - A5 -
    Bbmaj7: A5 - - - F5 -
    Gm7: D5 - - - Bb4 -
    Csus: C5 - - - - -
    Bbmaj7: D5 - - - F5 -
    Am7: E5 - - - C5 -
    Gm7: Bb4 - - - G4 -
    Fmaj7: A4 - - - - -
    `,
  ),
  piece(
    "Morning Field",
    60,
    [0, 1, 2, 4, 3, 2, 4, 2],
    `
    Gadd9: B4 - - - D5 - - -
    Cmaj7: E5 - - - - - - -
    Em7: G5 - - - E5 - - -
    Dsus2: D5 - - - - - - -
    Gadd9: B4 - - - A4 - - -
    Cmaj7: G4 - - - E5 - - -
    Am7: C5 - - - E5 - - -
    Dsus2: D5 - - - - - - -
    Em7: E5 - - - G5 - - -
    Cmaj7: G5 - - - E5 - - -
    Gadd9: D5 - - - B4 - - -
    Dsus2: A4 - - - - - - -
    Cmaj7: E5 - - - G5 - - -
    Am7: E5 - - - C5 - - -
    Dsus2: D5 - - - E5 - - -
    Gadd9: D5 - - - - - - -
    `,
  ),
];

export const SAMPLES = [39, 42, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78];
const MAX_VOICES = 20;
const MUSIC_VOL = 0.42;
const PLAYS_EACH = 2;

// Plays the pieces on the given AudioContext. Never throws into the game:
// notes that aren't loaded yet are simply skipped.
export function createMusic(ctx, out, base = "sounds/") {
  const buffers = new Map();
  let loading = null;
  let voices = [];
  let timer = null;
  let track = Math.floor(Math.random() * TRACKS.length);
  let plays = 0;
  let bar = 0;
  let slot = 0;
  let nextTime = 0;

  // A soft room around the piano so it sounds calm and far away.
  const bus = ctx.createGain();
  bus.gain.value = 0;
  const dry = ctx.createGain();
  dry.gain.value = 0.8;
  const wet = ctx.createGain();
  wet.gain.value = 0.35;
  bus.connect(dry);
  dry.connect(out);
  try {
    const verb = ctx.createConvolver();
    verb.buffer = roomImpulse(ctx, 2.8);
    bus.connect(verb);
    verb.connect(wet);
    wet.connect(out);
  } catch {
    /* no reverb here: dry piano is fine */
  }

  function load() {
    if (loading) return loading;
    const decode = (data) =>
      new Promise((resolve, reject) => {
        const p = ctx.decodeAudioData(data, resolve, reject);
        if (p && p.then) p.then(resolve, reject);
      });
    loading = Promise.allSettled(
      SAMPLES.map(async (m) => {
        const res = await fetch(base + "p" + m + ".mp3");
        if (!res.ok) throw new Error("missing sound");
        buffers.set(m, await decode(await res.arrayBuffer()));
      }),
    );
    return loading;
  }

  function note(m, at, vol, len) {
    let best = -1;
    let gap = 99;
    for (const s of buffers.keys()) {
      const d = Math.abs(s - m);
      if (d < gap) {
        gap = d;
        best = s;
      }
    }
    if (best < 0) return;
    const src = ctx.createBufferSource();
    src.buffer = buffers.get(best);
    src.playbackRate.value = Math.pow(2, (m - best) / 12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.setValueAtTime(vol, at + len);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len + 1.4);
    src.connect(g);
    g.connect(bus);
    src.start(at);
    src.stop(at + len + 1.45);
    voices.push({ src, g, end: at + len + 1.45 });
    const now = ctx.currentTime;
    voices = voices.filter((v) => v.end > now);
    while (voices.length > MAX_VOICES) fade(voices.shift(), now);
  }

  function fade(v, now) {
    try {
      v.g.gain.cancelScheduledValues(now);
      v.g.gain.setTargetAtTime(0.0001, now, 0.05);
      v.src.stop(now + 0.3);
    } catch {
      /* already stopped */
    }
  }

  // A touch of human feel: notes land a hair early or late, a little softer
  // or louder, like someone playing gently.
  const sway = () => (Math.random() - 0.5) * 0.024;
  const touch = (v) => v * (0.88 + Math.random() * 0.2);

  function playSlot(t) {
    const tr = TRACKS[track];
    const row = tr.bars[bar];
    const ch = CHORDS[row.chord];
    const step = 30 / tr.bpm;
    const p = tr.pattern[slot];
    if (p != null) {
      for (const k of [].concat(p)) {
        note(ch[k], t + Math.max(0, sway()), touch(k === 0 ? 0.2 : 0.09), step * (k === 0 ? 4 : 2));
      }
    }
    const m = row.tune[slot];
    if (m != null) {
      let len = 1;
      while (slot + len < row.tune.length && row.tune[slot + len] == null) len++;
      note(m, t + Math.max(0, sway()), touch(0.16), step * len * 0.95);
    }
  }

  function tick() {
    if (!buffers.size || ctx.state !== "running") return;
    try {
      if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.08;
      while (nextTime < ctx.currentTime + 0.4) {
        playSlot(nextTime);
        const tr = TRACKS[track];
        nextTime += 30 / tr.bpm;
        slot++;
        if (slot >= tr.pattern.length) {
          slot = 0;
          bar++;
          if (bar >= tr.bars.length) {
            bar = 0;
            plays++;
            if (plays >= PLAYS_EACH) {
              plays = 0;
              track = (track + 1) % TRACKS.length;
              // a short breath between pieces
              nextTime += 2;
            }
          }
        }
      }
    } catch {
      /* keep the game going */
    }
  }

  return {
    load,
    get playing() {
      return !!timer;
    },
    start() {
      load();
      if (timer) return;
      const now = ctx.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(MUSIC_VOL, now + 2.5);
      nextTime = 0;
      timer = setInterval(tick, 80);
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
      const now = ctx.currentTime;
      try {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(bus.gain.value, now);
        bus.gain.linearRampToValueAtTime(0, now + 0.6);
      } catch {
        /* ignore */
      }
      for (const v of voices) {
        try {
          v.src.stop(now + 0.7);
        } catch {
          /* already stopped */
        }
      }
      voices = [];
    },
  };
}

function roomImpulse(ctx, seconds) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3) * 0.5;
    }
  }
  return buf;
}
