/* Schiff-Simulator – Nachbearbeitung: Leuchten, weiche Verschattung in Ecken, Farbabstimmung, Filmkorn */
(function () {
  'use strict';
  const SS = window.SS, Gf = SS.Gfx;
  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  // snap: liest die Tiefe immer genau in der Mitte eines Bildpunkts (sonst entstehen dunkle Querstreifen)
  const DEPTH = 'uniform sampler2D tDepth; uniform vec4 uProj; uniform vec2 uDRes;\n' +
    'vec2 snap(vec2 uv){ return (floor(uv * uDRes - 0.5) + 0.5) / uDRes; }\n' +
    'float zAt(vec2 uv){ float d = texture2DLodEXT(tDepth, uv, 0.0).x; return uProj.z * uProj.w / ((uProj.w - uProj.z) * d - uProj.w); }\n' +
    'float viewZ(vec2 uv){ return zAt(snap(uv)); }\n' +
    'vec3 viewPos(vec2 uv){ uv = snap(uv); float z = zAt(uv); return vec3((uv * 2.0 - 1.0) * vec2(1.0 / uProj.x, 1.0 / uProj.y) * -z, z); }\n';
  const IGN = 'float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }\n';
  const TAP4 = 'vec3 tap4(sampler2D t, vec2 uv, vec2 o){ return (texture2D(t, uv + o * vec2(-1.0, -1.0)).rgb + texture2D(t, uv + o * vec2(1.0, -1.0)).rgb + texture2D(t, uv + o * vec2(-1.0, 1.0)).rgb + texture2D(t, uv + o).rgb) * 0.25; }\n';

  function create(renderer) {
    const ok = renderer.capabilities.isWebGL2 && renderer.extensions.has('EXT_color_buffer_float');
    const P = { ok, on: false, level: 0, look: { exp: 0.62, bloom: 0.3, thr: 2.6, sat: 1.08, con: 1.09, vig: 0.24, grain: 0.028, ao: 1, tint: new THREE.Vector3(1, 1, 1) } };
    let W = 2, H = 2, level = 0, msaa = 0, rtScene = null, rtAO = null, rtAO2 = null;
    const bl = [];
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const quad = new THREE.Mesh(tri, null); quad.frustumCulled = false;
    const qScene = new THREE.Scene(), qCam = new THREE.Camera(); qScene.add(quad);
    const mk = (frag, uniforms, extra) => new THREE.ShaderMaterial(Object.assign({ uniforms, vertexShader: VS, fragmentShader: frag, depthTest: false, depthWrite: false }, extra || {}));
    const draw = (mat, target) => { quad.material = mat; renderer.setRenderTarget(target); renderer.render(qScene, qCam); };
    const uProj = new THREE.Vector4(), uDRes = new THREE.Vector2(2, 2);

    const mPre = mk(TAP4 + 'uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThr; varying vec2 vUv;\nvoid main(){ vec3 c = min(tap4(tSrc, vUv, uTexel), vec3(48.0)); float br = max(c.r, max(c.g, c.b)), kn = uThr * 0.5;\n' +
      'float soft = clamp(br - uThr + kn, 0.0, 2.0 * kn); soft = soft * soft / (4.0 * kn + 1e-4); gl_FragColor = vec4(c * max(soft, br - uThr) / max(br, 1e-4), 1.0); }',
      { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: 2.2 } });
    const mDown = mk(TAP4 + 'uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;\nvoid main(){ gl_FragColor = vec4(tap4(tSrc, vUv, uTexel), 1.0); }', { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    const mUp = mk(TAP4 + 'uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;\nvoid main(){ gl_FragColor = vec4(tap4(tSrc, vUv, uTexel * 0.5), 1.0); }', { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
      { blending: THREE.AdditiveBlending, transparent: true });
    const mAO = mk(DEPTH + IGN + 'uniform vec2 uTexel; uniform float uRadius; varying vec2 vUv;\n#define NS 12\nvoid main(){\n' +
      '  if (texture2D(tDepth, snap(vUv)).x > 0.99995) { gl_FragColor = vec4(1.0); return; }\n' +
      '  vec3 p = viewPos(vUv); vec2 ex = vec2(uTexel.x, 0.0), ey = vec2(0.0, uTexel.y);\n' +
      '  vec3 pr = viewPos(vUv + ex), pl = viewPos(vUv - ex), pu = viewPos(vUv + ey), pd = viewPos(vUv - ey);\n' +
      '  vec3 dx = abs(pr.z - p.z) < abs(p.z - pl.z) ? pr - p : p - pl, dy = abs(pu.z - p.z) < abs(p.z - pd.z) ? pu - p : p - pd;\n' +
      '  vec3 n = normalize(cross(dx, dy));\n' +
      '  float rUv = clamp(uRadius * uProj.y * 0.5 / -p.z, uTexel.y * 3.0, 0.16), ang = ign(gl_FragCoord.xy) * 6.2831853, sum = 0.0, r2 = uRadius * uRadius;\n' +
      '  for (int i = 0; i < NS; i++) { float fi = (float(i) + 0.5) / float(NS), a = ang + fi * 19.9;\n' +
      '    vec3 v = viewPos(vUv + vec2(cos(a) * uProj.x / uProj.y, sin(a)) * fi * rUv) - p; float vv = dot(v, v), f = max(r2 - vv, 0.0);\n' +
      '    sum += f * f * f * max((dot(v, n) - 0.02 + p.z * 0.0015) / (vv + 0.01), 0.0); }\n' +
      '  float ao = max(0.0, 1.0 - sum * 5.0 / (r2 * r2 * r2 * float(NS)));\n' +
      '  gl_FragColor = vec4(mix(ao, 1.0, smoothstep(60.0, 160.0, -p.z)));\n}',
      { tDepth: { value: null }, uProj: { value: uProj }, uDRes: { value: uDRes }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 0.9 } });
    const mBlur = mk(DEPTH + 'uniform sampler2D tAO; uniform vec2 uDir; varying vec2 vUv;\nvoid main(){ float z0 = viewZ(vUv), s = texture2D(tAO, vUv).r, ws = 1.0;\n' +
      '  for (int i = 1; i <= 3; i++) for (int k = 0; k < 2; k++) { vec2 uv = vUv + uDir * float(i) * (k == 0 ? 1.0 : -1.0);\n' +
      '    float w = (1.0 - float(i) * 0.22) * max(0.0, 1.0 - abs(viewZ(uv) - z0) / (0.25 - z0 * 0.03)); s += texture2DLodEXT(tAO, uv, 0.0).r * w; ws += w; }\n' +
      '  gl_FragColor = vec4(s / ws); }', { tDepth: { value: null }, uProj: { value: uProj }, uDRes: { value: uDRes }, tAO: { value: null }, uDir: { value: new THREE.Vector2() } });
    const FINAL = IGN + 'uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tAO; uniform vec3 uTint;\n' +
      'uniform float uTime; uniform float uExp; uniform float uBloom; uniform float uAO; uniform float uGrain; uniform float uVig; uniform float uSat; uniform float uCon; varying vec2 vUv;\n' +
      'vec3 fit(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }\n' +
      'vec3 aces(vec3 c){ c *= uExp / 0.6; c = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777) * c; c = fit(c);\n' +
      '  return clamp(mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602) * c, 0.0, 1.0); }\n' +
      'void main(){\n  vec3 col = texture2D(tScene, vUv).rgb;\n' +
      '#ifdef AO\n  float ao = texture2D(tAO, vUv).r; col *= mix(1.0, mix(ao, 1.0, clamp(dot(col, vec3(0.3, 0.6, 0.1)) * 0.2, 0.0, 0.5)), uAO);\n#endif\n' +
      '  col += texture2D(tBloom, vUv).rgb * uBloom;\n' +
      '  vec2 q = vUv - 0.5; col *= 1.0 - uVig * smoothstep(0.3, 0.9, length(q * vec2(1.0, 0.8)) * 1.25);\n' +
      '  col = aces(col);\n' +
      '  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, uSat) * uTint;\n' +
      '  col = mix(col * 12.92, 1.055 * pow(max(col, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), col));\n' +
      '  col = (col - 0.5) * uCon + 0.5;\n' +
      '  col += (ign(gl_FragCoord.xy + fract(uTime * 7.31) * 83.0) - 0.5) * uGrain * (1.0 - 0.6 * dot(col, vec3(0.33)));\n' +
      '  gl_FragColor = vec4(col, 1.0);\n}';
    const fu = { tScene: { value: null }, tBloom: { value: null }, tAO: { value: null }, uTint: { value: P.look.tint },
      uTime: Gf.u.uTime, uExp: { value: 1 }, uBloom: { value: 0.5 }, uAO: { value: 1 }, uGrain: { value: 0.03 }, uVig: { value: 0.3 }, uSat: { value: 1 }, uCon: { value: 1 } };
    let mFinal = null;

    function free() {
      for (const t of [rtScene, rtAO, rtAO2].concat(bl)) if (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); }
      rtScene = rtAO = rtAO2 = null; bl.length = 0;
    }
    function alloc() {
      free();
      if (!P.on) return;
      const o = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.HalfFloatType, stencilBuffer: false };
      const o2 = Object.assign({}, o, { depthBuffer: false });
      const ms = Math.min(msaa, renderer.capabilities.maxSamples || 0);
      rtScene = ms > 1 ? new THREE.WebGLMultisampleRenderTarget(W, H, o) : new THREE.WebGLRenderTarget(W, H, o);
      if (ms > 1) rtScene.samples = ms;
      if (level >= 2) {
        rtScene.depthTexture = new THREE.DepthTexture(W, H); rtScene.depthTexture.type = THREE.UnsignedIntType;
        const aw = Math.max(2, W >> 1), ah = Math.max(2, H >> 1), oa = Object.assign({}, o2, { type: THREE.UnsignedByteType });
        rtAO = new THREE.WebGLRenderTarget(aw, ah, oa); rtAO2 = new THREE.WebGLRenderTarget(aw, ah, oa);
      }
      const n = level >= 2 ? 5 : 4;
      for (let i = 0; i < n; i++) bl.push(new THREE.WebGLRenderTarget(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1)), o2));
      if (mFinal) mFinal.dispose();
      mFinal = mk(FINAL, fu, { defines: level >= 2 ? { AO: '' } : {} });
    }
    // lvl: 0 = aus (direkt aufs Bild), 1 = Leuchten + Farbe, 2 = zusätzlich Verschattung in Ecken
    P.configure = function (lvl, samples) {
      lvl = ok ? lvl : 0;
      level = P.level = lvl; msaa = samples || 0; P.on = lvl > 0;
      renderer.toneMapping = P.on ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
      alloc();
    };
    const v2 = new THREE.Vector2();
    P.setSize = function () {
      renderer.getDrawingBufferSize(v2);
      if (v2.x === W && v2.y === H) return;
      W = Math.max(2, v2.x); H = Math.max(2, v2.y); alloc();
    };
    P.render = function (scene, camera) {
      if (!P.on) { renderer.toneMappingExposure = P.look.exp * 1.25; renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      const L = P.look;
      renderer.setRenderTarget(rtScene); renderer.render(scene, camera);
      const pe = camera.projectionMatrix.elements; uProj.set(pe[0], pe[5], camera.near, camera.far);
      if (level >= 2) {
        const dt = rtScene.depthTexture;
        mAO.uniforms.tDepth.value = mBlur.uniforms.tDepth.value = dt;
        uDRes.set(rtScene.width, rtScene.height); mAO.uniforms.uTexel.value.set(1 / rtAO.width, 1 / rtAO.height); draw(mAO, rtAO);
        mBlur.uniforms.tAO.value = rtAO.texture; mBlur.uniforms.uDir.value.set(1 / rtAO.width, 0); draw(mBlur, rtAO2);
        mBlur.uniforms.tAO.value = rtAO2.texture; mBlur.uniforms.uDir.value.set(0, 1 / rtAO.height); draw(mBlur, rtAO);
        fu.tAO.value = rtAO.texture; fu.uAO.value = L.ao;
      }
      mPre.uniforms.tSrc.value = rtScene.texture; mPre.uniforms.uTexel.value.set(1 / W, 1 / H); mPre.uniforms.uThr.value = L.thr; draw(mPre, bl[0]);
      for (let i = 1; i < bl.length; i++) { mDown.uniforms.tSrc.value = bl[i - 1].texture; mDown.uniforms.uTexel.value.set(1 / bl[i - 1].width, 1 / bl[i - 1].height); draw(mDown, bl[i]); }
      renderer.autoClear = false;
      for (let i = bl.length - 1; i > 0; i--) { mUp.uniforms.tSrc.value = bl[i].texture; mUp.uniforms.uTexel.value.set(1 / bl[i].width, 1 / bl[i].height); draw(mUp, bl[i - 1]); }
      renderer.autoClear = true;
      fu.tScene.value = rtScene.texture; fu.tBloom.value = bl[0].texture;
      fu.uExp.value = L.exp; fu.uBloom.value = L.bloom; fu.uGrain.value = L.grain; fu.uVig.value = L.vig; fu.uSat.value = L.sat; fu.uCon.value = L.con;
      draw(mFinal, null);
    };
    return P;
  }
  SS.Post = { create };
})();
