/* Schiff-Simulator – Eingabe: Tastatur, Gamepad und Telegraf, Ruder, Bugstrahlruder auf dem Bildschirm */
(function () {
  'use strict';
  const SS = window.SS, U = SS.U;
  const ACT = { Space: 'horn', KeyC: 'cam', KeyM: 'mute', KeyL: 'lights', KeyR: 'reset', KeyN: 'ship', Escape: 'pause', KeyP: 'pause', KeyX: 'mid', KeyW: 'telUp', ArrowUp: 'telUp', KeyS: 'telDown', ArrowDown: 'telDown' };
  const HOLD = { KeyA: 1, KeyD: 1, ArrowLeft: 1, ArrowRight: 1, KeyQ: 1, KeyE: 1 };

  function create(canvas) {
    // ctl: tel = Telegrafenstufe −4…4, rud = Ruderbefehl −1 (Backbord) … 1 (Steuerbord), bt = Bugstrahlruder −1…1
    const I = { ctl: { tel: 0, rud: 0, bt: 0 }, device: matchMedia('(pointer: coarse)').matches ? 'touch' : 'kbd', simple: false, onAction: null, onTel: null, look: { dx: 0, dy: 0, zoom: 0, t: 99 }, enabled: true };
    const down = {}, padBtn = {}; let btTouch = 0, rudDrag = false, padRud = false, els = null;
    const act = (n) => { if (I.onAction) I.onAction(n); };
    I.setTel = function (v) { v = U.clamp(v | 0, -4, 4); if (v !== I.ctl.tel) { I.ctl.tel = v; if (I.onTel) I.onTel(v); } };
    addEventListener('keydown', (e) => {
      if (e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if (I.enabled && (HOLD[e.code] || ACT[e.code]) && e.code !== 'Escape') e.preventDefault();
      if (e.repeat) return;
      down[e.code] = true; if (HOLD[e.code]) I.device = 'kbd';
      const a = ACT[e.code]; if (!a) return;
      if (a === 'telUp' || a === 'telDown') { if (I.enabled) { I.device = 'kbd'; I.setTel(I.ctl.tel + (a === 'telUp' ? 1 : -1)); } }
      else if (a === 'mid') { if (I.enabled) I.ctl.rud = 0; }
      else act(a);
    });
    addEventListener('keyup', (e) => { down[e.code] = false; });
    addEventListener('blur', () => { for (const k in down) down[k] = false; });

    // Kamera: ziehen zum Umsehen, Mausrad zum Heranholen
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* egal */ } });
    canvas.addEventListener('pointermove', (e) => { if (drag && drag.id === e.pointerId) { I.look.dx += e.clientX - drag.x; I.look.dy += e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; I.look.t = 0; } });
    const end = (e) => { if (drag && drag.id === e.pointerId) drag = null; };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('wheel', (e) => { I.look.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    I.bind = function (o) {
      els = o;
      for (let i = 0; i < 9; i++) { const t = document.createElement('i'); t.className = 'tick'; t.style.top = (6 + (88 * i) / 8) + '%'; o.tel.insertBefore(t, o.tel.firstChild); }
      for (const p of [10, 30, 50, 70, 90]) { const t = document.createElement('i'); t.className = 'tick'; t.style.left = p + '%'; o.rud.insertBefore(t, o.rud.firstChild); }
      // Telegraf: Hebel bleibt in der gewählten Stufe stehen
      let tid = null;
      const tmove = (e) => { const r = o.tel.getBoundingClientRect(), k = U.clamp((e.clientY - r.top - r.height * 0.06) / (r.height * 0.88), 0, 1); if (I.enabled) I.setTel(Math.round(4 - k * 8)); };
      o.tel.addEventListener('pointerdown', (e) => { tid = e.pointerId; try { o.tel.setPointerCapture(e.pointerId); } catch (_) { /* egal */ } if (e.pointerType !== 'mouse') I.device = 'touch'; tmove(e); e.preventDefault(); });
      o.tel.addEventListener('pointermove', (e) => { if (tid === e.pointerId) tmove(e); });
      const tup = (e) => { if (tid === e.pointerId) tid = null; }; o.tel.addEventListener('pointerup', tup); o.tel.addEventListener('pointercancel', tup);
      // Ruder
      let rid = null;
      const rmove = (e) => { const r = o.rud.getBoundingClientRect(); let k = U.clamp((e.clientX - r.left - r.width * 0.1) / (r.width * 0.8), 0, 1) * 2 - 1; if (Math.abs(k) < 0.06) k = 0; if (I.enabled) I.ctl.rud = k; };
      o.rud.addEventListener('pointerdown', (e) => { rid = e.pointerId; rudDrag = true; try { o.rud.setPointerCapture(e.pointerId); } catch (_) { /* egal */ } if (e.pointerType !== 'mouse') I.device = 'touch'; rmove(e); e.preventDefault(); });
      o.rud.addEventListener('pointermove', (e) => { if (rid === e.pointerId) rmove(e); });
      const rup = (e) => { if (rid === e.pointerId) { rid = null; rudDrag = false; } }; o.rud.addEventListener('pointerup', rup); o.rud.addEventListener('pointercancel', rup);
      // Bugstrahlruder: halten
      for (const [el, v] of [[o.btL, -1], [o.btR, 1]]) {
        el.addEventListener('pointerdown', (e) => { btTouch = v; try { el.setPointerCapture(e.pointerId); } catch (_) { /* egal */ } if (e.pointerType !== 'mouse') I.device = 'touch'; e.preventDefault(); });
        const up = () => { if (btTouch === v) btTouch = 0; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
      }
      o.mid.addEventListener('click', () => { if (I.enabled) I.ctl.rud = 0; });
    };
    I.reset = function () { I.ctl.tel = 0; I.ctl.rud = 0; I.ctl.bt = 0; btTouch = 0; };
    const dz = (v) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);

    I.update = function (dt) {
      const c = I.ctl;
      if (I.enabled) {
        const rk = (down.KeyD || down.ArrowRight ? 1 : 0) - (down.KeyA || down.ArrowLeft ? 1 : 0), fine = down.ShiftLeft || down.ShiftRight ? 0.35 : 1;
        if (rk) c.rud = U.clamp(c.rud + rk * 0.85 * fine * dt, -1, 1);
        else if (I.simple && !rudDrag && !padRud) c.rud -= U.clamp(c.rud, -1.6 * dt, 1.6 * dt);
        let bt = (down.KeyE ? 1 : 0) - (down.KeyQ ? 1 : 0) + btTouch;
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        for (const p of pads) {
          if (!p || !p.connected || p.axes.length < 2) continue;
          const x = dz(p.axes[0]);
          if (x !== 0) { c.rud = x; padRud = true; I.device = 'pad'; } else if (padRud) { c.rud = 0; padRud = false; }
          const tb = (p.buttons[7] ? p.buttons[7].value : 0) - (p.buttons[6] ? p.buttons[6].value : 0); if (Math.abs(tb) > 0.1) { bt += tb; I.device = 'pad'; }
          for (const [b, n] of [[0, 'horn'], [3, 'cam'], [9, 'pause'], [2, 'lights'], [5, 'telUp'], [4, 'telDown'], [1, 'mid']]) {
            const pr = p.buttons[b] && p.buttons[b].pressed;
            if (pr && !padBtn[b]) { I.device = 'pad'; if (n === 'telUp') I.setTel(c.tel + 1); else if (n === 'telDown') I.setTel(c.tel - 1); else if (n === 'mid') c.rud = 0; else act(n); }
            padBtn[b] = pr;
          }
          break;
        }
        c.bt = U.clamp(bt, -1, 1);
      } else { c.bt = 0; }
      I.look.t += dt;
      if (els) {
        els.tel.querySelector('.knob').style.top = (6 + (88 * (4 - c.tel)) / 8) + '%';
        els.rud.querySelector('.knob').style.left = (50 + c.rud * 40) + '%';
        els.btL.classList.toggle('on', c.bt < -0.05); els.btR.classList.toggle('on', c.bt > 0.05);
      }
    };
    return I;
  }
  SS.Input = { create };
})();
