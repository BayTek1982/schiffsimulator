/* Schiff-Simulator – Schiffsmodelle: Rumpf aus Spanten, Aufbauten, Schlepper, Frachter, Container */
(function () {
  'use strict';
  const SS = window.SS, U = SS.U, Gf = SS.Gfx, hb = SS.Ship.hb;
  const sm = U.smooth, YEL = 0xf2b01e;
  const C = { white: 0xe9ebe6, anti: 0x7c2b22, black: 0x17191d, rust: 0x6f3a2c, grey: 0x7f8789, dark: 0x2a2e33, orange: 0xe8571c, mast: 0xdedfd8, green: 0x2f5d48 };

  // Dreiecks-Sammler mit Farbe je Fläche
  function TB() {
    const pos = [], col = [], uv = [], c = new THREE.Color();
    const T = { quad(a, b, d, e, hex) { T.tri(a, b, d, hex); T.tri(a, d, e, hex); },
      tri(a, b, d, hex) { c.set(hex).convertSRGBToLinear(); for (const p of [a, b, d]) { pos.push(p[0], p[1], p[2]); col.push(c.r, c.g, c.b); uv.push(p[2] * 0.09 + p[0] * 0.05, p[1] * 0.09); } },
      geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; } };
    return T;
  }

  // ---------- Rumpf ----------
  function hullOf(sp, lk) {
    const L = sp.L, T = sp.T, H = { sp, lk };
    const fcOn = (s) => !!lk.fc && s >= lk.fc[0];
    H.yDeck = (s) => sp.D + lk.sheerF * Math.pow(sm(0.5, 1, s), 2) + lk.sheerA * Math.pow(sm(0.3, 0, s), 2) + (fcOn(s) ? lk.fc[1] : 0);
    H.yTop = (s) => H.yDeck(s) + (fcOn(s) ? 0.02 : lk.bul);
    H.yKeel = (s) => -T * (1 - 0.72 * Math.pow(sm(0.15, 0, s), 1.3)) * (1 - 0.8 * Math.pow(sm(0.9, 1, s), 2));
    const sec = (s, yn) => { const f = sm(0, 0.2, s) * sm(1, 0.6, s); return U.lerp(Math.pow(yn, 0.72), Math.min(1, Math.pow(yn / 0.16, 0.55)), f); };
    H.pt = (s, y, side) => { const yk = H.yKeel(s), yt = H.yTop(s), yn = U.clamp((y - yk) / (yt - yk), 0, 1); return [side * hb(sp, s) * sec(s, yn), y, (0.5 - s) * L - lk.rake * yn * yn * sm(0.7, 1, s) + lk.sternRake * yn * sm(0.14, 0, s)]; };
    H.wDeck = (s) => Math.max(0, Math.abs(H.pt(s, H.yDeck(s), 1)[0]) - 0.16);
    H.zAt = (s) => (0.5 - s) * L;
    H.sAt = (z) => 0.5 - z / L;
    const st = []; const NS = 46;
    for (let i = 0; i <= NS; i++) { const t = i / NS; st.push(t < 0.6 ? t : 0.6 + 0.4 * (1 - Math.pow(1 - (t - 0.6) / 0.4, 1.5))); }
    if (lk.fc) { st.push(lk.fc[0] - 0.0005, lk.fc[0] + 0.0005); st.sort((a, b) => a - b); }
    const tb = TB(), rows = (s) => { const yk = H.yKeel(s), yd = H.yDeck(s), b1 = lk.boot + lk.line; return [yk, yk * 0.45, lk.boot, b1, (b1 + yd) * 0.5, fcOn(s) ? H.yTop(s) - 0.03 : yd, H.yTop(s)]; };
    const cols = [lk.anti, lk.anti, lk.lineCol == null ? lk.hull : lk.lineCol, lk.hull, lk.hull, lk.bulCol == null ? lk.hull : lk.bulCol];
    for (let i = 0; i < st.length - 1; i++) {
      const s0 = st[i], s1 = st[i + 1], r0 = rows(s0), r1 = rows(s1);
      for (let j = 0; j < 6; j++) for (const side of [1, -1]) {
        const a = H.pt(s0, r0[j], side), b = H.pt(s1, r1[j], side), c = H.pt(s1, r1[j + 1], side), d = H.pt(s0, r0[j + 1], side);
        if (side > 0) tb.quad(a, b, c, d, cols[j]); else tb.quad(a, d, c, b, cols[j]);
      }
      // Deck, Schanzkleid innen und oben
      const yd0 = H.yDeck(s0), yd1 = H.yDeck(s1), w0 = H.wDeck(s0), w1 = H.wDeck(s1), z0 = H.pt(s0, yd0, 1)[2], z1 = H.pt(s1, yd1, 1)[2];
      if (Math.abs(s1 - s0) > 0.002) tb.quad([-w0, yd0, z0], [w0, yd0, z0], [w1, yd1, z1], [-w1, yd1, z1], lk.deck);
      else tb.quad([-w0, yd0, z0], [w0, yd0, z0], [w0, yd1, z0], [-w0, yd1, z0], lk.houseCol || C.white);          // Stirnwand der Back
      if (!fcOn(s0) && !fcOn(s1)) for (const side of [1, -1]) {
        const t0 = H.pt(s0, H.yTop(s0), side), t1 = H.pt(s1, H.yTop(s1), side), a = [side * w0, yd0, z0], b = [side * w1, yd1, z1], c = [side * w1, t1[1], t1[2]], d = [side * w0, t0[1], t0[2]];
        if (side > 0) { tb.quad(a, d, c, b, lk.bulIn || C.white); tb.quad(d, t0, t1, c, lk.hull); } else { tb.quad(a, b, c, d, lk.bulIn || C.white); tb.quad(d, c, t1, t0, lk.hull); }
      }
    }
    // Heckspiegel
    const r = rows(0);
    for (let j = 0; j < 6; j++) { const a = H.pt(0, r[j], -1), b = H.pt(0, r[j], 1), c = H.pt(0, r[j + 1], 1), d = H.pt(0, r[j + 1], -1); tb.quad(a, b, c, d, cols[j]); }
    { const yd = H.yDeck(0), w = H.wDeck(0), z = H.pt(0, yd, 1)[2], t = H.pt(0, H.yTop(0), 1); tb.quad([w, yd, z - 0.16], [-w, yd, z - 0.16], [-w, t[1], t[2] - 0.16], [w, t[1], t[2] - 0.16], lk.bulIn || C.white); }
    H.geo = tb.geo();
    return H;
  }

  // ---------- Kleinteile ----------
  const vbox = (w, h, len, r, x, y, z) => U.xf(U.rbox(w, len, h, r), x, y, z, -Math.PI / 2);
  function winRow(P, axis, a0, a1, y, fixed, face, w, h, pitch) {
    const n = Math.max(1, Math.floor((a1 - a0) / pitch)), st = (a1 - a0) / n;
    for (let i = 0; i < n; i++) { const a = a0 + (i + 0.5) * st, g = axis === 'x' ? U.box(w, h, 0.06, a, y, fixed + face * 0.02) : U.box(0.06, h, w, fixed + face * 0.02, y, a); (U.hash2(Math.round(a * 37 + y * 11), Math.round(fixed * 13)) > 0.55 ? P.lit : P.win).push(g); }
  }
  // Reling entlang einer Punktfolge [x, y, z]
  function rail(P, pts, h) {
    h = h || 1.05; let run = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]); if (len < 0.01) continue;
      const u0 = run / 1.5, u1 = (run + len) / 1.5; run += len;
      P.railPos.push(a[0], a[1], a[2], b[0], b[1], b[2], b[0], b[1] + h, b[2], a[0], a[1], a[2], b[0], b[1] + h, b[2], a[0], a[1] + h, a[2]); P.railUv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
    }
  }
  const rect = (x0, z0, x1, z1, y) => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [x0, y, z0]];
  function bollard(P, x, y, z) { P.matte.push(U.tint(U.cyl(0.16, 0.55, x - 0.3, y + 0.27, z, 'y', 10), C.dark), U.tint(U.cyl(0.16, 0.55, x + 0.3, y + 0.27, z, 'y', 10), C.dark), U.tint(U.box(1.1, 0.08, 0.5, x, y + 0.04, z), C.dark), U.tint(U.cyl(0.21, 0.07, x - 0.3, y + 0.56, z, 'y', 10), C.dark), U.tint(U.cyl(0.21, 0.07, x + 0.3, y + 0.56, z, 'y', 10), C.dark)); }
  function funnel(P, x, y, z, w, len, h, body, band) {
    P.paint.push(U.tint(vbox(w, h, len, w * 0.42, x, y + h / 2, z), body), U.tint(vbox(w + 0.06, h * 0.3, len + 0.06, w * 0.42, x, y + h * 0.58, z), band), U.tint(vbox(w + 0.1, h * 0.12, len + 0.1, w * 0.42, x, y + h * 0.95, z), C.black));
    P.matte.push(U.tint(U.cyl(w * 0.16, 0.6, x, y + h + 0.25, z + len * 0.12, 'y', 10), C.black), U.tint(U.cyl(w * 0.1, 0.5, x, y + h + 0.2, z - len * 0.2, 'y', 8), C.black));
  }
  function mast(P, x, y, z, h, yard) {
    P.paint.push(U.tint(U.cyl(0.16, h, x, y + h / 2, z, 'y', 10, 0.09), C.mast), U.tint(U.box(yard, 0.08, 0.1, x, y + h * 0.72, z), C.mast), U.tint(U.box(yard * 0.55, 0.07, 0.09, x, y + h * 0.9, z), C.mast));
    P.paint.push(U.tint(U.tube(x, y + h * 0.3, z + 0.9, x, y + h * 0.7, z, 0.04), C.mast), U.tint(U.tube(x - yard / 2, y + h * 0.72, z, x, y + h * 0.45, z, 0.03), C.mast), U.tint(U.tube(x + yard / 2, y + h * 0.72, z, x, y + h * 0.45, z, 0.03), C.mast));
  }
  const _logo = {};
  function logoTex(bg) {
    return _logo[bg] || (_logo[bg] = Gf.label(128, 128, (g) => {
      g.fillStyle = bg; g.fillRect(0, 0, 128, 128); g.translate(64, 64); g.fillStyle = '#14202c';
      for (let i = 0; i < 8; i++) { const r = i % 2 ? 26 : 52; g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(0, -r); g.lineTo(9, -6); g.lineTo(0, 0); g.closePath(); g.fill(); g.globalAlpha = 0.55; g.beginPath(); g.moveTo(0, -r); g.lineTo(-9, -6); g.lineTo(0, 0); g.closePath(); g.fill(); g.globalAlpha = 1; }
      g.beginPath(); g.arc(0, 0, 58, 0, 6.283); g.lineWidth = 5; g.strokeStyle = '#14202c'; g.stroke();
    }));
  }
  function textTex(txt, color, w, h, size) {
    return Gf.label(w, h, (g) => { g.clearRect(0, 0, w, h); g.fillStyle = color; g.font = '700 ' + size + 'px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; try { g.letterSpacing = '4px'; } catch (e) { /* egal */ } g.fillText(txt, w / 2, h / 2 + size * 0.04, w - 12); }, true);
  }
  function sideText(grp, H, txt, s, y, hgt, color) {
    const tex = textTex(txt, color, 512, 96, 84), wdt = hgt * 512 / 96;
    for (const side of [1, -1]) {
      const a = H.pt(s - 0.02, y, side), b = H.pt(s + 0.02, y, side), p = H.pt(s, y, side), tx = b[0] - a[0], tz = b[2] - a[2], l = Math.hypot(tx, tz), nx = -tz / l * side, nz = tx / l * side;
      const d = Gf.decal(tex, wdt, hgt, { alpha: true, rough: 0.6 }); d.position.set(p[0] + nx * 0.07, y, p[2] + nz * 0.07); d.rotation.y = Math.atan2(nx, nz); grp.add(d);
    }
  }
  // Teile-Listen → Meshes
  function finish(grp, P, M) {
    const add = (list, mat, o) => { if (list.length) grp.add(U.mesh(list, mat, o)); };
    add(P.paint, M.paint); add(P.matte, M.matte); add(P.steel, M.steel); add(P.rubber, M.rubber);
    if (P.win.length) { const m = new THREE.Mesh(U.merge(P.win), M.window); grp.add(m); }
    if (P.lit.length) { const m = new THREE.Mesh(U.merge(P.lit), M.winLit); grp.add(m); }
    if (P.railPos.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P.railPos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(P.railUv, 2)); g.computeVertexNormals(); grp.add(new THREE.Mesh(g, M.rail)); }
  }
  const parts = () => ({ paint: [], matte: [], steel: [], rubber: [], win: [], lit: [], railPos: [], railUv: [] });
  function radar(grp, x, y, z, w) {
    const r = new THREE.Mesh(U.merge([U.tint(U.box(w, 0.16, 0.22, 0, 0.14, 0), C.white), U.tint(U.cyl(0.09, 0.2, 0, 0, 0, 'y', 8), C.dark)], true), Gf.mat.matte); r.position.set(x, y, z); r.castShadow = true; grp.add(r); return r;
  }
  // Brücke von innen: Pult, Fensterpfosten, Decke (nur in der Brücken-Kamera sichtbar)
  // ---------- Brücke von innen: Fensterfront, Fahrpult, Bildschirme, Steuerrad, Telegraf (nur in der Brücken-Kamera sichtbar) ----------
  const SCR = {};
  function screens() {
    if (SCR.radar) return SCR;
    const mk = (c) => { const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = U.maxAniso || 4; return t; };
    // Radarbild (fest gezeichnet)
    const [rc, g] = U.canvas(256, 256), r = U.rng(3);
    g.fillStyle = '#04110d'; g.fillRect(0, 0, 256, 256); g.strokeStyle = 'rgba(70,220,150,.55)'; g.lineWidth = 1.5;
    for (const q of [40, 80, 118]) { g.beginPath(); g.arc(128, 128, q, 0, 6.283); g.stroke(); }
    g.beginPath(); g.moveTo(128, 128); g.lineTo(128, 10); g.stroke();
    const gr = g.createLinearGradient(128, 128, 220, 60); gr.addColorStop(0, 'rgba(70,220,150,.5)'); gr.addColorStop(1, 'rgba(70,220,150,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(128, 128); g.arc(128, 128, 118, -1.1, -0.5); g.closePath(); g.fill();
    g.fillStyle = 'rgba(240,220,90,.9)'; for (let i = 0; i < 26; i++) { const a = r() * 6.283, d = 30 + r() * 85; g.fillRect(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2 + r() * 7, 2 + r() * 3); }
    g.fillRect(40, 150, 60, 4); g.fillRect(150, 170, 70, 5); g.fillStyle = 'rgba(70,220,150,.9)'; g.font = '600 13px Arial'; g.fillText('RADAR  0,75 sm', 8, 16);
    SCR.radar = mk(rc);
    // Seekarte: das Bild der kleinen Karte aus der Anzeige
    const cc = document.getElementById('chartC'); SCR.chart = mk(cc || rc);
    // Anzeige über dem Fenster: Kurs, Fahrt, Ruder (wird laufend neu beschriftet)
    const [nc, ng] = U.canvas(512, 96); SCR.conn = mk(nc); SCR.connG = ng;
    SCR.draw = function (hdg, kn, rud, tel) {
      const q = SCR.connG; q.fillStyle = '#05090c'; q.fillRect(0, 0, 512, 96); q.textBaseline = 'middle';
      const cell = (x, lab, val, col) => { q.fillStyle = '#6f8a96'; q.font = '600 17px "Barlow Condensed", Arial, sans-serif'; q.textAlign = 'left'; q.fillText(lab, x + 10, 22); q.fillStyle = col || '#ffb44a'; q.font = '700 38px "Barlow Condensed", Arial, sans-serif'; q.fillText(val, x + 10, 62, 110); q.fillStyle = '#1c2830'; q.fillRect(x, 8, 2, 80); };
      cell(0, 'KURS', hdg + '°'); cell(128, 'FAHRT kn', kn); cell(256, 'RUDER', rud, rud.indexOf('Bb') >= 0 ? '#ff6a58' : rud.indexOf('Stb') >= 0 ? '#52dc8c' : '#ffb44a'); cell(384, 'MASCHINE', tel);
      SCR.conn.needsUpdate = true;
    };
    SCR.draw('000', '0,0', '0', '0');
    SCR.mat = { radar: new THREE.MeshBasicMaterial({ map: SCR.radar, fog: false }), chart: new THREE.MeshBasicMaterial({ map: SCR.chart, fog: false }), conn: new THREE.MeshBasicMaterial({ map: SCR.conn, fog: false }) };
    SCR.body = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    SCR.glass = new THREE.MeshBasicMaterial({ color: 0x9fc4cc, transparent: true, opacity: 0.07, depthWrite: false, fog: false });
    return SCR;
  }
  // feste Schattierung nach Flächenrichtung einbacken (der Innenraum bekommt kein Sonnenlicht)
  function bake(g) {
    const n = g.attributes.normal, c = g.attributes.color;
    for (let i = 0; i < n.count; i++) { const k = 0.5 + 0.34 * Math.max(0, n.getY(i)) + 0.2 * Math.max(0, n.getZ(i)) + 0.08 * Math.abs(n.getX(i)) - 0.12 * Math.max(0, -n.getY(i)); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
    return g;
  }
  // o: { eye: [x, y, z], zf: Fensterfront, w: Breite innen, floor, ceil, nwin: Zahl der Fenster }
  function cab(grp, o) {
    const S = screens(), g = new THREE.Group(), P = [], ey = o.eye[1], zf = o.zf + 0.05, w = o.w, hw = w / 2, sill = ey - 0.56, head = ey + 0.52, len = 3.4;
    const WALL = 0xc2c5bd, DARK = 0x6a7078, DESK = 0x808890, TOP = 0x4a5058, CEIL = 0xd0d3cc;
    // Fensterfront: Brüstung, Sturz, Pfosten
    P.push(U.tint(U.box(w, sill - o.floor, 0.07, 0, (sill + o.floor) / 2, zf), WALL), U.tint(U.box(w, o.ceil - head, 0.09, 0, (o.ceil + head) / 2, zf), DARK), U.tint(U.box(w, 0.045, 0.2, 0, sill, zf + 0.06), DARK), U.tint(U.box(w, 0.04, 0.12, 0, head, zf + 0.03), DARK));
    for (let i = 0; i <= o.nwin; i++) { const x = -hw + (w * i) / o.nwin; P.push(U.tint(U.box(i === 0 || i === o.nwin ? 0.14 : 0.05, head - sill, 0.06, x, (head + sill) / 2, zf), DARK)); }
    // Seitenwände mit Fenstern, Rückwand, Decke, Boden
    for (const sx of [-1, 1]) {
      const x = sx * hw;
      P.push(U.tint(U.box(0.07, sill - o.floor, len, x, (sill + o.floor) / 2, zf + len / 2), WALL), U.tint(U.box(0.09, o.ceil - head, len, x, (o.ceil + head) / 2, zf + len / 2), DARK), U.tint(U.box(0.12, 0.045, len, x - sx * 0.03, sill, zf + len / 2), DARK));
      for (const dz of [1.15, 2.3]) P.push(U.tint(U.box(0.09, head - sill, 0.075, x, (head + sill) / 2, zf + dz), DARK));
      P.push(U.tint(U.box(0.07, o.ceil - o.floor, 0.9, x, (o.ceil + o.floor) / 2, zf + len - 0.45), WALL));
    }
    P.push(U.tint(U.box(w, o.ceil - o.floor, 0.07, 0, (o.ceil + o.floor) / 2, zf + len), WALL), U.tint(U.box(w, 0.05, len, 0, o.ceil, zf + len / 2), CEIL), U.tint(U.box(w, 0.05, len, 0, o.floor, zf + len / 2), 0x2a3a46));
    for (let i = 1; i < 4; i++) P.push(U.tint(U.box(w, 0.035, 0.05, 0, o.ceil - 0.04, zf + (len * i) / 4), 0x8d918b));
    // Fahrpult unter den Fenstern, zur Scheibe hin ansteigend
    const dw = w - 0.36, y0 = sill - 0.05, y1 = ey - 0.76, dep = 0.78;
    P.push(U.tint(U.xf(U.extrude([[0, o.floor], [0, y0], [dep, y1], [dep, y1 - 0.13], [dep - 0.2, y1 - 0.2], [dep - 0.2, o.floor]], dw), 0, 0, zf + 0.04, 0, -Math.PI / 2), DESK));
    P.push(U.tint(U.beam(0, y0 + 0.012, zf + 0.07, 0, y1 + 0.012, zf + 0.04 + dep - 0.02, dw - 0.05, 0.02), TOP), U.tint(U.box(dw, 0.03, 0.035, 0, y1 + 0.005, zf + 0.04 + dep), 0x8a8f8a));
    const tilt = Math.atan2(y0 - y1, dep), at = (p) => [y0 + (y1 - y0) * (p / dep) + 0.03, zf + 0.04 + p];
    // Knöpfe und Rundinstrumente auf dem Pult
    const rr = U.rng(17);
    for (let i = 0; i < 26; i++) { const x = (rr() - 0.5) * (dw - 0.5), p = 0.22 + rr() * 0.46, q = at(p); if (Math.abs(x) < 0.3 || Math.abs(Math.abs(x) - 0.95) < 0.36) continue; P.push(U.tint(U.box(0.035 + rr() * 0.05, 0.02, 0.035, x, q[0], q[1], -tilt), [0x5a626a, 0xc04a32, 0x4d9a6a, 0xd0a030, 0x8a9096][(rr() * 5) | 0])); }
    // zwei Bildschirme: Radar links, Seekarte rechts
    for (const [sx, key] of [[-0.95, 'radar'], [0.95, 'chart']]) {
      const q = at(0.13), mh = 0.33, mw = 0.4, a = 1.2, cy = q[0] + Math.sin(a) * mh / 2 + 0.03, cz = q[1] + Math.cos(a) * mh / 2 - 0.02;
      P.push(U.tint(U.box(mw + 0.06, mh + 0.06, 0.05, sx, cy, cz - 0.03, a - Math.PI / 2), TOP), U.tint(U.box(0.1, 0.1, 0.1, sx, q[0], cz - 0.06), TOP));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), S.mat[key]); m.position.set(sx, cy + Math.sin(Math.PI / 2 - a) * 0.0 + 0.012 * Math.cos(a), cz + 0.012 * Math.sin(a)); m.rotation.x = a - Math.PI / 2; g.add(m);
    }
    // Anzeige über dem mittleren Fenster
    { const ph = 0.15, pw = ph * 512 / 96, m = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), S.mat.conn); m.position.set(0, head + 0.09, zf + 0.115); m.rotation.x = 0.16; g.add(m);
      P.push(U.tint(U.box(pw + 0.06, ph + 0.05, 0.05, 0, head + 0.09, zf + 0.08, 0.16), TOP)); }
    // Steuerstand mit Rad
    const wz = zf + 0.04 + dep + 0.2, wy = y1 - 0.02;
    P.push(U.tint(U.box(0.34, wy - o.floor - 0.1, 0.3, 0, (wy - 0.1 + o.floor) / 2, wz + 0.02), DESK), U.tint(U.box(0.36, 0.03, 0.34, 0, wy - 0.1, wz + 0.02, -0.5), TOP));
    const wh = new THREE.Group(), wp = [U.tint(new THREE.TorusGeometry(0.17, 0.016, 8, 28), 0x15181b), U.tint(U.cyl(0.035, 0.05, 0, 0, 0, 'z', 12), 0x9a9da0)];
    for (let i = 0; i < 3; i++) wp.push(U.tint(U.xf(U.box(0.02, 0.17, 0.014, 0, 0.085, 0), 0, 0, 0, 0, 0, i * 2.094), 0x9a9da0));
    const wm = new THREE.Mesh(bake(U.merge(wp.map((p) => U.crease(p)), true)), S.body); wh.add(wm); wh.position.set(0, wy + 0.05, wz + 0.1); wh.rotation.x = -0.75; g.add(wh);
    // Maschinentelegraf rechts neben dem Rad
    const tx = Math.min(0.48, hw - 0.5), tq = at(dep - 0.14);
    P.push(U.tint(U.box(0.16, 0.06, 0.24, tx, tq[0], tq[1], -tilt), 0x8a8f8a));
    const lv = new THREE.Group(), lm = new THREE.Mesh(bake(U.merge([U.tint(U.box(0.022, 0.15, 0.022, 0, 0.075, 0), 0xb0b4b6), U.tint(new THREE.SphereGeometry(0.03, 10, 8).translate(0, 0.16, 0), 0xd0401e)].map((p) => U.crease(p)), true)), S.body); lv.add(lm); lv.position.set(tx, tq[0] + 0.02, tq[1]); g.add(lv);
    const m = new THREE.Mesh(bake(U.merge(P.map((p) => U.crease(p)), true)), S.body); g.add(m);
    // Scheiben: ein Hauch von Tönung
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(w, head - sill), S.glass); gl.position.set(0, (head + sill) / 2, zf - 0.02); gl.renderOrder = 6; g.add(gl);
    g.traverse((q) => { q.castShadow = false; q.receiveShadow = false; });
    g.visible = false; grp.add(g); g.userData = { wheel: wm, lever: lv };
    return g;
  }

  // ---------- Frachtschiff (Küstenfrachter, Massengutfrachter, Containerschiff) ----------
  function cargo(sp, lk) {
    const M = Gf.mat, grp = new THREE.Group(), P = parts(), H = hullOf(sp, lk), L = sp.L, B = sp.B, out = { group: grp, H, L, B, lights: [], spec: sp };
    grp.add(U.mesh([H.geo], M.paint, { crease: 38 }));
    const D = sp.D, hs = lk.house, hz0 = hs.z0, hz1 = hs.z0 + hs.len, hw = hs.w, th = hs.th || 2.6;
    // Aufbau: Stockwerke, oben die Brücke mit Fensterband
    let y = D;
    for (let i = 0; i < hs.tiers; i++) {
      const w = hw - i * 0.5, z0 = hz0 + i * 0.25, z1 = hz1 - i * 0.9, zc = (z0 + z1) / 2;
      P.paint.push(U.tint(vbox(w, th, z1 - z0, 0.25, 0, y + th / 2, zc), lk.houseCol));
      winRow(P, 'z', z0 + 0.7, z1 - 0.7, y + th * 0.6, w / 2, 1, 0.62, 0.52, 1.7); winRow(P, 'z', z0 + 0.7, z1 - 0.7, y + th * 0.6, -w / 2, -1, 0.62, 0.52, 1.7);
      winRow(P, 'x', -w / 2 + 0.8, w / 2 - 0.8, y + th * 0.6, z0, -1, 0.62, 0.52, 1.6); winRow(P, 'x', -w / 2 + 0.8, w / 2 - 0.8, y + th * 0.6, z1, 1, 0.62, 0.52, 1.9);
      P.matte.push(U.tint(U.box(w + 1.4, 0.07, z1 - z0 + 1.2, 0, y + th + 0.03, zc + 0.2), lk.deck));
      if (i < hs.tiers - 1) rail(P, rect(-w / 2 - 0.65, z0 - 0.35, w / 2 + 0.65, z1 + 0.75, y + th + 0.06)); else rail(P, [[w / 2 + 0.65, y + th + 0.06, z0 + 0.5], [w / 2 + 0.65, y + th + 0.06, z1 + 0.75], [-w / 2 - 0.65, y + th + 0.06, z1 + 0.75], [-w / 2 - 0.65, y + th + 0.06, z0 + 0.5]]);
      y += th;
    }
    const bw = hs.bridgeW || B, bl = hs.bridgeL || 5.2, bz = hz0 + 0.6 + bl / 2, bh = 2.7, hwid = hw - hs.tiers * 0.5;
    P.paint.push(U.tint(vbox(hwid, bh, bl, 0.3, 0, y + bh / 2, bz), lk.houseCol), U.tint(U.box(bw, 0.12, bl * 0.8, 0, y + 0.06, bz - 0.2), lk.houseCol), U.tint(U.box(hwid + 0.5, 0.14, bl + 0.6, 0, y + bh + 0.07, bz), lk.houseCol));
    P.win.push(vbox(hwid + 0.05, 0.95, bl + 0.05, 0.3, 0, y + bh * 0.62, bz));
    const mul = []; for (let x = -hwid / 2 + 0.4; x < hwid / 2; x += 1.25) mul.push(U.tint(U.box(0.06, 1.0, 0.06, x, y + bh * 0.62, bz - bl / 2 - 0.01), lk.houseCol));
    for (let z = bz - bl / 2 + 0.6; z < bz + bl / 2; z += 1.3) mul.push(U.tint(U.box(0.09, 1.0, 0.09, hwid / 2 + 0.01, y + bh * 0.62, z), lk.houseCol), U.tint(U.box(0.09, 1.0, 0.09, -hwid / 2 - 0.01, y + bh * 0.62, z), lk.houseCol));
    out.mull = U.mesh(mul, M.paint); grp.add(out.mull);
    rail(P, [[hwid / 2, y + 0.12, bz - bl * 0.4 - 0.2], [bw / 2, y + 0.12, bz - bl * 0.4 - 0.2], [bw / 2, y + 0.12, bz + bl * 0.4 - 0.2], [hwid / 2, y + 0.12, bz + bl * 0.4 - 0.2]]);
    rail(P, [[-hwid / 2, y + 0.12, bz - bl * 0.4 - 0.2], [-bw / 2, y + 0.12, bz - bl * 0.4 - 0.2], [-bw / 2, y + 0.12, bz + bl * 0.4 - 0.2], [-hwid / 2, y + 0.12, bz + bl * 0.4 - 0.2]]);
    out.eye = [0, y + 1.74, bz - bl / 2 + 1.95]; out.cab = cab(grp, { eye: out.eye, zf: bz - bl / 2, w: hwid - 0.16, floor: y + 0.1, ceil: y + bh - 0.04, nwin: Math.max(3, Math.round(hwid / 1.5)) });
    const top = y + bh + 0.14;
    rail(P, rect(-hwid / 2 - 0.1, bz - bl / 2 - 0.15, hwid / 2 + 0.1, bz + bl / 2 + 0.15, top));
    mast(P, 0, top, bz + 0.3, lk.mastH || 5.5, 3.4); out.radar = radar(grp, 0, top + (lk.mastH || 5.5) * 0.45, bz - 0.55, 2.4);
    P.paint.push(U.tint(U.box(0.5, 0.1, 0.9, 0, top + (lk.mastH || 5.5) * 0.43, bz - 0.4), C.mast));
    P.matte.push(U.tint(new THREE.SphereGeometry(0.42, 12, 8).translate(1.6, top + 0.5, bz + 1), C.white), U.tint(U.cyl(0.12, 0.3, 1.6, top + 0.15, bz + 1, 'y', 8), C.white));
    // Schornstein mit gelbem Band und Kompass-Zeichen
    const fz = hz1 - hs.len * 0.2, fy = D + (hs.tiers) * th, fw = lk.funW || 2.1, fh = lk.funH || 4.6, fl = fw * 1.5;
    funnel(P, 0, fy, fz, fw, fl, fh, lk.funnel || lk.hull, YEL);
    for (const side of [1, -1]) { const d = Gf.decal(logoTex('#f2b01e'), fh * 0.27, fh * 0.27, { rough: 0.5 }); d.position.set(side * (fw / 2 + 0.05), fy + fh * 0.58, fz); d.rotation.y = side * Math.PI / 2; grp.add(d); }
    out.funnel = new THREE.Vector3(0, fy + fh + 0.6, fz + fl * 0.12);
    // Heck: Rettungsboot, Poller
    const zs = L / 2;
    if (zs - hz1 > 2.5) {
      P.paint.push(U.tint(U.xf(U.cyl(0.95, 4.2, 0, 0, 0, 'z', 12), -B * 0.2, D + 1.9, hz1 + 2.2, 0.3), C.orange), U.tint(U.xf(new THREE.SphereGeometry(0.95, 12, 8), -B * 0.2, D + 1.28, hz1 + 4.2, 0.3, 0, 0, 1, 1, 1.3), C.orange), U.tint(U.xf(new THREE.SphereGeometry(0.95, 12, 8), -B * 0.2, D + 2.52, hz1 + 0.2, 0.3, 0, 0, 1, 1, 1.1), C.orange));
      P.steel.push(U.tint(U.beam(-B * 0.2 - 0.8, D, hz1 + 0.5, -B * 0.2 - 0.8, D + 1.3, hz1 + 3.9, 0.12), C.grey), U.tint(U.beam(-B * 0.2 + 0.8, D, hz1 + 0.5, -B * 0.2 + 0.8, D + 1.3, hz1 + 3.9, 0.12), C.grey));
      bollard(P, B * 0.25, D, zs - 1.6); bollard(P, -B * 0.3, D, zs - 1.2);
    }
    rail(P, [[-H.wDeck(0.02), H.yTop(0.02), zs - 0.2], [H.wDeck(0.02), H.yTop(0.02), zs - 0.2]], 0.5);
    // Luken oder Container
    const dk = (z) => H.yDeck(H.sAt(z));
    for (const [z0, z1] of lk.hatches || []) {
      const zc = (z0 + z1) / 2, w = lk.hatchW, yd = Math.min(dk(z0), dk(z1)), ch = lk.coam || 1.4;
      P.paint.push(U.tint(U.box(w, ch + 0.3, z1 - z0, 0, yd + ch / 2 - 0.15, zc), lk.coamCol || lk.houseCol));
      const n = Math.max(2, Math.round((z1 - z0) / 3.2)), pl = (z1 - z0) / n;
      for (let i = 0; i < n; i++) { const z = z0 + (i + 0.5) * pl; P.matte.push(U.tint(U.rbox(w + 0.3, 0.42, pl - 0.08, 0.1, 0, yd + ch + 0.2, z), lk.hatchCol)); P.matte.push(U.tint(U.box(w + 0.34, 0.1, 0.16, 0, yd + ch + 0.45, z), lk.hatchCol)); }
      for (const sx of [1, -1]) for (let z = z0 + 1; z < z1; z += 2.4) P.matte.push(U.tint(U.box(0.14, ch, 0.14, sx * (w / 2 + 0.05), yd + ch / 2, z), lk.coamCol || lk.houseCol));
    }
    for (const z of lk.cranes || []) {
      const yd = dk(z), ph = lk.craneH || 7;
      P.paint.push(U.tint(U.cyl(0.85, ph, 0, yd + ph / 2, z, 'y', 14, 0.7), lk.houseCol), U.tint(vbox(2.6, 2.4, 3, 0.3, 0, yd + ph + 1.2, z), YEL), U.tint(U.beam(0, yd + ph + 1.9, z - 1.3, 0, yd + ph + 3.2, z - (lk.jib || 16), 0.6, 0.7), YEL));
      P.steel.push(U.tint(U.tube(0, yd + ph + 2.6, z + 0.6, 0, yd + ph + 3.6, z - (lk.jib || 16), 0.04), C.dark)); P.win.push(U.box(1.6, 0.8, 0.06, 0, yd + ph + 1.5, z - 1.52));
    }
    if (lk.vents) for (const z of lk.vents) for (const sx of [1, -1]) { const yd = dk(z); P.paint.push(U.tint(U.cyl(0.22, 1.5, sx * B * 0.36, yd + 0.75, z, 'y', 10), lk.houseCol), U.tint(new THREE.SphereGeometry(0.42, 10, 6, 0, 6.283, 0, 1.6).translate(sx * B * 0.36, yd + 1.5, z), lk.houseCol)); }
    // Back: Ankerwinde, Poller, Vormast
    const sf = lk.fc ? (lk.fc[0] + 1) / 2 + 0.01 : 0.93, zf = H.zAt(sf), yf = H.yDeck(sf);
    P.matte.push(U.tint(U.cyl(0.45, 2.4, 0, yf + 0.55, zf + 1.5, 'x', 12), C.dark), U.tint(U.box(0.5, 0.9, 0.8, 1.3, yf + 0.45, zf + 1.5), C.dark), U.tint(U.box(0.5, 0.9, 0.8, -1.3, yf + 0.45, zf + 1.5), C.dark));
    bollard(P, H.wDeck(sf) * 0.55, yf, zf + 3.2); bollard(P, -H.wDeck(sf) * 0.55, yf, zf + 3.2);
    P.paint.push(U.tint(U.cyl(0.11, 3.6, 0, yf + 1.8, zf - 0.6, 'y', 8, 0.07), C.mast));
    if (lk.fc) { const pts = [[], []]; for (let s = lk.fc[0] + 0.004; s <= 0.992; s += 0.012) { const p = H.pt(s, H.yTop(s), 1); pts[0].push([p[0] - 0.15, p[1], p[2]]); pts[1].push([-p[0] + 0.15, p[1], p[2]]); } const tip = H.pt(0.998, H.yTop(0.998), 1); pts[0].push([0, tip[1], tip[2] + 0.2]); pts[1].push([0, tip[1], tip[2] + 0.2]); rail(P, pts[0]); rail(P, pts[1]); rail(P, [[-H.wDeck(lk.fc[0] + 0.004), yf, H.zAt(lk.fc[0]) - 0.1], [H.wDeck(lk.fc[0] + 0.004), yf, H.zAt(lk.fc[0]) - 0.1]]); }
    for (const side of [1, -1]) { const p = H.pt(0.93, H.yTop(0.93) - 1.3, side); P.matte.push(U.tint(U.xf(U.box(0.16, 1.5, 1.0), p[0] + side * 0.05, p[1], p[2], 0, 0, side * -0.25), C.dark)); }
    // Scheuerleiste, Namen
    finish(grp, P, M);
    sideText(grp, H, lk.name, lk.fc ? Math.min(0.94, lk.fc[0] + 0.065) : 0.9, H.yTop(0.92) - 1.0, lk.nameH || 0.85, '#f2f2ee');
    if (lk.brand) sideText(grp, H, 'KOMPASS', 0.46, (lk.boot + lk.line + sp.D) / 2 + 0.2, lk.brandH || 1.5, '#f2f2ee');
    { const tex = textTex(lk.name, '#f2f2ee', 512, 96, 84), d = Gf.decal(tex, 3.6, 0.68, { alpha: true }); const p = H.pt(0, sp.D - 0.2, 1); d.position.set(0, sp.D - 0.1, p[2] + 0.06); grp.add(d); }
    // Lichter: Topp, Seiten, Heck, Deck
    const mh = top + (lk.mastH || 5.5);
    out.lights.push({ p: [0, mh - 0.3, bz + 0.3], c: [1, 0.95, 0.8], s: 1, k: 'nav' }, { p: [bw / 2 + 0.1, y + 1.4, bz - 0.2], c: [0.1, 1, 0.35], s: 0.8, k: 'nav' }, { p: [-bw / 2 - 0.1, y + 1.4, bz - 0.2], c: [1, 0.1, 0.08], s: 0.8, k: 'nav' },
      { p: [0, D + 1.6, zs + 0.2], c: [1, 0.95, 0.8], s: 0.7, k: 'nav' }, { p: [0, yf + 3.6, zf - 0.6], c: [1, 0.95, 0.8], s: 0.8, k: 'nav' },
      { p: [0, y + 0.3, hz0 - 0.6], c: [1, 0.8, 0.5], s: 0.8, k: 'deck' }, { p: [0, D + th * 0.8, hz1 + 0.8], c: [1, 0.8, 0.5], s: 0.7, k: 'deck' });
    out.bow = H.pt(0.97, 0, 1)[2]; out.sternZ = zs;
    return out;
  }

  // ---------- Hafenschlepper ----------
  function tug(sp, lk) {
    const M = Gf.mat, grp = new THREE.Group(), P = parts(), H = hullOf(sp, lk), L = sp.L, B = sp.B, out = { group: grp, H, L, B, lights: [], spec: sp };
    grp.add(U.mesh([H.geo], M.paint, { crease: 38 }));
    const yd = (z) => H.yDeck(H.sAt(z));
    // dicke Gummi-Scheuerleiste rundum und Reifen
    for (const side of [1, -1]) {
      let prev = null;
      for (let s = 0.0; s <= 1.0001; s += 0.04) { const ss = Math.min(s, 0.996), p = H.pt(ss, H.yTop(ss) - 0.25, side), q = [p[0] + side * 0.12, p[1], p[2]]; if (prev) P.rubber.push(U.tint(U.tube(prev[0], prev[1], prev[2], q[0], q[1], q[2], s > 0.72 ? 0.42 : 0.26, 8), 0x101113)); prev = q; }
      for (const s of [0.2, 0.33, 0.46, 0.59, 0.7]) { const p = H.pt(s, H.yTop(s) - 1.0, side); const t = new THREE.TorusGeometry(0.5, 0.2, 8, 14); P.rubber.push(U.tint(U.xf(t, p[0] + side * 0.24, p[1], p[2], 0, Math.PI / 2, 0), 0x0d0e10)); P.steel.push(U.tint(U.tube(p[0] + side * 0.2, p[1] + 0.45, p[2], p[0], H.yTop(s), p[2], 0.025, 5), C.dark)); }
    }
    { const p0 = H.pt(0, H.yTop(0) - 0.25, 1); P.rubber.push(U.tint(U.tube(-p0[0], p0[1], p0[2] + 0.1, p0[0], p0[1], p0[2] + 0.1, 0.26, 8), 0x101113)); }
    // Deckshaus und Steuerhaus mit Rundum-Fenstern
    const d0 = yd(-2), hw = 5.6, hz0 = -6.4, hz1 = 2.2, th = 2.35;
    P.paint.push(U.tint(vbox(hw, th, hz1 - hz0, 0.5, 0, d0 + th / 2, (hz0 + hz1) / 2), YEL));
    winRow(P, 'z', hz0 + 0.9, hz1 - 0.8, d0 + th * 0.62, hw / 2, 1, 0.5, 0.5, 1.5); winRow(P, 'z', hz0 + 0.9, hz1 - 0.8, d0 + th * 0.62, -hw / 2, -1, 0.5, 0.5, 1.5);
    P.matte.push(U.tint(U.box(hw + 0.5, 0.07, hz1 - hz0 + 0.4, 0, d0 + th + 0.03, (hz0 + hz1) / 2), lk.deck));
    const y1 = d0 + th + 0.06, ww = 4.2, wl = 3.6, wz = -4.0, wh = 2.4;
    P.paint.push(U.tint(vbox(ww, wh, wl, 0.4, 0, y1 + wh / 2, wz), C.white), U.tint(U.box(ww + 0.7, 0.14, wl + 0.8, 0, y1 + wh + 0.07, wz), C.white));
    P.win.push(vbox(ww + 0.05, 1.0, wl + 0.05, 0.4, 0, y1 + wh * 0.62, wz));
    const mul = []; for (let x = -ww / 2 + 0.35; x < ww / 2; x += 0.88) mul.push(U.tint(U.box(0.08, 1.04, 0.08, x, y1 + wh * 0.62, wz - wl / 2 - 0.01), C.white), U.tint(U.box(0.08, 1.04, 0.08, x, y1 + wh * 0.62, wz + wl / 2 + 0.01), C.white));
    for (let z = wz - wl / 2 + 0.45; z < wz + wl / 2; z += 0.9) mul.push(U.tint(U.box(0.08, 1.04, 0.08, ww / 2 + 0.01, y1 + wh * 0.62, z), C.white), U.tint(U.box(0.08, 1.04, 0.08, -ww / 2 - 0.01, y1 + wh * 0.62, z), C.white));
    out.mull = U.mesh(mul, M.paint); grp.add(out.mull);
    rail(P, rect(-hw / 2 - 0.1, hz0 - 0.05, hw / 2 + 0.1, hz1 + 0.1, y1), 0.95);
    out.eye = [0, y1 + 1.6, wz - wl / 2 + 1.85]; out.cab = cab(grp, { eye: out.eye, zf: wz - wl / 2, w: ww - 0.16, floor: y1 + 0.08, ceil: y1 + wh - 0.04, nwin: 3 });
    const top = y1 + wh + 0.14;
    mast(P, 0, top, wz + 0.8, 4.2, 2.6); out.radar = radar(grp, 0, top + 1.7, wz + 0.1, 1.8);
    P.paint.push(U.tint(U.box(0.4, 0.08, 0.8, 0, top + 1.66, wz + 0.4), C.mast));
    P.matte.push(U.tint(U.cyl(0.2, 0.3, -1.3, top + 0.3, wz - 1.1, 'z', 10), C.dark), U.tint(U.cyl(0.2, 0.3, 1.3, top + 0.3, wz - 1.1, 'z', 10), C.dark));
    // zwei Schornsteine
    for (const sx of [1, -1]) funnel(P, sx * 1.65, y1, 0.6, 1.0, 1.5, 3.1, C.black, YEL);
    out.funnel = new THREE.Vector3(1.65, y1 + 3.7, 0.7); out.funnel2 = new THREE.Vector3(-1.65, y1 + 3.7, 0.7);
    { const d = Gf.decal(logoTex('#f2b01e'), 1.5, 1.5, { rough: 0.5 }); d.position.set(0, d0 + th * 0.5, hz1 + 0.02); grp.add(d); }
    // Schleppwinde, Schlepphaken, Poller
    const da = yd(6);
    P.matte.push(U.tint(U.cyl(0.6, 1.9, 0, da + 0.85, 4.4, 'x', 14), C.dark), U.tint(U.box(0.25, 1.5, 1.5, 1.1, da + 0.75, 4.4), C.grey), U.tint(U.box(0.25, 1.5, 1.5, -1.1, da + 0.75, 4.4), C.grey), U.tint(U.cyl(0.42, 1.7, 0, da + 0.85, 4.4, 'x', 14), 0x8a6a3a));
    P.steel.push(U.tint(U.box(2.6, 0.9, 0.3, 0, da + 0.5, 7.6), C.dark), U.tint(U.cyl(0.2, 1.1, 1.0, da + 0.6, 7.6, 'y', 10), C.dark), U.tint(U.cyl(0.2, 1.1, -1.0, da + 0.6, 7.6, 'y', 10), C.dark));
    bollard(P, 0, H.yDeck(0.9), H.zAt(0.88)); bollard(P, 2.6, da, 9.6); bollard(P, -2.6, da, 9.6);
    P.matte.push(U.tint(U.cyl(0.4, 1.4, 0, H.yDeck(0.82) + 0.5, H.zAt(0.82), 'x', 12), C.dark));
    finish(grp, P, M);
    sideText(grp, H, lk.name, 0.8, H.yTop(0.8) - 1.25, 0.6, '#f2f2ee');
    out.lights.push({ p: [0, top + 4.0, wz + 0.8], c: [1, 0.95, 0.8], s: 0.9, k: 'nav' }, { p: [0, top + 3.2, wz + 0.8], c: [1, 0.95, 0.8], s: 0.8, k: 'nav' }, { p: [ww / 2 + 0.4, y1 + wh, wz], c: [0.1, 1, 0.35], s: 0.7, k: 'nav' }, { p: [-ww / 2 - 0.4, y1 + wh, wz], c: [1, 0.1, 0.08], s: 0.7, k: 'nav' },
      { p: [0, da + 1.9, L / 2 - 0.3], c: [1, 0.95, 0.8], s: 0.6, k: 'nav' }, { p: [0, y1 + 0.5, hz1 + 0.5], c: [1, 0.8, 0.5], s: 0.7, k: 'deck' }, { p: [0, top + 0.4, wz - 1.4], c: [1, 0.9, 0.7], s: 0.6, k: 'deck' });
    out.sternZ = L / 2;
    return out;
  }

  // ---------- Container (als Stapel auf Kai und Schiff) ----------
  const BOXCOL = [0x8c2f24, 0x1f4a7a, 0x2c6b4f, 0xc9772a, 0x8a8f93, 0x5a2d55, 0xb5a236, 0x26566b, 0x9a3a2a, 0xd8d8d2, 0x35517d, 0x7b4a2a];
  // list: [x, y, z, drehung um 90° (0/1), lang (1 = 12 m, 0 = 6 m)]
  function containers(list, seed) {
    const g = new THREE.BoxGeometry(2.44, 2.59, 12.19), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4); uv.setX(i, uv.getX(i) * (f < 2 ? 5 : f < 4 ? 1 : 1)); }
    const im = new THREE.InstancedMesh(g, Gf.mat.box, list.length), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), r = U.rng(seed || 7);
    list.forEach((b, i) => { e.set(0, b[3] ? Math.PI / 2 : 0, 0); q.setFromEuler(e); m.compose(p.set(b[0], b[1] + 1.295, b[2]), q, s.set(1, 1, b[4] === 0 ? 0.497 : 1)); im.setMatrixAt(i, m);
      c.set(BOXCOL[(r() * BOXCOL.length) | 0]).convertSRGBToLinear(); const k = 0.75 + r() * 0.4; im.setColorAt(i, c.multiplyScalar(k)); });
    im.castShadow = true; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true;
    return im;
  }

  const LOOK = {
    frachter: { name: 'NORDWIND', hull: 0x1b3552, anti: C.anti, boot: 0.55, line: 0.16, lineCol: 0xe8e8e2, deck: 0x5f6f62, bul: 1.0, bulIn: 0xdfe1da, sheerF: 1.0, sheerA: 0.35, rake: 2.4, sternRake: 0.8, fc: [0.87, 2.2], houseCol: C.white, brand: true, brandH: 1.25,
      house: { z0: 17.2, len: 10.6, w: 9.0, tiers: 2, bridgeL: 5.0 }, hatches: [[-21.5, -3.2], [-0.6, 14.6]], hatchW: 7.4, hatchCol: 0x7d8a86, coamCol: 0xd9dbd4, coam: 1.3, vents: [-2, 15.8], funnel: 0x1b3552, mastH: 5.2 },
    riese: { name: 'TITAN', hull: 0x1a1c20, anti: 0x8a2c22, boot: 2.6, line: 0.0, deck: 0x7a3a2c, bul: 1.1, bulIn: 0x7a3a2c, sheerF: 1.2, sheerA: 0.2, rake: 3.6, sternRake: 1.4, fc: [0.9, 2.4], houseCol: C.white, brand: false, nameH: 1.5,
      house: { z0: 37.5, len: 16, w: 16.5, tiers: 4, th: 2.7, bridgeL: 6.5 }, hatches: [[-45, -30], [-25.5, -10.5], [-6, 9], [13.5, 28.5]], hatchW: 12.5, hatchCol: 0x8b8f8c, coamCol: 0x7a3a2c, coam: 1.6, cranes: [-27.7, 11.2], craneH: 8, jib: 15, funnel: 0x1a1c20, funW: 3.6, funH: 6.5, mastH: 7 },
    feeder: { name: 'ALBATROS', hull: 0x2d5f4a, anti: C.anti, boot: 1.1, line: 0.2, lineCol: 0xe8e8e2, deck: 0x60392e, bul: 1.1, bulIn: 0x60392e, sheerF: 1.1, sheerA: 0.2, rake: 3.2, sternRake: 1.2, fc: [0.9, 2.3], houseCol: C.white, brand: true, brandH: 2.0, nameH: 1.3,
      house: { z0: 33, len: 13, w: 15, tiers: 4, th: 2.7, bridgeL: 6 }, hatches: [], funnel: 0x2d5f4a, funW: 3, funH: 5.5, mastH: 6.5 },
    kuemo: { name: 'MÖWE', hull: 0x6d2a26, anti: 0x23262b, boot: 0.5, line: 0.14, lineCol: 0xe8e8e2, deck: 0x4c5a66, bul: 0.95, bulIn: 0xdfe1da, sheerF: 0.9, sheerA: 0.3, rake: 2.0, sternRake: 0.7, fc: [0.86, 2.0], houseCol: 0xe6e2d2, brand: false,
      house: { z0: 13.6, len: 8.6, w: 7.6, tiers: 2, bridgeL: 4.4 }, hatches: [[-17.5, 11.5]], hatchW: 6.2, hatchCol: 0x7a6a3a, coamCol: 0xd9dbd4, coam: 1.2, funnel: 0x23262b, mastH: 4.6 },
    schlepper: { name: 'BULLE', hull: 0x16181c, anti: C.anti, boot: 0.45, line: 0.0, deck: 0x4f5d55, bul: 0.95, bulIn: 0xe0a21a, sheerF: 1.7, sheerA: 0.25, rake: 1.5, sternRake: 0.9 },
  };
  const STATIC = { feeder: { L: 104, B: 17, T: 5.2, D: 5, sa: 0.1, sb: 0.76, bowP: 2.3, transom: 0.86 }, kuemo: { L: 52, B: 9, T: 3, D: 2.3, sa: 0.13, sb: 0.7, bowP: 2.1, transom: 0.82 } };

  function build(kind) {
    const S = SS.Ship.SPECS;
    if (kind === 'schlepper') return tug(S.schlepper, LOOK.schlepper);
    if (kind === 'frachter') return cargo(S.frachter, LOOK.frachter);
    if (kind === 'riese') return cargo(S.riese, LOOK.riese);
    if (kind === 'kuemo') return cargo(STATIC.kuemo, LOOK.kuemo);
    const o = cargo(STATIC.feeder, LOOK.feeder), list = [], r = U.rng(31);                                        // Containerschiff mit Decksladung
    for (let bay = 0; bay < 5; bay++) for (let row = 0; row < 6; row++) { const n = 1 + ((r() * 3.3) | 0); for (let t = 0; t < n; t++) list.push([(row - 2.5) * 2.52, 5.35 + t * 2.62, -36 + bay * 13.2, 0, 1]); }
    o.group.add(containers(list, 12));
    const P = parts(); for (let bay = 0; bay <= 5; bay++) P.steel.push(U.tint(U.box(15.6, 0.35, 0.5, 0, 5.18, -42.6 + bay * 13.2), C.dark)); finish(o.group, P, Gf.mat);
    return o;
  }
  SS.Models = { screens, build, containers, parts, finish, rail, vbox, bollard, textTex, logoTex, C, YEL, STATIC };
})();
