/* Schiff-Simulator – Grafik-Bausteine: erzeugte Texturen, Materialien, Himmel */
(function () {
  'use strict';
  const SS = window.SS, U = SS.U;
  const TX = {};
  const G = (SS.Gfx = { u: { uTime: { value: 0 } } });

  // ---------- kachelbares Rauschen ----------
  function tn(x, y, p) {
    const xi = Math.floor(x), yi = Math.floor(y); let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const x0 = U.mod(xi, p), x1 = (x0 + 1) % p, y0 = U.mod(yi, p), y1 = (y0 + 1) % p;
    const a = U.hash2(x0, y0), b = U.hash2(x1, y0), c = U.hash2(x0, y1), d = U.hash2(x1, y1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function tfbm(u, v, p, oct, seed) {
    let s = 0, a = 0.5, n = 0;
    for (let i = 0; i < oct; i++) { s += a * tn(u * p + seed * 31, v * p + seed * 57, p); n += a; a *= 0.5; p *= 2; }
    return s / n;
  }
  const _w = [0, 0];
  function worley(u, v, cells, seed) {
    const x = u * cells, y = v * cells, xi = Math.floor(x), yi = Math.floor(y);
    let best = 9, id = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const cx = xi + dx, cy = yi + dy, wx = U.mod(cx, cells) + seed * 101, wy = U.mod(cy, cells) + seed * 53;
      const px = cx + 0.15 + 0.7 * U.hash2(wx, wy), py = cy + 0.15 + 0.7 * U.hash2(wy + 19, wx + 7), d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < best) { best = d; id = U.hash2(wx + 3, wy + 11); }
    }
    _w[0] = Math.sqrt(best); _w[1] = id;
    return _w;
  }
  function dataTex(size, fn, srgb) {
    const [c, g] = U.canvas(size, size), im = g.createImageData(size, size), d = im.data, o = [0, 0, 0];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      fn(x / size, y / size, o, x, y);
      const q = (y * size + x) * 4;
      d[q] = U.clamp(o[0], 0, 1) * 255; d[q + 1] = U.clamp(o[1], 0, 1) * 255; d[q + 2] = U.clamp(o[2], 0, 1) * 255; d[q + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return U.tex(c, { repeat: true, linear: !srgb });
  }
  function normalTex(size, hf, str) {
    const H = new Float32Array(size * size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) H[y * size + x] = hf(x / size, y / size);
    const at = (x, y) => H[U.mod(y, size) * size + U.mod(x, size)];
    return dataTex(size, (u, v, o, x, y) => {
      const nx = (at(x - 1, y) - at(x + 1, y)) * str, ny = (at(x, y - 1) - at(x, y + 1)) * str, l = 1 / Math.hypot(nx, ny, 1);
      o[0] = nx * l * 0.5 + 0.5; o[1] = ny * l * 0.5 + 0.5; o[2] = l * 0.5 + 0.5;
    });
  }
  const lazy = (k, fn) => () => TX[k] || (TX[k] = fn());
  G.dataTex = dataTex; G.tfbm = tfbm;

  // ---------- Wasser ----------
  // kleine Kräuselwellen: Neigung in x und y, auf den vollen Wertebereich gespreizt (sonst entstehen Stufen in der Spiegelung)
  G.tWaterN = lazy('waterN', () => {
    const n = 512, Hh = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = x / n, v = y / n, a = tfbm(u, v, 5, 4, 11), b = tfbm(u + a * 0.05, v, 10, 2, 12); Hh[y * n + x] = a * 1.1 + (1 - Math.abs(b * 2 - 1)) * 0.3; }
    const at = (x, y) => Hh[U.mod(y, n) * n + U.mod(x, n)], sx = new Float32Array(n * n), sy = new Float32Array(n * n); let mx = 1e-6;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; sx[i] = at(x + 1, y) - at(x - 1, y); sy[i] = at(x, y + 1) - at(x, y - 1); mx = Math.max(mx, Math.abs(sx[i]), Math.abs(sy[i])); }
    const t = dataTex(n, (u, v, o, x, y) => { const i = y * n + x; o[0] = sx[i] / mx * 0.5 + 0.5; o[1] = sy[i] / mx * 0.5 + 0.5; o[2] = Hh[i]; });
    return t;
  });
  // Schaum: R = grobe Zellen, G = feine Bläschen, B = weiches Rauschen
  G.tFoam = lazy('foam', () => dataTex(512, (u, v, o) => {
    const f = tfbm(u, v, 5, 4, 21), w1 = worley(u + f * 0.05, v + f * 0.04, 11, 2)[0], w2 = worley(u, v, 36, 5)[0];
    o[0] = U.smooth(0.1, 0.6, w1) * (0.6 + 0.4 * f); o[1] = U.smooth(0.12, 0.55, w2); o[2] = f;
  }));
  // ---------- Hafen ----------
  G.tConcrete = lazy('conc', () => {
    const t = dataTex(512, (u, v, o) => {
      const f = tfbm(u, v, 4, 5, 31), f2 = tfbm(u, v, 40, 3, 33), st = tfbm(u, v, 9, 3, 35), w = worley(u, v, 6, 9);
      let g = 0.5 + (f - 0.5) * 0.34 + (f2 - 0.5) * 0.2 - U.smooth(0.55, 0.8, st) * 0.12;
      g *= 1 - 0.3 * U.smooth(0.035, 0.0, Math.abs(w[0] - 0.5) * 0.3 + Math.abs(f2 - 0.5) * 0.08);
      const j = Math.min(Math.abs(u - 0.5), Math.abs(v - 0.5)); g *= 1 - 0.4 * U.smooth(0.006, 0.0, j);         // Fugen
      o[0] = g * 1.02; o[1] = g; o[2] = g * 0.95;
    }, true);
    return t;
  });
  G.tConcreteN = lazy('concN', () => normalTex(512, (u, v) => tfbm(u, v, 40, 4, 33) * 0.5 - U.smooth(0.006, 0, Math.min(Math.abs(u - 0.5), Math.abs(v - 0.5))) * 0.5, 2.0));
  const rock = (u, v) => { const w = worley(u, v, 9, 4), w2 = worley(u, v, 26, 7); return U.smooth(0.0, 0.62, w[0]) * 0.9 + U.smooth(0.0, 0.5, w2[0]) * 0.22 + w[1] * 0.25; };
  G.tRock = lazy('rock', () => dataTex(512, (u, v, o) => { const w = worley(u, v, 9, 4), id = w[1], f = tfbm(u, v, 30, 3, 5), g = (0.36 + id * 0.28 + (f - 0.5) * 0.2) * (0.5 + 0.5 * U.smooth(0.0, 0.3, 0.62 - w[0])); o[0] = g * 1.03; o[1] = g * 0.99; o[2] = g * 0.93; }, true));
  G.tRockN = lazy('rockN', () => normalTex(512, (u, v) => 1 - rock(u, v), 6));
  // Trapezblech (Container) und Spundwand
  G.tCorrN = lazy('corrN', () => normalTex(256, (u) => { const t = U.mod(u * 14, 1); return U.smooth(0.1, 0.3, t) - U.smooth(0.6, 0.8, t); }, 3.2));
  G.tSheetN = lazy('sheetN', () => normalTex(256, (u, v) => { const t = U.mod(u * 4, 1); return (U.smooth(0.05, 0.22, t) - U.smooth(0.5, 0.67, t)) * 1.5 + tfbm(u, v, 30, 3, 41) * 0.2; }, 5));
  // Abnutzung für Lack und Stahl: R = Schmutzschleier, G = Rauheit, B = Kratzer
  G.tWear = lazy('wear', () => {
    const [c, g] = U.canvas(512, 512), r = U.rng(77), im = g.createImageData(512, 512), d = im.data;
    for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
      const u = x / 512, v = y / 512, f = tfbm(u, v, 5, 5, 31), f2 = tfbm(u, v, 24, 3, 37), q = (y * 512 + x) * 4;
      d[q] = 255 * U.clamp(0.86 + (f - 0.5) * 0.3, 0, 1); d[q + 1] = 255 * U.clamp(0.62 + (f - 0.5) * 0.5 + (f2 - 0.5) * 0.3, 0, 1); d[q + 2] = 255; d[q + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    for (let i = 0; i < 220; i++) {
      const x = r() * 512, y = r() * 512, a = r() * 6.28, l = 6 + r() * 60;
      g.strokeStyle = 'rgba(' + (200 + r() * 40 | 0) + ',' + (210 + r() * 45 | 0) + ',255,' + (0.15 + r() * 0.4) + ')'; g.lineWidth = 0.6 + r() * 1.2;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    return U.tex(c, { repeat: true, linear: true });
  });
  // weiche Scheibe für Rauch und Gischt
  G.tPuff = lazy('puff', () => {
    const [c, g] = U.canvas(128, 128), r = U.rng(5);
    for (let i = 0; i < 26; i++) {
      const x = 64 + (r() - 0.5) * 50, y = 64 + (r() - 0.5) * 50, rad = 16 + r() * 26, gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    }
    return new THREE.CanvasTexture(c);
  });
  G.tNoise = lazy('noise', () => { const t = dataTex(256, (u, v, o) => { o[0] = tfbm(u, v, 4, 5, 1); o[1] = tfbm(u, v, 4, 5, 2); o[2] = tfbm(u, v, 4, 5, 3); }); t.anisotropy = 1; return t; });

  // ---------- Bilder mit durchsichtigen Stellen ----------
  function cut(c) {
    const w = c.width, h = c.height, src = c.getContext('2d').getImageData(0, 0, w, h).data, d = new Uint8Array(w * h * 4);
    let r = 0, g = 0, b = 0, n = 0;
    for (let i = 0; i < w * h; i++) if (src[i * 4 + 3] > 180) { r += src[i * 4]; g += src[i * 4 + 1]; b += src[i * 4 + 2]; n++; }
    n = n || 1; r /= n; g /= n; b /= n;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = ((h - 1 - y) * w + x) * 4, q = (y * w + x) * 4, a = src[s + 3], k = a / 255;
      d[q] = a > 8 ? src[s] * k + r * (1 - k) : r; d[q + 1] = a > 8 ? src[s + 1] * k + g * (1 - k) : g; d[q + 2] = a > 8 ? src[s + 2] * k + b * (1 - k) : b; d[q + 3] = a;
    }
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
    t.encoding = THREE.sRGBEncoding; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = U.maxAniso || 4; t.needsUpdate = true;
    return t;
  }
  // Reling: drei Durchzüge und Stützen
  G.tRail = lazy('rail', () => {
    const [c, g] = U.canvas(128, 128);
    g.strokeStyle = 'rgba(232,236,238,1)'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, 5); g.lineTo(128, 5); g.stroke();
    g.lineWidth = 4; for (const y of [46, 86]) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
    g.lineWidth = 6; g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 128); g.stroke();
    const t = cut(c); t.wrapS = THREE.RepeatWrapping; return t;
  });
  // Schild oder Aufschrift: draw(g, w, h) malt auf die Fläche
  G.label = function (w, h, draw, alpha) {
    const [c, g] = U.canvas(w, h);
    if (!alpha) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); }
    draw(g, w, h);
    return alpha ? cut(c) : U.tex(c);
  };
  G.decal = function (tex, w, h, o) {
    o = o || {};
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, transparent: !!o.alpha, alphaTest: o.alpha ? 0.02 : 0, roughness: o.rough == null ? 0.5 : o.rough, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: o.double ? THREE.DoubleSide : THREE.FrontSide }));
    m.receiveShadow = true;
    return m;
  };

  // ---------- Materialien ----------
  const M = (G.mat = {});
  G.initMaterials = function () {
    const wear = G.tWear();
    const std = (o) => new THREE.MeshStandardMaterial(Object.assign({ vertexColors: true }, o));
    M.paint = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, roughnessMap: wear, clearcoat: 0.16, clearcoatRoughness: 0.45, envMapIntensity: 0.8 });   // Schiffslack
    M.matte = std({ roughness: 0.88, metalness: 0, roughnessMap: wear });
    M.steel = std({ roughness: 0.6, metalness: 0.7, roughnessMap: wear });
    M.rubber = std({ roughness: 0.95, metalness: 0 });
    M.chrome = std({ roughness: 0.14, metalness: 1, vertexColors: false, color: 0xe8ecf0, envMapIntensity: 1.3 });
    M.glass = new THREE.MeshPhysicalMaterial({ color: U.col(0x16242a), roughness: 0.06, metalness: 0, reflectivity: 0.4, transparent: true, opacity: 0.45, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide });
    M.window = new THREE.MeshStandardMaterial({ color: U.col(0x0d171c), roughness: 0.2, metalness: 0.2, envMapIntensity: 1.8 });
    M.winLit = new THREE.MeshStandardMaterial({ color: U.col(0x0d171c), roughness: 0.2, metalness: 0.2, envMapIntensity: 1.8, emissive: new THREE.Color(1, 0.74, 0.42), emissiveIntensity: 0 });
    M.lamp = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(1, 0.86, 0.6), emissiveIntensity: 0, roughness: 0.3 });
    M.concrete = std({ roughness: 0.93, metalness: 0, map: G.tConcrete(), normalMap: G.tConcreteN(), normalScale: new THREE.Vector2(0.8, 0.8) });
    M.rock = std({ roughness: 0.95, metalness: 0, map: G.tRock(), normalMap: G.tRockN(), normalScale: new THREE.Vector2(1.6, 1.6) });
    M.sheet = std({ roughness: 0.82, metalness: 0.25, normalMap: G.tSheetN(), normalScale: new THREE.Vector2(1.4, 1.4), roughnessMap: wear });
    M.box = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.1, normalMap: G.tCorrN(), normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: wear });               // Container (Farbe je Stück)
    M.rail = new THREE.MeshStandardMaterial({ map: G.tRail(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.1 });
    for (const k of ['paint', 'matte', 'steel', 'concrete', 'sheet', 'rock']) wet(M[k], k === 'paint' || k === 'matte' || k === 'steel' ? 0.55 : 1);
    return M;
  };
  // nasser, dunkler Streifen knapp über dem Wasser, darüber Schmutzfahnen; gesteuert über die Welt-Höhe
  function wet(mat, amt) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.tWetN = { value: G.tNoise() };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vec4 dwp = vec4(position, 1.0);\n  #ifdef USE_INSTANCING\n  dwp = instanceMatrix * dwp;\n  #endif\n  vDW = (modelMatrix * dwp).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDW; uniform sampler2D tWetN;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' +
          '  { float hz = dot(vDW.xz, vec2(0.71, 0.68)); vec3 wn = texture2D(tWetN, vec2(hz * 0.11, vDW.y * 0.013)).rgb; float wn2 = texture2D(tWetN, vec2(hz * 0.021, vDW.y * 0.05 + 0.3)).g;\n' +
          '    float wt = smoothstep(0.95, 0.1, vDW.y + (wn2 - 0.5) * 0.7) * ' + amt.toFixed(2) + '; float alg = smoothstep(0.6, 0.05, vDW.y + (wn.b - 0.5) * 0.5) * ' + amt.toFixed(2) + ';\n' +
          '    float streak = smoothstep(0.42, 0.75, wn.r) * smoothstep(9.0, 0.5, vDW.y) * ' + (amt * 0.3).toFixed(2) + ';\n' +
          '    diffuseColor.rgb *= 1.0 - streak; diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.42, wt); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.045, 0.02), alg * 0.6);\n' +
          '    roughnessFactor = mix(roughnessFactor, 0.22, wt * 0.8); }');
    };
  }

  // ---------- Himmel ----------
  const SKY_VS = 'varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.99999; }';
  const SKY_FS = [
    'uniform vec3 uSun, uSunCol, uZen, uHor, uGnd, uCloudLit, uCloudDark; uniform float uCover, uTime, uEnv, uStars, uDisc, uDiscI; uniform sampler2D tN; varying vec3 vDir;',
    'float fbm(vec2 p){ return texture2D(tN, p).r * 0.55 + texture2D(tN, p * 3.07 + 0.31).g * 0.3 + texture2D(tN, p * 9.1 + 0.57).b * 0.15; }',
    'void main(){',
    '  vec3 d = normalize(vDir); float mu = dot(d, uSun), h = d.y, t = pow(clamp(h, 0.0, 1.0), 0.45);',
    '  vec3 col = mix(uHor, uZen, t);',
    '  col += uSunCol * (0.05 * pow(max(mu, 0.0), 5.0) + 0.3 * pow(max(mu, 0.0), 80.0)) * (1.0 - 0.6 * t);',
    '  if (uStars > 0.0 && h > 0.0) { vec3 dd = d * 170.0, c = floor(dd), f = fract(dd) - 0.5; float hs = fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453);',
    '    col += vec3(0.9, 0.95, 1.0) * step(0.985, hs) * smoothstep(0.3, 0.0, length(f)) * (hs - 0.98) * 60.0 * uStars * smoothstep(0.0, 0.25, h); }',
    '  if (h > 0.002) {',
    '    vec2 p = d.xz / (h + 0.12); float fade = smoothstep(0.0, 0.2, h);',
    '    vec2 q = p * 0.032 + vec2(uTime * 0.0011, uTime * 0.0004);',
    '    float n = fbm(q), dn = smoothstep(1.0 - uCover, 1.0 - uCover + 0.22, n);',
    '    float n2 = fbm(q + uSun.xz * 0.012), lit = clamp(0.55 + (n2 - n) * 9.0, 0.0, 1.0);',
    '    vec3 cc = mix(uCloudDark, uCloudLit, lit * (1.0 - dn * 0.5)) + uSunCol * pow(max(mu, 0.0), 14.0) * 0.22 * (1.0 - dn);',
    '    col = mix(col, cc, dn * fade);',
    '    float ci = fbm(p * 0.009 + 7.3) * fbm(p * 0.04 + 1.7); col = mix(col, uCloudLit * 0.8, smoothstep(0.2, 0.42, ci) * 0.3 * fade * (1.0 - dn));',
    '  }',
    '  col += uSunCol * smoothstep(uDisc, uDisc + 0.00004, mu) * uDiscI * (1.0 - uEnv);',
    '  col = mix(col, uGnd, smoothstep(0.0, -0.05, h));',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <tonemapping_fragment>',
    '  #include <encodings_fragment>',
    '}'].join('\n');
  const v3 = (a, s) => new THREE.Vector3(a[0], a[1], a[2]).multiplyScalar(s == null ? 1 : s);
  // az: Himmelsrichtung der Sonne (0 = Nord, 90 = Ost). deep/scat: Wasserfarbe in der Tiefe und im Gegenlicht
  G.SKIES = {
    tag: { name: 'Vormittag', el: 38, az: 128, sunI: 3.3, sunC: [1, 0.95, 0.86], zen: [0.08, 0.22, 0.62], hor: [0.44, 0.6, 0.84], lit: [1.75, 1.72, 1.68], dark: [0.42, 0.48, 0.6], cover: 0.46, fog: 0.00042, exp: 0.56, shadow: 1,
      deep: [0.012, 0.062, 0.075], scat: [0.03, 0.2, 0.17], night: 0 },
    abend: { name: 'Abend', el: 7.5, az: 292, sunI: 3.4, sunC: [1, 0.55, 0.24], zen: [0.07, 0.15, 0.42], hor: [1.0, 0.52, 0.24], lit: [2.0, 1.05, 0.5], dark: [0.24, 0.2, 0.32], cover: 0.48, fog: 0.0005, exp: 0.5, shadow: 1,
      deep: [0.014, 0.04, 0.055], scat: [0.07, 0.11, 0.09], night: 0.35 },
    wolkig: { name: 'Bedeckt', el: 50, az: 170, sunI: 0.5, sunC: [1, 0.98, 0.95], zen: [0.6, 0.66, 0.74], hor: [0.78, 0.81, 0.85], lit: [1.25, 1.26, 1.28], dark: [0.6, 0.63, 0.68], cover: 0.97, fog: 0.0011, exp: 0.74, shadow: 0.5,
      deep: [0.02, 0.055, 0.06], scat: [0.03, 0.1, 0.09], night: 0 },
    nacht: { name: 'Nacht', el: 34, az: 150, sunI: 0.11, sunC: [0.62, 0.74, 1], zen: [0.005, 0.009, 0.022], hor: [0.018, 0.027, 0.048], lit: [0.08, 0.095, 0.13], dark: [0.01, 0.013, 0.023], cover: 0.42, fog: 0.0017, exp: 1.7, shadow: 1,
      deep: [0.001, 0.003, 0.005], scat: [0.0, 0.002, 0.003], night: 1, stars: 1, disc: 0.99985, discI: 9 },
  };
  G.createSky = function () {
    const un = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Vector3() }, uZen: { value: new THREE.Vector3() }, uHor: { value: new THREE.Vector3() }, uGnd: { value: new THREE.Vector3() },
      uCloudLit: { value: new THREE.Vector3() }, uCloudDark: { value: new THREE.Vector3() }, uCover: { value: 0.4 }, uTime: G.u.uTime, tN: { value: G.tNoise() }, uStars: { value: 0 }, uDisc: { value: 0.99994 }, uDiscI: { value: 40 } };
    const geo = new THREE.SphereGeometry(1, 48, 24);
    const mk = (env) => {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: Object.assign({ uEnv: { value: env } }, un), vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false }));
      m.frustumCulled = false; m.renderOrder = -10; m.scale.setScalar(6000); return m;
    };
    const S = { mesh: mk(0), envMesh: mk(1), sun: un.uSun.value, preset: null, un };
    S.set = function (key) {
      const p = (S.preset = G.SKIES[key] || G.SKIES.tag), el = U.rad(p.el), az = U.rad(p.az);
      S.sun.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az));
      un.uSunCol.value.copy(v3(p.sunC, p.sunI)); un.uZen.value.copy(v3(p.zen)); un.uHor.value.copy(v3(p.hor));
      un.uCloudLit.value.copy(v3(p.lit)); un.uCloudDark.value.copy(v3(p.dark)); un.uCover.value = p.cover;
      un.uStars.value = p.stars || 0; un.uDisc.value = p.disc || 0.99994; un.uDiscI.value = p.discI || 40;
      S.fogColor = new THREE.Color(p.hor[0] * 0.93, p.hor[1] * 0.93, p.hor[2] * 0.93);
      un.uGnd.value.set(S.fogColor.r, S.fogColor.g, S.fogColor.b);
      return p;
    };
    // Umgebungsbild fürs Licht und die Spiegelungen
    S.env = function (renderer) {
      const pm = new THREE.PMREMGenerator(renderer), sc = new THREE.Scene(), p = S.preset;
      sc.add(S.envMesh);
      const gnd = new THREE.Mesh(new THREE.CircleGeometry(5000, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.hor[0] * 0.2 + p.deep[0], p.hor[1] * 0.2 + p.deep[1], p.hor[2] * 0.2 + p.deep[2]) }));
      gnd.position.y = -3; sc.add(gnd);
      const rt = pm.fromScene(sc, 0.03, 1, 9000); pm.dispose(); gnd.geometry.dispose();
      return rt.texture;
    };
    return S;
  };
})();
