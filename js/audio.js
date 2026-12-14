/* Schiff-Simulator – Ton, vollständig im Browser erzeugt: Schiffsdiesel, Wasser, Wind, Bugstrahlruder, Typhon, Telegrafenglocke */
(function () {
  'use strict';
  const SS = window.SS, U = SS.U;
  function create() {
    const A = { on: true, ready: false };
    let ctx = null, master, eng = null; const nodes = {};
    const noiseBuf = (sec, brown) => {
      const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate), d = b.getChannelData(0); let l = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; }
      return b;
    };
    const loop = (buf, type, f, q) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 1;
      const g = ctx.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(master); s.start(); return { g, fl, s };
    };
    A.start = function () {
      if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      try { ctx = new AC(); } catch (e) { return; }
      master = ctx.createGain(); master.gain.value = A.on ? 0.8 : 0;
      const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
      const white = noiseBuf(2, false), brown = noiseBuf(3, true);
      // Schiffsdiesel: langsame Zündfolge mit Obertönen, dazu Verbrennungsrauschen im Takt
      const eg = ctx.createGain(); eg.gain.value = 0; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = 0.9; lp.connect(eg); eg.connect(master);
      const osc = [];
      for (const [mul, type, lvl] of [[1, 'sawtooth', 0.5], [0.5, 'square', 0.3], [2.02, 'sawtooth', 0.22], [3.01, 'triangle', 0.2], [1.5, 'triangle', 0.16]]) { const o = ctx.createOscillator(); o.type = type; const g = ctx.createGain(); g.gain.value = lvl; o.connect(g); g.connect(lp); o.start(); osc.push([o, mul]); }
      const cl = loop(white, 'bandpass', 1100, 0.7), am = ctx.createGain(); am.gain.value = 0; const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.connect(am); am.connect(cl.g.gain); lfo.start();
      eng = { eg, lp, osc, cl, lfo, am };
      nodes.hum = loop(brown, 'lowpass', 110, 1.5); nodes.wash = loop(white, 'bandpass', 700, 0.5); nodes.bow = loop(white, 'highpass', 2200, 0.4); nodes.churn = loop(brown, 'bandpass', 260, 0.8);
      nodes.thr = loop(white, 'bandpass', 520, 5); nodes.wind = loop(brown, 'bandpass', 420, 0.4); nodes.scrape = loop(brown, 'bandpass', 340, 1.4); nodes.lap = loop(white, 'bandpass', 1500, 0.8);
      const to = ctx.createOscillator(); to.type = 'sawtooth'; to.frequency.value = 96; const tg = ctx.createGain(); tg.gain.value = 0; const tf = ctx.createBiquadFilter(); tf.type = 'lowpass'; tf.frequency.value = 420; to.connect(tf); tf.connect(tg); tg.connect(master); to.start(); nodes.thrTone = tg;
      const ll = ctx.createOscillator(); ll.type = 'sine'; ll.frequency.value = 0.31; const lg = ctx.createGain(); lg.gain.value = 0.012; ll.connect(lg); lg.connect(nodes.lap.g.gain); ll.start();
      nodes.hum.g.gain.value = 0.12; nodes.lap.g.gain.value = 0.014;
      A.ready = true; A.white = white; A.brown = brown;
    };
    const set = (p, v, t) => p.setTargetAtTime(v, ctx.currentTime, t || 0.06);
    // st: { n: Drehzahl-Anteil, load, speed (m/s), vmax, bt, wind (m/s), scrape, cab, tug }
    A.update = function (st) {
      if (!A.ready) return;
      const n = Math.abs(st.n), f = (st.tug ? 30 : 21) + n * (st.tug ? 62 : 44), cab = st.cab ? 0.6 : 1, run = n > 0.02 ? 1 : 0;
      for (const [o, mul] of eng.osc) set(o.frequency, f * mul, 0.08);
      set(eng.lfo.frequency, f, 0.08);
      set(eng.eg.gain, run * (0.2 + 0.2 * st.load) * cab, 0.25); set(eng.lp.frequency, (st.cab ? 170 : 260) + 520 * st.load, 0.15);
      set(eng.cl.g.gain, run * 0.012 * cab, 0.2); set(eng.am.gain, run * (0.02 + 0.05 * st.load) * cab, 0.2);
      const k = U.clamp(st.speed / st.vmax, 0, 1.2);
      set(nodes.wash.g.gain, k * 0.14 * cab, 0.3); set(nodes.wash.fl.frequency, 500 + k * 900, 0.3); set(nodes.bow.g.gain, k * k * 0.05 * cab, 0.3);
      set(nodes.churn.g.gain, Math.min(0.5, n * n * 0.55) * (st.cab ? 0.5 : 1), 0.2);
      const b = Math.abs(st.bt); set(nodes.thr.g.gain, b * 0.09, 0.12); set(nodes.thrTone.gain, b * 0.06, 0.12);
      set(nodes.wind.g.gain, U.clamp(st.wind / 14, 0, 1) * 0.32 * (st.cab ? 0.35 : 1), 0.4); set(nodes.wind.fl.frequency, 300 + st.wind * 30, 0.5);
      set(nodes.scrape.g.gain, Math.min(0.6, st.scrape * 1.4), 0.08);
    };
    const burst = (buf, type, f, q, vol, dur, f2) => {
      if (!A.ready) return;
      const s = ctx.createBufferSource(); s.buffer = buf; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(), t = ctx.currentTime;
      if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(fl); fl.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    };
    const tone = (type, f, vol, dur, at, dec) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + (at || 0); o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.03);
      if (dec) g.gain.exponentialRampToValueAtTime(0.0005, t + dur); else { g.gain.setValueAtTime(vol, t + dur - 0.12); g.gain.linearRampToValueAtTime(0, t + dur); }
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = dec ? 8000 : 900; o.connect(lp); lp.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
    };
    // Typhon: tiefer, langer Ton
    A.horn = function () { if (!A.ready) return; for (const f of [128, 161, 257]) tone('sawtooth', f, 0.16, 1.6); tone('square', 64, 0.08, 1.6); };
    // Telegrafenglocke
    A.bell = function () { if (!A.ready) return; tone('sine', 1860, 0.1, 0.5, 0, true); tone('sine', 2790, 0.04, 0.35, 0, true); tone('sine', 1860, 0.07, 0.5, 0.14, true); };
    A.thud = function (v) { burst(A.brown, 'lowpass', 180, 0.9, Math.min(1, 0.3 + v * 1.2), 0.5); burst(A.white, 'bandpass', 600, 3, Math.min(0.5, 0.1 + v * 0.5), 0.35, 200); if (v > 0.5) burst(A.white, 'bandpass', 1500, 8, 0.12, 0.7, 500); };
    A.chime = function (good) { if (!A.ready) return; const n = good ? [523, 659, 784] : [440, 349]; n.forEach((f, i) => tone('sine', f, 0.08, 0.22, i * 0.13)); };
    A.setOn = function (on) { A.on = on; if (ctx) set(master.gain, on ? 0.8 : 0, 0.05); };
    A.suspend = function (p) { if (ctx) { if (p) ctx.suspend(); else ctx.resume(); } };
    return A;
  }
  SS.Audio = { create };
})();
