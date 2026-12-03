import * as THREE from "../vendor/three.module.min.js";
import { DIR_COLOR, DIR_LIST, DIRS, cellKey } from "./levels.js";

const SIZE = 0.92;
const HALF = SIZE / 2;

export function createView(canvas, { reduced = false } = {}) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    premultipliedAlpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 120);
  const group = new THREE.Group();
  scene.add(group);

  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  const geos = {};
  for (const dir of DIR_LIST) geos[dir.id] = makeBlock(dir.id);

  const hint = new THREE.Mesh(
    new THREE.BoxGeometry(SIZE, SIZE, SIZE),
    new THREE.MeshBasicMaterial({
      color: 0xffd56a,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
  );
  hint.visible = false;
  hint.renderOrder = 2;
  group.add(hint);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const dummy = new THREE.Object3D();
  const tmp = new THREE.Matrix4();

  const view = {
    canvas,
    reduced,
    theta: 0.55,
    phi: 0.98,
    dist: 8,
    baseDist: 8,
    minDist: 4,
    maxDist: 16,
    targetTheta: 0.55,
    intro: 0,
    userMoved: false,
    velT: 0,
    velP: 0,
    shake: 0,
    layers: {},
    homes: new Map(),
    blocks: new Map(),
    anims: [],
    flights: 0,
    locked: new Set(),
    cx: 0,
    cy: 0,
    cz: 0,
    radius: 2,
    hintKey: null,
    hintUntil: 0,
    running: false,
    frameMs: [],
    drawCalls: 0,
    travel: 6,
  };

  function resize() {
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    if (view.homes.size) {
      const ratio = view.baseDist ? view.dist / view.baseDist : 1;
      fit();
      view.dist = clamp(view.baseDist * ratio, view.minDist, view.maxDist);
    }
    wake();
  }

  function fit() {
    let maxR = 0.8;
    for (const home of view.homes.values()) maxR = Math.max(maxR, home.length() + 0.7);
    view.radius = maxR;
    view.travel = Math.max(4.2, maxR * 1.35 + 1.6);
    const w = canvas.clientWidth || 1;
    const h = canvas.clientHeight || 1;
    const vFov = (camera.fov * Math.PI) / 180;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * (w / h));
    const limit = Math.min(vFov, hFov);
    const margin = h < 460 ? 1.2 : 1.04;
    view.baseDist = (maxR / Math.sin(limit / 2)) * margin;
    view.dist = view.baseDist;
    view.minDist = view.baseDist * 0.7;
    view.maxDist = view.baseDist * 1.65;
  }

  function placeCamera() {
    const { theta, phi, dist } = view;
    camera.position.set(
      dist * Math.sin(phi) * Math.sin(theta),
      dist * Math.cos(phi),
      dist * Math.sin(phi) * Math.cos(theta),
    );
    camera.lookAt(0, 0, 0);
    if (view.shake > 0.001) {
      const t = performance.now() * 0.05;
      camera.position.x += Math.sin(t) * view.shake * 0.06;
      camera.position.y += Math.cos(t * 1.3) * view.shake * 0.045;
    }
  }

  function writeOffset(block, offset) {
    const key = cellKey(block.x, block.y, block.z);
    const layer = view.layers[block.dir];
    if (!layer) return false;
    const index = layer.index.get(key);
    if (index === undefined) return false;
    const home = view.homes.get(key);
    const d = DIRS[block.dir];
    dummy.position.set(home.x + d.x * offset, home.y + d.y * offset, home.z + d.z * offset);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    layer.mesh.setMatrixAt(index, dummy.matrix);
    layer.mesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  function addInstance(block, offset = 0) {
    const key = cellKey(block.x, block.y, block.z);
    const layer = view.layers[block.dir];
    if (!layer || layer.index.has(key)) return;
    const index = layer.mesh.count;
    if (index >= layer.capacity) return;
    layer.mesh.count = index + 1;
    layer.keys[index] = key;
    layer.index.set(key, index);
    writeOffset(block, offset);
  }

  function removeInstance(key) {
    for (const layer of Object.values(view.layers)) {
      const index = layer.index.get(key);
      if (index === undefined) continue;
      const last = layer.mesh.count - 1;
      if (index !== last) {
        layer.mesh.getMatrixAt(last, tmp);
        layer.mesh.setMatrixAt(index, tmp);
        const moved = layer.keys[last];
        layer.keys[index] = moved;
        layer.index.set(moved, index);
      }
      layer.keys.pop();
      layer.index.delete(key);
      layer.mesh.count = last;
      layer.mesh.instanceMatrix.needsUpdate = true;
      return true;
    }
    return false;
  }

  function clearTransient() {
    for (const anim of view.anims) {
      if (anim.mesh) {
        group.remove(anim.mesh);
        anim.mat?.dispose();
      }
      anim.dead = true;
    }
    view.anims = [];
    view.flights = 0;
    view.locked.clear();
    hint.visible = false;
    view.hintKey = null;
  }

  function step(dt) {
    let alive = false;
    if (view.intro > 0 && !view.userMoved) {
      view.intro = Math.max(0, view.intro - dt / 0.85);
      const eased = 1 - view.intro * view.intro;
      view.theta = view.targetTheta - 0.42 * (1 - eased);
      alive = view.intro > 0;
    }
    if (view.velT || view.velP) {
      view.theta += view.velT * dt;
      view.phi = clamp(view.phi + view.velP * dt, 0.28, Math.PI - 0.28);
      const decay = Math.pow(0.045, dt);
      view.velT *= decay;
      view.velP *= decay;
      if (Math.abs(view.velT) < 0.012) view.velT = 0;
      if (Math.abs(view.velP) < 0.012) view.velP = 0;
      alive = alive || view.velT !== 0 || view.velP !== 0;
    }
    if (view.shake > 0.001) {
      view.shake *= Math.pow(0.02, dt);
      alive = true;
    }

    const next = [];
    for (const anim of view.anims) {
      if (anim.dead) continue;
      anim.t += dt;
      const u = Math.min(1, anim.t / anim.dur);
      if (anim.kind === "fly") {
        const backEnd = view.reduced ? 0 : 0.14;
        if (u < backEnd) {
          const k = Math.sin((u / backEnd) * Math.PI);
          anim.mesh.position.copy(anim.home).addScaledVector(anim.dir, -k * 0.06);
        } else {
          const f = view.reduced ? u : (u - backEnd) / (1 - backEnd);
          const eased = f * f * f;
          anim.mesh.position.copy(anim.home).addScaledVector(anim.dir, eased * view.travel);
          const fade = Math.max(0, (f - 0.62) / 0.38);
          anim.mat.opacity = 1 - fade;
          anim.mat.depthWrite = anim.mat.opacity > 0.35;
        }
        if (u >= 1) {
          group.remove(anim.mesh);
          anim.mat.dispose();
          view.flights = Math.max(0, view.flights - 1);
          view.locked.delete(anim.key);
          anim.onDone?.();
          continue;
        }
      } else if (anim.kind === "bump") {
        const off = bumpCurve(u);
        writeOffset(anim.block, off);
        if (u >= 1) {
          writeOffset(anim.block, 0);
          view.locked.delete(anim.key);
          continue;
        }
      } else if (anim.kind === "return") {
        const off = anim.from * (1 - easeOut(u));
        writeOffset(anim.block, off);
        if (u >= 1) {
          writeOffset(anim.block, 0);
          view.locked.delete(anim.key);
          continue;
        }
      }
      next.push(anim);
    }
    view.anims = next;
    if (next.length) alive = true;

    if (hint.visible) {
      const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.008);
      hint.scale.setScalar(1.08 + pulse * 0.08);
      if (performance.now() > view.hintUntil) {
        hint.visible = false;
        view.hintKey = null;
      } else alive = true;
    }

    placeCamera();
    view.frameMs.push(dt * 1000);
    if (view.frameMs.length > 45) view.frameMs.shift();
    return alive;
  }

  function wake() {
    if (view.running) return;
    view.running = true;
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const again = step(dt);
      renderer.render(scene, camera);
      view.drawCalls = renderer.info.render.calls;
      if (again) requestAnimationFrame(frame);
      else view.running = false;
    };
    requestAnimationFrame(frame);
  }

  const api = {
    resize,
    wake,
    settle() {
      view.userMoved = true;
      view.intro = 0;
      view.theta = view.targetTheta;
      view.phi = view.targetPhi;
      view.velT = 0;
      view.velP = 0;
      wake();
    },
    touch() {
      view.userMoved = true;
      view.intro = 0;
    },
    orbit(dx, dy) {
      const w = canvas.clientWidth || 400;
      view.userMoved = true;
      view.intro = 0;
      view.theta -= (dx / w) * Math.PI * 1.25;
      view.phi = clamp(view.phi - (dy / w) * Math.PI, 0.28, Math.PI - 0.28);
      view.velT = 0;
      view.velP = 0;
      wake();
    },
    fling(vx, vy) {
      const w = canvas.clientWidth || 400;
      view.velT = clamp((-vx / w) * Math.PI * 1.25 * 1000, -2.2, 2.2);
      view.velP = clamp((-vy / w) * Math.PI * 1000, -2.2, 2.2);
      wake();
    },
    zoomBy(factor) {
      view.dist = clamp(view.dist * factor, view.minDist, view.maxDist);
      wake();
    },
    nudge(dTheta, dPhi) {
      view.userMoved = true;
      view.theta += dTheta;
      view.phi = clamp(view.phi + dPhi, 0.28, Math.PI - 0.28);
      wake();
    },
    setLevel(blocks, removed, viewHint) {
      clearTransient();
      for (const layer of Object.values(view.layers)) {
        group.remove(layer.mesh);
        layer.mesh.dispose?.();
      }
      view.layers = {};
      view.blocks = new Map();
      view.homes = new Map();
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const b of blocks) {
        sx += b.x;
        sy += b.y;
        sz += b.z;
        view.blocks.set(cellKey(b.x, b.y, b.z), b);
      }
      const n = blocks.length || 1;
      view.cx = sx / n;
      view.cy = sy / n;
      view.cz = sz / n;
      const counts = {};
      for (const b of blocks) {
        view.homes.set(
          cellKey(b.x, b.y, b.z),
          new THREE.Vector3(b.x - view.cx, b.y - view.cy, b.z - view.cz),
        );
        counts[b.dir] = (counts[b.dir] || 0) + 1;
      }
      for (const dir of Object.keys(counts)) {
        const layer = { keys: [], index: new Map(), capacity: counts[dir], mesh: null };
        const mesh = new THREE.InstancedMesh(geos[dir], material, counts[dir]);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        layer.mesh = mesh;
        mesh.userData.layer = layer;
        view.layers[dir] = layer;
        group.add(mesh);
      }
      const hidden = removed || new Set();
      for (const b of blocks) {
        if (!hidden.has(cellKey(b.x, b.y, b.z))) addInstance(b, 0);
      }
      fit();
      view.targetTheta = viewHint?.theta ?? 0.55;
      view.targetPhi = viewHint?.phi ?? 0.98;
      if (view.reduced) {
        view.theta = view.targetTheta;
        view.phi = view.targetPhi;
        view.intro = 0;
      } else {
        view.theta = view.targetTheta - 0.42;
        view.phi = view.targetPhi;
        view.intro = 1;
      }
      view.userMoved = false;
      view.velT = 0;
      view.velP = 0;
      hint.visible = false;
      wake();
    },
    pick(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const meshes = Object.values(view.layers).map((layer) => layer.mesh);
      const hits = raycaster.intersectObjects(meshes, false);
      for (const hit of hits) {
        const layer = hit.object.userData.layer;
        const key = layer?.keys[hit.instanceId];
        if (key && !view.locked.has(key)) return key;
      }
      return null;
    },
    project(key) {
      const home = view.homes.get(key);
      if (!home) return null;
      const v = home.clone();
      group.localToWorld(v);
      v.project(camera);
      const rect = canvas.getBoundingClientRect();
      return {
        x: (v.x * 0.5 + 0.5) * rect.width + rect.left,
        y: (-v.y * 0.5 + 0.5) * rect.height + rect.top,
        behind: v.z > 1,
      };
    },
    fly(block, onDone) {
      const key = cellKey(block.x, block.y, block.z);
      const home = view.homes.get(key);
      if (!home) return;
      removeInstance(key);
      if (view.hintKey === key) {
        hint.visible = false;
        view.hintKey = null;
      }
      const mat = material.clone();
      mat.transparent = true;
      mat.opacity = 1;
      const mesh = new THREE.Mesh(geos[block.dir], mat);
      mesh.position.copy(home);
      group.add(mesh);
      view.flights++;
      view.locked.add(key);
      view.anims.push({
        kind: "fly",
        key,
        block,
        mesh,
        mat,
        home: home.clone(),
        dir: new THREE.Vector3(DIRS[block.dir].x, DIRS[block.dir].y, DIRS[block.dir].z),
        t: 0,
        dur: view.reduced ? 0.2 : 0.5,
        onDone,
      });
      wake();
    },
    bump(block) {
      const key = cellKey(block.x, block.y, block.z);
      if (view.locked.has(key)) return;
      view.locked.add(key);
      view.shake = Math.min(1, view.shake + 0.85);
      view.anims.push({
        kind: "bump",
        key,
        block,
        t: 0,
        dur: view.reduced ? 0.12 : 0.28,
      });
      wake();
    },
    restore(block) {
      const key = cellKey(block.x, block.y, block.z);
      const home = view.homes.get(key);
      if (!home) return;
      let from = view.travel * 0.5;
      const fly = view.anims.find((anim) => anim.kind === "fly" && anim.key === key && !anim.dead);
      if (fly) {
        const along = fly.mesh.position.clone().sub(home);
        const dir = DIRS[block.dir];
        from = along.x * dir.x + along.y * dir.y + along.z * dir.z;
        group.remove(fly.mesh);
        fly.mat.dispose();
        fly.dead = true;
        view.flights = Math.max(0, view.flights - 1);
      }
      view.locked.add(key);
      addInstance(block, from);
      view.anims.push({
        kind: "return",
        key,
        block,
        from,
        t: 0,
        dur: view.reduced ? 0.16 : 0.3,
      });
      wake();
    },
    showHint(key) {
      const home = view.homes.get(key);
      if (!home) return;
      view.hintKey = key;
      hint.position.copy(home);
      hint.visible = true;
      view.hintUntil = performance.now() + (view.reduced ? 900 : 2400);
      wake();
    },
    busy() {
      return view.flights > 0 || view.anims.some((anim) => anim.kind === "return" && !anim.dead);
    },
    flights() {
      return view.flights;
    },
    snapshot() {
      const avg = view.frameMs.length
        ? view.frameMs.reduce((a, b) => a + b, 0) / view.frameMs.length
        : 0;
      return {
        theta: view.theta,
        phi: view.phi,
        dist: view.dist,
        flights: view.flights,
        draws: view.drawCalls,
        fps: avg ? 1000 / avg : 0,
      };
    },
  };

  const observer = new ResizeObserver(() => resize());
  observer.observe(canvas.parentElement || canvas);
  resize();
  return api;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function easeOut(t) {
  return 1 - (1 - t) * (1 - t);
}

