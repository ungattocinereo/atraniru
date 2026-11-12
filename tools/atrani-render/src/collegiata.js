// Collegiata di Santa Maria Maddalena on its bastion: pink nave under a tiled roof, two majolica domes, the cream drum
// towards the sea, the ochre campanile, and the white bastion houses that carry it all down to the road.
import * as THREE from 'three/webgpu';
import { hex, clipRing, insetRing, signedArea } from './kit.js';
import { house, wall, TINTS } from './house.js';

export const CHURCH = {
  dome: [124, 2],      // plan position of the main dome (x, z)
  axisDeg: 8,          // nave direction, degrees clockwise from east on the map
  floor: 32,         // church floor above the sea
};

const SALMON = hex('#e2a48f'), CHALK = hex('#f1ede2'), CREAM = hex('#ecdcae'), OCHRE = hex('#cfa56a'), UMBER = hex('#a9825a'), TILE = hex('#e9d6c8');

export function buildCollegiata(B, ring, anchors, { night = false } = {}) {
  const F = CHURCH.floor, a = CHURCH.axisDeg * Math.PI / 180;
  const u = [Math.cos(a), Math.sin(a)], w = [-Math.sin(a), Math.cos(a)];
  const at = (du, dw) => [CHURCH.dome[0] + u[0] * du + w[0] * dw, CHURCH.dome[1] + u[1] * du + w[1] * dw];
  const yaw = -CHURCH.axisDeg;
  const M = (du, y, dw) => { const [x, z] = at(du, dw); return new THREE.Matrix4().makeRotationY(yaw * Math.PI / 180).setPosition(x, y, z); };
  const box = (mat, tint, u0, u1, w0, w1, y0, y1) => { const [x, z] = at((u0 + u1) / 2, (w0 + w1) / 2); B.box(mat, x, (y0 + y1) / 2, z, u1 - u0, y1 - y0, w1 - w0, yaw, tint); };
  /** A wall of the church frame from (u0, w0) to (u1, w1); the outside is to the left of the walk. */
  const churchWall = (p, q, y0, y1, tint, openings = [], extra = {}) => {
    const A = at(...q), Bq = at(...p), L = Math.hypot(Bq[0] - A[0], Bq[1] - A[1]);
    const t = [(Bq[0] - A[0]) / L, (Bq[1] - A[1]) / L], n = [-t[1], t[0]];
    return wall(B, { a: A, t, n, L, y0, y1, mat: 'plaster1', tint, openings, shutter: null, lit: night ? 0.8 : 0, seed: 7000 + Math.round(p[0] * 7 + p[1] * 3), ...extra });
  };
  const pilasters = (P, L, y0, y1, step, tint = CHALK) => {
    for (let s = 0; s <= L + 0.01; s += step) {
      const s0 = Math.min(Math.max(s - 0.3, 0), L - 0.6);
      for (const [d0, d1] of [[0, 0.12]]) {
        B.quad('plaster1', P(s0, y0, d1), P(s0 + 0.6, y0, d1), P(s0 + 0.6, y1, d1), P(s0, y1, d1), tint);
        B.quad('plaster1', P(s0, y0, d0), P(s0, y0, d1), P(s0, y1, d1), P(s0, y1, d0), tint);
        B.quad('plaster1', P(s0 + 0.6, y0, d1), P(s0 + 0.6, y0, d0), P(s0 + 0.6, y1, d0), P(s0 + 0.6, y1, d1), tint);
      }
    }
  };

  // ---- Bastion: battered stone foot, plastered houses above; the church stands on the northern block.
  const ccw = signedArea(ring) > 0 ? ring : ring.slice().reverse();
  const CUT = 12.5;
  B.walls('stone', insetRing(ccw, -0.45), -2.5, 16.2, hex('#c9c0ae'));
  B.cap('stone', insetRing(ccw, -0.45), 16.2, hex('#d6cfbf'));
  const north = clipRing(ccw, p => CUT - p[1]);
  const south = clipRing(ccw, p => p[1] - CUT);
  const specs = [
    { ring: north, base: 17.6, top: F, foot: 11, floors: 4, tint: 'chalk', shutters: 'green', balconies: 0.12, gaps: 0.3, bare: true, roof: 'screed', parapet: 1.0, seed: 4101, simplify: 0.9, noDoors: true },
    { ring: clipRing(south, p => 120.5 - p[0]), base: 13.4, top: 26.6, foot: 11, tint: 'white', shutters: 'darkgreen', balconies: 0.3, gaps: 0.18, seed: 4102, noDoors: true, attic: { frac: [0, 0.7, 0, 0.55], h: 3 } },
    { ring: clipRing(south, p => p[0] - 120.5), base: 13.4, top: 23.4, foot: 11, tint: 'cream', shutters: 'brown', balconies: 0.3, gaps: 0.18, seed: 4103, noDoors: true, roofItems: ['pergola', 'pots', 'line'] },
  ].map(s => ({ ...s, lit: night ? 0.45 : 0 }));
  for (const s of specs) house(B, s, specs);

  // ---- Nave: salmon walls with white pilasters and arched clerestory windows, coppi gable roof.
  const N0 = -22.5, N1 = -4, HW = 5.2, eave = F + 9.2, ridge = F + 11.8;
  const clere = L => Array.from({ length: 4 }, (_, i) => { const s = (i + 0.5) * L / 4; return { s0: s - 0.75, s1: s + 0.75, y0: F + 5.4, y1: F + 8.2, kind: 'arch' }; });
  let P = churchWall([N1, HW], [N0, HW], F, eave, SALMON, clere(N1 - N0), { trim: CHALK }); pilasters(P, N1 - N0, F, eave, 3.75);
  P = churchWall([N0, -HW], [N1, -HW], F, eave, SALMON, clere(N1 - N0)); pilasters(P, N1 - N0, F, eave, 3.75);
  box('plaster1', CHALK, N0 - 0.2, N1 + 0.2, -HW - 0.3, HW + 0.3, eave, eave + 0.3);
  for (const side of [-1, 1]) {
    const e0 = at(N0 - 0.5, side * (HW + 0.55)), e1 = at(N1, side * (HW + 0.55)), r0 = at(N0 - 0.5, 0), r1 = at(N1, 0);
    const pts = [[e0[0], eave + 0.3, e0[1]], [e1[0], eave + 0.3, e1[1]], [r1[0], ridge, r1[1]], [r0[0], ridge, r0[1]]];
    B.quadUp('coppi', ...(side > 0 ? [pts[1], pts[0], pts[3], pts[2]] : pts), TILE);
  }
  // West front: white baroque screen with a crest, a door and a round window.
  churchWall([N0, HW + 0.5], [N0, -HW - 0.5], F, F + 11.6, CHALK, [{ s0: HW - 0.5, s1: HW + 1.5, y0: F + 0.1, y1: F + 4, kind: 'door' }, { s0: HW - 0.4, s1: HW + 1.4, y0: F + 6, y1: F + 8.6, kind: 'arch' }]);
  box('plaster1', CHALK, N0 - 0.5, N0, -HW - 0.5, HW + 0.5, F, F + 11.6);
  box('plaster1', CHALK, N0 - 0.5, N0, -3, 3, F + 11.6, F + 14);
  box('plaster1', CHALK, N0 - 0.6, N0 + 0.1, -3.4, 3.4, F + 14, F + 14.4);
  { const [x, z] = at(N0 - 0.25, 0); anchors['collegiata.front.top'] = [x, F + 14.4, z]; const [rx, rz] = at(N0, 0); anchors['collegiata.roof.n'] = [rx, ridge, rz]; }

  // ---- Aisle on the sea side with a lean-to roof and round windows.
  const AW = HW + 3.4, ah = F + 5.2;
  P = churchWall([N1, AW], [N0, AW], F, ah, SALMON, Array.from({ length: 4 }, (_, i) => { const s = (i + 0.5) * (N1 - N0) / 4; return { s0: s - 0.6, s1: s + 0.6, y0: F + 1.6, y1: F + 3.9, kind: 'arch' }; }));
  pilasters(P, N1 - N0, F, ah, 3.75);
  churchWall([N0, AW], [N0, HW], F, ah + 0.8, SALMON);
  box('plaster1', CHALK, N0, N1, AW - 0.1, AW + 0.25, ah, ah + 0.22);
  { const p0 = at(N0, AW + 0.4), p1 = at(N1, AW + 0.4), q1 = at(N1, HW), q0 = at(N0, HW);
    B.quadUp('coppi', [p1[0], ah + 0.22, p1[1]], [p0[0], ah + 0.22, p0[1]], [q0[0], ah + 1.5, q0[1]], [q1[0], ah + 1.5, q1[1]], TILE); }

  // ---- Crossing block under the dome, cream drum towards the sea.
  const C0 = N1, C1 = 5, CW = 6.2, ch = F + 10.4;
  churchWall([C1, CW], [C0, CW], F, ch, SALMON, [{ s0: 3.6, s1: 5.4, y0: F + 4.6, y1: F + 8.4, kind: 'arch' }], { trim: CHALK });
  churchWall([C1, -CW], [C1, CW], F, ch, SALMON, [{ s0: 5.2, s1: 7.2, y0: F + 4.6, y1: F + 8.4, kind: 'arch' }], { trim: CHALK });
  churchWall([C0, -CW], [C1, -CW], F, ch, SALMON);
  churchWall([C0, CW], [C0, AW], F, ch, SALMON); churchWall([C0, -HW], [C0, -CW], F, ch, SALMON);
  box('plaster1', CHALK, C0 - 0.25, C1 + 0.25, -CW - 0.25, CW + 0.25, ch, ch + 0.35);
  { // Low hipped roof around the dome drum.
    const y0 = ch + 0.35, y1 = ch + 1.5, c = [[C0 - 0.4, -CW - 0.4], [C1 + 0.4, -CW - 0.4], [C1 + 0.4, CW + 0.4], [C0 - 0.4, CW + 0.4]].map(p => at(...p)), k = [[C0 + 2.5, -3], [C1 - 2.5, -3], [C1 - 2.5, 3], [C0 + 2.5, 3]].map(p => at(...p));
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; B.quadUp('coppi', [c[j][0], y0, c[j][1]], [c[i][0], y0, c[i][1]], [k[i][0], y1, k[i][1]], [k[j][0], y1, k[j][1]], TILE); }
  }
  const lathe = (mat, du, dw, y, profile, seg = 40, tint = TILE, uvScale = null) => {
    const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg);
    if (uvScale) { const uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale[0], uv.getY(i) * uvScale[1]); }
    B.geo(mat, g, M(du, y, dw), tint, !!uvScale);
  };
  const dome = (du, dw, y, r, h, lantern, key) => {
    const prof = [];
    for (let j = 0; j <= 20; j++) { const t = j / 20 * 0.95; prof.push([r * Math.pow(Math.cos(t * Math.PI / 2), 0.7), h * Math.sin(t * Math.PI / 2) / Math.sin(0.95 * Math.PI / 2)]); }
    lathe('majolica', du, dw, y, prof, 48, TILE, [Math.round(r * 2 * Math.PI / 1.0) / 4, h * 1.3 / 4]);
    lathe('plaster1', du, dw, y - 0.3, [[r + 0.3, 0], [r + 0.3, 0.2], [r + 0.05, 0.32], [0, 0.32]], 32, CHALK);
    const lr = r * 0.2, ly = y + h;
    lathe('plaster1', du, dw, ly - 0.1, [[lr * 1.5, 0], [lr * 1.5, 0.15], [lr, 0.2], [lr, lantern * 0.7], [lr * 1.35, lantern * 0.74], [lr * 1.35, lantern * 0.82], [0, lantern * 0.82]], 12, CHALK);
    for (let k = 0; k < 6; k++) { const an = k * Math.PI / 3; const [x, z] = at(du + Math.cos(an) * lr, dw + Math.sin(an) * lr); B.box('glass', x, ly + lantern * 0.4, z, lr * 0.5, lantern * 0.45, 0.08, yaw - an * 180 / Math.PI + 90, hex('#ffffff')); }
    lathe('majolica', du, dw, ly + lantern * 0.72, [[lr * 1.3, 0], [lr * 1.1, lantern * 0.25], [lr * 0.5, lantern * 0.45], [0.06, lantern * 0.55]], 16, hex('#9fbf7a'));
    const [x, z] = at(du, dw), tip = ly + lantern * 1.27;
    B.cyl('bronze', x, tip + 0.45, z, 0.03, 0.03, 0.9, 6, hex('#3a3a36'));
    B.box('bronze', x, tip + 0.62, z, 0.45, 0.05, 0.05, yaw, hex('#3a3a36'));
    B.geo('bronze', new THREE.SphereGeometry(0.16, 10, 8), new THREE.Matrix4().makeTranslation(x, tip + 0.05, z), hex('#8a7a4a'));
    anchors[key] = [x, tip + 0.9, z];
  };
  // Octagonal drum with windows, then the majolica dome.
  lathe('plaster1', 0, 0, ch + 0.6, [[4.15, 0], [4.15, 3.0], [4.5, 3.1], [4.5, 3.4], [0, 3.4]], 8, SALMON);
  for (let k = 0; k < 8; k++) { const an = (k + 0.5) * Math.PI / 4; const [x, z] = at(Math.cos(an) * 3.86, Math.sin(an) * 3.86); B.box('glass', x, ch + 2.3, z, 1.0, 1.7, 0.1, yaw - an * 180 / Math.PI + 90, hex('#ffffff')); }
  { const [x, z] = at(0, 0); anchors['dome.main.base'] = [x, ch + 4.0, z]; }
  dome(0, 0, ch + 4.3, 4.25, 4.0, 2.3, 'dome.main.top');

  // Cream drum of the choir, the church's face to the sea.
  const DR = { du: 6.6, dw: 4.6, r: 6.3 }, dh = F + 10.4;
  { const seg = 28, c = at(DR.du, DR.dw);
    for (let k = 0; k < seg; k++) {
      const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2;
      const p = [c[0] + Math.cos(a1) * DR.r, c[1] + Math.sin(a1) * DR.r], q = [c[0] + Math.cos(a0) * DR.r, c[1] + Math.sin(a0) * DR.r];
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]), t = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [-t[1], t[0]];
      const facing = n[1] > -0.3 || n[0] > 0.3;
      const openings = facing && k % 3 === 1 ? [{ s0: L / 2 - 0.55, s1: L / 2 + 0.55, y0: F + 5.2, y1: F + 8.2, kind: 'arch' }, { s0: L / 2 - 0.5, s1: L / 2 + 0.5, y0: F + 1.2, y1: F + 3.2, kind: 'win' }] : [];
      wall(B, { a: p, t, n, L, y0: F - 4, y1: dh, mat: 'plaster1', tint: CREAM, openings, shutter: hex('#3f6a52'), lit: night ? 0.7 : 0, seed: 7100 + k, trim: CHALK });
    }
    lathe('plaster1', DR.du, DR.dw, dh, [[DR.r + 0.1, 0], [DR.r + 0.45, 0.12], [DR.r + 0.45, 0.4], [DR.r + 0.2, 0.5], [0, 0.5]], 40, CHALK);
    lathe('plaster1', DR.du, DR.dw, F + 4.3, [[DR.r, 0], [DR.r + 0.14, 0.03], [DR.r + 0.14, 0.2], [DR.r, 0.24]], 40, CHALK);
    lathe('coppi', DR.du, DR.dw, dh + 0.5, [[DR.r + 0.3, 0], [0.01, 1.9]], 40, TILE, [10, 1.6]);
    anchors['collegiata.apse.eave'] = [c[0] + DR.r * u[0], dh + 0.5, c[1] + DR.r * u[1]];
  }
  // Turret with the small dome on the sea side, by the west front.
  const SD = [-14.5, 10.4];
  lathe('plaster1', SD[0], SD[1], F, [[2.1, 0], [2.1, 7.6], [2.4, 7.7], [2.4, 8.0], [0, 8.0]], 8, SALMON);
  for (let k = 0; k < 8; k++) { const an = (k + 0.5) * Math.PI / 4; const [x, z] = at(SD[0] + Math.cos(an) * 1.96, SD[1] + Math.sin(an) * 1.96); B.box('glass', x, F + 5.9, z, 0.55, 1.5, 0.1, yaw - an * 180 / Math.PI + 90, hex('#ffffff')); }
  dome(SD[0], SD[1], F + 8.3, 2.3, 2.2, 1.4, 'dome.small.top');

  // ---- Campanile: ochre shaft, bell stage, two octagonal stages, brick cap.
  const T = { du: -9.5, dw: -8.2, half: 2.5 };
  const tower = (y0, y1, half, tint, arches, sides = 4) => {
    if (sides === 4) {
      const c = [[-half, half], [half, half], [half, -half], [-half, -half]];
      for (let i = 0; i < 4; i++) {
        const p = [T.du + c[(i + 1) % 4][0], T.dw + c[(i + 1) % 4][1]], q = [T.du + c[i][0], T.dw + c[i][1]];
        churchWall(p, q, y0, y1, tint, arches ? [{ s0: half - 0.8, s1: half + 0.8, y0: y0 + 0.9, y1: y1 - 0.9, kind: 'blind', recess: 0.9 }] : []);
      }
    } else {
      for (let k = 0; k < 8; k++) {
        const a0 = (k + 0.5) / 8 * Math.PI * 2, a1 = (k + 1.5) / 8 * Math.PI * 2;
        const p = [T.du + Math.cos(a1) * half, T.dw + Math.sin(a1) * half], q = [T.du + Math.cos(a0) * half, T.dw + Math.sin(a0) * half];
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        churchWall(q, p, y0, y1, tint, arches ? [{ s0: L / 2 - 0.5, s1: L / 2 + 0.5, y0: y0 + 0.6, y1: y1 - 0.7, kind: 'arch', recess: 0.5, noShutter: true }] : []);
      }
    }
  };
  const band = (y, half, h = 0.35, tint = CHALK, seg = 4) => lathe('plaster1', T.du, T.dw, y, [[half * (seg === 4 ? Math.SQRT2 : 1) + 0.1, 0], [half * (seg === 4 ? Math.SQRT2 : 1) + 0.35, h * 0.4], [half * (seg === 4 ? Math.SQRT2 : 1) + 0.35, h], [0, h]], seg, tint);
  tower(F - 6, F + 11.5, T.half, OCHRE, false);
  { const g = new THREE.CylinderGeometry(1, 1, 0.35, 4).rotateY(Math.PI / 4); B.geo('plaster1', g, M(T.du, F + 11.5, T.dw).multiply(new THREE.Matrix4().makeScale((T.half + 0.3) * Math.SQRT2, 1, (T.half + 0.3) * Math.SQRT2)), CHALK); }
  tower(F + 11.65, F + 17.0, T.half - 0.1, OCHRE, true);
  { const g = new THREE.CylinderGeometry(1, 1, 0.45, 4).rotateY(Math.PI / 4); B.geo('plaster1', g, M(T.du, F + 17.2, T.dw).multiply(new THREE.Matrix4().makeScale((T.half + 0.4) * Math.SQRT2, 1, (T.half + 0.4) * Math.SQRT2)), CHALK); }
  { const [x, z] = at(T.du, T.dw); anchors['campanile.cornice'] = [x, F + 17.4, z]; anchors['campanile.base'] = [x, F, z]; }
  tower(F + 17.4, F + 22.2, 2.45, UMBER, true, 8);
  { const g = new THREE.CylinderGeometry(2.85, 2.85, 0.4, 8).rotateY(Math.PI / 8); B.geo('plaster1', g, M(T.du, F + 22.4, T.dw), CHALK); }
  tower(F + 22.6, F + 25.4, 2.0, OCHRE, true, 8);
  { const g = new THREE.CylinderGeometry(2.35, 2.35, 0.35, 8).rotateY(Math.PI / 8); B.geo('plaster1', g, M(T.du, F + 25.55, T.dw), CHALK); }
  lathe('brick', T.du, T.dw, F + 25.7, [[2.0, 0], [1.8, 0.8], [1.2, 1.5], [0.3, 1.95], [0.05, 2.1]], 8, hex('#ffffff'));
  { const [x, z] = at(T.du, T.dw); B.cyl('bronze', x, F + 28.2, z, 0.03, 0.03, 0.9, 6, hex('#3a3a36')); B.box('bronze', x, F + 28.35, z, 0.4, 0.05, 0.05, yaw, hex('#3a3a36')); anchors['campanile.top'] = [x, F + 27.8, z]; }
  void band; void TINTS;

  return { floor: F, drum: at(DR.du, DR.dw), drumRadius: DR.r, dome: at(0, 0), tower: at(T.du, T.dw), at };
}
