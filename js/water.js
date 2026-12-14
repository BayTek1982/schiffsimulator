/* Schiff-Simulator – Wasser: Wellen, Spiegelung, Sonnenglitzern, Schaum und Kielwasser */
(function () {
  'use strict';
  const SS = window.SS, U = SS.U, Gf = SS.Gfx;
  // Wellenlänge (m), Höhe (m), Laufrichtung (Kompass, wohin die Welle läuft)
  const WAVES = [[36, 0.21, 172], [22, 0.13, 197], [13.5, 0.085, 150], [8.6, 0.052, 214], [5.3, 0.03, 132], [3.3, 0.017, 181]];
  const NW = WAVES.length, MASK = { x0: -512, z0: -412, size: 1024 };

  const VS = [
    '#include <common>',
    '#include <shadowmap_pars_vertex>',
    'uniform vec2 uCenter; uniform float uTime, uSea; uniform vec4 uW[' + NW + ']; uniform vec2 uWp[' + NW + ']; uniform sampler2D tMask; uniform vec4 uMaskB; uniform mat4 uRefMat;',
    'varying vec3 vW; varying vec4 vRef; varying float vAmp; varying float vH;',
    'void main(){',
    '  vec2 g = position.xy; float r = max(abs(g.x), abs(g.y)); float d = r * (80.0 + 5200.0 * pow(r, 5.0));',
    '  vec2 w = uCenter + (r > 1e-5 ? g / r * d : vec2(0.0));',
    '  vec2 muv = (w - uMaskB.xy) / uMaskB.z; float inM = step(0.0, muv.x) * step(muv.x, 1.0) * step(0.0, muv.y) * step(muv.y, 1.0);',
    '  float amp = mix(1.0, texture2D(tMask, muv).r, inM) * uSea; vAmp = amp;',
    '  float h = 0.0; vec2 off = vec2(0.0);',
    '  for (int i = 0; i < ' + NW + '; i++) { float fade = exp(-pow(d * uW[i].z / 190.0, 2.0)); float ph = uW[i].z * dot(uW[i].xy, w) - uWp[i].x * uTime + uWp[i].y; float a = uW[i].w * amp * fade;',
    '    h += a * sin(ph); off -= uW[i].xy * a * 0.7 * cos(ph); }',
    '  vH = h; vec3 wp = vec3(w.x + off.x, h, w.y + off.y); vW = wp;',
    '  vRef = uRefMat * vec4(wp.x, 0.0, wp.z, 1.0);',
    '  vec4 worldPosition = vec4(wp, 1.0); vec3 transformedNormal = normalMatrix * vec3(0.0, 1.0, 0.0);',
    '  #include <shadowmap_vertex>',
    '  gl_Position = projectionMatrix * viewMatrix * worldPosition;',
    '}'].join('\n');
  const FS = [
    '#include <common>',
    '#include <packing>',
    '#include <bsdfs>',
    '#include <lights_pars_begin>',
    '#include <shadowmap_pars_fragment>',
    'uniform float uTime, uSea, uChop, uUseRef, uFogD, uCap; uniform vec4 uW[' + NW + ']; uniform vec2 uWp[' + NW + '];',
    'uniform sampler2D tN, tFoam, tMask, tWake, tRef; uniform vec4 uMaskB, uWakeB, uMark, uMarkCol, uZone;uniform vec2 uMarkRot;',
    'uniform vec3 uSun, uSunCol, uDeep, uScat, uAmbCol, uFogCol, uZen, uHor;',
    'varying vec3 vW; varying vec4 vRef; varying float vAmp; varying float vH;',
    '#define FK(k) (1.0 - smoothstep(0.5, 2.0, fp * k))',
    'vec2 rip(vec2 p, float t, float fp){ vec2 s = vec2(0.0);',
    '  s += vec2(0.80, 0.60) * cos(dot(p, vec2(0.80, 0.60)) * 0.93 - t * 1.9) * 0.9 * FK(0.93); s += vec2(-0.55, 0.83) * cos(dot(p, vec2(-0.55, 0.83)) * 1.47 - t * 2.3 + 1.3) * 0.85 * FK(1.47);',
    '  s += vec2(0.26, 0.97) * cos(dot(p, vec2(0.26, 0.97)) * 2.23 - t * 2.9 + 2.1) * 0.75 * FK(2.23); s += vec2(-0.92, 0.39) * cos(dot(p, vec2(-0.92, 0.39)) * 3.19 - t * 3.5 + 0.7) * 0.6 * FK(3.19);',
    '  s += vec2(0.97, -0.26) * cos(dot(p, vec2(0.97, -0.26)) * 4.37 - t * 4.1 + 4.2) * 0.5 * FK(4.37); s += vec2(-0.2, -0.98) * cos(dot(p, vec2(-0.2, -0.98)) * 5.9 - t * 4.8 + 3.3) * 0.4 * FK(5.9);',
    '  return s; }',
    'void main(){',
    '  vec3 Vv = cameraPosition - vW; float dist = length(Vv); vec3 V = Vv / dist; vec2 xz = vW.xz;',
    '  vec2 muv = (xz - uMaskB.xy) / uMaskB.z; float inM = step(0.0, muv.x) * step(muv.x, 1.0) * step(0.0, muv.y) * step(muv.y, 1.0); vec4 mk = texture2D(tMask, muv) * inM;',
    '  vec2 wuv = (xz - uWakeB.xy) / uWakeB.z + 0.5; vec2 we = smoothstep(vec2(0.0), vec2(0.04), wuv) * smoothstep(vec2(1.0), vec2(0.96), wuv); float wIn = we.x * we.y;',
    '  vec4 wk = texture2D(tWake, wuv) * wIn; float e = uWakeB.w;',
    '  vec2 wg = vec2(texture2D(tWake, wuv + vec2(e, 0.0)).g - texture2D(tWake, wuv - vec2(e, 0.0)).g, texture2D(tWake, wuv + vec2(0.0, e)).g - texture2D(tWake, wuv - vec2(0.0, e)).g) * wIn;',
    '  // Wellenneigung: große Wellen gerechnet, kleine aus dem Normalen-Bild',
    '  vec2 sl = vec2(0.0); float fp = max(length(dFdx(xz)), length(dFdy(xz))), eAll = 0.0, eKeep = 0.0;',
    '  for (int i = 0; i < ' + NW + '; i++) { float fade = FK(uW[i].z); eAll += uW[i].z * uW[i].w; eKeep += uW[i].z * uW[i].w * fade; float ph = uW[i].z * dot(uW[i].xy, xz) - uWp[i].x * uTime + uWp[i].y; sl += uW[i].xy * (uW[i].z * uW[i].w * fade * cos(ph)); }',
    '  sl *= vAmp;',
    '  float t = uTime; vec2 n1 = texture2D(tN, xz * 0.031 + t * vec2(0.006, 0.013)).xy, n2 = texture2D(tN, xz * 0.083 + t * vec2(-0.017, 0.012)).xy, n3 = texture2D(tN, xz * 0.27 + t * vec2(0.02, -0.031)).xy, n4 = texture2D(tN, xz * 0.9 + t * vec2(-0.05, 0.04)).xy; vec2 rp = rip(xz + (n1 - 0.5) * 5.0 + (n2 - 0.5) * 2.0, t, fp); float lost = 1.0 - (eKeep / eAll) * FK(2.0);',
    '  float nearK = smoothstep(120.0, 15.0, dist); vec2 dlow = (n1 + n2 - 1.0) * 1.3, dn = dlow + (n3 - 0.5) * 1.0 + (n4 - 0.5) * 0.7 * nearK;',
    '  float chop = uChop * (0.42 + 0.58 * clamp(vAmp / max(uSea, 0.01), 0.0, 1.0)) * (1.0 - 0.6 * clamp(wk.b, 0.0, 1.0));',
    '  vec2 slR = sl + rp * chop * 0.36 + wg * 0.4; sl += rp * chop * 0.3; sl += dn * chop + wg * 0.55 + (n3 - 0.5) * clamp(wk.r, 0.0, 1.0) * 0.8;',
    '  vec3 N = normalize(vec3(-sl.x, 1.0, -sl.y)), NR = normalize(vec3(-slR.x, 1.0, -slR.y));',
    '  float cosV = max(dot(N, V), 0.02); float F = 0.02 + 0.98 * pow(1.0 - cosV, 5.0); F = min(F, 0.92);',
    '  // Spiegelbild der Szene, von den Wellen verzogen',
    '  vec3 R = reflect(-V, N); R.y = abs(R.y); vec3 refl;',
    '  vec3 skyc = mix(uHor, uZen, pow(clamp(R.y, 0.0, 1.0), 0.45));',
    '  if (uUseRef > 0.5) { vec2 vd = normalize(V.xz + 1e-5); float al = dot(NR.xz, vd), ac = dot(NR.xz, vec2(-vd.y, vd.x));',
    '    vec2 ruv = vRef.xy / vRef.w + vec2(ac * 0.2, al * 0.42 * (1.0 + 0.8 * (1.0 - cosV))); refl = texture2D(tRef, clamp(ruv, 0.002, 0.998)).rgb; refl = mix(min(refl, vec3(24.0)), skyc, lost * 0.55); }',
    '  else refl = skyc;',
    '  float sh = 1.0;',
    '  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0',
    '  sh = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);',
    '  #endif',
    '  float shin = mix(300.0, 60.0, smoothstep(30.0, 1400.0, dist)); float sp = pow(max(dot(R, uSun), 0.0), shin) * (0.3 + shin * 0.008);',
    '  vec3 sunSpec = uSunCol * sp * sh;',
    '  // Wasserkörper',
    '  float sunUp = clamp(uSun.y * 3.0 + 0.25, 0.0, 1.0); float toSun = pow(max(dot(normalize(V.xz + 1e-5), -normalize(uSun.xz + 1e-5)), 0.0), 2.0);',
    '  vec3 body = uDeep * (0.6 + 0.4 * sh) + uScat * (0.1 + 0.55 * clamp(vH * 2.2 + 0.35, 0.0, 1.0) * (0.35 + 0.65 * toSun)) * sunUp * mix(0.5, 1.0, sh);',
    '  body += uScat * clamp(wk.r, 0.0, 1.0) * 0.5;',
    '  vec3 col = mix(body, refl, F) + sunSpec;',
    '  // Schaum: Kielwasser, Kaimauern, Schaumkronen',
    '  vec2 fuv = xz * 0.075 + sl * 0.6; vec3 f1 = texture2D(tFoam, fuv + t * vec2(0.004, 0.006)).rgb, f2 = texture2D(tFoam, xz * 0.29 - t * vec2(0.01, 0.004)).rgb;',
    '  float pat = f1.r * 0.62 + f2.g * 0.38;',
    '  float fo = clamp(wk.r, 0.0, 1.8); float th = mix(0.95, 0.4, clamp(fo, 0.0, 1.0)) - max(fo - 1.0, 0.0) * 0.28; float foam = smoothstep(th, th + 0.34, pat) * min(1.0, fo * 3.5);',
    '  float lap = 0.5 + 0.5 * sin(t * 0.8 + xz.x * 0.21 + xz.y * 0.17); foam += smoothstep(0.62, 0.95, mk.g * (0.75 + 0.35 * lap) + (pat - 0.5) * 0.45) * 0.65;',
    '  foam += smoothstep(uCap, uCap + 0.25, vH / max(uSea * 0.33, 0.01) + (f1.b - 0.5) * 1.5) * smoothstep(0.3, 0.75, pat) * step(0.7, vAmp / max(uSea, 0.01)) * 0.8;',
    '  foam = clamp(foam, 0.0, 1.0) * smoothstep(1500.0, 500.0, dist);',
    '  vec3 foamCol = (uSunCol * (max(uSun.y, 0.0) * 0.4 + 0.06) * sh + uAmbCol * 0.8) * (0.7 + 0.3 * f2.r);',
    '  col = mix(col, foamCol, foam * 0.85);',
    '  // aufgemalte Markierungen: Liegeplatz und Zielkreis',
    '  if (uMark.z > 0.0) { vec2 q = xz - uMark.xy; q = vec2(q.x * uMarkRot.x + q.y * uMarkRot.y, -q.x * uMarkRot.y + q.y * uMarkRot.x); vec2 dq = abs(q) - uMark.zw; float dd = max(dq.x, dq.y);',
    '    float ln = smoothstep(0.75, 0.35, abs(dd)) * step(0.5, fract((abs(dq.x) < abs(dq.y) ? q.y : q.x) * 0.125)); col = mix(col, uMarkCol.rgb * uMarkCol.a, ln * 0.85) ; }',
    '  if (uZone.z > 0.0) { vec2 q = xz - uZone.xy; float rr = length(q); float ln = smoothstep(0.9, 0.4, abs(rr - uZone.z)) * step(0.5, fract(atan(q.y, q.x) * 6.0 / 3.14159)); col = mix(col, uMarkCol.rgb * uMarkCol.a, ln * 0.8); }',
    '  float ff = 1.0 - exp(-uFogD * uFogD * dist * dist); col = mix(col, uFogCol, ff);',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'].join('\n');

  const QVS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  function create(scene, renderer) {
    const W = { time: 0, sea: 1, shelter: () => 1, MASK };
    const wv = WAVES.map(([lam, amp, dir], i) => { const k = 6.2832 / lam, a = U.rad(dir); return { dx: Math.sin(a), dz: -Math.cos(a), k, amp, om: Math.sqrt(9.81 * k), ph: i * 1.7 }; });
    const [mc] = U.canvas(4, 4), blank = new THREE.CanvasTexture(mc);
    const u = Object.assign(THREE.UniformsUtils.merge([THREE.UniformsLib.lights]), {
      uCenter: { value: new THREE.Vector2() }, uTime: { value: 0 }, uSea: { value: 1 }, uChop: { value: 0.3 }, uUseRef: { value: 0 }, uFogD: { value: 0.001 }, uCap: { value: 2 },
      uW: { value: wv.map((w) => new THREE.Vector4(w.dx, w.dz, w.k, w.amp)) }, uWp: { value: wv.map((w) => new THREE.Vector2(w.om, w.ph)) },
      tN: { value: Gf.tWaterN() }, tFoam: { value: Gf.tFoam() }, tMask: { value: blank }, tWake: { value: blank }, tRef: { value: blank },
      uMaskB: { value: new THREE.Vector4(MASK.x0, MASK.z0, MASK.size, 0) }, uWakeB: { value: new THREE.Vector4(0, 0, 384, 1 / 1024) }, uRefMat: { value: new THREE.Matrix4() },
      uMark: { value: new THREE.Vector4(0, 0, 0, 0) }, uMarkRot: { value: new THREE.Vector2(1, 0) }, uMarkCol: { value: new THREE.Vector4(1, 0.5, 0.1, 2) }, uZone: { value: new THREE.Vector4(0, 0, 0, 0) },
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uDeep: { value: new THREE.Vector3() }, uScat: { value: new THREE.Vector3() }, uAmbCol: { value: new THREE.Vector3() },
      uFogCol: { value: new THREE.Vector3() }, uZen: { value: new THREE.Vector3() }, uHor: { value: new THREE.Vector3() } });
    const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, lights: true, fog: false, side: THREE.DoubleSide, extensions: { derivatives: true } });
    let mesh = null;
    function grid(n) { if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); } mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, n, n), mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 1; scene.add(mesh); W.mesh = mesh; }
    grid(200);

    // Wellenhöhe an einer Stelle (für Schiffe und Tonnen)
    W.height = function (x, z) {
      const amp = W.shelter(x, z) * W.sea; let h = 0;
      for (let i = 0; i < NW; i++) { const w = wv[i]; h += w.amp * Math.sin(w.k * (w.dx * x + w.dz * z) - w.om * W.time + w.ph); }
      return h * amp;
    };
    W.setMask = (tex) => { u.tMask.value = tex; };
    // Seegang: 0 = spiegelglatt … 1 = frische Brise
    W.setSea = function (s) { W.sea = 0.28 + s * 1.0; u.uSea.value = W.sea; u.uChop.value = 0.16 + s * 0.26; u.uCap.value = s > 0.6 ? 2.4 - s * 1.1 : 9; };
    W.setSky = function (p, sunDir, fogColor) {
      u.uSun.value.copy(sunDir); u.uSunCol.value.set(p.sunC[0], p.sunC[1], p.sunC[2]).multiplyScalar(p.sunI * p.shadow);
      u.uDeep.value.set(p.deep[0], p.deep[1], p.deep[2]); u.uScat.value.set(p.scat[0], p.scat[1], p.scat[2]);
      u.uZen.value.set(p.zen[0], p.zen[1], p.zen[2]); u.uHor.value.set(p.hor[0], p.hor[1], p.hor[2]);
      u.uAmbCol.value.set((p.zen[0] + p.hor[0]) * 0.42, (p.zen[1] + p.hor[1]) * 0.42, (p.zen[2] + p.hor[2]) * 0.42);
      u.uFogCol.value.set(fogColor.r, fogColor.g, fogColor.b); u.uFogD.value = p.fog;
    };
    // Markierung auf dem Wasser: Rechteck (Mitte, halbe Größe, Drehung) und Kreis
    W.mark = function (r, col) { if (!r) { u.uMark.value.set(0, 0, 0, 0); return; } u.uMark.value.set(r[0], r[1], r[2], r[3]); const a = U.rad(r[4] || 0); u.uMarkRot.value.set(Math.cos(a), Math.sin(a)); if (col) u.uMarkCol.value.set(col[0], col[1], col[2], col[3] || 1.6); };
    W.zone = function (z) { if (!z) u.uZone.value.set(0, 0, 0, 0); else u.uZone.value.set(z[0], z[1], z[2], 0); };

    // ---------- Kielwasser-Bild: R = Schaum, G = Heckwellen, B = glattes Wasser ----------
    const WK = { n: 1024, size: 384, cx: 0, cz: 0, a: null, b: null };
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const fbMat = new THREE.ShaderMaterial({ uniforms: { tPrev: { value: null }, uShift: { value: new THREE.Vector2() }, uDecay: { value: new THREE.Vector3(1, 1, 1) }, uTexel: { value: 1 / 1024 } }, vertexShader: QVS, depthTest: false, depthWrite: false,
      fragmentShader: 'uniform sampler2D tPrev; uniform vec2 uShift; uniform vec3 uDecay; uniform float uTexel; varying vec2 vUv;\nvoid main(){ vec2 uv = vUv + uShift; vec2 e = vec2(uTexel * 1.3, 0.0);\n' +
        '  vec3 c = texture2D(tPrev, uv).rgb, b = (texture2D(tPrev, uv + e.xy).rgb + texture2D(tPrev, uv - e.xy).rgb + texture2D(tPrev, uv + e.yx).rgb + texture2D(tPrev, uv - e.yx).rgb) * 0.25;\n' +
        '  c = mix(c, b, vec3(0.1, 0.3, 0.2)); float inb = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);\n  gl_FragColor = vec4(min(c * uDecay * inb, vec3(2.5)), 1.0); }' });
    const NSMAX = 1400, sPos = new Float32Array(NSMAX * 3), sCol = new Float32Array(NSMAX * 3), sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage)); sGeo.setAttribute('aCol', new THREE.BufferAttribute(sCol, 3).setUsage(THREE.DynamicDrawUsage));
    const sMat = new THREE.ShaderMaterial({ uniforms: { uC: { value: new THREE.Vector3(0, 0, 384) }, uN: { value: 1024 } }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation,
      vertexShader: 'attribute vec3 aCol; uniform vec3 uC; uniform float uN; varying vec3 vC; void main(){ vC = aCol; gl_Position = vec4((position.xy - uC.xy) / (uC.z * 0.5), 0.0, 1.0); gl_PointSize = clamp(position.z * 2.0 / uC.z * uN, 1.0, 250.0); }',
      fragmentShader: 'varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.25, d); gl_FragColor = vec4(vC * a, 1.0); }' });
    const sPts = new THREE.Points(sGeo, sMat); sPts.frustumCulled = false;
    const qMesh = new THREE.Mesh(tri, fbMat); qMesh.frustumCulled = false;
    const qScene = new THREE.Scene(), sScene = new THREE.Scene(), qCam = new THREE.Camera(); qScene.add(qMesh); sScene.add(sPts);
    let sN = 0;
    function wakeAlloc(n) {
      if (WK.a) { WK.a.dispose(); WK.b.dispose(); }
      const half = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
      const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: half ? THREE.HalfFloatType : THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false };
      WK.n = n; WK.a = new THREE.WebGLRenderTarget(n, n, o); WK.b = new THREE.WebGLRenderTarget(n, n, o);
      fbMat.uniforms.uTexel.value = 1 / n; sMat.uniforms.uN.value = n; u.uWakeB.value.w = 1.2 / n; WK.fresh = true;
    }
    // Schaum-Tupfer setzen (Radius in Metern; f = Schaum, g = Welle, b = Glättung)
    W.stamp = function (x, z, rad, f, g, b) { if (sN >= NSMAX) return; const k = sN * 3; sPos[k] = x; sPos[k + 1] = z; sPos[k + 2] = rad; sCol[k] = f; sCol[k + 1] = g || 0; sCol[k + 2] = b || 0; sN++; };
    W.clearWake = function () { WK.fresh = true; sN = 0; };
    W.updateWake = function (fx, fz, dt) {
      const tex = WK.size / WK.n, cx = Math.round(fx / tex) * tex, cz = Math.round(fz / tex) * tex, old = renderer.getRenderTarget();
      fbMat.uniforms.tPrev.value = WK.a.texture; fbMat.uniforms.uShift.value.set((cx - WK.cx) / WK.size, (cz - WK.cz) / WK.size);
      const dR = WK.fresh ? 0 : Math.exp(-dt / 11), dG = WK.fresh ? 0 : Math.exp(-dt / 0.8), dB = WK.fresh ? 0 : Math.exp(-dt / 24);
      fbMat.uniforms.uDecay.value.set(dR, dG, dB); WK.fresh = false;
      renderer.setRenderTarget(WK.b); renderer.render(qScene, qCam);
      if (sN > 0) {
        sGeo.setDrawRange(0, sN); sGeo.attributes.position.needsUpdate = true; sGeo.attributes.aCol.needsUpdate = true; sMat.uniforms.uC.value.set(cx, cz, WK.size);
        const ac = renderer.autoClear; renderer.autoClear = false; renderer.render(sScene, qCam); renderer.autoClear = ac;
      }
      sN = 0; renderer.setRenderTarget(old);
      const t = WK.a; WK.a = WK.b; WK.b = t; WK.cx = cx; WK.cz = cz;
      u.tWake.value = WK.a.texture; u.uWakeB.value.x = cx; u.uWakeB.value.y = cz; u.uWakeB.value.z = WK.size;
    };

    // ---------- Spiegelung ----------
    let rtRef = null, refOn = false, refScale = 0.5;
    const vcam = new THREE.PerspectiveCamera(), camPos = new THREE.Vector3(), look = new THREE.Vector3(), rotM = new THREE.Matrix4(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q4 = new THREE.Vector4(), nrm = new THREE.Vector3(0, 1, 0), org = new THREE.Vector3(0, 0.02, 0), sz = new THREE.Vector2();
    W.setQuality = function (q, hdr) {
      refOn = q >= 1; refScale = q >= 2 ? 0.6 : 0.4; u.uUseRef.value = refOn ? 1 : 0; W.hdr = hdr;
      grid(q >= 2 ? 256 : q === 1 ? 200 : 128); wakeAlloc(q >= 1 ? 1024 : 512);
      if (rtRef) { rtRef.dispose(); rtRef = null; }
    };
    W.reflect = function (scene, camera) {
      if (!refOn) return false;
      renderer.getDrawingBufferSize(sz); const w = Math.max(2, Math.round(sz.x * refScale)), h = Math.max(2, Math.round(sz.y * refScale));
      if (!rtRef || rtRef.width !== w || rtRef.height !== h) { if (rtRef) rtRef.dispose(); rtRef = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: W.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType, stencilBuffer: false }); }
      camera.updateMatrixWorld(); camPos.setFromMatrixPosition(camera.matrixWorld); rotM.extractRotation(camera.matrixWorld);
      look.set(0, 0, -1).applyMatrix4(rotM).add(camPos);
      vcam.position.set(camPos.x, -camPos.y, camPos.z); vcam.up.set(0, 1, 0).applyMatrix4(rotM); vcam.up.y *= -1; look.y *= -1; vcam.lookAt(look);
      vcam.near = camera.near; vcam.far = camera.far; vcam.updateMatrixWorld(); vcam.matrixWorldInverse.copy(vcam.matrixWorld).invert(); vcam.projectionMatrix.copy(camera.projectionMatrix);
      u.uRefMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
      plane.setFromNormalAndCoplanarPoint(nrm, org).applyMatrix4(vcam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const pe = vcam.projectionMatrix.elements;
      q4.x = (Math.sign(clip.x) + pe[8]) / pe[0]; q4.y = (Math.sign(clip.y) + pe[9]) / pe[5]; q4.z = -1; q4.w = (1 + pe[10]) / pe[14];
      clip.multiplyScalar(2 / clip.dot(q4)); pe[2] = clip.x; pe[6] = clip.y; pe[10] = clip.z + 1 - 0.003; pe[14] = clip.w;
      vcam.projectionMatrixInverse.copy(vcam.projectionMatrix).invert();
      mesh.visible = false; const old = renderer.getRenderTarget();
      renderer.setRenderTarget(rtRef); renderer.clear(); renderer.render(scene, vcam); renderer.setRenderTarget(old); mesh.visible = true;
      u.tRef.value = rtRef.texture;
      return true;
    };
    W.update = function (dt, camera) { W.time += dt; u.uTime.value = W.time; u.uCenter.value.set(camera.position.x, camera.position.z); };
    W.u = u;
    return W;
  }
  SS.Water = { create, MASK };
})();