function bumpCurve(t) {
  if (t < 0.36) return (t / 0.36) * 0.32;
  const u = (t - 0.36) / 0.64;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const back = 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
  return 0.32 * (1 - back);
}

function linear(hex) {
  const color = new THREE.Color(hex);
  color.convertSRGBToLinear();
  return [color.r, color.g, color.b];
}

function makeBlock(dirId) {
  const box = new THREE.BoxGeometry(SIZE, SIZE, SIZE).toNonIndexed();
  const pos = box.getAttribute("position");
  const nor = box.getAttribute("normal");
  const base = linear(DIR_COLOR[dirId]);
  const positions = [];
  const colors = [];
  for (let i = 0; i < pos.count; i++) {
    positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
    const nx = nor.getX(i);
    const ny = nor.getY(i);
    const nz = nor.getZ(i);
    let light = 0.7 + 0.3 * (ny * 0.72 + nx * 0.25 + nz * 0.38);
    light = Math.min(1, Math.max(0.64, light));
    colors.push(base[0] * light, base[1] * light, base[2] * light);
  }
  box.dispose();
  const dir = [DIRS[dirId].x, DIRS[dirId].y, DIRS[dirId].z];
  const faces = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  for (const face of faces) addFaceArrows(positions, colors, face, dir);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeBoundingSphere();
  return geo;
}

