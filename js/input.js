// Pointer gestures: one finger turns, a short press taps, two fingers zoom.
export function attachPointers(el, handlers) {
  const ptrs = new Map();
  let mode = "idle";
  let moved = false;
  let pinched = false;
  let lastSpan = 0;
  let lastMid = null;

  function span() {
    const pts = [...ptrs.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  function midpoint() {
    const pts = [...ptrs.values()];
    return { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
  }

  el.addEventListener("pointerdown", (e) => {
    if (e.button != null && e.button !== 0) return;
    el.setPointerCapture?.(e.pointerId);
    ptrs.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      sx: e.clientX,
      sy: e.clientY,
      t: performance.now(),
      lx: e.clientX,
      ly: e.clientY,
      lt: performance.now(),
      vx: 0,
      vy: 0,
    });
    handlers.onDown?.(e.clientX, e.clientY);
    if (ptrs.size >= 2) {
      mode = "pinch";
      pinched = true;
      lastSpan = span();
      lastMid = midpoint();
    } else {
      mode = "down";
      moved = false;
      lastMid = null;
    }
    e.preventDefault();
  });

  el.addEventListener("pointermove", (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const now = performance.now();
    const dt = Math.max(8, now - p.lt);
    p.vx = (e.clientX - p.lx) / dt;
    p.vy = (e.clientY - p.ly) / dt;
    p.lx = e.clientX;
    p.ly = e.clientY;
    p.lt = now;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;

    if (ptrs.size >= 2) {
      const next = span();
      const mid = midpoint();
      if (lastMid && lastSpan > 8 && next > 8) {
        handlers.onPan?.(mid.x - lastMid.x, mid.y - lastMid.y);
        handlers.onPinch?.(next / lastSpan);
      }
      lastSpan = next;
      lastMid = mid;
      mode = "pinch";
      pinched = true;
      e.preventDefault();
      return;
    }

    if (mode !== "drag") handlers.onHover?.(e.clientX, e.clientY);

    if (Math.hypot(p.x - p.sx, p.y - p.sy) > 12) {
      mode = "drag";
      moved = true;
    }
    if (mode === "drag") handlers.onDrag?.(dx, dy);
    e.preventDefault();
  });

  function end(e) {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    ptrs.delete(e.pointerId);
    if (mode === "drag" && ptrs.size === 0) {
      handlers.onFling?.(p.vx || 0, p.vy || 0);
    } else if (!moved && !pinched && ptrs.size === 0 && mode !== "pinch") {
      const dist = Math.hypot(p.x - p.sx, p.y - p.sy);
      if (dist < 12 && performance.now() - p.t < 450) handlers.onTap?.(p.x, p.y);
    }
    if (ptrs.size === 0) {
      mode = "idle";
      pinched = false;
      moved = false;
    } else if (ptrs.size === 1) {
      const left = [...ptrs.values()][0];
      left.sx = left.x;
      left.sy = left.y;
      mode = "down";
      moved = true;
      pinched = true;
    }
  }

  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
}
