/* Schiff-Simulator – Lichter (Leuchtfeuer, Laternen), Rauch, Gischt und das Aufwühlen des Wassers */
(function () {
  'use strict';
  const SS = window.SS, U = SS.U, Gf = SS.Gfx;
  const NL = 700, ND = 420, NK = 900;

  function create(scene, water) {
    const F = {}, rnd = U.rng(99);
    // ---------- Lichtpunkte: leuchten weit, blinken nach Kennung ----------
    const lp = new Float32Array(NL * 3), lc = new Float32Array(NL * 4), lf = new Float32Array(NL * 3), lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(lp, 3).setUsage(THREE.DynamicDrawUsage)); lg.setAttribute('aCol', new THREE.BufferAttribute(lc, 4).setUsage(THREE.DynamicDrawUsage)); lg.setAttribute('aFl', new THREE.BufferAttribute(lf, 3));
    const lu = { uTime: Gf.u.uTime, uH: { value: 800 }, uGain: { value: 0 }, uFog: { value: 0.001 } };
    const lm = new THREE.ShaderMaterial({ uniforms: lu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec4 aCol; attribute vec3 aFl; uniform float uTime, uH, uGain, uFog; varying vec4 vC;\nvoid main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; float d = max(-mv.z, 0.5);\n' +
        '  float on = aFl.x > 0.0 ? step(fract(uTime / aFl.x + aFl.z), aFl.y) : 1.0; float px = aCol.a * 5.5 * uH * projectionMatrix[1][1] * 0.5 / d; float sz = max(px, 5.0);\n' +
        '  gl_PointSize = min(sz, 260.0); vC = vec4(aCol.rgb, on * uGain * clamp(pow(px / 5.0, 0.8), 0.3, 1.0) * exp(-uFog * uFog * d * d * 0.35) * step(0.0001, aCol.a)); }',
      fragmentShader: 'varying vec4 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float core = smoothstep(0.2, 0.0, d), halo = pow(max(1.0 - d, 0.0), 3.0);\n  gl_FragColor = vec4(vC.rgb * (core * 7.0 + halo * 0.3) * vC.a, 1.0);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}' });
    const lights = new THREE.Points(lg, lm); lights.frustumCulled = false; lights.renderOrder = 9; scene.add(lights);
    let ln = 0;
    // o: { p: [x, y, z], c: [r, g, b], s: Größe, per: Periode (s), duty: Anteil an, ph: Versatz }
    F.light = function (o) {
      if (ln >= NL) return -1; const i = ln++;
      lp[i * 3] = o.p[0]; lp[i * 3 + 1] = o.p[1]; lp[i * 3 + 2] = o.p[2]; lc[i * 4] = o.c[0]; lc[i * 4 + 1] = o.c[1]; lc[i * 4 + 2] = o.c[2]; lc[i * 4 + 3] = o.s == null ? 1 : o.s;
      lf[i * 3] = o.per || 0; lf[i * 3 + 1] = o.duty || 1; lf[i * 3 + 2] = o.ph || 0; lg.setDrawRange(0, ln); lg.attributes.aFl.needsUpdate = true; lg.attributes.aCol.needsUpdate = true; lg.attributes.position.needsUpdate = true;
      return i;
    };
    F.lightPos = function (i, x, y, z) { lp[i * 3] = x; lp[i * 3 + 1] = y; lp[i * 3 + 2] = z; };
    F.lightSize = function (i, s) { if (lc[i * 4 + 3] !== s) { lc[i * 4 + 3] = s; lg.attributes.aCol.needsUpdate = true; } };
    F.setNight = function (gain, fog) { lu.uGain.value = gain; lu.uFog.value = fog; };
    lg.setDrawRange(0, 0);

    // ---------- Rauch und Gischt ----------
    const dg = new THREE.BufferGeometry(), dp = new Float32Array(ND * 3), da = new Float32Array(ND * 3);
    dg.setAttribute('position', new THREE.BufferAttribute(dp, 3).setUsage(THREE.DynamicDrawUsage)); dg.setAttribute('aPar', new THREE.BufferAttribute(da, 3).setUsage(THREE.DynamicDrawUsage));
    const du = { tMap: { value: Gf.tPuff() }, uH: { value: 800 }, uCol: { value: new THREE.Vector3(0.6, 0.6, 0.6) } };
    const dm = new THREE.ShaderMaterial({ uniforms: du, transparent: true, depthWrite: false,
      vertexShader: 'attribute vec3 aPar; uniform float uH; varying vec2 vA; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(aPar.x * uH * projectionMatrix[1][1] * 0.5 / max(-mv.z, 0.5), 480.0); vA = aPar.yz; }',
      fragmentShader: 'uniform sampler2D tMap; uniform vec3 uCol; varying vec2 vA; void main(){ float a = texture2D(tMap, gl_PointCoord).a * vA.x; if (a < 0.003) discard; gl_FragColor = vec4(uCol * vA.y, a);\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}' });
    const dust = new THREE.Points(dg, dm); dust.frustumCulled = false; dust.renderOrder = 8; scene.add(dust);
    const Dd = { v: new Float32Array(ND * 3), life: new Float32Array(ND), max: new Float32Array(ND), size: new Float32Array(ND), a: new Float32Array(ND), grow: new Float32Array(ND) };
    let dNext = 0;
    F.puff = function (x, y, z, vx, vy, vz, size, alpha, shade, life, grow) {
      const i = dNext; dNext = (dNext + 1) % ND;
      dp[i * 3] = x; dp[i * 3 + 1] = y; dp[i * 3 + 2] = z; Dd.v[i * 3] = vx; Dd.v[i * 3 + 1] = vy; Dd.v[i * 3 + 2] = vz;
      Dd.max[i] = Dd.life[i] = life || 3; Dd.size[i] = size; Dd.a[i] = alpha; da[i * 3 + 2] = shade; Dd.grow[i] = grow == null ? 2.2 : grow;
    };
    F.setLight = function (r, g, b) { du.uCol.value.set(r, g, b); };
    F.resize = (h) => { du.uH.value = h; lu.uH.value = h; };

    // ---------- Heckwellen: Punkte, die vom Schiff weg nach außen laufen ----------
    const K = { x: new Float32Array(NK), z: new Float32Array(NK), vx: new Float32Array(NK), vz: new Float32Array(NK), life: new Float32Array(NK), max: new Float32Array(NK), i: new Float32Array(NK), r: new Float32Array(NK) };
    let kNext = 0;
    function kel(x, z, vx, vz, I, life, r) { const i = kNext; kNext = (kNext + 1) % NK; K.x[i] = x; K.z[i] = z; K.vx[i] = vx; K.vz[i] = vz; K.i[i] = I; K.life[i] = K.max[i] = life; K.r[i] = r; }
    const _p = { x: 0, z: 0 }, tim = new Map();
    // Schiff wühlt das Wasser auf: Schraubenwasser, Bugwelle, Heckwellen, Bugstrahlruder, Rauch
    F.ship = function (S, model, dt, wind) {
      if (S.moored) return;
      const L = S.L, B = S.B, sn = Math.sin(S.psi), cs = Math.cos(S.psi), spd = Math.hypot(S.u, S.v), fwd = S.u >= 0 ? 1 : -1, k = spd / S.spec.vmax;
      const dep = (a, b, r, amt, slick) => { S.world(a, b, _p); const q = amt * dt * Math.max(spd, 0.7) / (2.4 * r); water.stamp(_p.x + (rnd() - 0.5) * r * 0.5, _p.z + (rnd() - 0.5) * r * 0.5, r * (0.8 + rnd() * 0.4), q, 0, (slick || 0) * q); };
      let t = tim.get(S); if (!t) tim.set(S, (t = { k: 0, s: 0 }));
      // Schraubenwasser
      if (S.wash > 0.004) {
        const w = Math.sqrt(S.wash), aft = S.n > 0 ? -L * 0.5 - 1.2 - rnd() * 2.5 : -L * 0.34 + rnd() * 3;
        S.world(aft, (rnd() - 0.5) * B * 0.3, _p); water.stamp(_p.x, _p.z, B * (0.26 + rnd() * 0.14), w * dt * 2.2 / (1 + spd * 0.9), 0, w * dt * 1.2);
        if (S.n < 0) { S.world(-L * 0.2 + rnd() * L * 0.2, (rnd() < 0.5 ? -1 : 1) * B * 0.52, _p); water.stamp(_p.x, _p.z, B * 0.2, w * dt * 1.6, 0, 0); }
      }
      if (spd > 0.35) {
        const e = Math.min(1.3, k * k * 3.2 + k * 0.35);
        // Bugwelle (bei Rückwärtsfahrt am Heck)
        const ab = fwd > 0 ? L * 0.43 : -L * 0.47;
        for (const sd of [1, -1]) dep(ab, sd * B * (fwd > 0 ? 0.26 : 0.4), B * 0.17, e * 0.9, 0);
        dep(fwd > 0 ? L * 0.485 : -L * 0.5, 0, B * 0.12, e * 0.9, 0);
        for (const sd of [1, -1]) { dep(L * (rnd() * 0.7 - 0.3), sd * B * 0.52, B * 0.11, e * 0.5, 0.4); }
        // verwirbeltes, glattes Wasser hinter dem Schiff
        dep(fwd > 0 ? -L * 0.5 - 1 : L * 0.46, 0, B * 0.4, 0.12 + e * 0.4, 3.5);
        // Heckwellen
        t.k -= dt;
        if (t.k <= 0 && spd > 0.8) {
          t.k = Math.max(0.05, 0.42 / spd);
          const vx = S.u * sn + S.v * cs, vz = -S.u * cs + S.v * sn, I = Math.min(1.5, 0.25 + k * 1.6), lat = spd * 0.36;
          for (const sd of [1, -1]) {
            S.world(ab, sd * B * 0.3, _p); kel(_p.x, _p.z, sd * cs * lat * fwd + vx * 0.05, sd * sn * lat * fwd + vz * 0.05, I, 9 + k * 9, 1.5 + B * 0.07);
            S.world(-ab * 0.98, sd * B * 0.42, _p); kel(_p.x, _p.z, sd * cs * lat * 0.8 * fwd, sd * sn * lat * 0.8 * fwd, I * 0.55, 7 + k * 7, 1.6 + B * 0.07);
          }
        }
        // Gischt am Bug bei schneller Fahrt
        if (k > 0.55 && fwd > 0 && rnd() < dt * 22 * (k - 0.5)) { const sd = rnd() < 0.5 ? 1 : -1; S.world(L * 0.44, sd * B * 0.22, _p); F.puff(_p.x, 0.5, _p.z, sd * cs * 1.5 + sn * S.u * 0.6, 1.4 + rnd(), sd * sn * 1.5 - cs * S.u * 0.6, 1.2 + rnd(), 0.22, 0.5, 1.3, 1.5); }
      }
      // Bugstrahlruder: Strahl tritt auf der Gegenseite aus
      if (Math.abs(S.bt) > 0.06) { const sd = S.bt > 0 ? -1 : 1; S.world(L * 0.4, sd * (B * 0.5 + 1 + rnd() * 2.5), _p); water.stamp(_p.x, _p.z, 1.6 + rnd(), Math.abs(S.bt) * dt * 2.2, 0, 0); }
      // Abgas
      t.s -= dt;
      if (t.s <= 0 && model.funnel) {
        const ld = S.load, tr = Math.max(0, Math.abs(S.n) > 0.05 ? Math.abs(S.accel) * 6 : 0); t.s = 0.09 - 0.04 * ld;
        if (Math.abs(S.n) > 0.02 || rnd() < 0.3) for (const f of model.funnel2 ? [model.funnel, model.funnel2] : [model.funnel]) {
          _v.copy(f); model.group.localToWorld(_v);
          F.puff(_v.x, _v.y, _v.z, wind.x * 0.6 + (rnd() - 0.5) * 0.5, 2.2 + ld * 2.5 + rnd(), wind.z * 0.6 + (rnd() - 0.5) * 0.5, 0.9 + ld * 0.9, Math.min(0.5, 0.05 + ld * 0.16 + tr * 0.2), 0.16 + rnd() * 0.12, 4 + rnd() * 2.5, 3.2);
        }
      }
    };
    const _v = new THREE.Vector3();
    F.update = function (dt, wind) {
      for (let i = 0; i < NK; i++) {
        if (K.life[i] <= 0) continue;
        K.life[i] -= dt; K.x[i] += K.vx[i] * dt; K.z[i] += K.vz[i] * dt; const d = 1 - 0.12 * dt; K.vx[i] *= d; K.vz[i] *= d;
        const a = K.life[i] / K.max[i]; water.stamp(K.x[i], K.z[i], K.r[i] * (1.9 - 0.9 * a), 0.0, K.i[i] * a * dt * 3.2, 0);
        if (a > 0.85) water.stamp(K.x[i], K.z[i], K.r[i] * 0.6, K.i[i] * (a - 0.85) * dt * 5, 0, 0);
      }
      for (let i = 0; i < ND; i++) {
        if (Dd.life[i] <= 0) { if (da[i * 3 + 1] !== 0) da[i * 3 + 1] = 0; continue; }
        Dd.life[i] -= dt; const t = 1 - Dd.life[i] / Dd.max[i], k = i * 3;
        Dd.v[k] += (wind.x - Dd.v[k]) * 0.5 * dt; Dd.v[k + 2] += (wind.z - Dd.v[k + 2]) * 0.5 * dt; Dd.v[k + 1] *= 1 - 0.35 * dt; if (Dd.grow[i] === 1.5) Dd.v[k + 1] -= 4 * dt;
        dp[k] += Dd.v[k] * dt; dp[k + 1] += Dd.v[k + 1] * dt; dp[k + 2] += Dd.v[k + 2] * dt;
        da[k] = Dd.size[i] * (1 + t * Dd.grow[i]); da[k + 1] = Dd.a[i] * Math.min(1, t * 7) * (1 - t) * (1 - t);
      }
      dg.attributes.position.needsUpdate = true; dg.attributes.aPar.needsUpdate = true; lg.attributes.position.needsUpdate = true;
    };
    F.clear = function () { K.life.fill(0); Dd.life.fill(0); for (let i = 0; i < ND; i++) da[i * 3 + 1] = 0; tim.clear(); water.clearWake(); };
    return F;
  }
  SS.FX = { create };
})();
