/* Schiff-Simulator – Fahrphysik: Schub, Ruder im Schraubenstrom, Radeffekt, Bugstrahlruder, Wind, Strömung, Anstoßen */
(function () {
  'use strict';
  const SS = window.SS, U = SS.U;
  const RHO = 1025, RHO_A = 1.225, KN = 1.94384;
  // Maschinentelegraf: Stufe −4 … +4
  const TEL_N = [-1, -0.7, -0.46, -0.28, 0, 0.28, 0.46, 0.7, 1];
  const TEL_NAME = ['Voll zurück', 'Halbe zurück', 'Langsam zurück', 'Ganz langsam zurück', 'Stopp', 'Ganz langsam voraus', 'Langsam voraus', 'Halbe voraus', 'Voll voraus'];

  // Länge L, Breite B, Tiefgang T, Freibord D (alles in Metern), Masse in kg, Kräfte in Newton
  const SPECS = {
    frachter: { id: 'frachter', name: 'MS Nordwind', type: 'Küstenfrachter', L: 64, B: 10.6, T: 3.4, D: 2.6, mass: 1.65e6, vmax: 5.75, thrust: 250e3, astern: 0.62, rudA: 6.2, rudMax: 35, rudRate: 6.5, bt: 34e3, eng: 0.2, Af: 105, Al: 430, windX: -0.07, walk: 0.075,
      rollT: 7.5, heelK: 0.055, rpm: 210, sa: 0.13, sb: 0.7, bowP: 2.1, transom: 0.82, eye: [0, 12.6, 21.5] },
    schlepper: { id: 'schlepper', name: 'Bulle', type: 'Hafenschlepper', L: 26, B: 9.6, T: 3.6, D: 1.5, mass: 4.6e5, vmax: 6.3, thrust: 400e3, astern: 0.85, rudA: 13, rudMax: 45, rudRate: 18, bt: 34e3, eng: 0.42, Af: 60, Al: 125, windX: 0.05, walk: 0.012, yawD: 1.5,
      rollT: 4.2, heelK: 0.09, rpm: 320, sa: 0.2, sb: 0.42, bowP: 1.7, transom: 0.9, eye: [0, 8.3, -1.6] },
    riese: { id: 'riese', name: 'MS Titan', type: 'Massengutfrachter', L: 120, B: 19.6, T: 4.6, D: 6.4, mass: 7.5e6, vmax: 7, thrust: 0, astern: 0.6, rudA: 14, rudMax: 35, rudRate: 3, bt: 0, eng: 0.1, Af: 380, Al: 1500, windX: -0.05, walk: 0,
      rollT: 11, heelK: 0.02, rpm: 110, sa: 0.1, sb: 0.78, bowP: 2.4, transom: 0.86, eye: [0, 24, 46] },
  };
  // halbe Breite an der Stelle s (0 = Heck, 1 = Bug)
  function hb(sp, s) {
    const h = sp.B / 2;
    if (s <= 0 || s >= 1) return s <= 0 ? h * sp.transom : 0;
    if (s < sp.sa) { const t = s / sp.sa; return h * (sp.transom + (1 - sp.transom) * t * (2 - t)); }
    if (s <= sp.sb) return h;
    return h * Math.pow(1 - Math.pow((s - sp.sb) / (1 - sp.sb), sp.bowP), 0.72);
  }
  const _c = { x: 0, z: 0 }, _w = { x: 0, z: 0 };

  function create(sp) {
    const L = sp.L, m = sp.mass;
    const S = { spec: sp, L, B: sp.B, x: 0, z: 0, psi: 0, u: 0, v: 0, r: 0, n: 0, rud: 0, bt: 0, tel: 0, rpm: 0, roll: 0, rollV: 0, pitch: 0, heave: 0,
      moored: false, hits: 0, maxHit: 0, touch: false, scrape: 0, moved: 0, ef: 0, es: 0, em: 0, thrustNow: 0, load: 0, accel: 0, wash: 0 };
    const mx = m * 1.06, my = m * 1.75, Iz = m * L * L * 0.068 * 1.55;
    const kx = 0.7 * (sp.thrust || 0.012 * m) / (sp.vmax * sp.vmax + 0.8 * sp.vmax), kx0 = kx * 0.8;
    const ky = 0.5 * RHO * 0.95 * L * sp.T, ky0 = ky * 0.12, kyu = 0.5 * RHO * L * sp.T * 0.16;
    const kr2 = 0.5 * RHO * 0.95 * sp.T * Math.pow(L, 4) / 32, kr1 = kr2 * 0.012, kru = 0.5 * RHO * L * L * L * sp.T * 0.021 * (sp.yawD || 1), kn = -0.5 * RHO * L * L * sp.T * 0.012 * (sp.yawD || 1);
    const kc = m * 3.2, cc = m * 2.4;
    // Prüfpunkte am Rumpf (a = nach vorn, b = nach Steuerbord)
    const pts = [];
    const NS = sp.L > 40 ? 12 : 10;
    for (let i = 0; i <= NS; i++) { const s = i / NS, a = (s - 0.5) * L, h = hb(sp, s); if (h < 0.05) pts.push([a, 0]); else { pts.push([a, h], [a, -h]); } }
    pts.push([-L / 2, 0]);
    for (const s of [0.82, 0.9, 0.96]) { const h = hb(sp, s); pts.push([(s - 0.5) * L, h], [(s - 0.5) * L, -h]); }
    S.pts = pts;
    let was = false, hitCool = 0;

    S.place = function (x, z, psiDeg, moored) {
      S.x = x; S.z = z; S.psi = U.rad(psiDeg); S.u = S.v = S.r = S.n = S.rud = S.bt = 0; S.tel = 0; S.roll = S.rollV = S.pitch = 0; S.moored = !!moored;
      S.hits = 0; S.maxHit = 0; S.touch = false; S.moved = 0; S.ef = S.es = S.em = 0; was = false; S.scrape = 0;
    };
    // Punkt im Schiff → Welt
    S.world = function (a, b, o) { const sn = Math.sin(S.psi), cs = Math.cos(S.psi); o.x = S.x + a * sn + b * cs; o.z = S.z - a * cs + b * sn; return o; };
    // Welt → Schiff: [a, b]
    S.local = function (x, z, o) { const sn = Math.sin(S.psi), cs = Math.cos(S.psi), dx = x - S.x, dz = z - S.z; o[0] = dx * sn - dz * cs; o[1] = dx * cs + dz * sn; return o; };
    // liegt (a, b) im Rumpf? → Eindringtiefe, sonst 0; nrm = Richtung nach außen (im Schiff)
    S.inside = function (a, b, pad, nrm) {
      const s = a / L + 0.5; if (s < -pad / L || s > 1 + pad / L) return 0;
      const h = hb(sp, U.clamp(s, 0, 1)) + pad, ab = Math.abs(b); if (ab >= h) return 0;
      const dSide = h - ab, dAft = a + L / 2 + pad, dFwd = L / 2 + pad - a;
      if (dAft < dSide && dAft < dFwd) { nrm[0] = -1; nrm[1] = 0; return dAft; }
      if (s > sp.sb) { const k = (sp.B / 2) / ((1 - sp.sb) * L) * 1.1, l = Math.hypot(k, 1); nrm[0] = k / l; nrm[1] = (b < 0 ? -1 : 1) / l; return Math.min(dSide / l * 1.0, dFwd); }
      nrm[0] = 0; nrm[1] = b < 0 ? -1 : 1; return dSide;
    };
    // umschließendes Rechteck (für festgemachte Schiffe)
    S.rect = function () { const sn = Math.abs(Math.sin(S.psi)), cs = Math.abs(Math.cos(S.psi)), hx = (L / 2) * sn + (sp.B / 2) * cs, hz = (L / 2) * cs + (sp.B / 2) * sn; return [S.x - hx, S.z - hz, S.x + hx, S.z + hz, 'schiff']; };
    S.kn = () => Math.hypot(S.u, S.v) * KN;
    S.heading = () => U.mod(U.deg(S.psi), 360);

    // Kraft (Welt) an einem Punkt (Welt) von außen aufbringen
    S.push = function (fx, fz, px, pz) {
      const sn = Math.sin(S.psi), cs = Math.cos(S.psi), ff = fx * sn - fz * cs, fs = fx * cs + fz * sn, dx = px - S.x, dz = pz - S.z, a = dx * sn - dz * cs, b = dx * cs + dz * sn;
      S.ef += ff; S.es += fs; S.em += a * fs - b * ff;
    };
    const nb = [0, 0], lc = [0, 0];
    let X = 0, Y = 0, N = 0, hitV = 0, touched = false, scr = 0;
    // Berührung an Rumpfpunkt (a, b): Tiefe d, Richtung (nx, nz) in der Welt, weg vom Hindernis
    function contact(a, b, d, nx, nz, sn, cs, soft) {
      const nf = nx * sn - nz * cs, ns = nx * cs + nz * sn;                                   // Richtung im Schiff
      const pu = S.u - S.r * b, pv = S.v + S.r * a, vn = pu * nf + pv * ns, vt = -pu * ns + pv * nf;
      let fn = kc * d * (soft || 1) + cc * Math.max(0, -vn); if (fn < 0) fn = 0;
      const ft = -0.22 * fn * vt / (Math.abs(vt) + 0.12);
      const ff = fn * nf - ft * ns, fs = fn * ns + ft * nf;
      X += ff; Y += fs; N += a * fs - b * ff;
      touched = true; if (-vn > hitV) hitV = -vn; scr = Math.max(scr, Math.abs(vt));
    }

    S.step = function (dt, ctl, env) {
      if (S.moored) { S.u = S.v = S.r = 0; S.touch = false; bob(dt, env, 0, 0); return; }
      const sn = Math.sin(S.psi), cs = Math.cos(S.psi);
      // Stellglieder
      const nT = TEL_N[U.clamp(ctl.tel | 0, -4, 4) + 4] * (sp.thrust ? 1 : 0), rate = sp.eng * (nT * S.n < 0 ? 1.6 : 1) * dt;
      S.tel = ctl.tel | 0; S.n += U.clamp(nT - S.n, -rate, rate);
      S.rud += U.clamp(U.clamp(ctl.rud, -1, 1) * sp.rudMax - S.rud, -sp.rudRate * dt, sp.rudRate * dt);
      S.bt += U.clamp((sp.bt ? U.clamp(ctl.bt, -1, 1) : 0) - S.bt, -1.4 * dt, 1.4 * dt);
      S.rpm = Math.abs(S.n) * sp.rpm;
      // Strömung
      env.current(S.x, S.z, _c);
      const ur = S.u - (_c.x * sn - _c.z * cs), vr = S.v - (_c.x * cs + _c.z * sn), aur = Math.abs(ur);
      // Rumpf
      X = -kx * ur * aur * (ur < 0 ? 1.4 : 1) - kx0 * ur;
      Y = -ky * vr * Math.abs(vr) - ky0 * vr - kyu * aur * vr;
      N = -kr2 * S.r * Math.abs(S.r) - kr1 * S.r - kru * aur * S.r - kn * ur * vr;
      // Schraube (rechtsdrehend)
      const nn = S.n * Math.abs(S.n), adv = U.clamp(ur * Math.sign(S.n) / sp.vmax, 0, 1), Tp = sp.thrust * nn * (S.n < 0 ? sp.astern : 1) * (1 - 0.3 * adv);
      X += Tp; S.thrustNow = Tp;
      const Yw = sp.thrust * nn * (S.n < 0 ? sp.walk : sp.walk * 0.06 * (1 - U.clamp(ur / (0.4 * sp.vmax), 0, 1)));          // Radeffekt: zurück → Heck nach Backbord
      Y += Yw; N += -0.45 * L * Yw;
      // Ruder: wirkt nur mit Anströmung (Fahrt oder Schraubenstrom)
      const va = ur * 0.8; let V2 = va * Math.abs(va);
      if (S.n > 0) V2 += 0.85 * S.n * S.n * sp.vmax * sp.vmax; else V2 *= 1 - 0.6 * Math.abs(S.n);
      const sd = Math.sin(U.rad(S.rud)), Fr = 0.5 * RHO * sp.rudA * 2.3 * V2 * sd;
      Y -= Fr; N += Fr * 0.47 * L; X -= Math.abs(Fr * sd) * 0.6;
      // Bugstrahlruder: verliert mit Fahrt die Wirkung
      const Fb = S.bt * sp.bt * Math.max(0, 1 - (ur / 3.3) * (ur / 3.3));
      Y += Fb; N += Fb * 0.42 * L;
      // Wind auf Aufbauten und Rumpf
      env.wind(_w);
      const rwx = _w.x - (S.u * sn + S.v * cs), rwz = _w.z - (-S.u * cs + S.v * sn), wf = rwx * sn - rwz * cs, ws = rwx * cs + rwz * sn, wm = Math.hypot(wf, ws);
      const Ywd = 0.5 * RHO_A * 1.05 * sp.Al * ws * wm;
      X += 0.5 * RHO_A * 0.85 * sp.Af * wf * wm; Y += Ywd; N += Ywd * sp.windX * L;
      S.relWind = wm; S.relWindDir = Math.atan2(-ws, -wf);                                   // woher der Wind über Deck kommt (0 = von vorn, + = von Steuerbord)
      // Anstoßen an Kaimauern, Molen und festgemachten Schiffen
      hitV = 0; touched = false; scr = 0;
      const R = L / 2 + 3, rects = env.rects, pad = 0.55;
      for (let k = 0; k < rects.length; k++) {
        const q = rects[k]; if (q === S.self) continue;
        if (S.x + R < q[0] || S.x - R > q[2] || S.z + R < q[1] || S.z - R > q[3]) continue;
        const x0 = q[0] - pad, z0 = q[1] - pad, x1 = q[2] + pad, z1 = q[3] + pad;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i][0], b = pts[i][1], px = S.x + a * sn + b * cs, pz = S.z - a * cs + b * sn;
          if (px <= x0 || px >= x1 || pz <= z0 || pz >= z1) continue;
          const dl = px - x0, dr = x1 - px, du = pz - z0, dd = z1 - pz, d = Math.min(dl, dr, du, dd);
          if (d === dl) contact(a, b, d, -1, 0, sn, cs); else if (d === dr) contact(a, b, d, 1, 0, sn, cs); else if (d === du) contact(a, b, d, 0, -1, sn, cs); else contact(a, b, d, 0, 1, sn, cs);
        }
        // Ecken des Hindernisses, die zwischen den Prüfpunkten in den Rumpf ragen
        for (let c = 0; c < 4; c++) {
          const cx = c & 1 ? x1 : x0, cz = c & 2 ? z1 : z0; S.local(cx, cz, lc);
          const d = S.inside(lc[0], lc[1], 0, nb);
          if (d > 0) { const wx = nb[0] * sn + nb[1] * cs, wz = -nb[0] * cs + nb[1] * sn; contact(lc[0], lc[1], Math.min(d, 1.5), -wx, -wz, sn, cs); }
        }
      }
      X += S.ef; Y += S.es; N += S.em; S.ef = S.es = S.em = 0;
      hitCool -= dt;
      if (touched && !was && hitV > 0.06) { if (hitV > S.maxHit) S.maxHit = hitV; if (hitV > 0.3 && hitCool <= 0) { S.hits++; hitCool = 2.5; } if (env.onHit) env.onHit(S, hitV); }
      was = touched; S.touch = touched; S.scrape = touched ? scr : 0;
      // Bewegung
      const u0 = S.u;
      S.u += ((0.55 * m * S.v * S.r + X) / mx) * dt;
      S.v += ((-mx * u0 * S.r + Y) / my) * dt;
      S.r += (N / Iz) * dt;
      S.accel = (S.u - u0) / dt;
      const vx = S.u * sn + S.v * cs, vz = -S.u * cs + S.v * sn;
      S.x += vx * dt; S.z += vz * dt; S.psi = U.wrapPi(S.psi + S.r * dt);
      S.moved += Math.hypot(vx, vz) * dt;
      S.load = U.clamp(Math.abs(S.n) * (0.55 + 0.45 * (1 - adv)), 0, 1);
      S.wash = Math.abs(nn);
      bob(dt, env, ws * wm, S.accel);
    };
    // Schaukeln im Seegang, Krängung in der Kurve und im Wind
    const _p = { x: 0, z: 0 };
    function bob(dt, env, wside, acc) {
      const w = env.wave, hw = sp.B * 0.4, hl = L * 0.36;
      let hB = 0, hS = 0, hP = 0, hT = 0;
      if (w) { S.world(hl, 0, _p); hB = w(_p.x, _p.z); S.world(-hl, 0, _p); hS = w(_p.x, _p.z); S.world(0, -hw, _p); hP = w(_p.x, _p.z); S.world(0, hw, _p); hT = w(_p.x, _p.z); }
      const k = Math.min(1, 26 / L);
      S.heave = U.damp(S.heave, (hB + hS + hP + hT) * 0.25 * k, 2.5, dt);
      S.pitch = U.damp(S.pitch, Math.atan2(hB - hS, 2 * hl) * k + U.clamp(acc, -1, 1) * 0.012, 1.8, dt);
      const tgt = Math.atan2(hP - hT, 2 * hw) * 0.8 * k - sp.heelK * S.u * S.r * 6 + U.clamp(wside * 0.00016, -0.06, 0.06), om = 6.283 / sp.rollT;
      S.rollV += (-om * om * (S.roll - tgt) - 2 * 0.28 * om * S.rollV) * dt; S.roll += S.rollV * dt;
    }
    return S;
  }

  // zwei bewegliche Schiffe berühren sich: Punkte von a gegen den Rumpf von b
  const _n = [0, 0], _l = [0, 0];
  function pair(a, b, onHit) {
    const d0 = Math.hypot(a.x - b.x, a.z - b.z); if (d0 > (a.L + b.L) / 2 + 3) return false;
    const sa = Math.sin(a.psi), ca = Math.cos(a.psi), sb = Math.sin(b.psi), cb = Math.cos(b.psi), mEff = Math.min(a.spec.mass, b.spec.mass);
    let hit = false, vmax = 0;
    for (let i = 0; i < a.pts.length; i++) {
      const pa = a.pts[i][0], pb = a.pts[i][1], px = a.x + pa * sa + pb * ca, pz = a.z - pa * ca + pb * sa;
      b.local(px, pz, _l);
      const d = b.inside(_l[0], _l[1], 0.35, _n); if (d <= 0) continue;
      const nx = _n[0] * sb + _n[1] * cb, nz = -_n[0] * cb + _n[1] * sb;                      // nach außen, weg von b
      const avx = (a.u - a.r * pb) * sa + (a.v + a.r * pa) * ca, avz = -(a.u - a.r * pb) * ca + (a.v + a.r * pa) * sa;
      const bu = b.u - b.r * _l[1], bv = b.v + b.r * _l[0], bvx = bu * sb + bv * cb, bvz = -bu * cb + bv * sb;
      const rvx = avx - bvx, rvz = avz - bvz, vn = rvx * nx + rvz * nz, vt = -rvx * nz + rvz * nx;
      const fn = Math.max(0, mEff * 5 * Math.min(d, 1.2) + mEff * 3 * Math.max(0, -vn)), ft = -0.45 * fn * vt / (Math.abs(vt) + 0.15);
      const fx = fn * nx - ft * nz, fz = fn * nz + ft * nx;
      a.push(fx, fz, px, pz); b.push(-fx, -fz, px, pz);
      hit = true; if (-vn > vmax) vmax = -vn;
    }
    if (hit && !pair.was && onHit) onHit(vmax);
    return hit;
  }

  SS.Ship = { create, pair, SPECS, hb, TEL_N, TEL_NAME, KN };
})();
