// Camera: the centre projector turned around the vertical axis through the dome, with a lens shift that keeps the
// dome at a fixed fraction of the frame. Drag to turn, Ctrl/Cmd+wheel or pinch to zoom, buttons +/-, idle sway.

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;

// Critically damped smoothing (no overshoot). Returns the new value; state.v holds the velocity.
function smooth(cur, target, st, smoothTime, dt) {
  const w = 2 / Math.max(smoothTime, 1e-4), x = w * dt;
  const e = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
  const ch = cur - target, tmp = (st.v + w * ch) * dt;
  st.v = (st.v - w * tmp) * e;
  let out = target + (ch + tmp) * e;
  if (Math.abs(out - target) < 1e-4 && Math.abs(st.v) < 1e-4) { out = target; st.v = 0; }
  return out;
}

// Framing per screen size. Defaults follow docs/concepts/hero-gaku/renders/final/anchors.json; the manifest's
// own `view` wins for the phone set (a single entry) and for the wide desktop entry.
function framingTable(manifest, setName) {
  const v = manifest.view || {};
  const phone = { w: 430, fov: 4.4, fx: .55, fy: .43, ar: 1800 / 3200 };
  const tablet = { w: 820, fov: 8, fx: .6, fy: .45, ar: 3200 / 2400 };
  const desktop = { w: 1100, fov: 17, fx: .72, fy: .45, ar: 6400 / 2743 };
  if (setName === 'phone') {
    const e = { w: 0, fov: v.fov_h_deg || phone.fov, fx: v.fx ?? phone.fx, fy: v.fy ?? phone.fy, ar: v.master_aspect || phone.ar };
    return [e];
  }
  if (v.fov_h_deg) { desktop.fov = v.fov_h_deg; desktop.fx = v.fx ?? desktop.fx; desktop.fy = v.fy ?? desktop.fy; desktop.ar = v.master_aspect || desktop.ar; }
  return [phone, tablet, desktop];
}

