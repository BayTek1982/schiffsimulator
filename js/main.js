/* Schiff-Simulator – Start, Schleife, Kameras, Menü und Anzeigen */
(function () {
  'use strict';
  const SS = window.SS, U = SS.U, KN = SS.Ship.KN, $ = (id) => document.getElementById(id);
  const canvas = $('gl');
  const showErr = (m) => { const e = $('err'); e.hidden = false; e.textContent = 'Da ist etwas schiefgegangen: ' + m; };
  addEventListener('error', (e) => { if (e.message) showErr(e.message + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : '')); });
  addEventListener('unhandledrejection', (e) => showErr(String((e.reason && e.reason.message) || e.reason)));

  const qs = new URLSearchParams(location.search);
  const opt = Object.assign({ sky: 'abend', simple: false, q: 'auto', sound: true, job: 'einweisung' }, U.store.get('opt', {}));
  if (qs.get('q')) opt.q = qs.get('q');
  const best = U.store.get('best', {});
  const LIST = SS.Missions.LIST, STEP = 1 / 60, CAMS = ['Außen', 'Brücke', 'Von oben'], IDS = ['frachter', 'schlepper', 'riese'];
  // Liegeplätze, wenn ein Schiff gerade nicht gefahren wird: [x, z, Kurs]
  const HOME = { frachter: [36.3, 300, 0], schlepper: [-80, 394.2, 270], riese: [-319.2, 92, 0] };
  const WIND8 = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
  let renderer, scene, camera, post, water, H, fx, A, I, ctx, run = null, P = null, PM = null;
  const ships = {}, models = {}, shipArr = [], stat = { buoys: 0 };
  let mode = 'boot', q = 1, skyKey = '', skyP = null, camMode = 0, lights = false, used = false, resultT = -1, pairWas = false, outT = 0;
  const save = () => U.store.set('opt', opt);
  const idle = { tel: 0, rud: 0, bt: 0 }, wind = { x: 0, z: 0 };

  // ---------- Meldungen ----------
  let toastT = 0, hitCool = 0;
  function say(text, kind) { const t = $('toast'); t.textContent = text; t.className = 'pn show ' + (kind || ''); toastT = 4; }

  // ---------- Grafikstufe ----------
  const v2 = new THREE.Vector2();
  function resize() {
    const w = Math.max(2, innerWidth), h = Math.max(2, innerHeight);
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); post.setSize();
    renderer.getDrawingBufferSize(v2); fx.resize(v2.y);
  }
  function setQ(level) {
    q = level; const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(level <= 0 ? Math.min(dpr, 1) : level === 1 ? Math.min(dpr, 1.25) : Math.min(dpr, 1.5));
    H.setQuality(level); post.configure(level, level >= 2 ? 4 : level === 1 ? 2 : 0); water.setQuality(level, post.on); resize();
  }
  function applyQ() { setQ(opt.q === 'auto' ? (matchMedia('(pointer: coarse)').matches ? 1 : 2) : +opt.q); slow = 0; settleT = 3; }
  let fAvg = 16, slow = 0, settleT = 3;
  function perf(dt) {
    fAvg += (dt * 1000 - fAvg) * 0.05;
    if (settleT > 0) { settleT -= dt; return; }
    if (opt.q !== 'auto' || q === 0 || document.hidden) return;
    slow = fAvg > 30 ? slow + dt : Math.max(0, slow - dt * 2);
    if (slow > 3) { setQ(q - 1); slow = 0; settleT = 4; }
  }
  function applySky(force) {
    const key = (run && run.def.sky) || opt.sky; if (key === skyKey && !force) return;
    skyKey = key; skyP = H.setSky(key); post.look.exp = skyP.exp; post.look.bloom = skyP.night >= 1 ? 0.55 : 0.32; post.look.thr = skyP.night >= 1 ? 1.4 : 2.6;
    const sc = SS.Models.screens(), n = skyP.night; sc.body.color.setScalar(n >= 1 ? 0.09 : n > 0 ? 1.0 : skyKey === 'wolkig' ? 1.3 : 1.6); for (const k in sc.mat) sc.mat[k].color.setScalar(n >= 1 ? 0.3 : n > 0 ? 1.6 : 2.4); sc.glass.opacity = n >= 1 ? 0.03 : 0.07;
    setLights(skyP.night > 0);
  }
  function setLights(on) {
    lights = on; $('bLight').classList.toggle('on', on);
    for (const id of IDS) { const m = models[id], act = ships[id] === P; for (const l of m.lights) fx.lightSize(l.i, l.k === 'nav' ? (on && !ships[id].moored ? l.s : 0) : (on || (skyP && skyP.night > 0) ? l.s * (act ? 1 : 1.3) : 0)); }
  }

  // ---------- Kameras ----------
  const cam = { head: 0, az: 0.42, el: 0.2, dist: 0, yaw: 0, pitch: -0.06, fov: 58, top: 0, snap: true };
  const v1 = new THREE.Vector3(), v3 = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), eul = new THREE.Euler(0, 0, 0, 'YXZ'), pos = new THREE.Vector3(), tgt = new THREE.Vector3();
  function setCam(i) { camMode = i; $('bCamS').textContent = CAMS[i]; cam.snap = true; for (const id of IDS) { const on = i === 1 && ships[id] === P && mode !== 'menu'; models[id].cab.visible = on; models[id].mull.visible = !on; } camera.near = i === 1 ? 0.25 : 1; camera.updateProjectionMatrix(); }
  function updateCamera(dt) {
    const L = I.look, menu = mode === 'menu', S = P, len = S.L;
    cam.head = cam.snap ? S.psi : cam.head + U.wrapPi(S.psi - cam.head) * (1 - Math.exp(-2.2 * dt));
    let fov = 46;
    if (camMode === 1 && !menu) {
      cam.yaw = U.clamp(cam.yaw + L.dx * 0.0042, -2.9, 2.9); cam.pitch = U.clamp(cam.pitch - L.dy * 0.0036, -0.9, 0.6);
      cam.fov = U.clamp(cam.fov + L.zoom * 3, 30, 80); fov = cam.fov;
      PM.group.updateMatrixWorld(); pos.set(PM.eye[0], PM.eye[1], PM.eye[2]).applyMatrix4(PM.group.matrixWorld); PM.group.getWorldQuaternion(qa);
      eul.set(cam.pitch, -cam.yaw, 0); qb.setFromEuler(eul);
      camera.up.set(0, 1, 0); camera.position.copy(pos); camera.quaternion.copy(qa).multiply(qb);
    } else if (camMode === 2 && !menu) {
      if (!cam.top) cam.top = len * 2.1 + 50; cam.top = U.clamp(cam.top * (1 + L.zoom * 0.09), len * 0.9 + 20, len * 6 + 200);
      v1.set(S.x, 0, S.z); v3.set(S.x - Math.sin(cam.head) * 0.01, cam.top, S.z + Math.cos(cam.head) * 0.01);
      camera.up.set(Math.sin(cam.head), 0, -Math.cos(cam.head)); camera.position.copy(v3); camera.lookAt(v1); fov = 50;
    } else {
      if (!cam.dist) cam.dist = len * 1.2 + 16;
      if (menu) cam.az += dt * 0.03; else { cam.az -= L.dx * 0.0052; cam.el = U.clamp(cam.el + L.dy * 0.004, 0.02, 1.35); cam.dist = U.clamp(cam.dist * (1 + L.zoom * 0.09), len * 0.5 + 9, len * 5 + 120); }
      const a = cam.head + Math.PI + cam.az, ce = Math.cos(cam.el), d = menu ? len * 1.1 + 18 : cam.dist, el = menu ? 0.13 : cam.el;
      v1.set(S.x + Math.sin(cam.head) * len * 0.06, 3 + len * 0.045, S.z - Math.cos(cam.head) * len * 0.06);
      v3.set(v1.x + Math.sin(a) * Math.cos(el) * d, v1.y + Math.sin(el) * d, v1.z - Math.cos(a) * Math.cos(el) * d); void ce;
      v3.y = Math.max(v3.y, 1.6);
      if (cam.snap) { pos.copy(v3); tgt.copy(v1); } else { const k = 1 - Math.exp(-8 * dt); pos.lerp(v3, k); tgt.lerp(v1, k); }
      camera.up.set(0, 1, 0); camera.position.copy(pos); camera.lookAt(tgt);
    }
    const asp = camera.aspect; if (asp < 1.3) fov = Math.min(95, fov * Math.pow(1.3 / asp, 0.75));
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
    L.dx = L.dy = L.zoom = 0; cam.snap = false;
  }

  // ---------- Auftrag ----------
  function prepare(id) {
    if (run) run.dispose();
    run = SS.Missions.start(id, ctx); used = false; resultT = -1;
    applySky(false); setLights(lights);
    cam.snap = true; cam.az = 0.42; cam.el = 0.2; cam.yaw = 0; cam.pitch = -0.06;
    $('bShip').hidden = !run.def.free;
    $('jobGoal').textContent = run.def.goal ? 'Ziel ' + U.fmtTime(run.def.goal) : '';
    poseAll(); hudText();
  }
  function startGame() {
    A.start(); A.setOn(opt.sound); A.suspend(false);
    if (used) prepare(opt.job);
    used = true; mode = 'play'; I.enabled = true;
    $('menu').hidden = true; $('pause').hidden = true; $('result').hidden = true; $('hud').hidden = false;
    setCam(camMode); telLabel();
    say(run.def.brief.split('. ')[0] + '.', '');
  }
  function toMenu() {
    mode = 'menu'; I.enabled = false; $('hud').hidden = true; $('pause').hidden = true; $('result').hidden = true; $('menu').hidden = false;
    A.suspend(true); prepare(opt.job); setCam(camMode); drawMenu();
  }
  function pause(on) {
    if (on && mode !== 'play') return; if (!on && mode !== 'pause') return;
    mode = on ? 'pause' : 'play'; I.enabled = !on; $('pause').hidden = !on; A.suspend(on);
    if (on) $('pauseX').textContent = run.def.name + ' · ' + U.fmtTime(run.t) + ' · Das Schiff wartet.';
  }
  function showResult() {
    const r = run.result, d = run.def; mode = 'result'; I.enabled = false;
    $('resT').textContent = 'Auftrag erledigt';
    $('resStars').innerHTML = '<b>' + '★'.repeat(r.stars) + '</b>' + '★'.repeat(3 - r.stars);
    $('resRows').innerHTML = r.rows.map((x) => '<tr><td>' + U.esc(x[0]) + '</td><td>' + U.esc(x[1]) + '</td></tr>').join('');
    $('resX').textContent = r.stars >= 3 ? 'Saubere Arbeit. So fährt ein Kapitän.' : r.stars === 2 ? 'Gut gemacht. Für den dritten Stern fehlt noch etwas Gefühl oder Tempo.' : 'Geschafft! Mit etwas Übung geht es ruhiger und schneller.';
    const i = LIST.indexOf(d); $('rNext').hidden = i < 0 || i >= LIST.length - 1;
    const b = best[d.id]; if (!b || r.stars > b.stars || (r.stars === b.stars && run.t < b.time)) { best[d.id] = { stars: r.stars, time: Math.round(run.t) }; U.store.set('best', best); } A.chime(true);
    $('result').hidden = false;
  }
  function horn() { if (mode !== 'play') return; A.horn(); run.honk(); }
  function nextCam() { if (mode === 'play' || mode === 'pause') setCam((camMode + 1) % CAMS.length); }
  function toggleSound() { opt.sound = !opt.sound; A.setOn(opt.sound); $('bSnd').classList.toggle('on', opt.sound); save(); }
  function telLabel() { $('telN').textContent = SS.Ship.TEL_NAME[I.ctl.tel + 4]; }

  // ---------- Anzeigen ----------
  function hudText() {
    const s = run.s, d = run.def, S = P;
    $('jobT').textContent = s.title || d.name; $('jobX').textContent = s.text || d.short; $('jobB').style.width = Math.round(U.clamp(s.prog || 0, 0, 1) * 100) + '%';
    $('jobTime').textContent = 'Zeit ' + U.fmtTime(run.t);
    const kn = S.kn(), drift = Math.abs(S.v) > 0.12 && kn > 0.25;
    $('cSpd').textContent = U.fmtNum(kn, 1); $('cSpdX').textContent = kn < 0.15 ? 'liegt still' : drift ? 'driftet nach ' + (S.v > 0 ? 'Stb' : 'Bb') : S.u > 0.08 ? 'voraus' : S.u < -0.08 ? 'zurück' : 'quer';
    const hd = Math.round(S.heading()) % 360; $('cHdg').textContent = ('00' + hd).slice(-3);
    const rot = U.deg(S.r) * 60; $('cRot').textContent = Math.abs(rot) < 3 ? 'dreht nicht' : Math.round(Math.abs(rot)) + '°/min nach ' + (rot > 0 ? 'Stb' : 'Bb');
    const rd = Math.round(S.rud); $('cRud').textContent = Math.abs(rd) + (rd === 0 ? '' : rd > 0 ? ' Stb' : ' Bb'); $('cRudB').style.left = (50 + (S.rud / S.spec.rudMax) * 50) + '%';
    $('cRpm').textContent = Math.round(S.rpm / 5) * 5; $('cTel').textContent = SS.Ship.TEL_NAME[S.tel + 4];
    const ws = Math.hypot(wind.x, wind.z); $('cWind').textContent = Math.round(ws * KN); $('cWindX').textContent = 'aus ' + WIND8[Math.round(U.mod(H.wind.dir, 360) / 45) % 8];
    $('windA').style.transform = 'rotate(' + Math.round(H.wind.dir + 180 - S.heading()) + 'deg)';
    const td = $('tDist');
    if (s.dist) { td.hidden = false; const m = Math.max(0, Math.min(s.dist.dB, s.dist.dS)); $('cDist').textContent = U.fmtNum(m, 1); $('cDistX').textContent = 'Bug ' + U.fmtNum(Math.max(0, s.dist.dB), 1) + ' · Heck ' + U.fmtNum(Math.max(0, s.dist.dS), 1); td.className = 'tile pn' + (s.dist.v > 0.5 && m < 15 ? ' bad' : m < 1.7 ? ' good' : ''); }
    else td.hidden = true;
    chart();
  }
  // kleine Seekarte, Norden oben
  function chart() {
    const cv = $('chartC'), g = cv.getContext('2d'), n = cv.width, S = P, R = S.L > 40 ? 380 : 230, k = n / (2 * R), X = (x) => (x - S.x) * k + n / 2, Z = (z) => (z - S.z) * k + n / 2;
    g.fillStyle = '#0d2733'; g.fillRect(0, 0, n, n);
    g.fillStyle = '#3d4a4e'; for (const r of H.LAND) g.fillRect(X(r[0]), Z(r[1]), (r[2] - r[0]) * k, (r[3] - r[1]) * k);
    const c = run.s.chart || {};
    g.lineWidth = 2;
    if (c.line) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.setLineDash([8, 8]); g.beginPath(); g.moveTo(X(0), Z(-900)); g.lineTo(X(0), Z(190)); g.stroke(); g.setLineDash([]); }
    if (c.rect) { g.strokeStyle = '#ff8a1f'; g.strokeRect(X(c.rect[0]), Z(c.rect[1]), (c.rect[2] - c.rect[0]) * k, (c.rect[3] - c.rect[1]) * k); }
    if (c.zone) { g.strokeStyle = '#ff8a1f'; g.beginPath(); g.arc(X(c.zone[0]), Z(c.zone[1]), c.zone[2] * k, 0, 6.283); g.stroke(); }
    if (c.gates) { g.strokeStyle = 'rgba(255,138,31,.8)'; c.gates.forEach((q, i) => { g.globalAlpha = i ? 0.45 : 1; g.beginPath(); g.moveTo(X(q[0]), Z(q[1])); g.lineTo(X(q[2]), Z(q[3])); g.stroke(); }); g.globalAlpha = 1; }
    for (const b of H.buoys) { g.fillStyle = b.k === 'g' ? '#43d27c' : b.k === 'r' ? '#ff5a48' : b.k === 'y' ? '#f2c230' : '#fff'; g.beginPath(); g.arc(X(b.x + b.ox), Z(b.z + b.oz), 4.5, 0, 6.283); g.fill(); }
    for (const r of H.rects) if (r[4] === 'schiff') { g.fillStyle = '#7f8c92'; g.fillRect(X(r[0]), Z(r[1]), (r[2] - r[0]) * k, (r[3] - r[1]) * k); }
    for (const id of IDS) { const T = ships[id]; g.save(); g.translate(X(T.x), Z(T.z)); g.rotate(T.psi); const l = T.L * k / 2, w = Math.max(3, T.B * k / 2); g.fillStyle = T === S ? '#ffffff' : '#9aa7ad'; g.beginPath(); g.moveTo(0, -l); g.lineTo(w, -l * 0.45); g.lineTo(w, l); g.lineTo(-w, l); g.lineTo(-w, -l * 0.45); g.closePath(); g.fill(); g.restore(); }
    g.fillStyle = '#eef3f4'; g.font = '600 22px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.fillText('N', n / 2, 26);
    const sc = SS.Models.screens(); sc.chart.needsUpdate = true; sc.draw(('00' + (Math.round(S.heading()) % 360)).slice(-3), U.fmtNum(S.kn(), 1), Math.abs(Math.round(S.rud)) + (Math.round(S.rud) === 0 ? '' : S.rud > 0 ? ' Stb' : ' Bb'), (S.tel > 0 ? '+' : '') + S.tel);
  }
  function labels() {
    document.body.classList.toggle('touch', I.device === 'touch');
    $('ctlNote').textContent = opt.simple ? 'Einfach: Das Ruder geht von selbst zurück in die Mitte, wenn du loslässt.' : 'Wie echt: Das Ruder bleibt stehen, wo du es hinlegst. Mit X stellst du es gerade.';
  }
  function seg(id, val, fn) {
    const el = $(id), set = (v) => { for (const b of el.children) b.classList.toggle('on', b.dataset.v === String(v)); };
    set(val); el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; set(b.dataset.v); fn(b.dataset.v); });
  }
  function drawMenu() {
    $('jobs').innerHTML = LIST.map((m, i) => { const b = best[m.id];
      return '<button type="button" class="job' + (m.id === opt.job ? ' on' : '') + '" data-id="' + m.id + '"><span class="n">' + (i + 1) + '</span><span class="t">' + U.esc(m.name) + '</span><span class="s">' + U.esc(m.short) + '</span>' +
        '<span class="st">' + (m.free ? '' : '<span class="stars"><b>' + '★'.repeat(b ? b.stars : 0) + '</b>' + '★'.repeat(3 - (b ? b.stars : 0)) + '</span>' + (b ? '<br>' + U.fmtTime(b.time) : '')) + '</span></button>'; }).join('');
    const d = LIST.find((m) => m.id === opt.job) || LIST[0];
    $('brief').textContent = d.brief + (d.sky ? ' (Dieser Auftrag spielt immer bei Nacht.)' : '');
  }

  // ---------- ein Rechenschritt ----------
  const env = { rects: [], current: null, wind: null, wave: null,
    onHit(S, v) { A.thud(v); if (S === P && v > 0.3 && hitCool <= 0) { say('Angestoßen mit ' + U.fmtNum(v * KN, 1) + ' Knoten! An Mauern nur ganz langsam heran.', 'warn'); hitCool = 4; } } };
  function step(dt) {
    H.windVec(wind);
    let hit = false;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) { const a = shipArr[i], b = shipArr[j]; if (a.moored || b.moored) continue; if (SS.Ship.pair(a, b)) hit = true; if (SS.Ship.pair(b, a)) hit = true; }
    if (hit && !pairWas) A.thud(0.25); pairWas = hit;
    for (const S of shipArr) S.step(dt, S === P ? I.ctl : idle, env);
    run.tick(dt);
    hitCool -= dt;
    if (P.z < -1250 || Math.abs(P.x) > 1500) { outT += dt; if (outT > 0.5) { const s = run.def.start; say('Hier endet das Revier. Das Schiff steht wieder am Startplatz.', 'warn'); ctx.place(P.spec.id, s[0], s[1], s[2], false); I.reset(); telLabel(); cam.snap = true; outT = 0; } } else outT = 0;
    if (run.over && resultT < 0 && !run.def.free) resultT = 1.8;
    if (resultT > 0 && (resultT -= dt) <= 0) { resultT = 0; showResult(); }
  }
  function poseAll() {
    for (const id of IDS) { const S = ships[id], m = models[id].group; m.position.set(S.x, S.heave, S.z); m.rotation.set(S.pitch, -S.psi, -S.roll, 'YXZ'); m.updateMatrixWorld(); }
  }

  // ---------- Schleife ----------
  let last = 0, acc = 0, hudT = 0, lastDev = '';
  const lv = new THREE.Vector3();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000 || 0.016)); last = now;
    tick(dt);
  }
  function tick(dt) {
    perf(dt); I.update(dt);
    const live = mode === 'play';
    if (live) { acc += dt; let n = 0; while (acc >= STEP && n < 5) { step(STEP); acc -= STEP; n++; } if (n === 5) acc = 0; }
    else if (mode === 'menu' || mode === 'result') { H.windVec(wind); for (const S of shipArr) if (S.moored || mode === 'menu') { const m = S.moored; S.moored = true; S.step(dt, idle, env); S.moored = m; } }
    poseAll();
    for (const id of IDS) { const m = models[id]; if (m.radar) m.radar.rotation.y += dt * (ships[id].moored ? 0 : 2.6); for (const l of m.lights) { lv.set(l.p[0], l.p[1], l.p[2]).applyMatrix4(m.group.matrixWorld); fx.lightPos(l.i, lv.x, lv.y, lv.z); } }
    if (PM.cab.visible) { const ud = PM.cab.userData; ud.wheel.rotation.z = -U.rad(P.rud) * 3; ud.lever.rotation.x = -P.tel * 0.19 - 0.25; }
    if (live) for (const id of IDS) fx.ship(ships[id], models[id], dt, wind);
    if (mode !== 'pause') { fx.update(dt, wind); water.updateWake(P.x, P.z, dt); }
    updateCamera(dt);
    H.update(mode === 'pause' ? 0 : dt, camera, P.x, P.z, shipArr);
    water.update(mode === 'pause' ? 0 : dt, camera);
    SS.Gfx.u.uTime.value += mode === 'pause' ? 0 : dt;
    renderer.shadowMap.needsUpdate = true;
    water.reflect(scene, camera);
    post.render(scene, camera);
    if (toastT > 0 && (toastT -= dt) <= 0) $('toast').className = 'pn';
    if (mode === 'play' || mode === 'result') {
      if ((hudT -= dt) <= 0) { hudT = 0.12; hudText(); if (I.device !== lastDev) { lastDev = I.device; labels(); } }
      A.update({ n: P.n, load: P.load, speed: Math.hypot(P.u, P.v), vmax: P.spec.vmax, bt: P.bt, wind: Math.hypot(wind.x, wind.z), scrape: P.touch ? Math.min(1, P.scrape) : 0, cab: camMode === 1, tug: P.spec.id === 'schlepper' });
    }
  }

  // ohne Bild vorspulen (für Tests): Physik, Kielwasser und Rauch laufen weiter
  function sim(sec) {
    for (let t = 0; t < sec; t += 1 / 30) { step(STEP); step(STEP); poseAll(); for (const id of IDS) fx.ship(ships[id], models[id], 1 / 30, wind); fx.update(1 / 30, wind); water.updateWake(P.x, P.z, 1 / 30); water.time += 1 / 30; H.t += 1 / 30; }
  }
  // ---------- Aufbau ----------
  const wait = () => new Promise((r) => setTimeout(r, 30));
  async function boot() {
    const lt = $('loadT');
    if (!window.THREE) { lt.textContent = 'Die 3D-Bibliothek konnte nicht geladen werden. Bitte Seite neu laden.'; return; }
    try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); }
    catch (e) { lt.textContent = 'Dein Browser kann hier leider keine 3D-Grafik (WebGL) anzeigen.'; return; }
    renderer.outputEncoding = THREE.sRGBEncoding; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
    U.maxAniso = renderer.capabilities.getMaxAnisotropy();
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 1, 9000);
    lt.textContent = 'Oberflächen werden gemalt …'; await wait();
    SS.Gfx.initMaterials();
    water = SS.Water.create(scene, renderer); fx = SS.FX.create(scene, water);
    lt.textContent = 'Die Schiffe laufen vom Stapel …'; await wait();
    for (const id of IDS) {
      const S = SS.Ship.create(SS.Ship.SPECS[id]), m = SS.Models.build(id); ships[id] = S; models[id] = m; shipArr.push(S); scene.add(m.group);
      m.group.traverse((o) => { if (o.isMesh && o.material !== SS.Gfx.mat.rail) { o.castShadow = o.material !== SS.Gfx.mat.window && o.material !== SS.Gfx.mat.winLit; o.receiveShadow = true; } });
      m.cab.traverse((o) => { o.castShadow = false; o.receiveShadow = false; }); m.mull.castShadow = true;
      for (const l of m.lights) l.i = fx.light({ p: [0, -50, 0], c: l.c, s: 0 });
    }
    lt.textContent = 'Der Hafen wird eingerichtet …'; await wait();
    H = SS.Harbor.create(scene, renderer, water, fx);
    post = SS.Post.create(renderer);
    A = SS.Audio.create(); A.on = opt.sound; I = SS.Input.create(canvas); I.simple = !!opt.simple; I.enabled = false;
    I.bind({ tel: $('tel'), rud: $('rud'), btL: $('btL'), btR: $('btR'), mid: $('bMid') });
    env.current = H.current; env.wind = H.windVec; env.wave = water.height;
    H.onBuoy = (S) => { if (S === P) { stat.buoys++; A.thud(0.2); say('Tonne berührt! Abstand halten.', 'warn'); } };
    ctx = { ships, H, water, say, stat, chime: (g) => A.chime(g), device: () => I.device, get P() { return P; },
      place(id, x, z, hdg, moored) { ships[id].place(x, z, hdg, moored); },
      setTel(v) { I.ctl.tel = v; },
      // alle Schiffe an ihre Liegeplätze, das gefahrene an den Startplatz
      reset(id, start) { for (const k of IDS) { const h = HOME[k]; ships[k].place(h[0], h[1], h[2], true); } P = ships[id]; PM = models[id]; P.place(start[0], start[1], start[2], false); I.reset(); fx.clear(); stat.buoys = 0; cam.snap = true; cam.dist = 0; cam.top = 0; pairWas = false; $('bShipS').textContent = id === 'schlepper' ? 'Schlepper' : 'Frachter'; if (mode !== 'boot') { setCam(camMode); setLights(lights); telLabel(); } },
      refresh() { env.rects = H.rects.slice(); for (const k of IDS) { const S = ships[k]; if (S.moored) env.rects.push(S.rect()); } } };
    applyQ();
    if (!LIST.some((m) => m.id === opt.job)) opt.job = LIST[0].id;
    prepare(opt.job);

    // Bedienung
    I.onTel = () => { A.bell(); telLabel(); };
    I.onAction = (n) => {
      if (n === 'pause') { if (!$('help').hidden) closeHelp(); else if (mode === 'play') pause(true); else if (mode === 'pause') pause(false); return; }
      if (n === 'mute') return toggleSound();
      if (mode !== 'play') return;
      if (n === 'horn') horn(); else if (n === 'cam') nextCam(); else if (n === 'lights') setLights(!lights); else if (n === 'ship') run.swap();
      else if (n === 'reset') { const s = run.def.start; ctx.place(P.spec.id, s[0], s[1], s[2], false); I.reset(); telLabel(); cam.snap = true; say('Das Schiff steht wieder am Startplatz.', ''); }
    };
    const click = (id, fn) => $(id).addEventListener('click', (e) => { if (e.currentTarget.blur) e.currentTarget.blur(); fn(e); });
    click('bStart', startGame); click('bCam', nextCam); click('bHorn', horn); click('bShip', () => run.swap()); click('bLight', () => setLights(!lights)); click('bSnd', toggleSound); click('bPause', () => pause(true));
    click('pGo', () => pause(false)); click('pRestart', () => { used = true; startGame(); }); click('pEnd', toMenu);
    click('rAgain', () => { used = true; startGame(); }); click('rMenu', toMenu);
    click('rNext', () => { const i = LIST.indexOf(run.def); opt.job = LIST[Math.min(LIST.length - 1, i + 1)].id; save(); used = true; startGame(); });
    const openHelp = () => { $('help').hidden = false; }, closeHelp = () => { $('help').hidden = true; };
    click('bHelp', openHelp); click('pHelp', openHelp); click('hOk', closeHelp);
    $('jobs').addEventListener('click', (e) => { const b = e.target.closest('.job'); if (!b) return; opt.job = b.dataset.id; save(); drawMenu(); prepare(opt.job); });
    seg('oSky', opt.sky, (v) => { opt.sky = v; save(); applySky(false); });
    seg('oCtl', opt.simple ? 1 : 0, (v) => { opt.simple = v === '1'; I.simple = opt.simple; save(); labels(); });
    seg('oQ', opt.q, (v) => { opt.q = v; save(); applyQ(); });
    $('bSnd').classList.toggle('on', opt.sound);
    addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') pause(true); });
    labels(); drawMenu();
    mode = 'menu'; $('menu').hidden = false; setCam(0);
    try { if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(() => ({ job: opt.job })); } catch (e) { /* egal */ }
    window.SSapp = { get P() { return P; }, ships, models, get H() { return H; }, get I() { return I; }, get run() { return run; }, get mode() { return mode; }, start: startGame, setCam, setQ, post, step, tick, sim, water, cam, opt, env, get camera() { return camera; }, prepare, applySky, stat };
    last = performance.now(); if (!qs.get('manual')) requestAnimationFrame(frame);
    await wait(); $('loader').classList.add('out'); setTimeout(() => { $('loader').hidden = true; }, 700);
  }
  boot().catch((e) => { showErr(e && e.message ? e.message : String(e)); $('loader').hidden = true; console.error(e); });
})();
