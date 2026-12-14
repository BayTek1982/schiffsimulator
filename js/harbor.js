/* Schiff-Simulator – der Hafen: Kaimauern, Molen, Kräne, Container, Tonnen, Leuchtfeuer, Licht und Wetter */
(function () {
  'use strict';
  const SS = window.SS, U = SS.U, Gf = SS.Gfx, sm = U.smooth;
  const QY = 2.8;                                                   // Höhe der Kaikante über dem Wasser
  // Land als Rechtecke [x0, z0, x1, z1, Art] – Norden ist −z
  const LAND = [[-1700, -60, -330, 1000, 'land'], [330, -60, 1700, 1000, 'land'], [-330, 400, 330, 1000, 'land'], [-30, 190, 30, 400, 'pier'], [-330, -47, -31, -33, 'mole'], [31, -47, 330, -33, 'mole']];
  // Tonnen im Fahrwasser: einlaufend (Kurs Süd) liegt Grün an Steuerbord (Westen), Rot an Backbord (Osten)
  const BUOYS = [];
  for (let i = 0; i < 5; i++) { const z = -130 - i * 118; BUOYS.push({ x: -37, z, k: 'g', ph: i * 0.2 }, { x: 37, z, k: 'r', ph: i * 0.2 + 0.5 }); }
  BUOYS.push({ x: 0, z: -735, k: 'w', ph: 0 }, { x: -200, z: 40, k: 'y', ph: 0.3 }, { x: 200, z: 40, k: 'y', ph: 0.6 });

  function shelter(x, z) {
    const inB = sm(-52, -30, z) * sm(345, 325, Math.abs(x)); let a = U.lerp(1, 0.26, inB);
    const e = Math.exp(-(x * x) / 2400) * sm(170, -40, z) * sm(-60, -30, z); a = Math.max(a, 0.26 + 0.6 * e);
    return a;
  }
  // Platte mit Bild-Koordinaten in Metern
  function slab(x0, z0, x1, z1, y0, y1, hex, sc) {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv; sc = sc || 9;
    for (let i = 0; i < p.count; i++) { if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, p.getX(i) / sc, p.getZ(i) / sc); else if (Math.abs(n.getX(i)) > 0.5) uv.setXY(i, p.getZ(i) / sc, p.getY(i) / sc); else uv.setXY(i, p.getX(i) / sc, p.getY(i) / sc); }
    return U.tint(g, hex);
  }

  function create(scene, renderer, water, fx) {
    const H = { QY, LAND, rects: LAND.slice(), buoys: [], shelter, night: 0, wind: { dir: 270, speed: 0 }, currentK: 0, t: 0 };
    const M = Gf.mat, Mo = SS.Models, C = Mo.C;
    const sky = Gf.createSky(); scene.add(sky.mesh);
    const sun = new THREE.DirectionalLight(0xffffff, 3); sun.castShadow = true; scene.add(sun, sun.target);
    const sc = sun.shadow.camera; sc.near = 1; sc.far = 900; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.08;
    scene.fog = new THREE.FogExp2(0xaabbcc, 0.001);
    const hemi = new THREE.HemisphereLight(0xffffff, 0x445566, 0.3); scene.add(hemi);
    let envTex = null, shHalf = 110;
    water.shelter = shelter;

    // ---------- Maske fürs Wasser: R = Wellenhöhe im Schutz der Molen, G = Schaumsaum an Mauern ----------
    function mask(extra) {
      const MK = SS.Water.MASK, n = 1024, rs = LAND.concat(extra);
      const [c, g] = U.canvas(n, n), im = g.createImageData(n, n), d = im.data;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = MK.x0 + (i + 0.5) / n * MK.size, z = MK.z0 + (j + 0.5) / n * MK.size; let best = 99;
        for (let k = 0; k < rs.length; k++) { const r = rs[k], dx = Math.max(r[0] - x, 0, x - r[2]), dz = Math.max(r[1] - z, 0, z - r[3]), dd = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz); if (dd < best) best = dd; }
        const q = (j * n + i) * 4; d[q] = shelter(x, z) * 255; d[q + 1] = best <= 0 ? 150 : U.clamp(1 - best / 3.2, 0, 1) * 255; d[q + 2] = 0; d[q + 3] = 255;
      }
      g.putImageData(im, 0, 0);
      const t = new THREE.CanvasTexture(c); t.flipY = false; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; water.setMask(t);
    }

    // ---------- Kaimauern und Flächen ----------
    const conc = [], sheet = [], steel = [], matte = [], paint = [], rub = [];
    for (const r of LAND) if (r[4] !== 'mole') {
      conc.push(slab(r[0], r[1], r[2], r[3], QY - 1.1, QY, 0xa6a39b));
      sheet.push(slab(r[0] + 0.25, r[1] + 0.25, r[2] - 0.25, r[3] - 0.25, -7, QY - 1.1, 0x5c4a3e, 3.2));
    }
    // Asphalt, Fahrspuren, Grün weiter hinten
    const top = (x0, z0, x1, z1, hex, dy) => conc.push(slab(x0, z0, x1, z1, QY - 0.2, QY + (dy || 0.02), hex));
    top(352, -50, 640, 395, 0x4b4e52); top(-640, -50, -352, 395, 0x55585a); top(-320, 422, 320, 470, 0x45484c); top(640, -58, 1700, 1000, 0x56604a, 0.03); top(-1700, -58, -640, 1000, 0x56604a, 0.03); top(-640, 560, 640, 1000, 0x56604a, 0.03);
    for (const [x0, z0, x1, z1] of [[331, -32, 331.5, 399], [-331.5, -32, -331, 399], [-329, 400.5, -31, 401], [31, 400.5, 329, 401], [-30.6, 191, -30.1, 399], [30.1, 191, 30.6, 399], [-29, 190.4, 29, 190.9]]) paint.push(U.tint(U.box(Math.abs(x1 - x0) + 0.5, 0.05, Math.abs(z1 - z0) + 0.5, (x0 + x1) / 2 + Math.sign(x0) * 0.9 * (Math.abs(x1 - x0) < 2 ? 1 : 0), QY + 0.03, (z0 + z1) / 2 + (Math.abs(z1 - z0) < 2 ? (z0 > 300 ? 0.9 : -0.2) : 0)), 0xe0b21c));
    // Kranschienen am Ostkai
    for (const x of [336, 354]) steel.push(U.tint(U.box(0.14, 0.1, 420, x, QY + 0.05, 180), 0x33373b));
    // Fender (Gummi), Poller und Leitern an allen Kaikanten: [fester Wert, von, bis, Achse, Richtung nach außen]
    const FACES = [[-330, -28, 396, 'z', 1], [330, -28, 396, 'z', -1], [400, -326, -34, 'x', -1], [400, 34, 326, 'x', -1], [-30, 194, 396, 'z', -1], [30, 194, 396, 'z', 1], [190, -26, 26, 'x', -1]];
    const fend = [], boll = [];
    for (const [f, a0, a1, ax, dir] of FACES) {
      const n = Math.round((a1 - a0) / 9);
      for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; fend.push(ax === 'z' ? [f + dir * 0.28, a] : [a, f + dir * 0.28]); if (i % 2 === 0) boll.push(ax === 'z' ? [f - dir * 0.9, a + 2] : [a + 2, f - dir * 0.9]); if (i % 6 === 3) { const lx = ax === 'z' ? f + dir * 0.1 : a + 4, lz = ax === 'z' ? a + 4 : f + dir * 0.1; steel.push(U.tint(U.box(ax === 'z' ? 0.08 : 0.5, 3.4, ax === 'z' ? 0.5 : 0.08, lx, QY - 1.6, lz), 0xc9b21c)); } }
    }
    { const g = U.cyl(0.3, 2.9, 0, 0, 0, 'y', 10), im = new THREE.InstancedMesh(g, M.rubber, fend.length), m = new THREE.Matrix4(); im.instanceColor = null; fend.forEach((p, i) => im.setMatrixAt(i, m.makeTranslation(p[0], QY - 1.45, p[1]))); im.castShadow = true; scene.add(im); M.rubber.color = new THREE.Color(1, 1, 1);
      const col = new THREE.Color(0x0d0e10).convertSRGBToLinear(); for (let i = 0; i < fend.length; i++) im.setColorAt(i, col);
      const bg = U.merge([U.cyl(0.24, 0.55, 0, 0.28, 0, 'y', 10), U.cyl(0.36, 0.14, 0, 0.6, 0, 'y', 10), U.cyl(0.42, 0.06, 0, 0.03, 0, 'y', 10)]), bm = new THREE.InstancedMesh(bg, M.rubber, boll.length), c2 = new THREE.Color(0x1d1f22).convertSRGBToLinear();
      boll.forEach((p, i) => { bm.setMatrixAt(i, m.makeTranslation(p[0], QY, p[1])); bm.setColorAt(i, c2); }); bm.castShadow = true; scene.add(bm); }

    // ---------- Molen aus Bruchstein mit Leuchtturm am Kopf ----------
    function mole(xa, xb, dir) {                                      // läuft von xa (Land) nach xb (Kopf)
      const pr = [[-12.5, -4.2], [-7.1, 0], [-4.4, 2.2], [-3.2, 3.0], [3.2, 3.0], [4.4, 2.2], [7.1, 0], [12.5, -4.2]], pos = [], uv = [], idx = [], n = Math.ceil(Math.abs(xb - xa) / 2.5), np = pr.length, cz = -40;
      const jit = (x, z, y) => (U.hash2(Math.round(x * 3.1), Math.round(z * 5.3 + y * 7)) - 0.5);
      for (let i = 0; i <= n + 6; i++) {
        const end = i > n ? (i - n) / 6 : 0, x = i > n ? xb + dir * 7.5 * Math.sin(end * Math.PI / 2) : xa + (xb - xa) * i / n, k = i > n ? Math.cos(end * Math.PI / 2) : 1;
        for (let j = 0; j < np; j++) { const z = cz + pr[j][0] * (0.08 + 0.92 * k) + jit(x, j, 1) * 0.9, y = pr[j][1] - (1 - k) * (pr[j][1] > 0 ? pr[j][1] * 0.2 : 0) + jit(x, j, 2) * (j === 3 || j === 4 ? 0.1 : 0.7); pos.push(x + jit(x, j, 3) * 0.8, y, z); uv.push(x / 7, (pr[j][0] + pr[j][1]) / 7); }
      }
      for (let i = 0; i < n + 6; i++) for (let j = 0; j < np - 1; j++) { const a = i * np + j, b = a + np; if (dir > 0) idx.push(a, a + 1, b, b, a + 1, b + 1); else idx.push(a, b, a + 1, b, b + 1, a + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const col = new Float32Array(pos.length); for (let i = 0; i < col.length; i += 3) { const k = 0.75 + U.hash2(i, 7) * 0.4; col[i] = k; col[i + 1] = k; col[i + 2] = k; } g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, M.rock); m.castShadow = true; m.receiveShadow = true; scene.add(m);
      conc.push(slab(Math.min(xa, xb - dir * 2), cz - 1.7, Math.max(xa, xb - dir * 2), cz + 1.7, 2.7, 3.25, 0xa9a69d));
      // Molenfeuer: Turm in der Farbe der Fahrwasserseite
      const tx = xb + dir * 1.5, red = dir < 0, tc = red ? 0xb8281e : 0x1f7a46;
      paint.push(U.tint(U.cyl(1.5, 0.8, tx, 3.5, cz, 'y', 16), 0xb0aea6), U.tint(U.cyl(1.05, 3.2, tx, 5.5, cz, 'y', 16, 0.9), tc), U.tint(U.cyl(0.9, 2.6, tx, 8.4, cz, 'y', 16, 0.78), C.white), U.tint(U.cyl(0.78, 2.2, tx, 10.8, cz, 'y', 16, 0.7), tc), U.tint(U.cyl(1.25, 0.14, tx, 11.95, cz, 'y', 16), C.dark), U.tint(U.cyl(0.4, 0.5, tx, 13.6, cz, 'y', 12, 0.05), tc));
      matte.push(U.tint(U.cyl(0.55, 1.1, tx, 12.6, cz, 'y', 12), 0xd8e6e2));
      Mo.rail(RP, circle(tx, cz, 1.2, 12.02), 0.9);
      fx.light({ p: [tx, 12.7, cz], c: red ? [1, 0.08, 0.05] : [0.1, 1, 0.3], s: 1.9, per: 4, duty: 0.5, ph: red ? 0 : 0.5 });
    }
    const circle = (x, z, r, y) => { const a = []; for (let i = 0; i <= 12; i++) a.push([x + Math.cos(i / 12 * 6.283) * r, y, z + Math.sin(i / 12 * 6.283) * r]); return a; };
    const RP = Mo.parts();
    mole(-330, -38, 1); mole(330, 38, -1);

    // ---------- Richtfeuer: Unterfeuer am Pierkopf, Oberfeuer dahinter – in Linie = Kurs 180° durch die Einfahrt ----------
    paint.push(U.tint(U.cyl(1.0, 9.5, 0, QY + 4.75, 198, 'y', 14, 0.7), C.white), U.tint(U.cyl(0.9, 2.0, 0, QY + 5.5, 198, 'y', 14, 0.82), 0xb8281e), U.tint(U.cyl(1.1, 0.14, 0, QY + 9.5, 198, 'y', 14), C.dark));
    matte.push(U.tint(U.cyl(0.5, 1.0, 0, QY + 10.1, 198, 'y', 10), 0xd8e6e2), U.tint(U.box(2.4, 2.4, 0.12, 0, QY + 12.2, 198, 0, 0, Math.PI / 4), 0xd8d8d2));
    for (const sx of [-2.2, 2.2]) for (const sz of [-2.2, 2.2]) steel.push(U.tint(U.tube(sx, QY, 436 + sz, sx * 0.25, QY + 25, 436 + sz * 0.25, 0.12), C.white));
    for (let y = 5; y < 25; y += 5) { const k = 1 - y / 25 * 0.75, w = 2.2 * k; steel.push(U.tint(U.box(w * 2, 0.1, 0.1, 0, QY + y, 436 - w), C.white), U.tint(U.box(w * 2, 0.1, 0.1, 0, QY + y, 436 + w), C.white), U.tint(U.box(0.1, 0.1, w * 2, -w, QY + y, 436), C.white), U.tint(U.box(0.1, 0.1, w * 2, w, QY + y, 436), C.white)); }
    matte.push(U.tint(U.box(3.2, 3.2, 0.14, 0, QY + 22, 435.3, 0, 0, Math.PI / 4), 0xd8d8d2), U.tint(U.cyl(0.5, 1.0, 0, QY + 25.5, 436, 'y', 10), 0xd8e6e2));
    fx.light({ p: [0, QY + 10.2, 197.4], c: [1, 0.96, 0.85], s: 2.2, per: 4, duty: 0.5 }); fx.light({ p: [0, QY + 25.6, 435.4], c: [1, 0.96, 0.85], s: 2.8, per: 4, duty: 0.5 });

    // ---------- Containerbrücken am Ostkai ----------
    function craneGeo(up) {
      const P = [], bl = 0x24507c, y0 = QY, hL = 30, xw = 336 - 345, xl = 354 - 345;       // Schienen bei x = 336 und 354, Kranmitte 345
      for (const x of [xw, xl]) for (const z of [-9, 9]) { P.push(U.tint(U.box(1.3, hL, 1.3, x, y0 + hL / 2 + 1, z), bl), U.tint(U.box(2.2, 1.2, 3.4, x, y0 + 0.7, z), C.dark)); }
      for (const z of [-9, 9]) P.push(U.tint(U.box(xl - xw + 1.3, 1.5, 1.2, (xw + xl) / 2, y0 + 12, z), bl), U.tint(U.box(xl - xw + 1.3, 1.8, 1.3, (xw + xl) / 2, y0 + hL + 1, z), bl), U.tint(U.beam(xw, y0 + 12.5, z, xl, y0 + hL, z, 0.6), bl));
      for (const x of [xw, xl]) P.push(U.tint(U.box(1.1, 1.5, 18, x, y0 + hL + 1, 0), bl), U.tint(U.box(0.9, 1.0, 18, x, y0 + 12, 0), bl));
      const yb = y0 + hL + 3.2;
      P.push(U.tint(U.box(34, 1.6, 2.2, xl + 6, yb, 0), bl), U.tint(U.box(7, 4, 6.5, xl + 12, yb + 2.8, 0), C.white));                   // hinterer Ausleger, Maschinenhaus
      for (const z of [-3.2, 3.2]) { P.push(U.tint(U.box(0.8, 17, 0.8, xw + 0.6, yb + 8.5, z), bl), U.tint(U.beam(xw + 0.6, yb + 17, z, xl + 20, yb + 0.8, z, 0.45), bl)); }
      P.push(U.tint(U.box(1.0, 0.9, 7.2, xw + 0.6, yb + 17, 0), bl));
      const tip = up ? [xw - 12, yb + 40] : [xw - 44, yb];
      for (const z of [-1.9, 1.9]) { P.push(U.tint(U.beam(xw - 1, yb, z, tip[0], tip[1], z, 1.0, 1.5), bl)); P.push(U.tint(U.tube(xw + 0.6, yb + 17, z * 1.6, (xw + tip[0]) / 2 - (up ? 4 : 0), (yb + tip[1]) / 2 + (up ? 6 : 0.8), z, 0.09), C.dark), U.tint(U.tube(xw + 0.6, yb + 17, z * 1.6, tip[0] + (up ? 1 : 3), tip[1] + (up ? -3 : 0.8), z, 0.09), C.dark)); }
      for (let i = 1; i < 8; i++) { const k = i / 8; P.push(U.tint(U.box(0.3, 0.3, 3.8, xw - 1 + (tip[0] - xw + 1) * k, yb + (tip[1] - yb) * k, 0), bl)); }
      P.push(U.tint(U.box(2.4, 2.2, 2.4, xw + 3, yb - 2.6, -5), C.white));
      return U.merge(P.map((p) => U.crease(p)), true);
    }
    const cg = craneGeo(false), cgUp = craneGeo(true), trolleys = [];
    for (const [z, up] of [[118, 0], [154, 0], [190, 0], [300, 1]]) {
      const m = new THREE.Mesh(up ? cgUp : cg, M.paint); m.position.set(345, 0, z); m.castShadow = true; m.receiveShadow = true; scene.add(m);
      fx.light({ p: [345, QY + 52, z], c: [1, 0.1, 0.05], s: 1.2, per: 2, duty: 0.5, ph: z * 0.01 });
      for (const dx of [-12, -32]) fx.light({ p: [345 + dx, QY + 32.5, z], c: [1, 0.86, 0.6], s: 1.8 });
      if (!up) {
        const t = new THREE.Group(), tp = [U.tint(U.box(3.4, 1.2, 4, 0, 0, 0), 0xd0d2cc), U.tint(U.box(12.3, 0.5, 2.5, 0, -1, 0, 0, Math.PI / 2), SS.Models.YEL)];
        for (const sx of [-1.1, 1.1]) for (const sz of [-1.1, 1.1]) tp.push(U.tint(U.box(0.05, 1, 0.05, sx, -0.5, sz), C.dark));
        const tm = U.mesh(tp, M.paint); t.add(tm); t.position.set(318, QY + 31.6, z); scene.add(t); trolleys.push({ g: t, cab: tm, z, ph: z * 0.37, spr: null });
        const spr = new THREE.Group(), cable = new THREE.Mesh(U.merge([U.box(0.06, 1, 0.06, -1, -0.5, -5), U.box(0.06, 1, 0.06, 1, -0.5, -5), U.box(0.06, 1, 0.06, -1, -0.5, 5), U.box(0.06, 1, 0.06, 1, -0.5, 5)]), M.rubber);
        const head = U.mesh([U.tint(U.box(2.6, 0.45, 12.4, 0, 0, 0), SS.Models.YEL)], M.paint), box = Mo.containers([[0, -2.82, 0, 0, 1]], z);
        spr.add(cable, head, box); t.add(spr); trolleys[trolleys.length - 1].spr = { cable, head, box };
      }
    }

    // ---------- Containerlager ----------
    { const list = [], r = U.rng(5);
      for (let bx = 0; bx < 4; bx++) for (let bz = 0; bz < 5; bz++) { const x0 = 372 + bx * 62, z0 = -22 + bz * 82;
        for (let row = 0; row < 6; row++) for (let s = 0; s < 5; s++) { const h = Math.max(0, Math.round(1 + r() * 3.4 - (r() < 0.12 ? 3 : 0))); for (let t = 0; t < h; t++) list.push([x0 + row * 2.9, QY + 0.02 + t * 2.6, z0 + s * 12.9 + 6, 0, 1]); } }
      for (let i = 0; i < 26; i++) for (let t = 0; t < 1 + ((r() * 2.5) | 0); t++) list.push([-600 + i * 6.6, QY + 0.02 + t * 2.6, 300 + (i % 3) * 0.2, 1, 1]);
      scene.add(Mo.containers(list, 3)); }

    // ---------- Gebäude: Speicher, Hallen, Silos, Tanks ----------
    const facade = (() => {
      const mk = (lit) => Gf.label(256, 256, (g) => {
        const r = U.rng(lit ? 9 : 4);
        if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); } else { g.fillStyle = '#e9e3da'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 2600; i++) { g.fillStyle = 'rgba(' + (150 + r() * 90 | 0) + ',' + (140 + r() * 80 | 0) + ',' + (130 + r() * 70 | 0) + ',.3)'; g.fillRect((r() * 32 | 0) * 8 + ((r() * 2 | 0) * 4), (r() * 64 | 0) * 4, 8, 4); } }
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const x = 14 + i * 64, y = 12 + j * 64;
          if (lit) { if (r() < 0.3) { g.fillStyle = r() < 0.7 ? '#ffca7a' : '#cfe4ff'; g.fillRect(x + 3, y + 3, 30, 36); } } else { g.fillStyle = '#e4e0d6'; g.fillRect(x - 2, y - 2, 40, 46); g.fillStyle = '#1a242b'; g.fillRect(x + 2, y + 2, 32, 38); g.fillStyle = '#e4e0d6'; g.fillRect(x + 16, y + 2, 3, 38); g.fillRect(x + 2, y + 18, 32, 3); } }
      });
      const a = mk(false), b = mk(true); for (const t of [a, b]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
      return { map: a, em: b };
    })();
    const mBuild = new THREE.MeshStandardMaterial({ map: facade.map, emissiveMap: facade.em, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0, roughness: 0.9, vertexColors: true });
    const builds = [], roofs = [];
    function building(x, z, w, d, h, hex, roof) {
      const g = new THREE.BoxGeometry(w, h, d).translate(x, QY + h / 2, z), uv = g.attributes.uv, n = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) { const side = Math.abs(n.getX(i)) > 0.5 ? d : w; if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, 0.02, 0.02); else uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(side / 11)), uv.getY(i) * Math.max(1, Math.round(h / 12.5))); }
      builds.push(U.tint(g, hex));
      if (roof) roofs.push(U.tint(U.xf(U.extrude([[-w / 2 - 0.4, 0], [w / 2 + 0.4, 0], [0, roof]], d + 0.8), x, QY + h, z), 0x3a3230)); else roofs.push(U.tint(U.box(w + 0.6, 0.5, d + 0.6, x, QY + h + 0.25, z), 0x3d4043));
    }
    { const r = U.rng(21); let x = -318;                                                       // Speicherzeile am Südkai
      while (x < 318) { const w = 22 + r() * 22; if (Math.abs(x + w / 2) > 26) building(x + w / 2, 500 + r() * 6, w - 1.5, 34, 20 + r() * 16, [0xb8644a, 0xa85a44, 0xc47a56, 0xd6cfc0, 0xb06a50][(r() * 5) | 0], r() < 0.6 ? 5 + r() * 3 : 0); x += w; }
      for (let i = 0; i < 40; i++) { const bx = -900 + r() * 1800, bz = 580 + r() * 330; building(bx, bz, 18 + r() * 30, 18 + r() * 26, 10 + r() * 34, [0xb9b4aa, 0xa85a44, 0xd6cfc0, 0x8d9298][(r() * 4) | 0], r() < 0.4 ? 4 : 0); }
      for (let i = 0; i < 9; i++) building(700 + r() * 800, -20 + r() * 500, 30 + r() * 40, 30 + r() * 40, 9 + r() * 14, [0xa9a49a, 0xc9c2b4, 0x7d8288][(r() * 3) | 0], 0);
    }
    // Lagerhallen am Westkai (Blech, flaches Satteldach, Tore)
    const shed = [];
    for (const [x, z, w, d, hex] of [[-420, 300, 90, 46, 0x7d8a8c], [-420, 236, 90, 46, 0x8a8f84], [-560, 120, 70, 110, 0x5f6f7a], [-430, -5, 60, 40, 0x8c8676]]) {
      shed.push(U.tint(U.box(w, 9, d, x, QY + 4.5, z), hex), U.tint(U.xf(U.extrude([[-d / 2 - 0.6, 0], [d / 2 + 0.6, 0], [0, 3.4]], w + 1), x, QY + 9, z, 0, Math.PI / 2), 0x4a5054));
      for (let i = -1; i <= 1; i++) matte.push(U.tint(U.box(0.2, 6, 9, x + w / 2 + 0.05, QY + 3, z + i * (d / 3.2)), 0x30506a));
    }
    // Silos und Tanks
    for (let i = 0; i < 6; i++) { const x = -372 - (i % 3) * 13, z = 62 + ((i / 3) | 0) * 13; paint.push(U.tint(U.cyl(6, 30, x, QY + 15, z, 'y', 20), 0xc8c6bd), U.tint(U.cyl(6, 2.5, x, QY + 31.2, z, 'y', 20, 1.2), 0xb4b2a9)); }
    paint.push(U.tint(U.box(30, 4, 6, -385, QY + 34, 68.5), 0x8d9396), U.tint(U.beam(-366, QY + 33, 68, -336, QY + 16, 96, 2.2, 2.6), 0x8d9396), U.tint(U.box(2, 16, 2, -338, QY + 8, 95), 0x6a7074));
    for (let i = 0; i < 8; i++) { const x = -470 - (i % 4) * 34, z = -30 + ((i / 4) | 0) * 34 + 470 * 0; paint.push(U.tint(U.cyl(13, 14, x - 120, QY + 7, z + 160 + ((i / 4) | 0) * 4, 'y', 28), i % 3 ? 0xdcdcd4 : 0xcfd6d8), U.tint(U.cyl(13.2, 0.5, x - 120, QY + 12.5, z + 160 + ((i / 4) | 0) * 4, 'y', 28), 0x9aa0a2)); }
    // Schüttgut am Westkai mit Hafenkran
    for (const [x, z, r, h, hex] of [[-380, 140, 17, 10, 0x2a2a2c], [-416, 150, 13, 8, 0x2a2a2c], [-386, 182, 15, 9, 0x8a7a5a]]) { const g = new THREE.ConeGeometry(r, h, 24, 3).translate(x, QY + h / 2, z); matte.push(U.tint(g, hex)); }
    paint.push(U.tint(U.box(8, 3, 8, -346, QY + 1.5, 120), 0x30343a), U.tint(U.cyl(1.6, 16, -346, QY + 11, 120, 'y', 14), SS.Models.YEL), U.tint(U.box(5, 4, 6, -346, QY + 20, 121), SS.Models.YEL), U.tint(U.beam(-346, QY + 21, 119, -318, QY + 38, 112, 1.2, 1.6), SS.Models.YEL));
    steel.push(U.tint(U.tube(-318, QY + 38, 112, -318, QY + 16, 112, 0.06), C.dark));
    // Lichtmasten auf den Kais
    const MASTS = []; for (let z = 20; z < 400; z += 72) MASTS.push([362, z], [-352, z]); for (let x = -290; x <= 290; x += 96) MASTS.push([x, 428]); MASTS.push([0, 300], [0, 230], [470, 100], [470, 260], [-470, 200]);
    for (const [x, z] of MASTS) { steel.push(U.tint(U.cyl(0.28, 26, x, QY + 13, z, 'y', 8, 0.14), 0x8d9396), U.tint(U.box(2.6, 0.5, 1.2, x, QY + 26.2, z), 0x5d6366)); fx.light({ p: [x, QY + 25.8, z], c: [1, 0.78, 0.46], s: 2.2 }); }
    // Lichtkegel der Masten am Boden (nachts sichtbar)
    const pool = new THREE.InstancedMesh(new THREE.CircleGeometry(26, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: Gf.label(64, 64, (g) => { g.clearRect(0, 0, 64, 64); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,200,130,.9)'); gr.addColorStop(1, 'rgba(255,200,130,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }, true), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: true }), MASTS.length);
    { const m = new THREE.Matrix4(); MASTS.forEach((p, i) => pool.setMatrixAt(i, m.makeTranslation(p[0], QY + 0.12, p[1]))); pool.renderOrder = 3; scene.add(pool); }
    // Windräder und Funkturm in der Ferne, ferne Küste
    const rotors = [];
    for (const [x, z] of [[1250, -20], [1420, 160], [1180, 320], [-1350, 60], [-1500, 300]]) { paint.push(U.tint(U.cyl(2.2, 90, x, QY + 45, z, 'y', 12, 1.2), 0xe6e6e2), U.tint(U.box(3, 3, 9, x, QY + 91, z), 0xe6e6e2));
      const bl = []; for (let i = 0; i < 3; i++) bl.push(U.tint(U.xf(U.box(1.6, 40, 0.5, 0, 20, 0), 0, 0, 0, 0, 0, i * 2.094), 0xeeeeea)); const rm = U.mesh(bl, M.matte, { cast: false }); rm.position.set(x, QY + 91, z - 5.2); scene.add(rm); rotors.push(rm); fx.light({ p: [x, QY + 93, z], c: [1, 0.1, 0.05], s: 1.6, per: 3, duty: 0.4 }); }
    steel.push(U.tint(U.cyl(1.6, 120, -160, QY + 60, 760, 'y', 8, 0.3), 0xc0392b)); for (const y of [40, 80, 119]) fx.light({ p: [-160, QY + y, 760], c: [1, 0.1, 0.05], s: 1.8 });
    { const far = [], r = U.rng(8); for (let i = 0; i < 46; i++) { const x = -4200 + i * 185 + r() * 60; far.push(U.tint(U.xf(new THREE.SphereGeometry(1, 10, 6), x, 0, -3300 - r() * 300, 0, 0, 0, 160 + r() * 160, 14 + r() * 26, 90), 0x4a5a4c)); }
      far.push(U.tint(U.box(9000, 8, 300, 0, 2, -3350), 0x4a5548));
      const fm = U.mesh(far, M.matte, { cast: false, crease: false }); fm.receiveShadow = false; scene.add(fm); }

    // ---------- alles zusammensetzen ----------
    const mk = (list, mat, o) => { if (!list.length) return; const m = U.mesh(list, mat, o); scene.add(m); return m; };
    mk(conc, M.concrete, { crease: false }); mk(sheet, M.sheet, { crease: false }); mk(steel, M.steel); mk(matte, M.matte); mk(paint, M.paint); mk(rub, M.rubber);
    mk(builds, mBuild, { crease: false }); mk(roofs, M.matte, { crease: false });
    const mShed = M.box.clone(); mShed.vertexColors = true; mShed.normalScale = new THREE.Vector2(0.5, 0.5); mk(shed, mShed, { crease: false });
    Mo.finish(scene, RP, M);

    // ---------- Tonnen ----------
    function buoyGeo(k) {
      const col = k === 'g' ? 0x1f8a4c : k === 'r' ? 0xc22a1e : k === 'y' ? 0xe0b21c : 0xc22a1e, P = [];
      P.push(U.tint(U.cyl(1.25, 1.0, 0, 0.15, 0, 'y', 16), col), U.tint(U.cyl(1.25, 0.5, 0, -0.6, 0, 'y', 16, 0.9), 0x1a1c1e));
      if (k === 'w') { for (let i = 0; i < 8; i++) P.push(U.tint(U.xf(new THREE.CylinderGeometry(1.27, 1.27, 1.0, 4, 1, true, i * 0.785, 0.785), 0, 0.15, 0), i % 2 ? 0xe8e8e2 : col)); }
      for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.78; P.push(U.tint(U.tube(Math.cos(a) * 0.95, 0.6, Math.sin(a) * 0.95, Math.cos(a) * 0.3, 3.3, Math.sin(a) * 0.3, 0.05), col)); }
      P.push(U.tint(U.cyl(0.42, 0.1, 0, 3.3, 0, 'y', 10), col), U.tint(U.cyl(0.14, 0.4, 0, 3.55, 0, 'y', 8), 0xd8e6e2));
      if (k === 'g') P.push(U.tint(U.cyl(0.75, 1.5, 0, 2.2, 0, 'y', 14, 0.05), col)); else if (k === 'r') P.push(U.tint(U.cyl(0.6, 1.2, 0, 2.1, 0, 'y', 14), col)); else if (k === 'w') P.push(U.tint(new THREE.SphereGeometry(0.45, 12, 8).translate(0, 4.2, 0), col)); else P.push(U.tint(U.box(0.9, 0.12, 0.12, 0, 4.1, 0, 0, 0, 0.785), col), U.tint(U.box(0.9, 0.12, 0.12, 0, 4.1, 0, 0, 0, -0.785), col));
      return U.merge(P.map((p) => U.crease(p)), true);
    }
    const bgeo = {};
    for (const b of BUOYS) {
      const m = new THREE.Mesh(bgeo[b.k] || (bgeo[b.k] = buoyGeo(b.k)), M.paint); m.castShadow = true; scene.add(m);
      const c = b.k === 'g' ? [0.1, 1, 0.3] : b.k === 'r' ? [1, 0.08, 0.05] : b.k === 'y' ? [1, 0.8, 0.1] : [1, 0.96, 0.85];
      H.buoys.push({ x: b.x, z: b.z, k: b.k, ox: 0, oz: 0, vx: 0, vz: 0, mesh: m, tilt: 0, li: fx.light({ p: [b.x, 3.8, b.z], c, s: 1.35, per: b.k === 'w' ? 4 : b.k === 'y' ? 5 : 3, duty: b.k === 'w' ? 0.5 : 0.22, ph: b.ph }), hit: 0 });
    }

    // ---------- festgemachte Schiffe als Kulisse ----------
    const deco = [];
    function moor(kind, x, z, hdg) { const o = Mo.build(kind); o.group.position.set(x, 0, z); o.group.rotation.y = -U.rad(hdg); o.group.traverse((m) => { if (m.isMesh && m.material !== M.rail && m.material !== M.window) { m.castShadow = true; m.receiveShadow = true; } }); scene.add(o.group);
      const sn = Math.abs(Math.sin(U.rad(hdg))), cs = Math.abs(Math.cos(U.rad(hdg))), hx = o.L / 2 * sn + o.B / 2 * cs, hz = o.L / 2 * cs + o.B / 2 * sn, r = [x - hx, z - hz, x + hx, z + hz, 'schiff']; H.rects.push(r); deco.push({ o, x, z, ph: x * 0.1 });
      for (const l of o.lights) { const v = new THREE.Vector3(l.p[0], l.p[1], l.p[2]); o.group.updateMatrixWorld(); o.group.localToWorld(v); fx.light({ p: [v.x, v.y, v.z], c: l.c, s: l.k === 'deck' ? l.s * 1.6 : 0 }); }
      return r; }
    const mr = [moor('feeder', 330 - 8.5 - 0.95, 152, 0), moor('kuemo', -330 + 4.5 + 0.95, 318, 0)];
    mask(mr);
    // Schiff in der Ferne auf dem Strom
    const passer = Mo.build('kuemo'); passer.group.position.set(-2000, 0, -1500); passer.group.rotation.y = -Math.PI / 2; scene.add(passer.group);
    const pl = passer.lights.filter((l) => l.k === 'nav').map((l) => ({ l, i: fx.light({ p: [0, -50, 0], c: l.c, s: l.s }) })), pv = new THREE.Vector3();

    // ---------- Licht und Wetter ----------
    H.setSky = function (key) {
      const p = sky.set(key);
      sun.color.setRGB(p.sunC[0], p.sunC[1], p.sunC[2]); sun.intensity = p.sunI * p.shadow + 0.0001;
      scene.fog.color.copy(sky.fogColor); scene.fog.density = p.fog;
      if (envTex) envTex.dispose();
      envTex = sky.env(renderer); scene.environment = envTex;
      water.setSky(p, sky.sun, sky.fogColor);
      H.night = p.night; const n = p.night;
      hemi.color.setRGB(p.zen[0] + p.hor[0], p.zen[1] + p.hor[1], p.zen[2] + p.hor[2]); hemi.groundColor.setRGB(p.hor[0] * 0.5 + p.deep[0], p.hor[1] * 0.5 + p.deep[1], p.hor[2] * 0.5 + p.deep[2]); hemi.intensity = 0.32;
      fx.setNight(n >= 1 ? 1 : n > 0 ? 0.22 : key === 'wolkig' ? 0.08 : 0.0, p.fog);
      fx.setLight((p.sunC[0] * p.sunI * 0.5 + p.zen[0] + p.hor[0]) * 0.9, (p.sunC[1] * p.sunI * 0.5 + p.zen[1] + p.hor[1]) * 0.9, (p.sunC[2] * p.sunI * 0.5 + p.zen[2] + p.hor[2]) * 0.9);
      mBuild.emissiveIntensity = n * 1.6; M.winLit.emissiveIntensity = n * 2.6; M.lamp.emissiveIntensity = n * 3; pool.material.opacity = n >= 1 ? 0.05 : n * 0.06;
      H.preset = p; return p;
    };
    H.setQuality = function (q) {
      const s = q >= 2 ? 4096 : q === 1 ? 2048 : 1024; shHalf = q >= 2 ? 120 : 90;
      if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
      sc.left = -shHalf; sc.right = shHalf; sc.top = shHalf; sc.bottom = -shHalf; sc.updateProjectionMatrix();
      sun.shadow.radius = q >= 1 ? 2 : 1;
    };
    // Strömung: draußen setzt der Strom nach Osten, im Hafen steht das Wasser
    H.current = function (x, z, o) { o.x = 0.85 * H.currentK * sm(-48, -120, z); o.z = 0; return o; };
    // Wind als Geschwindigkeit (wohin er weht), mit Böen
    H.windVec = function (o) { const a = U.rad(H.wind.dir), g = H.wind.speed * (1 + 0.16 * Math.sin(H.t * 0.13) + 0.1 * Math.sin(H.t * 0.37 + 1)); o.x = -Math.sin(a) * g; o.z = Math.cos(a) * g; return o; };
    H.setWind = function (dir, speed, cur) { H.wind.dir = dir; H.wind.speed = speed; H.currentK = cur || 0; water.setSea(U.clamp(speed / 11, 0.05, 1)); };

    const tex = new THREE.Vector3(), lc = [0, 0], nb = [0, 0];
    // ships: bewegliche Schiffe (schieben Tonnen zur Seite)
    H.update = function (dt, camera, fxx, fzz, ships) {
      H.t += dt;
      // Schatten folgen dem Schiff, in Schritten eines Bildpunkts
      const step = (2 * shHalf) / sun.shadow.mapSize.x * 4;
      tex.set(Math.round(fxx / step) * step, 0, Math.round(fzz / step) * step);
      sun.target.position.copy(tex); sun.position.copy(tex).addScaledVector(sky.sun, 400); sun.target.updateMatrixWorld();
      sky.mesh.position.copy(camera.position);
      // Tonnen schwimmen, neigen sich und weichen dem Rumpf aus
      for (const b of H.buoys) {
        for (const S of ships) { if (S.moored) continue; S.local(b.x + b.ox, b.z + b.oz, lc); const d = S.inside(lc[0], lc[1], 1.25, nb); if (d > 0) { const sn = Math.sin(S.psi), cs = Math.cos(S.psi), wx = nb[0] * sn + nb[1] * cs, wz = -nb[0] * cs + nb[1] * sn; b.ox += wx * d; b.oz += wz * d; b.vx = wx * 1.5; b.vz = wz * 1.5; if (b.hit <= 0 && H.onBuoy) H.onBuoy(S, b); b.hit = 3; } }
        b.hit -= dt; b.vx += (-b.ox * 0.25 - b.vx * 0.8) * dt; b.vz += (-b.oz * 0.25 - b.vz * 0.8) * dt; b.ox += b.vx * dt; b.oz += b.vz * dt;
        const x = b.x + b.ox, z = b.z + b.oz, h = water.height(x, z), hx = water.height(x + 1.2, z) - h, hz = water.height(x, z + 1.2) - h;
        b.mesh.position.set(x, h * 0.8, z); b.mesh.rotation.set(hz * 0.5 + 0.05 * H.currentK, 0, -hx * 0.5 - 0.1 * H.currentK * sm(-48, -120, z));
        fx.lightPos(b.li, x, h * 0.8 + 3.75, z);
      }
      for (const d of deco) { d.o.group.position.y = Math.sin(H.t * 0.5 + d.ph) * 0.03; d.o.group.rotation.z = Math.sin(H.t * 0.37 + d.ph) * 0.004; if (d.o.radar) d.o.radar.rotation.y += dt * 2.4; }
      for (const r of rotors) r.rotation.z += dt * 0.9;
      for (const t of trolleys) { const k = (H.t * 0.035 + t.ph) % 1, ph = k < 0.4 ? k / 0.4 : k < 0.5 ? 1 : k < 0.9 ? 1 - (k - 0.5) / 0.4 : 0, s = ph * ph * (3 - 2 * ph), drop = (k > 0.4 && k < 0.5) ? Math.sin((k - 0.4) / 0.1 * Math.PI) : (k >= 0.9 ? Math.sin((k - 0.9) / 0.1 * Math.PI) : 0);
        t.g.position.x = 314 + s * 40; const len = 6 + drop * (s > 0.5 ? 20 : 12); t.spr.cable.scale.y = len; t.spr.head.position.y = -len; t.spr.box.position.y = -len; t.spr.box.visible = (k < 0.45) ; }
      passer.group.position.x += dt * 4.2; if (passer.group.position.x > 2600) passer.group.position.x = -2600;
      passer.group.position.y = water.height(passer.group.position.x, -1500) * 0.4; if (passer.radar) passer.radar.rotation.y += dt * 2.4;
      for (const q of pl) { pv.set(q.l.p[0], q.l.p[1], q.l.p[2]); passer.group.localToWorld(pv); fx.lightPos(q.i, pv.x, pv.y, pv.z); }
    };
    H.blockedInfo = LAND;
    H.sky = sky; H.sun = sun;
    return H;
  }
  SS.Harbor = { create, LAND, BUOYS, QY, shelter };
})();