export function createCamera(THREE, { canvas, manifest, setName, pivot, centre, reduced = false, onInteract = () => {} }) {
  const table = framingTable(manifest, setName);
  const lim = manifest.limits || {};
  const maxAz = lim.az_deg ?? 8;
  const [zMin, zMax] = lim.zoom || [0.9, 1.5];
  const view = new THREE.PerspectiveCamera(10, 2, centre.near || 300, centre.far || 6000);
  view.matrixAutoUpdate = false;
  const mC = centre.matrixWorld.clone();
  const rotA = new THREE.Matrix4(), rotB = new THREE.Matrix4(), rotC = new THREE.Matrix4(), tmpV = new THREE.Vector3();

  const s = {
    az: 0, azT: 0, azV: { v: 0 }, zoom: 1, zoomT: 1, zoomV: { v: 0 },
    sway: 0, swayT: 1, swayV: { v: 0 }, lastInput: -1e9, interacted: false, t: 0,
    w: 1, h: 1, fovH: table[0].fov, fx: table[0].fx, fy: table[0].fy, ar: table[0].ar,
    dragging: false, pinching: false, lastX: 0, interactive: false,
  };

  // breakpoints interpolated by width (smooth, no jump); a narrow window on a wide screen counts as smaller
  function frame(w, h) {
    if (table.length === 1) return table[0];
    const aspect = w / h;
    let we = w;
    if (w > 820) we = Math.min(w, lerp(820, 1100, clamp((aspect - 1) / .25, 0, 1)));
    let i = 0;
    while (i < table.length - 2 && we > table[i + 1].w) i++;
    const a = table[i], b = table[i + 1];
    const t = clamp((we - a.w) / (b.w - a.w), 0, 1), e = t * t * (3 - 2 * t);
    return {
      fov: Math.exp(lerp(Math.log(a.fov), Math.log(b.fov), e)), fx: lerp(a.fx, b.fx, e), fy: lerp(a.fy, b.fy, e),
      ar: Math.exp(lerp(Math.log(a.ar), Math.log(b.ar), e)),
    };
  }

  // ---- coverage: the view must never show beyond the union of the projector frames
  let covPV = null; const covEye = new THREE.Vector3(), covDir = new THREE.Vector3(), covP = new THREE.Vector3();
  const BORDER = []; for (let i = 0; i <= 8; i++) { const u = i / 4 - 1; BORDER.push([u, -1], [u, 1], [-1, u], [1, u]); }
  function inFrames(p) {
    for (const pv of covPV) {
      const e = pv.elements, w = e[3] * p.x + e[7] * p.y + e[11] * p.z + e[15];
      if (w <= 0) continue;
      const nx = (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]) / w, ny = (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]) / w;
      if (Math.abs(nx) <= .97 && Math.abs(ny) <= .97) return true;
    }
    return false;
  }
  // border rays of the current view, tested at the town depth, on the sea plane (z = 0) and far away
  function covered() {
    covEye.setFromMatrixPosition(view.matrixWorld);
    const D = covEye.distanceTo(pivot);
    for (const [x, y] of BORDER) {
      covDir.set(x, y, 1).applyMatrix4(view.projectionMatrixInverse).normalize().transformDirection(view.matrixWorld);
      if (!inFrames(covP.copy(covEye).addScaledVector(covDir, D))) return false;
      if (!inFrames(covP.copy(covEye).addScaledVector(covDir, D * 2))) return false;
      if (covDir.z < -1e-3) { const tg = -covEye.z / covDir.z; if (tg > 0 && tg < 6000 && !inFrames(covP.copy(covEye).addScaledVector(covDir, tg))) return false; }
    }
    return true;
  }

  // projection for a given zoom, with the lens shift that keeps the dome at (fx, fy)
  function build(zoom, w, h) {
    // keep the vertical angle of the master picture, never wider than the master; the shorter side crops
    const tanH = Math.tan(s.fovH * Math.PI / 360) / zoom;
    const aspect = w / h;
    const tV = Math.min(tanH / s.ar, tanH / aspect), tH = tV * aspect;
    const d = tmpV.copy(pivot).applyMatrix4(view.matrixWorldInverse);
    const nx = (d.x / -d.z) / tH, ny = (d.y / -d.z) / tV;
    const sx = nx - (s.fx * 2 - 1), sy = ny - (1 - s.fy * 2);
    const n = view.near, fa = view.far;
    view.projectionMatrix.makePerspective((-1 + sx) * tH * n, (1 + sx) * tH * n, (1 + sy) * tV * n, (-1 + sy) * tV * n, n, fa);
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    view.aspect = aspect;
    view.fov = 2 * Math.atan(tV) * 180 / Math.PI;
  }

  let floorKey = '', zFloor = 0;
  function apply(w, h) {
    s.w = w; s.h = h;
    const f = frame(w, h);
    s.fovH = f.fov; s.fx = f.fx; s.fy = f.fy; s.ar = f.ar;
    const az = clamp(s.az + s.sway * 1.5 * Math.sin(s.t * Math.PI * 2 / 24), -maxAz, maxAz);
    s.azNow = az;
    rotA.makeTranslation(pivot.x, pivot.y, 0);
    rotB.makeRotationZ(az * Math.PI / 180);
    rotC.makeTranslation(-pivot.x, -pivot.y, 0);
    view.matrix.copy(rotA).multiply(rotB).multiply(rotC).multiply(mC);
    view.matrixWorld.copy(view.matrix); view.matrixWorldInverse.copy(view.matrix).invert();
    let z = s.zoom;
    if (covPV) {
      // smallest zoom at which the view stays inside the frames (bisection; cached while az and size do not change)
      const key = az.toFixed(3) + '|' + w + '|' + h + '|' + s.fovH.toFixed(3);
      if (key !== floorKey) {
        floorKey = key;
        build(.5, w, h);
        if (covered()) zFloor = .5;
        else {
          let lo = .5, hi = 4;
          for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; build(m, w, h); if (covered()) hi = m; else lo = m; }
          zFloor = hi;
        }
      }
      z = Math.max(z, zFloor);
    }
    s.zoomEff = z;
    build(z, w, h);
  }

  const touch = () => { s.interacted = true; s.lastInput = s.t; onInteract(); };
  const degPerPx = () => 2 * maxAz / (0.6 * Math.max(s.w, 320));
  const setZoomT = z => { s.zoomT = clamp(z, zMin, zMax); };

  // ---- pointer input: one pointer turns the town, two pointers pinch; vertical swipes stay with the page
  const ptrs = new Map(); let pinch0 = 0, zoom0 = 1;
  canvas.addEventListener('pointerdown', e => {
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture?.(e.pointerId);
    if (ptrs.size === 1) { s.dragging = true; s.lastX = e.clientX; canvas.style.cursor = 'grabbing'; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y) || 1; zoom0 = s.zoomT; s.dragging = false; s.pinching = true; }
    touch();
  });
  canvas.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (s.pinching && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      setZoomT(zoom0 * (Math.hypot(a.x - b.x, a.y - b.y) / pinch0)); touch(); return;
    }
    if (s.dragging) {
      const d = -(e.clientX - s.lastX) * degPerPx(), now = performance.now();
      s.dragVel = lerp(s.dragVel || 0, d / Math.max(now - (s.lastMove || now - 16), 4) * 1000, .5); s.lastMove = now;
      s.azT = clamp(s.azT + d, -maxAz, maxAz); s.lastX = e.clientX; touch();
    }
  });
  const up = e => {
    if (!ptrs.delete(e.pointerId)) return;
    if (ptrs.size < 2) s.pinching = false;
    // a little inertia: carry on in the direction of the last drag (the smoothing keeps it overshoot-free)
    if (ptrs.size === 0 && s.dragging && performance.now() - (s.lastMove || 0) < 80) s.azT = clamp(s.azT + (s.dragVel || 0) * .25, -maxAz, maxAz);
    if (ptrs.size === 0) s.dragVel = 0;
    if (ptrs.size === 1) { s.dragging = true; s.lastX = [...ptrs.values()][0].x; } else { s.dragging = false; canvas.style.cursor = ''; }
    touch();
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
  // plain wheel scrolls the page; Ctrl/Cmd+wheel (also a trackpad pinch) zooms
  canvas.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    setZoomT(s.zoomT * Math.exp(-clamp(e.deltaY, -30, 30) * .008)); touch();
  }, { passive: false });
  // Safari trackpad pinch
  let gz0 = 1;
  canvas.addEventListener('gesturestart', e => { e.preventDefault(); gz0 = s.zoomT; });
  canvas.addEventListener('gesturechange', e => { e.preventDefault(); setZoomT(gz0 * e.scale); touch(); });
  canvas.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') s.azT = clamp(s.azT - 1.5, -maxAz, maxAz);
    else if (e.key === 'ArrowRight') s.azT = clamp(s.azT + 1.5, -maxAz, maxAz);
    else if (e.key === '+' || e.key === '=') setZoomT(s.zoomT * 1.15);
    else if (e.key === '-') setZoomT(s.zoomT / 1.15);
    else return;
    e.preventDefault(); touch();
  });

  // returns { moving, interactive }: interactive = the user or the intro is driving, moving = anything changes
  function update(dt) {
    s.t += dt;
    const az0 = s.az, z0 = s.zoom, sw0 = s.sway;
    s.az = smooth(s.az, s.azT, s.azV, .32, dt);
    s.zoom = smooth(s.zoom, s.zoomT, s.zoomV, .28, dt);
    const idle = s.t - s.lastInput > 12;
    s.swayT = (!reduced && (!s.interacted || idle) && !s.dragging && !s.pinching) ? 1 : 0;
    s.sway = smooth(s.sway, s.swayT, s.swayV, 1.6, dt);
    const interactive = az0 !== s.az || z0 !== s.zoom || s.dragging || s.pinching;
    const swaying = s.sway > 1e-3;
    return { interactive, moving: interactive || swaying || sw0 !== s.sway };
  }

  return {
    view, state: s, apply, update, frame,
    get az() { return s.azNow ?? s.az; }, get zoom() { return s.zoomEff ?? s.zoom; }, get zoomFloor() { return zFloor; },
    setCoverage(pvs) { covPV = pvs; floorKey = ''; },
    maxAz, zoomLimits: [zMin, zMax],
    setAz(d) { s.az = s.azT = clamp(d, -maxAz, maxAz); s.azV.v = 0; s.sway = s.swayT = 0; s.interacted = true; s.lastInput = s.t; },
    setZoom(z) { s.zoom = s.zoomT = clamp(z, zMin, zMax); s.zoomV.v = 0; },
    zoomBy(f) { setZoomT(s.zoomT * f); touch(); },
  };
}
