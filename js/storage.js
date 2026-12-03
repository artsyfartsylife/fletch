const KEY = "fletch-save-v1";

function blank() {
  return {
    unlocked: 1,
    current: 1,
    cleared: {},
    muted: false,
    strict: false,
    introSeen: false,
    dock: "right",
    resume: null,
  };
}

export function loadSave() {
  const save = blank();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return save;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return save;
    if (Number.isFinite(data.current)) save.current = Math.max(1, data.current | 0);
    if (Number.isFinite(data.unlocked)) save.unlocked = Math.max(1, data.unlocked | 0);
    if (data.cleared && typeof data.cleared === "object") save.cleared = data.cleared;
    save.muted = !!data.muted;
    save.strict = !!data.strict;
    save.introSeen = !!data.introSeen;
    if (data.dock === "left" || data.dock === "off" || data.dock === "right") save.dock = data.dock;
    if (data.resume && typeof data.resume === "object") save.resume = data.resume;
  } catch {
    return blank();
  }
  return save;
}

export function writeSave(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* private mode or a full disk: play on without persistence */
  }
}