const INK = linear("#241c18");
const PAPER = linear("#fffdf8");

function addFaceArrows(positions, colors, face, dir) {
  const nd = face[0] * dir[0] + face[1] * dir[1] + face[2] * dir[2];
  if (nd > 0.5) {
    addRing(positions, colors, face, 0.2, 0.33, INK, HALF + 0.008);
    addRing(positions, colors, face, 0.1, 0.22, PAPER, HALF + 0.02);
    addDisc(positions, colors, face, 0.065, PAPER, HALF + 0.02);
  } else if (nd < -0.5) {
    addDisc(positions, colors, face, 0.075, INK, HALF + 0.014);
  } else {
    addChevron(positions, colors, face, dir, 1.16, INK, HALF + 0.008);
    addChevron(positions, colors, face, dir, 1, PAPER, HALF + 0.022);
  }
}

function addChevron(positions, colors, face, dir, scale, color, lift) {
  const B = norm(cross(face, dir));
  const ct = 0.02;
  const pt = (t, b) => {
    const tt = (t - ct) * scale + ct;
    const bb = b * scale;
    return [
      face[0] * lift + dir[0] * tt + B[0] * bb,
      face[1] * lift + dir[1] * tt + B[1] * bb,
      face[2] * lift + dir[2] * tt + B[2] * bb,
    ];
  };
  const tip = pt(0.34, 0);
  const hL = pt(0, 0.26);
  const hR = pt(0, -0.26);
  const nL = pt(0, 0.09);
  const nR = pt(0, -0.09);
  const tL = pt(-0.3, 0.09);
  const tR = pt(-0.3, -0.09);
  tri(positions, colors, tip, hL, hR, color, face);
  tri(positions, colors, nL, tL, tR, color, face);
  tri(positions, colors, nL, tR, nR, color, face);
}

