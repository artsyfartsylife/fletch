import { createMusic } from "./music.js";

export function createAudio() {
  let ctx = null;
  let master = null;
  let noise = null;
  let muted = false;
  let musicOn = true;
  let music = null;

  function ensure() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    // "playback" lets the game play out loud on the iPhone speaker even
    // with the silent switch on, and keeps going when AirPods disconnect.
    try {
      if (navigator.audioSession) navigator.audioSession.type = "playback";
    } catch {
      /* older Safari */
    }
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);
    try {
      music = createMusic(ctx, ctx.destination);
    } catch {
      music = null;
    }
    // When iOS pauses the audio (AirPods unplugged, a call, Siri), try to pick
    // it back up. If iOS wants a touch first, the next tap does it.
    ctx.onstatechange = () => {
      if (ctx.state !== "running" && document.visibilityState === "visible") wake();
    };
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
        navigator.mediaDevices.addEventListener("devicechange", () => setTimeout(wake, 300));
      }
    } catch {
      /* ignore */
    }
    const len = Math.floor(ctx.sampleRate * 0.2);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return true;
  }

  function envGain(start, value, dur) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(value, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    g.connect(master);
    return g;
  }

  function tone(freq, dur, type, value, slide) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t + dur);
    o.connect(envGain(t, value, dur));
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function whoosh(dur, freq) {
    if (!ctx || !noise) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.4), t + dur);
    filter.Q.value = 0.7;
    const g = envGain(t, 0.05, dur);
    src.connect(filter);
    filter.connect(g);
    src.start(t);
    src.stop(t + dur);
  }

  function wake() {
    if (!ctx || document.visibilityState !== "visible") return;
    if (ctx.state !== "running") {
      try {
        const p = ctx.resume();
        if (p && p.catch) p.catch(() => {});
      } catch {
        /* wait for the next tap */
      }
    }
    if (music && musicOn && !music.playing) music.start();
  }

  document.addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.visibilityState === "hidden") {
      if (music) music.stop();
      try {
        const p = ctx.suspend();
        if (p && p.catch) p.catch(() => {});
      } catch {
        /* ignore */
      }
    } else {
      wake();
    }
  });
  window.addEventListener("pageshow", () => wake());

  return {
    unlock() {
      if (!ensure()) return;
      wake();
    },
    setMusic(value) {
      musicOn = !!value;
      if (!music) return;
      if (musicOn) wake();
      else music.stop();
    },
    get musicOn() {
      return musicOn;
    },
    setMuted(value) {
      muted = !!value;
      if (master) master.gain.value = muted ? 0 : 0.85;
    },
    get muted() {
      return muted;
    },
    pop(left, total) {
      if (!ensure() || muted) return;
      const rise = 1 - (total ? left / total : 0);
      const freq = 480 + rise * 420;
      tone(freq, 0.09, "triangle", 0.07, freq * 1.35);
      whoosh(0.12, 900 + rise * 600);
    },
    bump() {
      if (!ensure() || muted) return;
      tone(160, 0.12, "sine", 0.09, 70);
      whoosh(0.08, 220);
    },
    undo() {
      if (!ensure() || muted) return;
      tone(640, 0.1, "sine", 0.05, 280);
    },
    hint() {
      if (!ensure() || muted) return;
      tone(740, 0.07, "sine", 0.04, 740);
      tone(980, 0.09, "sine", 0.04, 980);
    },
    tap() {
      if (!ensure() || muted) return;
      tone(520, 0.03, "sine", 0.03, 520);
    },
    win() {
      if (!ensure() || muted) return;
      const notes = [523, 659, 784, 1046];
      notes.forEach((freq, i) => {
        const t = ctx.currentTime + i * 0.09;
        const o = ctx.createOscillator();
        o.type = "triangle";
        o.frequency.setValueAtTime(freq, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.06, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        o.connect(g);
        g.connect(master);
        o.start(t);
        o.stop(t + 0.3);
      });
    },
  };
}

export function vibrate(ms) {
  try {
    if (navigator.vibrate) navigator.vibrate(ms);
  } catch {
    /* iOS Safari does not expose haptics */
  }
}
