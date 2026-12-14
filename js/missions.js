/* Schiff-Simulator – Aufträge: Einweisung, Anlegen, Hafeneinfahrt, Schlepper, Nachtfahrt, freie Fahrt */
(function () {
  'use strict';
  const SS = window.SS, U = SS.U, KN = SS.Ship.KN;
  const keys = (c, kbd, pad, touch) => (c.device() === 'pad' ? pad : c.device() === 'touch' ? touch : kbd);
  const num = (v, d) => U.fmtNum(v, d == null ? 1 : d);
  const dAng = (a, b) => Math.abs(U.wrapPi(U.rad(a - b))) * 180 / Math.PI;
  const _p = { x: 0, z: 0 };
  // Lage eines Schiffs zum Liegeplatz an einem Kai, der bei z = quay nach Norden schaut
  function berth(S, b) {
    const h = S.heading(), err = Math.min(dAng(h, 90), dAng(h, 270)), side = Math.sin(S.psi) > 0 ? 1 : -1, hw = S.B / 2;
    S.world(S.L * 0.3, side * hw, _p); const dB = b.quay - _p.z; S.world(-S.L * 0.3, side * hw, _p); const dS = b.quay - _p.z;
    return { err, dB, dS, off: S.x - b.x, v: Math.hypot(S.u, S.v) };
  }
  function berthTick(c, s, S, b, dt, tolX) {
    const q = (s.q = berth(S, b)), near = Math.max(q.dB, q.dS) < 30;
    s.dist = near ? q : null;
    const ok = q.dB < 1.6 && q.dS < 1.6 && q.dB > -0.5 && q.err < 4 && Math.abs(q.off) < tolX && q.v < 0.13;
    s.hold = ok ? (s.hold || 0) + dt : 0;
    const d = Math.hypot(S.x - b.x, S.z - (b.quay - S.B / 2 - 0.6)); if (s.d0 == null) s.d0 = d; s.prog = U.clamp(1 - d / s.d0, 0, 0.97);
    return q;
  }
  // Tore im Fahrwasser: werden von Norden nach Süden durchfahren
  const GATES = [-602, -484, -366, -248, -130].map((z) => ({ z, hw: 34 })).concat([{ z: -40, hw: 27, mole: true }]);
  function gateTick(c, s, S) {
    const g = GATES[s.gate]; if (!g) return;
    if (s.pz != null && s.pz < g.z && S.z >= g.z) {
      if (Math.abs(S.x) <= g.hw) { c.chime(true); if (g.mole) c.say('Durch die Molen! Jetzt Fahrt herausnehmen.', 'ok'); } else { s.miss++; c.say(g.mole ? 'Das war knapp neben der Einfahrt.' : 'Tor verfehlt – du bist außerhalb des Fahrwassers.', 'warn'); }
      s.gate++;
    } else if (S.z > g.z + 25 && s.pz != null) { s.miss++; s.gate++; }
    s.pz = S.z;
  }
  const chartGates = (from) => GATES.slice(from).map((g) => [-g.hw, g.z, g.hw, g.z]);

  const LIST = [
    // ---------------------------------------------------------------- Einweisung
    { id: 'einweisung', name: 'Einweisung', short: 'Maschine, Ruder und Bugstrahlruder kennenlernen', goal: 360, ship: 'frachter', start: [-190, 60, 90], wind: [270, 2],
      brief: 'Dein erster Tag auf der Brücke der «Nordwind». Du probierst im Hafenbecken alles einmal aus: Fahrt aufnehmen, Ruder legen, aufstoppen und den Bug mit dem Strahlruder drehen.',
      setup() { return { step: 0, a0: null }; },
      steps: [
        { t: 'Maschine: Langsam voraus', k: (c) => keys(c, 'Zweimal W drücken. Der Telegraf klingelt, die Maschine zieht an.', 'Zweimal RB drücken. Der Telegraf klingelt.', 'Den Telegrafen links zwei Stufen nach oben schieben.'), ok: (c) => c.P.tel >= 2 },
        { t: 'Fahrt aufnehmen: 3 Knoten', k: () => 'Abwarten. Ein Schiff braucht Zeit, bis es in Fahrt kommt.', ok: (c) => c.P.u * KN >= 3 },
        { t: 'Ruder legen: Kurs um 40° ändern', k: (c) => keys(c, 'A oder D halten. Mit X stellst du das Ruder wieder gerade.', 'Linker Stick nach links oder rechts.', 'Das Ruder rechts unten zur Seite schieben.'), init: (c, s) => { s.h0 = c.P.heading(); }, ok: (c, s) => dAng(c.P.heading(), s.h0) >= 40 },
        { t: 'Ruder mittschiffs, Maschine Stopp', k: (c) => keys(c, 'X stellt das Ruder gerade. S drücken, bis der Telegraf auf Stopp steht.', 'B stellt das Ruder gerade. LB, bis der Telegraf auf Stopp steht.', 'Ruder in die Mitte, Telegraf auf Stopp.'), ok: (c) => c.P.tel === 0 && Math.abs(c.P.rud) < 4 },
        { t: 'Aufstoppen', k: (c) => 'Das Schiff läuft weiter. Maschine zurück' + keys(c, ' (S)', ' (LB)', '') + ', bis es fast steht. Dann wieder Stopp. Achte darauf, wie das Heck nach Backbord wandert.', ok: (c) => c.P.kn() < 0.6 && c.P.tel === 0 },
        { t: 'Bugstrahlruder: Bug um 20° drehen', k: (c) => keys(c, 'Q oder E halten. Das wirkt nur, wenn das Schiff kaum Fahrt macht.', 'LT oder RT halten. Das wirkt nur bei wenig Fahrt.', '«Bug» links oder rechts halten. Das wirkt nur bei wenig Fahrt.'), init: (c, s) => { s.h0 = c.P.heading(); }, ok: (c, s) => dAng(c.P.heading(), s.h0) >= 20 },
        { t: 'Typhon: ein langer Ton', k: (c) => keys(c, 'Leertaste drücken.', 'A-Knopf drücken.', '«Horn» antippen.'), init: (c, s) => { s.honked = false; }, ok: (c, s) => s.honked },
      ],
      tick(c, s) {
        const st = this.steps[s.step];
        if (!st) { s.done = true; return; }
        if (s.a0 !== s.step) { s.a0 = s.step; if (st.init) st.init(c, s); }
        s.title = 'Schritt ' + (s.step + 1) + ' von ' + this.steps.length + ': ' + st.t; s.text = st.k(c); s.prog = s.step / this.steps.length;
        if (st.ok(c, s)) { s.step++; c.chime(true); if (s.step < this.steps.length) c.say('Gut! Weiter mit: ' + this.steps[s.step].t, 'ok'); }
      },
      result(c, s, t) { return { stars: 3, rows: [['Zeit', U.fmtTime(t)], ['Schritte', this.steps.length + ' von ' + this.steps.length]] }; } },

    // ---------------------------------------------------------------- Anlegen
    { id: 'anlegen', name: 'An der Kaimauer anlegen', short: 'Längsseits an den Südkai, ohne anzustoßen', goal: 390, ship: 'frachter', start: [-110, 95, 100], wind: [25, 4], b: { x: 185, quay: 400, hx: 58 },
      brief: 'Die «Nordwind» soll an den Südkai im Ostbecken. Das Feld ist auf dem Wasser markiert. Komm langsam und im flachen Winkel, stopp rechtzeitig auf und lass dich die letzten Meter sanft herandrücken.',
      setup(c) { const b = this.b; c.water.mark([b.x, b.quay - 7.5, b.hx, 7.5, 0], [1, 0.55, 0.1, 1.5]); return { chart: { rect: [b.x - b.hx, b.quay - 15, b.x + b.hx, b.quay] } }; },
      tick(c, s, dt) {
        const S = c.P, q = berthTick(c, s, S, this.b, dt, 24);
        if (s.dist) { s.title = 'Anlegen: Bug ' + num(Math.max(0, q.dB)) + ' m · Heck ' + num(Math.max(0, q.dS)) + ' m'; s.text = q.v > 0.5 ? 'Zu schnell für die Kaimauer! Aufstoppen.' : Math.abs(q.off) > 24 ? 'Du liegst noch nicht im markierten Feld.' : q.err > 4 ? 'Das Schiff muss parallel zum Kai liegen.' : 'Sanft herandrücken, dann still liegen.'; }
        else { s.title = 'Zum Liegeplatz am Südkai'; s.text = 'Das Feld liegt im Ostbecken, rechts vom Pier. Fahr mit höchstens 5 Knoten und nimm früh die Fahrt heraus.'; }
        if (s.hold > 2) { s.done = true; c.say('Leinen fest! Das Schiff liegt.', 'ok'); }
      },
      result(c, s, t) {
        const S = c.P, soft = S.maxHit < 0.32, mid = Math.abs(s.q.off) < 12;
        return { stars: 1 + (t < this.goal ? 1 : 0) + (soft && mid && S.hits === 0 ? 1 : 0), rows: [['Zeit', U.fmtTime(t) + ' (Ziel ' + U.fmtTime(this.goal) + ')'], ['Härtester Stoß', num(S.maxHit * KN, 1) + ' kn' + (soft ? ' – sanft' : ' – zu hart')], ['Lage im Feld', num(Math.abs(s.q.off), 1) + ' m neben der Mitte' + (mid ? '' : ' – ungenau')], ['Schiff liegt', num(s.q.err, 1) + '° schräg']] };
      } },

    // ---------------------------------------------------------------- Hafeneinfahrt
    { id: 'einfahrt', name: 'Durch die Hafeneinfahrt', short: 'Bei Strom und Wind zwischen den Molen hindurch', goal: 345, ship: 'frachter', start: [-190, -810, 128], wind: [255, 7], cur: 1, zone: [0, 105, 62],
      brief: 'Du kommst von See. Draußen setzt der Strom nach Osten und der Wind drückt mit. Bleib zwischen den Tonnen – einlaufend liegt Grün an Steuerbord, Rot an Backbord – und halte vor, damit du die schmale Einfahrt triffst.',
      setup(c) { c.P.u = 3.2; c.P.n = 0.46; c.setTel(2); c.water.zone(this.zone); return { gate: 0, miss: 0, pz: null, chart: { zone: this.zone } }; },
      tick(c, s, dt) {
        const S = c.P, z = this.zone; gateTick(c, s, S); s.chart.gates = chartGates(s.gate);
        const inZ = Math.hypot(S.x - z[0], S.z - z[1]) < z[2];
        if (s.gate < GATES.length) { const g = GATES[s.gate]; s.title = g.mole ? 'Einfahrt: noch ' + Math.round(Math.max(0, g.z - S.z)) + ' m' : 'Tonnenpaar ' + (s.gate + 1) + ' von ' + (GATES.length - 1) + ': noch ' + Math.round(Math.max(0, g.z - S.z)) + ' m'; s.text = g.mole ? 'Der Strom versetzt dich nach Osten. Halte nach Westen vor und fahr mittig zwischen den Molenköpfen durch.' : 'Zwischen Grün (Steuerbord) und Rot (Backbord) bleiben. Kurs Süd, gegen den Strom etwas nach Westen vorhalten.'; }
        else { s.title = inZ ? 'Im Hafen: aufstoppen' : 'In den markierten Kreis fahren'; s.text = 'Fahrt herausnehmen und im Kreis unter 1,5 Knoten kommen.'; if (inZ && S.kn() < 1.5) s.done = true; }
        s.prog = U.clamp((s.gate + (inZ ? 0.6 : 0)) / (GATES.length + 1), 0, 1);
      },
      result(c, s, t) {
        const S = c.P, clean = S.hits === 0 && S.maxHit < 0.3 && c.stat.buoys === 0, all = s.miss === 0;
        return { stars: 1 + (t < this.goal ? 1 : 0) + (clean && all ? 1 : 0), rows: [['Zeit', U.fmtTime(t) + ' (Ziel ' + U.fmtTime(this.goal) + ')'], ['Tore getroffen', (GATES.length - s.miss) + ' von ' + GATES.length], ['Angestoßen', (S.maxHit >= 0.3 ? Math.max(1, S.hits) : S.hits) + ' mal'], ['Tonnen berührt', c.stat.buoys + ' mal']] };
      } },

    // ---------------------------------------------------------------- Schlepper
    { id: 'schlepper', name: 'Schlepper: Frachter drehen', short: 'Die 120 m lange «Titan» an den Kai drücken', goal: 600, ship: 'schlepper', start: [-75, 262, 270], wind: [0, 1.5], b: { x: -195, quay: 400, hx: 84 },
      brief: 'Die «Titan» liegt ohne Maschine quer im Westbecken. Du sitzt auf dem Schlepper «Bulle». Drück das große Schiff mit dem Bug herum, bis es parallel zum Südkai liegt, und schieb es sanft in das markierte Feld.',
      setup(c) { const b = this.b; c.place('riese', -185, 292, 0, false); c.water.mark([b.x, b.quay - 12, b.hx, 12, 0], [1, 0.55, 0.1, 1.5]); return { chart: { rect: [b.x - b.hx, b.quay - 24, b.x + b.hx, b.quay] } }; },
      tick(c, s, dt) {
        const R = c.ships.riese, q = berthTick(c, s, R, this.b, dt, 22), turn = 1 - U.clamp(q.err / 90, 0, 1);
        s.prog = U.clamp(turn * 0.5 + s.prog * 0.5, 0, 0.97);
        s.title = q.err > 12 ? '«Titan» drehen: noch ' + Math.round(q.err) + '°' : 'An den Kai: Bug ' + num(Math.max(0, q.dB)) + ' m · Heck ' + num(Math.max(0, q.dS)) + ' m';
        s.text = q.err > 12 ? 'Setz den Bug des Schleppers weit vorn oder hinten an die Bordwand und gib Schub. In der Mitte schiebst du nur, an den Enden drehst du.' : q.v > 0.35 ? 'Die «Titan» ist zu schnell. Fahr auf die andere Seite und brems sie ab.' : Math.abs(q.off) > 22 ? 'Die «Titan» liegt noch nicht ganz im Feld. Schieb sie am Bug oder Heck in Längsrichtung.' : 'Gleichmäßig an den Kai drücken, bis sie still liegt.';
        if (s.hold > 2) { s.done = true; c.say('Die «Titan» liegt fest am Kai.', 'ok'); }
      },
      result(c, s, t) {
        const R = c.ships.riese, soft = R.maxHit < 0.3, mid = Math.abs(s.q.off) < 14;
        return { stars: 1 + (t < this.goal ? 1 : 0) + (soft && mid ? 1 : 0), rows: [['Zeit', U.fmtTime(t) + ' (Ziel ' + U.fmtTime(this.goal) + ')'], ['«Titan» am Kai', num(R.maxHit * KN, 1) + ' kn' + (soft ? ' – sanft' : ' – zu hart')], ['Lage im Feld', num(Math.abs(s.q.off), 1) + ' m neben der Mitte' + (mid ? '' : ' – ungenau')]] };
      } },

    // ---------------------------------------------------------------- Nachtfahrt
    { id: 'nacht', name: 'Nachtfahrt nach Leuchtfeuern', short: 'Im Dunkeln über das Richtfeuer in den Hafen', goal: 480, ship: 'frachter', start: [230, -700, 255], wind: [300, 5], cur: 0.6, sky: 'nacht', zone: [-150, 110, 58],
      brief: 'Nacht und Dunst. Du siehst nur Lichter: grüne und rote Tonnen, die Molenfeuer und das Richtfeuer – zwei weiße Lichter hintereinander. Stehen sie genau übereinander, bist du auf der Linie und fährst mit Kurs 180° sicher durch die Einfahrt.',
      setup(c) { c.P.u = 2.6; c.P.n = 0.46; c.setTel(2); c.water.zone(this.zone); return { gate: 1, miss: 0, pz: null, chart: { zone: this.zone, line: true } }; },
      tick(c, s, dt) {
        const S = c.P, z = this.zone; gateTick(c, s, S); s.chart.gates = chartGates(s.gate);
        const inZ = Math.hypot(S.x - z[0], S.z - z[1]) < z[2], off = Math.round(Math.abs(S.x));
        if (s.gate < GATES.length) { s.title = 'Richtfeuer: ' + (off < 4 ? 'auf der Linie' : off + ' m zu weit ' + (S.x > 0 ? 'östlich' : 'westlich')); s.text = off < 4 ? 'Beide weißen Lichter stehen übereinander. Kurs 180° halten.' : 'Steht das obere Licht ' + (S.x > 0 ? 'rechts' : 'links') + ' vom unteren, musst du nach ' + (S.x > 0 ? 'Steuerbord (Westen)' : 'Backbord (Osten)') + '. Noch ' + Math.round(Math.max(0, -40 - S.z)) + ' m bis zur Einfahrt.'; }
        else { s.title = inZ ? 'Am Ankerplatz: aufstoppen' : 'Zum Ankerplatz im Westen des Beckens'; s.text = 'Nach den Molen nach Steuerbord drehen und im markierten Kreis unter 1,5 Knoten kommen.'; if (inZ && S.kn() < 1.5) s.done = true; }
        s.prog = U.clamp((s.gate - 1 + (inZ ? 0.6 : 0)) / GATES.length, 0, 1);
      },
      result(c, s, t) {
        const S = c.P, clean = S.hits === 0 && S.maxHit < 0.3 && c.stat.buoys === 0, all = s.miss === 0;
        return { stars: 1 + (t < this.goal ? 1 : 0) + (clean && all ? 1 : 0), rows: [['Zeit', U.fmtTime(t) + ' (Ziel ' + U.fmtTime(this.goal) + ')'], ['Tore getroffen', (GATES.length - 1 - s.miss) + ' von ' + (GATES.length - 1)], ['Angestoßen', (S.maxHit >= 0.3 ? Math.max(1, S.hits) : S.hits) + ' mal'], ['Tonnen berührt', c.stat.buoys + ' mal']] };
      } },

    // ---------------------------------------------------------------- Freie Fahrt
    { id: 'frei', name: 'Freie Fahrt', short: 'Hafen und Revier ohne Auftrag erkunden', free: true, ship: 'frachter', start: [-120, 80, 90], wind: [260, 5], cur: 0.7,
      brief: 'Kein Auftrag, keine Uhr. Fahr durch den Hafen, hinaus auf den Strom oder übe das Anlegen. Mit «Schiff» wechselst du zwischen Frachter und Schlepper.',
      setup() { return {}; },
      tick(c, s) { const S = c.P; s.title = 'Freie Fahrt: ' + (S.spec.id === 'schlepper' ? 'Schlepper «Bulle»' : 'Frachter «Nordwind»'); s.text = keys(c, 'Taste N wechselt das Schiff. R setzt es zurück ins Hafenbecken.', 'Mit «Schiff» wechselst du zwischen Frachter und Schlepper.', 'Mit «Schiff» wechselst du zwischen Frachter und Schlepper.'); s.prog = 0; },
      result(c, s, t) { return { stars: 0, rows: [['Zeit', U.fmtTime(t)]] }; } },
  ];

  function start(id, c) {
    const def = LIST.find((m) => m.id === id) || LIST[0];
    c.H.setWind(def.wind[0], def.wind[1], def.cur || 0);
    c.reset(def.ship, def.start);
    const s = def.setup(c) || {};
    c.refresh();
    const run = { def, s, t: 0, over: false, result: null,
      tick(dt) { if (run.over) return; run.t += dt; def.tick(c, s, dt); if (s.done) { run.over = true; run.result = def.result(c, s, run.t); } },
      honk() { s.honked = true; },
      swap() { if (!def.free) return; const next = c.P.spec.id === 'frachter' ? 'schlepper' : 'frachter'; c.reset(next, def.start); c.refresh(); c.say(next === 'schlepper' ? 'Du fährst jetzt den Schlepper «Bulle». Er ist stark und wendig.' : 'Du fährst jetzt den Frachter «Nordwind».', 'ok'); },
      dispose() { c.water.mark(null); c.water.zone(null); } };
    def.tick(c, s, 0);
    return run;
  }
  SS.Missions = { LIST, start, GATES };
})();
