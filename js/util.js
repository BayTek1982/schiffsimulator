/* Schiff-Simulator – Hilfsfunktionen */
(function () {
  'use strict';
  const SS = (window.SS = window.SS || {});
  const U = (SS.U = {});

  U.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.smooth = (a, b, x) => { x = U.clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  U.mod = (a, n) => ((a % n) + n) % n;
  U.damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
  U.wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  U.rad = (d) => d * Math.PI / 180;
  U.deg = (r) => r * 180 / Math.PI;

  // deterministischer Zufall (mulberry32)
  U.rng = function (seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  U.hash2 = function (x, y) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  U.noise2 = function (x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = U.hash2(xi, yi), b = U.hash2(xi + 1, yi), c = U.hash2(xi, yi + 1), d = U.hash2(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  U.fbm = function (x, y, oct) {
    let v = 0, amp = 0.5, f = 1;
    for (let i = 0; i < (oct || 4); i++) { v += amp * U.noise2(x * f, y * f); f *= 2.03; amp *= 0.5; }
    return v;
  };

  U.fmtTime = function (t) {
    if (t == null || !isFinite(t)) return '–:––';
    const m = Math.floor(t / 60), s = Math.floor(t - m * 60);
    return m + ':' + (s < 10 ? '0' : '') + s;
  };
  U.fmtNum = (v, d) => v.toFixed(d == null ? 1 : d).replace('.', ',');
  U.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // lokaler Speicher (kann im Artefakt fehlen)
  U.store = {
    get(k, def) { try { const v = localStorage.getItem('schiff.' + k); return v == null ? def : JSON.parse(v); } catch (e) { return def; } },
    set(k, v) { try { localStorage.setItem('schiff.' + k, JSON.stringify(v)); } catch (e) { /* egal */ } },
  };

  // Schnittpunkt zweier Kreise; side = +1/-1 wählt die Lösung links/rechts der Linie a→b
  U.circ2 = function (ax, ay, ar, bx, by, br, side, out) {
    const dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 1e-9;
    let a = (ar * ar - br * br + d * d) / (2 * d), h2 = ar * ar - a * a;
    const ok = h2 >= 0; const h = Math.sqrt(Math.max(0, h2));
    const mx = ax + (a * dx) / d, my = ay + (a * dy) / d;
    out[0] = mx - (side * h * dy) / d; out[1] = my + (side * h * dx) / d;
    return ok;
  };

  // ---------- Three.js-Helfer ----------
  U.col = (hex) => new THREE.Color(hex).convertSRGBToLinear();
  U.canvas = function (w, h) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    return [c, c.getContext('2d')];
  };
  U.tex = function (canvas, o) {
    o = o || {};
    const t = new THREE.CanvasTexture(canvas);
    t.encoding = o.linear ? THREE.LinearEncoding : THREE.sRGBEncoding;
    if (o.repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (o.repeat.length) t.repeat.set(o.repeat[0], o.repeat[1]); }
    t.anisotropy = o.aniso || U.maxAniso || 4;
    return t;
  };
  // Geometrie skalieren, drehen (YXZ), verschieben
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  U.xf = function (g, x, y, z, rx, ry, rz, sx, sy, sz) {
    _e.set(rx || 0, ry || 0, rz || 0, 'YXZ'); _q.setFromEuler(_e);
    _p.set(x || 0, y || 0, z || 0); _s.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
    g.applyMatrix4(_m.compose(_p, _q, _s));
    return g;
  };
  U.box = (w, h, d, x, y, z, rx, ry, rz) => U.xf(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  // Zylinder entlang einer Achse ('x', 'y', 'z')
  U.cyl = function (r, len, x, y, z, axis, seg, r2) {
    const g = new THREE.CylinderGeometry(r2 == null ? r : r2, r, len, seg || 16);
    if (axis === 'x') g.rotateZ(-Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2);
    return g.translate(x || 0, y || 0, z || 0);
  };
  // Rohr / Balken zwischen zwei Punkten
  U.tube = function (x0, y0, z0, x1, y1, z1, r, seg) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz);
    const g = new THREE.CylinderGeometry(r, r, len, seg || 8); g.rotateX(Math.PI / 2);
    return U.xf(g, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, -Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
  };
  U.beam = function (x0, y0, z0, x1, y1, z1, w, h) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz);
    return U.xf(new THREE.BoxGeometry(w, h == null ? w : h, len), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, -Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
  };
  // Umriss (Punkte in XY) in Z-Richtung ausziehen, mittig um z = 0, mit abgerundeten Kanten
  U.extrude = function (pts, depth, bevel, seg) {
    const sh = new THREE.Shape();
    pts.forEach((p, i) => (i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1])));
    sh.closePath();
    const b = bevel || 0;
    const g = new THREE.ExtrudeGeometry(sh, { depth: depth - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: seg || 2, curveSegments: 6 });
    return g.translate(0, 0, -(depth - 2 * b) / 2);
  };
  // Quader mit runden Kanten (Breite x, Höhe y, Tiefe z)
  U.rbox = function (w, h, d, r, x, y, z) {
    r = Math.min(r, w / 2 - 0.001, h / 2 - 0.001);
    const sh = new THREE.Shape(), hw = w / 2, hh = h / 2;
    sh.moveTo(-hw + r, -hh); sh.lineTo(hw - r, -hh); sh.absarc(hw - r, -hh + r, r, -Math.PI / 2, 0, false);
    sh.lineTo(hw, hh - r); sh.absarc(hw - r, hh - r, r, 0, Math.PI / 2, false);
    sh.lineTo(-hw + r, hh); sh.absarc(-hw + r, hh - r, r, Math.PI / 2, Math.PI, false);
    sh.lineTo(-hw, -hh + r); sh.absarc(-hw + r, -hh + r, r, Math.PI, Math.PI * 1.5, false);
    const b = Math.min(r * 0.6, d / 2 - 0.001);
    const g = new THREE.ExtrudeGeometry(sh, { depth: d - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 4 });
    return g.translate(x || 0, y || 0, (z || 0) - (d - 2 * b) / 2);
  };
  U.tint = function (g, hex) { g.userData.col = U.col(hex); return g; };

  // Normalen glätten: Flächen am selben Punkt teilen sich die Normale, wenn sie weniger als «deg» auseinander liegen
  U.crease = function (g0, deg) {
    const g = g0.index ? g0.toNonIndexed() : g0, pos = g.attributes.position.array, n = pos.length / 9;
    const fn = new Float32Array(n * 3), map = new Map(), cosT = Math.cos(U.rad(deg == null ? 40 : deg));
    for (let f = 0; f < n; f++) {
      const o = f * 9, ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2], bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
      fn[f * 3] = ay * bz - az * by; fn[f * 3 + 1] = az * bx - ax * bz; fn[f * 3 + 2] = ax * by - ay * bx;       // Länge = doppelte Fläche (als Gewicht)
      for (let k = 0; k < 3; k++) {
        const key = Math.round(pos[o + k * 3] * 2000) + '_' + Math.round(pos[o + k * 3 + 1] * 2000) + '_' + Math.round(pos[o + k * 3 + 2] * 2000);
        let l = map.get(key); if (!l) map.set(key, (l = [])); l.push(f);
      }
    }
    const nor = new Float32Array(n * 9);
    for (let f = 0; f < n; f++) {
      const fx = fn[f * 3], fy = fn[f * 3 + 1], fz = fn[f * 3 + 2], fl = Math.hypot(fx, fy, fz) || 1;
      for (let k = 0; k < 3; k++) {
        const o = f * 9 + k * 3, key = Math.round(pos[o] * 2000) + '_' + Math.round(pos[o + 1] * 2000) + '_' + Math.round(pos[o + 2] * 2000);
        let x = 0, y = 0, z = 0;
        for (const j of map.get(key)) { const jx = fn[j * 3], jy = fn[j * 3 + 1], jz = fn[j * 3 + 2], jl = Math.hypot(jx, jy, jz) || 1; if ((fx * jx + fy * jy + fz * jz) / (fl * jl) >= cosT) { x += jx; y += jy; z += jz; } }
        const l = Math.hypot(x, y, z) || 1; nor[o] = x / l; nor[o + 1] = y / l; nor[o + 2] = z / l;
      }
    }
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.userData = g0.userData;
    return g;
  };

  // mehrere Geometrien zu einer (nicht indizierten) verschmelzen; Farben über userData.col
  U.merge = function (list, withColor) {
    let total = 0; const parts = [];
    for (const g0 of list) {
      if (!g0) continue;
      const g = g0.index ? g0.toNonIndexed() : g0;
      if (!g.attributes.normal) g.computeVertexNormals();
      parts.push([g, g0.userData.col]); total += g.attributes.position.count;
    }
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
    const col = withColor ? new Float32Array(total * 3) : null;
    let o = 0;
    for (const [g, c] of parts) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array.subarray(0, n * 3), o * 3);
      nor.set(g.attributes.normal.array.subarray(0, n * 3), o * 3);
      if (g.attributes.uv) uv.set(g.attributes.uv.array.subarray(0, n * 2), o * 2);
      if (col) {
        if (g.attributes.color) col.set(g.attributes.color.array.subarray(0, n * 3), o * 3);
        else { const r = c ? c.r : 1, gg = c ? c.g : 1, b = c ? c.b : 1; for (let i = 0; i < n; i++) { col[(o + i) * 3] = r; col[(o + i) * 3 + 1] = gg; col[(o + i) * 3 + 2] = b; } }
      }
      o += n;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return out;
  };
  // Liste von Geometrien → ein Mesh (mit Farben je Teil), Kanten geglättet
  U.mesh = function (list, mat, o) {
    o = o || {};
    const g = U.merge(list.map((p) => (o.crease === false ? p : U.crease(p, o.crease))), true);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = o.cast !== false; m.receiveShadow = o.receive !== false;
    return m;
  };
})();