function addDisc(positions, colors, N, radius, color, lift) {
  const [T, B] = basis(N);
  const c = [N[0] * lift, N[1] * lift, N[2] * lift];
  const seg = 12;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    tri(
      positions,
      colors,
      c,
      mix(c, T, B, Math.cos(a0) * radius, Math.sin(a0) * radius),
      mix(c, T, B, Math.cos(a1) * radius, Math.sin(a1) * radius),
      color,
      N,
    );
  }
}

function addRing(positions, colors, N, inner, outer, color, lift) {
  const [T, B] = basis(N);
  const seg = 14;
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    const i0 = at(N, T, B, lift, inner, a0);
    const i1 = at(N, T, B, lift, inner, a1);
    const o0 = at(N, T, B, lift, outer, a0);
    const o1 = at(N, T, B, lift, outer, a1);
    tri(positions, colors, i0, o0, o1, color, N);
    tri(positions, colors, i0, o1, i1, color, N);
  }
}

function at(N, T, B, lift, radius, angle) {
  const c = Math.cos(angle) * radius;
  const s = Math.sin(angle) * radius;
  return [
    N[0] * lift + T[0] * c + B[0] * s,
    N[1] * lift + T[1] * c + B[1] * s,
    N[2] * lift + T[2] * c + B[2] * s,
  ];
}

function mix(c, T, B, t, b) {
  return [c[0] + T[0] * t + B[0] * b, c[1] + T[1] * t + B[1] * b, c[2] + T[2] * t + B[2] * b];
}

function basis(N) {
  const hint = Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const T = norm(cross(hint, N));
  const B = norm(cross(N, T));
  return [T, B];
}

function tri(positions, colors, a, b, c, color, N) {
  if (facing(a, b, c, N) < 0) {
    const swap = b;
    b = c;
    c = swap;
  }
  for (const p of [a, b, c]) {
    positions.push(p[0], p[1], p[2]);
    colors.push(color[0], color[1], color[2]);
  }
}

function facing(a, b, c, N) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const acx = c[0] - a[0];
  const acy = c[1] - a[1];
  const acz = c[2] - a[2];
  const cx = aby * acz - abz * acy;
  const cy = abz * acx - abx * acz;
  const cz = abx * acy - aby * acx;
  return cx * N[0] + cy * N[1] + cz * N[2];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
