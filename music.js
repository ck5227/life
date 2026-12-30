// Original score and instruments for both games. Every sound is computed here; no recordings are used.
// MUS.band(ctx, dry, wet) builds the instruments; MUS.life and MUS.kids write the next notes into the schedule.
const MUS = (() => {
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  function band(c, dry, wet) {
    const cache = {}, sr = c.sampleRate;
    const buffer = (secs, fill) => { const b = c.createBuffer(1, Math.floor(sr * secs), sr); fill(b.getChannelData(0)); return b; };
    const level = d => { let p = 0; for (const v of d) p = Math.max(p, Math.abs(v)); if (p) for (let i = 0; i < d.length; i++) d[i] /= p; const f = Math.floor(sr * .03); for (let i = 0; i < f; i++) d[d.length - 1 - i] *= i / f; };
    // A plucked string: a burst of noise circulating in a delay line that loses its highs on every pass.
    const string = (m, secs, soft, damp) => buffer(secs, d => {
      const f = hz(m), N = sr / f - .5, n = Math.floor(N), fr = N - n, line = new Float32Array(n + 1); let lp = 0, s = 12345 + m * 77;
      for (let i = 0; i <= n; i++) { s = (s * 16807) % 2147483647; lp += ((s / 1073741823 - 1) - lp) * soft; line[i] = lp; }
      let p = 0, last = 0; const L = n + 1;
      for (let i = 0; i < d.length; i++) { const a = line[p], b = line[(p + 1) % L], y = a * fr + b * (1 - fr); d[i] = a; line[p] = (y * .5 + last * .5) * damp; last = y; p = (p + 1) % L; }
      level(d);
    });
    // Struck tones: a list of [ratio, level, decay] partials.
    const struck = (m, secs, parts, knock) => buffer(secs, d => {
      const f = hz(m); let s = 99 + m;
      for (const [r, a, k] of parts) { if (f * r > sr * .42) continue; const w = 2 * Math.PI * f * r / sr, q = Math.exp(-k / sr), c1 = 2 * Math.cos(w) * q, c2 = q * q, end = Math.min(d.length, Math.floor(sr * 9 / k)); let y1 = 0, y2 = -Math.sin(w) * a / q; /* a decaying sine by recurrence, far cheaper than Math.sin */ for (let i = 0; i < end; i++) { d[i] += y1; const y = c1 * y1 - c2 * y2; y2 = y1; y1 = y; } }
      if (knock) for (let i = 0; i < sr * .02; i++) { s = (s * 16807) % 2147483647; d[i] += (s / 1073741823 - 1) * knock * (1 - i / (sr * .02)); }
      const at = Math.floor(sr * .003); for (let i = 0; i < at; i++) d[i] *= i / at;
      level(d);
    });
    const pianoParts = m => Array.from({ length: 9 }, (_, i) => { const k = i + 1, B = .0004; return [k * Math.sqrt(1 + B * k * k), Math.pow(k, -1.55) * (k === 7 ? .3 : 1), (.55 + (m - 48) * .022) * (1 + i * .55)]; });
    const MAKE = {
      piano: m => struck(m, 3.2, pianoParts(m), .05),
      box: m => struck(m, 2.4, [[1, 1, 1.8], [2, .22, 3], [5.4, .22, 7], [8.9, .06, 14]], .03),
      kalimba: m => struck(m, 1.5, [[1, 1, 3.2], [2, .12, 6], [5.9, .2, 16]], .16),
      marimba: m => struck(m, 1.1, [[1, 1, 5], [3.93, .28, 17], [9.6, .07, 34]], .08),
      glock: m => struck(m, 1.8, [[1, 1, 2.8], [2.76, .35, 6], [5.4, .16, 11]], .03),
      harp: m => string(m, 2.6, .55, .9975),
      guitar: m => string(m, 2.4, .38, .9962),
      lute: m => string(m, 1.6, .85, .9925),
      uke: m => string(m, 1.1, .45, .989),
    };
    const get = (name, m) => { // one sample for every two semitones; the player bends it to pitch
      const base = m - (((m % 2) + 2) % 2), k = name + base; return [cache[k] || (cache[k] = MAKE[name](base)), Math.pow(2, (m - base) / 12)];
    };
    const out = (node, pan, send) => {
      let n = node; if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; n.connect(p); n = p; }
      n.connect(dry); if (send) { const g = c.createGain(); g.gain.value = send; n.connect(g); g.connect(wet); }
    };
    const play = (name, m, t, vol, pan = 0, send = .35, tone = 9000) => {
      if (!(m > 20)) return; const [b, r] = get(name, m), s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      s.buffer = b; s.playbackRate.value = r; f.type = 'lowpass'; f.frequency.value = tone; g.gain.value = vol; s.connect(f); f.connect(g); out(g, pan, send); s.start(Math.max(0, t));
    };
    // Bowed or blown lines: slow attack, vibrato that arrives late.
    const sing = (kind, m, t, dur, vol, pan = 0) => {
      const f = hz(m), g = c.createGain(), lp = c.createBiquadFilter(), lfo = c.createOscillator(), lg = c.createGain(), at = Math.min(.35, dur * .3);
      lfo.frequency.value = kind === 'flute' ? 5 : 5.4; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(kind === 'flute' ? 9 : 7, t + dur * .6); lfo.connect(lg);
      lp.type = 'lowpass'; lp.frequency.value = kind === 'flute' ? 3200 : 1500;
      const mix = kind === 'flute' ? [['sine', 1, 1], ['sine', 2, .14], ['triangle', 3, .04]] : [['sawtooth', 1, .34], ['sawtooth', 1.003, .34], ['triangle', .5, .25]];
      for (const [type, r, a] of mix) { const o = c.createOscillator(), ag = c.createGain(); o.type = type; o.frequency.value = f * r; ag.gain.value = a; lg.connect(o.detune); o.connect(ag); ag.connect(lp); o.start(t); o.stop(t + dur + .5); }
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + at); g.gain.setValueAtTime(vol, t + Math.max(at, dur * .75)); g.gain.linearRampToValueAtTime(0, t + dur + .4);
      lp.connect(g); out(g, pan, .7); lfo.start(t); lfo.stop(t + dur + .5);
    };
    const pad = (ms, t, dur, vol, bright = 700) => {
      const g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = .4; lp.frequency.setValueAtTime(bright * .55, t); lp.frequency.linearRampToValueAtTime(bright, t + dur * .5); lp.frequency.linearRampToValueAtTime(bright * .6, t + dur * 1.2);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .3); g.gain.setValueAtTime(vol, t + dur * .8); g.gain.linearRampToValueAtTime(0, t + dur * 1.25);
      ms.forEach((m, i) => [-7, 6].forEach(d => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(m); o.detune.value = d + i; o.connect(lp); o.start(t); o.stop(t + dur * 1.3); }));
      lp.connect(g); out(g, 0, .6);
    };
    const bass = (m, t, dur, vol) => { const o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), g2 = c.createGain(); o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = o2.frequency.value = hz(m); g2.gain.value = .35; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.0004, t + dur); o.connect(g); o2.connect(g2); g2.connect(g); g.connect(dry); [o, o2].forEach(x => { x.start(t); x.stop(t + dur + .05); }); };
    const noise = buffer(.5, d => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
    const hiss = (t, dur, vol, freq, type = 'highpass', pan = 0) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0004, t + dur); s.connect(f); f.connect(g); out(g, pan, .12); s.start(t, Math.random() * .2); s.stop(t + dur + .02); };
    const thump = (t, vol, f0 = 120, f1 = 46, dur = .22) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * .6); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0004, t + dur); o.connect(g); out(g, 0, .1); o.start(t); o.stop(t + dur + .03); };
    const swell = (t, dur, vol) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; s.loop = true; f.type = 'highpass'; f.frequency.setValueAtTime(7000, t); f.frequency.linearRampToValueAtTime(3800, t + dur); g.gain.setValueAtTime(.0004, t); g.gain.exponentialRampToValueAtTime(vol, t + dur); g.gain.exponentialRampToValueAtTime(.0004, t + dur + .7); s.connect(f); f.connect(g); out(g, 0, .4); s.start(t); s.stop(t + dur + .75); };
    const via = (bus, f) => { const old = dry; dry = bus; try { f(); } finally { dry = old; } };
    return { play, sing, pad, bass, hiss, thump, swell, via };
  }

  /* ---- "One of Eight Billion": the theme of the life simulator, in D ---- */
  const A = [78, 0, 0, 76, 74, 0, 69, 0, 71, 0, 73, 0, 76, 0, 0, 0, 74, 0, 0, 73, 71, 0, 66, 0, 67, 0, 69, 0, 71, 0, 0, 0,
    69, 0, 74, 0, 78, 0, 76, 74, 79, 0, 78, 0, 74, 0, 71, 0, 76, 0, 74, 0, 71, 0, 74, 0, 73, 0, 0, 0, 69, 0, 0, 0];
  const A2 = A.slice(0, 48).concat([76, 0, 78, 0, 76, 0, 73, 0, 74, 0, 0, 0, 0, 0, 0, 0]);
  const B = [74, 0, 78, 0, 81, 0, 78, 0, 79, 0, 78, 0, 74, 0, 0, 0, 78, 0, 81, 0, 86, 0, 81, 0, 85, 0, 83, 0, 81, 0, 0, 0,
    83, 0, 81, 0, 79, 0, 78, 0, 78, 0, 76, 0, 73, 0, 0, 0, 76, 0, 78, 0, 79, 0, 78, 0, 76, 0, 0, 0, 73, 0, 69, 0];
  // [bass, chord tones] for each bar
  const CA = [[38, [62, 66, 69]], [37, [61, 64, 69]], [35, [59, 62, 66]], [43, [59, 62, 67]], [42, [62, 66, 69]], [43, [59, 62, 67]], [40, [59, 64, 67]], [45, [61, 64, 69]]];
  const CA2 = CA.slice(0, 6).concat([[45, [61, 64, 67]], [38, [62, 66, 69]]]);
  const CB = [[35, [59, 62, 66]], [43, [59, 62, 67]], [38, [62, 66, 69]], [45, [61, 64, 69]], [43, [59, 62, 67]], [42, [61, 66, 69]], [40, [59, 64, 67]], [45, [61, 64, 69]]];
  const REST = [[43, [59, 62, 67]], [45, [61, 64, 69]]];
  const FORM = [[A, CA], [A2, CA2], [B, CB], [A2, CA2], [null, REST]];
  /* ---- "Downstream": a second song, in G, that takes turns with the theme ---- */
  const G1 = [74, 0, 0, 71, 67, 0, 71, 0, 74, 0, 76, 0, 74, 0, 69, 0, 71, 0, 0, 67, 64, 0, 67, 0, 72, 0, 71, 0, 67, 0, 0, 0,
    74, 0, 0, 71, 67, 0, 71, 0, 76, 0, 79, 0, 76, 0, 72, 0, 72, 0, 76, 0, 74, 72, 69, 0, 69, 0, 0, 0, 66, 0, 0, 0];
  const G2 = G1.slice(0, 48).concat([74, 0, 72, 0, 69, 0, 66, 0, 67, 0, 0, 0, 0, 0, 0, 0]);
  const GB = [79, 0, 0, 76, 79, 0, 83, 0, 84, 0, 83, 0, 79, 0, 76, 0, 83, 0, 0, 79, 74, 0, 79, 0, 81, 0, 78, 0, 74, 0, 0, 0,
    76, 0, 79, 0, 84, 0, 83, 0, 83, 0, 79, 0, 74, 0, 0, 0, 76, 0, 72, 0, 76, 0, 81, 0, 78, 0, 0, 0, 74, 0, 0, 0];
  const DG = [43, [59, 62, 67]], DD = [38, [57, 62, 66]], DE = [40, [59, 64, 67]], DC = [36, [60, 64, 67]], DB = [35, [59, 62, 67]], DA = [45, [60, 64, 69]];
  const C1 = [DG, [42, [57, 62, 66]], DE, DC, DB, DC, DA, DD], C2 = C1.slice(0, 6).concat([[38, [60, 62, 66]], DG]), C3 = [DE, DC, DG, DD, DC, DB, DA, DD];
  // the two resting bars at the end of each song lean into the key of the other one
  FORM[4][1] = [DE, [38, [60, 62, 66]]];
  const FORM2 = [[G1, C1], [G2, C2], [GB, C3], [G2, C2], [null, [DE, [45, [61, 64, 67]]]]];
  const minorG = m => { const p = ((m % 12) + 12) % 12; return p === 11 || p === 4 || p === 6 ? m - 1 : m; };
  const LEN = FORM.reduce((s, f) => s + f[1].length * 8, 0);
  // the same tune in the minor, for the worlds that go wrong
  const minor = m => { const p = ((m % 12) + 12) % 12; return p === 6 || p === 11 || p === 1 ? m - 1 : m; };
  const STAGE = {
    title: { b: .4, lead: 'piano', arp: 'harp', d: .5, flute: 1, drum: 0, oct: 0 },
    child: { b: .27, lead: 'box', arp: 'harp', d: .8, flute: 0, drum: 1, oct: 12 },
    young: { b: .25, lead: 'piano', arp: 'guitar', d: 1, flute: 0, drum: 2, oct: 0 },
    mid: { b: .3, lead: 'piano', arp: 'guitar', d: .75, flute: 0, cello: 1, drum: 1, oct: 0 },
    old: { b: .42, lead: 'piano', arp: 'harp', d: .4, flute: 1, drum: 0, oct: 0 },
    end: { b: .5, lead: 'piano', arp: null, d: 0, flute: 0, cello: 1, drum: 0, oct: 0 },
  };
  // each region lends one colour to the middle section
  const COLOUR = { EAS: 'flute', ECS: 'cello', NAC: 'guitar', LCN: 'guitar', MEA: 'lute', SAS: 'lute', SSF: 'kalimba' };

  // st: { stage, ai (0..1), dark, reg, hush }
  function life(b, t, step, st) {
    const S = STAGE[st.stage] || STAGE.title; const cyc = Math.floor(step / LEN), two = cyc % 2 === 1, F = two ? FORM2 : FORM; let q = step % LEN, sec = 0; while (q >= F[sec][1].length * 8) { q -= F[sec][1].length * 8; sec++; }
    const [mel, chords] = F[sec], bar = Math.floor(q / 8), ph = q % 8, k = S.b, N = st.dark ? (two ? minorG : minor) : m => m, [root, ch0] = chords[bar], ch = ch0.map(N), quiet = st.hush ? .55 : 1, rise = .84 + .26 * Math.sin(Math.PI * (bar + .5) / chords.length);
    const hum = () => (Math.random() - .5) * .018, mid = sec === 2, last = sec === 4;
    if (ph === 0) {
      b.pad([N(root) + 12, ...ch], t, k * 8, last ? .02 : .026, st.dark ? 480 : S.drum ? 820 : 640);
      b.bass(N(root), t, k * 7, .13);
      if (S.drum === 2 && !st.hush) b.bass(N(root) + 12, t + k * 5, k * 2, .06);
    }
    // a second voice answers in the long notes, once the tune has been heard
    if (!last && !mid && ph === 0 && st.stage !== 'child' && st.stage !== 'end' && (sec === 1 || sec === 3 || cyc > 1)) { const g = ch[(bar + cyc) % 3]; b.sing(cyc % 2 ? 'flute' : 'cello', g, t + k * 2, k * 5.4, cyc % 2 ? .022 : .028, .35); }
    // strings gather under the last return of the tune, in the full middle of a life
    if (sec === 3 && ph === 0 && !st.hush && (st.stage === 'young' || st.stage === 'mid')) { b.sing('cello', ch[0] - 12, t, k * 7.4, .026, -.45); b.sing('cello', ch[2], t + .03, k * 7.4, .02, .45); if (bar > 3) b.sing('flute', ch[1] + 12, t + .05, k * 7, .014, .2); }
    if (last && ph % 2 === 0 && st.stage !== 'end') b.play('harp', ch[(ph / 2) % 3] + (ph > 3 ? 12 : 0), t, .075, ph / 5 - .6, .6);
    if (S.drum && !st.hush && (sec === 1 || last) && bar === chords.length - 1 && ph === 4) b.swell(t, k * 4, .03);
    let note = mel ? mel[q] : 0;
    if (note) {
      let held = 1; while (q + held < mel.length && !mel[q + held] && held < 8) held++;
      const m = N(note), v = (ph === 0 ? .2 : ph === 4 ? .17 : .145) * (st.stage === 'title' || st.stage === 'end' ? .85 : 1) * rise, col = mid && st.stage !== 'title' && st.stage !== 'end' ? COLOUR[st.reg] : null;
      if (col === 'flute' || (S.flute && mid && !col)) { b.sing('flute', m, t, held * k * .95, .062, .15); b.play('harp', m - 12, t + .01, v * .35, -.2, .5); }
      else if (col === 'cello' || (S.cello && mid && !col)) { b.sing('cello', m - 12, t, held * k * .95, .07, -.15); b.play('piano', m, t + hum(), v * .35, .15, .5, 3000); }
      else if (col) { if (col === 'lute' && ph === 0) b.play('lute', N(note) + (st.dark ? 1 : 2), t - .07 > 0 ? t - .07 : t, v * .35, .1, .4); b.play(col, m, t + hum(), v * 1.15, .12, .5); if (held > 2) b.play(col, m - 12, t + k, v * .4, -.2, .5); }
      else { const old = st.stage === 'old' && two; if (old) b.sing('flute', m, t, held * k * .9, .055, .1); else b.play(S.lead, m + S.oct, t + hum(), v, .08, S.lead === 'box' ? .55 : .45, st.stage === 'end' ? 2600 : 5200); }
      if (S.lead === 'piano' && ph === 0 && !col) b.play('piano', ch[0], t + hum(), v * .4, -.15, .45, 2600); // left hand
      if (st.stage === 'mid' && sec === 1 && held > 1) b.sing('cello', N(ch0[0]), t, held * k, .03, -.3);
    }
    // the accompaniment opens out as a life fills up, and thins again
    if (S.arp && Math.random() < S.d * (ph % 2 ? 1 : .55) * (last ? 1.4 : 1)) { const order = [0, 1, 2, 1, 2, 1, 0, 2], m = ch[order[ph]] + (ph > 3 && !mid ? 12 : 0); b.play(S.arp, m, t + hum(), .062 * quiet, ph % 2 ? .4 : -.4, .45, 4200); }
    if (S.drum && !st.hush && !last) {
      if (S.drum === 2) { if (ph === 0 || ph === 5) b.thump(t, .16); if (ph === 4) b.hiss(t, .12, .035, 1800, 'bandpass'); }
      else if (ph === 0) b.thump(t, .09);
      const hand = { SSF: 'x.oxxo.o', SAS: 'x.ooxo.o', MEA: 'xo.xx.o.', LCN: 'x..x..xo', EAS: 'x.....o.' }[st.reg], hit = hand && (bar % 4 === 3 && ph > 4 ? 'o' : hand[ph]);
      if (hit === 'x') b.thump(t, .1, st.reg === 'SAS' ? 210 : 165, st.reg === 'SAS' ? 120 : 82, .2); if (hit === 'o') b.thump(t, .055, 330, 230, .09);
      if (st.reg === 'SSF' ? [0, 3, 6].includes(ph) : st.reg === 'LCN' ? [0, 3, 4, 6].includes(ph) : ph % 2) b.hiss(t, .05, .014 + (ph === 3 ? .01 : 0), 6500, 'highpass', .3);
    }
    if (st.dark && ph % 4 === 0) b.thump(t, .1, 62, 38, .5);
    // the machines: a soft glassy sparkle that grows with the country's AI level
    if (st.stage !== 'title' && st.stage !== 'end' && st.ai > .25 && ph % 2 === 1 && Math.random() < st.ai * .45) b.play('glock', ch[(ph >> 1) % 3] + 24, t + k / 2, .022 * st.ai, ph > 3 ? .6 : -.6, .8);
    return k;
  }

  /* ---- three little tunes for the children's game ---- */
  const TUNES = [
    { b: .23, lead: 'marimba',
      A: [76, 0, 79, 0, 81, 79, 76, 0, 74, 0, 79, 0, 83, 81, 79, 0, 84, 0, 81, 0, 79, 76, 81, 0, 81, 79, 77, 76, 74, 0, 72, 0],
      B: [77, 0, 81, 84, 0, 81, 77, 0, 79, 0, 83, 86, 0, 83, 79, 0, 76, 0, 79, 83, 0, 79, 76, 0, 81, 0, 79, 76, 74, 76, 72, 0],
      CA: [[36, [60, 64, 67]], [43, [59, 62, 67]], [45, [60, 64, 69]], [41, [60, 65, 69]]], CB: [[41, [60, 65, 69]], [43, [59, 62, 67]], [40, [59, 64, 67]], [45, [60, 64, 69]]] },
    { b: .21, lead: 'glock',
      A: [79, 0, 83, 0, 86, 0, 83, 0, 81, 0, 78, 0, 81, 0, 0, 0, 79, 0, 76, 0, 79, 83, 81, 79, 76, 0, 79, 0, 84, 0, 79, 0],
      B: [84, 0, 83, 81, 79, 0, 76, 0, 83, 0, 81, 79, 74, 0, 0, 0, 81, 0, 83, 81, 79, 0, 76, 0, 78, 0, 81, 0, 86, 0, 0, 0],
      CA: [[43, [59, 62, 67]], [38, [57, 62, 66]], [40, [59, 64, 67]], [36, [60, 64, 67]]], CB: [[36, [60, 64, 67]], [43, [59, 62, 67]], [45, [57, 60, 64]], [38, [57, 62, 66]]] },
    { b: .28, lead: 'kalimba',
      A: [81, 0, 77, 0, 84, 0, 0, 81, 82, 0, 79, 0, 74, 0, 0, 0, 77, 0, 81, 0, 77, 74, 0, 0, 76, 0, 79, 0, 72, 0, 0, 0],
      B: [86, 0, 84, 0, 82, 0, 81, 0, 84, 0, 81, 0, 77, 0, 0, 0, 82, 0, 81, 0, 79, 0, 77, 0, 79, 0, 76, 0, 72, 0, 0, 0],
      CA: [[41, [60, 65, 69]], [46, [58, 62, 65]], [38, [57, 62, 65]], [36, [55, 60, 64]]], CB: [[46, [58, 62, 65]], [41, [57, 60, 65]], [43, [58, 62, 67]], [36, [55, 60, 64]]] },
  ];
  TUNES.push(
    { b: .22, lead: 'uke',
      A: [72, 0, 76, 0, 79, 0, 76, 79, 81, 0, 79, 0, 76, 0, 0, 0, 77, 0, 81, 0, 84, 0, 81, 0, 79, 0, 74, 76, 77, 0, 74, 0],
      B: [84, 0, 84, 83, 81, 0, 79, 0, 81, 0, 81, 79, 76, 0, 0, 0, 77, 0, 77, 76, 74, 0, 81, 0, 79, 77, 76, 74, 72, 0, 0, 0],
      CA: [[36, [60, 64, 67]], [45, [60, 64, 69]], [41, [60, 65, 69]], [43, [59, 62, 67]]], CB: [[45, [60, 64, 69]], [40, [59, 64, 67]], [41, [60, 65, 69]], [43, [59, 62, 67]]] },
    { b: .25, lead: 'box',
      A: [78, 0, 74, 0, 81, 0, 78, 0, 79, 0, 76, 0, 83, 0, 0, 0, 81, 0, 78, 0, 74, 0, 78, 0, 76, 0, 73, 0, 69, 0, 0, 0],
      B: [86, 0, 0, 85, 83, 0, 81, 0, 83, 0, 0, 81, 79, 0, 78, 0, 79, 0, 81, 0, 83, 0, 79, 0, 81, 0, 76, 0, 81, 0, 0, 0],
      CA: [[38, [62, 66, 69]], [40, [59, 64, 67]], [35, [59, 62, 66]], [45, [57, 61, 64]]], CB: [[35, [59, 62, 66]], [43, [59, 62, 67]], [40, [59, 64, 67]], [45, [57, 61, 64]]] });
  TUNES.push(
    { b: .21, lead: 'kalimba',
      A: [79, 0, 74, 79, 83, 0, 79, 0, 76, 0, 79, 0, 83, 0, 0, 0, 84, 0, 83, 81, 79, 0, 76, 0, 81, 0, 78, 0, 74, 0, 0, 0],
      B: [84, 0, 88, 0, 84, 0, 79, 0, 86, 0, 81, 0, 78, 0, 81, 0, 83, 0, 86, 0, 83, 79, 74, 0, 81, 0, 78, 0, 74, 0, 0, 0],
      CA: [[43, [59, 62, 67]], [40, [59, 64, 67]], [36, [60, 64, 67]], [38, [57, 62, 66]]], CB: [[36, [60, 64, 67]], [38, [57, 62, 66]], [43, [59, 62, 67]], [38, [57, 62, 66]]] },
    { b: .24, lead: 'marimba',
      A: [77, 0, 81, 0, 84, 0, 81, 0, 79, 0, 76, 0, 72, 0, 76, 0, 77, 0, 81, 0, 86, 0, 81, 0, 82, 0, 81, 79, 77, 0, 0, 0],
      B: [86, 0, 82, 0, 77, 0, 82, 0, 84, 0, 79, 0, 76, 0, 79, 0, 81, 0, 84, 0, 89, 0, 84, 0, 88, 0, 86, 84, 79, 0, 0, 0],
      CA: [[41, [57, 60, 65]], [36, [55, 60, 64]], [38, [57, 62, 65]], [46, [58, 62, 65]]], CB: [[46, [58, 62, 65]], [36, [55, 60, 64]], [41, [57, 60, 65]], [36, [55, 60, 64]]] });
  const HAND = { SSF: 'x.oxxo.o', SAS: 'x.ooxo.o', MEA: 'xo.xx.o.', LCN: 'x..x..xo', EAS: 'o...o.o.' };
  const GUEST = { EAS: 'harp', ECS: 'box', NAC: 'guitar', LCN: 'guitar', MEA: 'lute', SAS: 'lute', SSF: 'kalimba' };
  // Each tune plays A A B A twice, then hands over to the next one.
  function kids(b, t, step, st = {}) {
    const T = TUNES[Math.floor(step / 256) % TUNES.length], s = step % 128, part = Math.floor(s / 32), second = step % 256 > 127, B2 = part === 2, q = s % 32, bar = q >> 3, ph = q % 8, tt = t + (ph % 2 ? .016 : 0), [root, ch] = (B2 ? T.CB : T.CA)[bar], n = (B2 ? T.B : T.A)[q];
    const guest = second && part < 2 && GUEST[st.reg] !== T.lead ? GUEST[st.reg] : null;
    if (part === 0 && q === 0 && !second && step) [60, 64, 67, 72, 76, 79].forEach((m, i) => b.play('harp', m + ch[0] - 60, t + i * .03, .05, i * .15 - .4, .5));
    if (B2 && ph === 0) b.sing('flute', ch[2] + 12, t, T.b * 6, .02, .4);
    if (part === 3 && second && bar === 3 && ph > 3) { b.thump(t, .1 + ph * .008, 420 - ph * 40, 150, .12); if (ph === 4) b.swell(t, T.b * 4, .025); }
    { const d = HAND[st.reg] && HAND[st.reg][ph]; if (d === 'x') b.thump(tt, .06, 210, 120, .14); if (d === 'o') b.thump(tt, .045, 340, 235, .08); }
    if (n) { b.play(guest || T.lead, n, tt, ph === 0 ? .17 : .135, ph % 2 ? .2 : -.2, .35); if (second && ph % 4 === 0) b.play('glock', n + 12, tt, .035, .35, .6); }
    if (ph === 0) { b.bass(root, t, T.b * 3.4, .17); b.thump(t, .16); b.pad(ch, t, T.b * 8, .009, 900); }
    if (ph === 4) { b.bass(root + 7, t, T.b * 2, .12); b.thump(t, .12); }
    // ukulele: strum down on the beat, up in between
    if (part > 0 || second) { const down = ph === 2 || ph === 6, up = ph === 3 || ph === 7; if (down || up) (up ? [...ch].reverse() : ch).forEach((m, i) => b.play('uke', m, tt + i * .014, down ? .06 : .038, -.35, .25, 4000)); }
    if (ph % 2) b.hiss(tt, .05, ph === 3 || ph === 7 ? .03 : .016, 6800, 'highpass', .3);
    if (B2 && (ph === 2 || ph === 6)) b.hiss(t, .09, .06, 1500, 'bandpass', .1); // hand claps
    return T.b;
  }

  /* ---- sounds of places, journeys and animals; b is a band, dry the bus they should go to ---- */
  // animal voices as short cartoon calls: [wave, [frequencies along the way], seconds, level, lowpass, rattle (Hz)]
  const VOICE = {
    lion: [['sawtooth', [95, 150, 120, 70], .95, 0.2, 1178, 26]], tiger: [['sawtooth', [120, 190, 100], .7, 0.19, 1292, 30]], bear: [['sawtooth', [85, 120, 78], .7, 0.2, 1040, 24]], polar: [['sawtooth', [100, 135, 88], .7, 0.19, 1064, 22]],
    elephant: [['sawtooth', [330, 610, 660, 480], .75, 0.209, 2000, 34]], hippo: [['sawtooth', [90, 70], .3, 0.2, 1008, 20], ['sawtooth', [86, 66], .26, 0.17, 1008, 20], ['sawtooth', [82, 62], .24, 0.14, 1008, 20]],
    monkey: [['triangle', [380, 520], .15, 0.13, 2500, 0], ['triangle', [400, 560], .15, 0.13, 2500, 0], ['triangle', [560, 900, 620], .24, 0.13, 3000, 0]], lemur: [['triangle', [620, 880, 700], .28, 0.128, 3000, 0], ['triangle', [700, 1000, 760], .3, 0.128, 3000, 0]],
    cat: [['sawtooth', [520, 830, 760, 480], .5, 0.14, 1700, 0]], fox: [['triangle', [900, 620], .13, 0.15, 2600, 0], ['triangle', [940, 640], .13, 0.15, 2600, 0]], raccoon: [['triangle', [700, 820, 640], .16, 0.192, 2400, 32], ['triangle', [740, 860, 660], .16, 0.192, 2400, 32]],
    frog: [['sawtooth', [190, 260], .16, 0.21, 1100, 46], ['sawtooth', [200, 290], .2, 0.21, 1200, 46]], owl: [['sine', [400, 380], .22, 0.144, 1500, 0], ['sine', [400, 350], .55, 0.156, 1500, 0]],
    kiwi: [['sine', [1300, 1900], .3, 0.102, 5000, 0], ['sine', [1350, 2000], .3, 0.102, 5000, 0], ['sine', [1400, 2100], .34, 0.102, 5000, 0]], parrot: [['sawtooth', [900, 1300, 820], .18, 0.208, 3000, 60], ['sawtooth', [950, 1400, 860], .24, 0.208, 3000, 60]],
    penguin: [['sawtooth', [300, 380, 320], .22, 0.204, 1500, 40], ['sawtooth', [320, 420, 300], .4, 0.204, 1500, 40]], puffin: [['sawtooth', [170, 230, 160], .6, 0.203, 1200, 18]], flamingo: [['sawtooth', [330, 290], .13, 0.169, 1300, 0], ['sawtooth', [350, 300], .16, 0.169, 1300, 0]],
    dolphin: [['sine', [1800, 3400, 2300], .3, 0.095, 7000, 0], ['sine', [2200, 3800, 2600, 3200], .42, 0.095, 7000, 0]], zebra: [['triangle', [560, 760, 520], .16, 0.144, 2200, 0], ['triangle', [600, 800, 540], .16, 0.144, 2200, 0], ['triangle', [560, 700, 460], .2, 0.136, 2200, 0]],
    camel: [['sawtooth', [150, 210, 140], .8, 0.203, 1190, 14]], llama: [['triangle', [360, 430, 390], .6, 0.17, 1500, 7]], reindeer: [['sawtooth', [160, 130], .35, 0.203, 1190, 24]],
  };
  // the quiet ones get three or four notes of their own instead
  const MOTIF = { panda: ['marimba', [67, 72, 71, 67]], giraffe: ['kalimba', [60, 67, 72, 79]], hedgehog: ['uke', [79, 76, 79, 81]], kangaroo: ['marimba', [60, 72, 64, 76]], turtle: ['harp', [65, 69, 72, 69]], sloth: ['kalimba', [64, 62, 60]] };

  function effects(c, b, dry, wet) {
    const sr = c.sampleRate, nb = c.createBuffer(1, sr * 2, sr), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    const now = () => c.currentTime + .01, on = f => b.via(dry, f);
    const panner = (g, p0, p1, t, d) => { if (!c.createStereoPanner) { g.connect(dry); return; } const p = c.createStereoPanner(); p.pan.setValueAtTime(p0, t); p.pan.linearRampToValueAtTime(p1, t + d); g.connect(p); p.connect(dry); const s = c.createGain(); s.gain.value = .25; p.connect(s); s.connect(wet); };
    // air rushing past: noise through a band that slides from one pitch to another
    const whoosh = (t, d, vol, f0, f1, p0 = 0, p1 = 0) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = nb; s.loop = true; f.type = 'bandpass'; f.Q.value = .9; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + d * .35); g.gain.linearRampToValueAtTime(0, t + d); s.connect(f); f.connect(g); panner(g, p0, p1, t, d); s.start(t, Math.random()); s.stop(t + d + .05); };
    const pop = (t, vol = .16, f = 420) => { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.4, t + .07); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .006); g.gain.exponentialRampToValueAtTime(.0004, t + .13); o.connect(g); g.connect(dry); o.start(t); o.stop(t + .15); };
    const glide = (t, [type, fs, d, vol, cut, rattle], pan = 0) => {
      const o = c.createOscillator(), lp = c.createBiquadFilter(), am = c.createGain(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(fs[0], t); fs.slice(1).forEach((f, i) => o.frequency.linearRampToValueAtTime(f, t + d * (i + 1) / (fs.length - 1)));
      lp.type = 'lowpass'; lp.frequency.value = cut; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.05, d * .25)); g.gain.setValueAtTime(vol, t + d * .6); g.gain.linearRampToValueAtTime(0, t + d);
      if (rattle) { const l = c.createOscillator(), lg = c.createGain(); am.gain.value = .65; l.frequency.value = rattle; lg.gain.value = .35; l.connect(lg); lg.connect(am.gain); l.start(t); l.stop(t + d + .02); }
      o.connect(lp); lp.connect(am); am.connect(g); panner(g, pan, pan, t, d); o.start(t); o.stop(t + d + .03);
    };
    const chirp = (t, vol, pan) => { const f = 2300 + Math.random() * 1900, n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) glide(t + i * .13, ['sine', [f, f * (1.12 + Math.random() * .2), f * .96], .09, vol, 9000, 0], pan); };
    // thunder a long way off: a dull crack, then a roll that wanders
    const thunder = (t, p = 0) => { whoosh(t, .5, .1, 420, 120, p, p); whoosh(t + .12, 2.6, .42, 130, 55, p, -p * .5); on(() => { b.thump(t + .1, .1, 70, 34, 1.1); b.thump(t + .75, .06, 58, 32, .9); }); };
    // ambience: a bed of filtered noise plus chance events, faded in and out by itself
    let bed = null;
    const BED = { birds: [.024, 900], forest: [.024, 700], waves: [.11, 620], city: [.1, 340], rain: [.05, 2600], crowd: [.07, 700], wind: [.12, 520], night: [.03, 600], machine: [.03, 1400], storm: [.07, 1900], snow: [.1, 430], heat: [.03, 900], memory: [.016, 620], lanterns: [.07, 520] };
    const place = (kind, secs = 13) => {
      const t = now(); if (bed && bed.until > t) { if (bed.kind === kind) return; bed.g.gain.cancelScheduledValues(t); bed.g.gain.setTargetAtTime(0, t, .35); bed.s.stop(t + 2); bed.until = 0; } bed = null; if (!BED[kind]) return;
      const [vol, cut] = BED[kind], s = c.createBufferSource(), f = c.createBiquadFilter(), sw = c.createGain(), g = c.createGain(), end = t + secs; s.buffer = nb; s.loop = true; f.type = kind === 'rain' || kind === 'machine' || kind === 'storm' ? 'bandpass' : 'lowpass'; f.frequency.value = cut; f.Q.value = .5;
      if (['waves', 'wind', 'storm', 'snow', 'lanterns'].includes(kind)) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = kind === 'waves' ? .14 : .22; sw.gain.value = .58; lg.gain.value = .42; l.connect(lg); lg.connect(sw.gain); l.start(t); l.stop(end); }
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 1.6); g.gain.setValueAtTime(vol, end - 3); g.gain.linearRampToValueAtTime(0, end); s.connect(f); f.connect(sw); sw.connect(g); panner(g, -.15, .15, t, secs); s.start(t); s.stop(end + .1); bed = { kind, g, s, until: end };
      const every = (gap, fn) => { for (let x = t + .8 + Math.random() * gap; x < end - 1.4; x += gap * (.5 + Math.random())) fn(x, Math.random() * 1.4 - .7); };
      if (kind === 'birds') every(1.9, (x, p) => chirp(x, .028, p)); if (kind === 'forest') { every(1.4, (x, p) => chirp(x, .028, p)); every(4.5, (x, p) => glide(x, ['sine', [900, 1250, 1000], .35, .016, 4000, 0], p)); }
      if (kind === 'waves') every(5, (x, p) => glide(x, ['triangle', [1250, 1500, 1050], .32, .012, 2600, 0], p)); if (kind === 'city') every(4.6, (x, p) => whoosh(x, 1.3, .06, 300, 700, p, -p));
      if (kind === 'rain') every(.24, (x, p) => glide(x, ['sine', [1700 + p * 700, 900], .04, .012, 5000, 0], p)); if (kind === 'crowd') every(.8, (x, p) => glide(x, ['triangle', [230 + p * 90, 280 + p * 90, 210 + p * 90], .3, .026, 900, 0], p));
      if (kind === 'storm') { every(.2, (x, p) => glide(x, ['sine', [1700 + p * 700, 900], .04, .013, 5000, 0], p)); every(6.5, (x, p) => thunder(x, p)); }
      if (kind === 'snow') every(2.3, (x, p) => on(() => b.play('glock', [86, 88, 90, 93, 95][Math.floor(Math.random() * 5)], x, .016, p, .9)));
      if (kind === 'heat') every(2.2, (x, p) => glide(x, ['sine', [4300, 4700, 4400], 1.5, .026, 9000, 46], p));
      if (kind === 'memory') { [78, 76, 74, 69, 71, 73, 76].forEach((m, i) => on(() => b.play('box', m, t + .7 + i * .62 + (i > 3 ? .5 : 0), .05 - i * .003, .5 - i * .15, .95, 3200))); }
      if (kind === 'lanterns') every(1.7, (x, p) => on(() => b.play('harp', [69, 74, 76, 78, 81][Math.floor(Math.random() * 5)], x, .035, p, .8)));
      if (kind === 'night') every(.9, (x, p) => glide(x, ['sine', [4200, 4300], .22, .018, 8000, 28], p)); if (kind === 'machine') every(1.1, (x, p) => glide(x, ['sine', [880 * (1 + (p > 0 ? .5 : 0)), 880], .07, .011, 4000, 0], p));
    };
    // one small sound for each thing a choice can give; the same things sink when they are lost
    const STEP = [0, 2, 4, 7], GIVE = {
      wealth: (t, i, p) => { b.play('glock', 93 + STEP[i], t, .05, p, .35); b.play('glock', 98 + STEP[i], t + .055, .045, p, .35); b.hiss(t, .03, .02, 7000, 'highpass', p); },
      bond: (t, i, p) => { b.play('kalimba', 69 + STEP[i], t, .11, p, .5); b.play('kalimba', 74 + STEP[i], t + .11, .09, p, .5); },
      wis: (t, i, p) => { b.hiss(t, .13, .05, 2300 + i * 300, 'bandpass', p); b.play('box', 81 + STEP[i], t + .07, .05, p, .5); },
      hp: (t, i, p) => { b.play('marimba', 66 + STEP[i], t, .1, p, .4); b.play('marimba', 74 + STEP[i], t + .08, .09, p, .4); },
      joy: (t, i, p) => { b.play('box', 78 + STEP[i], t, .07, p, .5); b.play('uke', 66 + STEP[i], t, .05, p, .3); },
      deed: (t, i, p) => { b.play('harp', 74 + STEP[i], t, .1, p, .6); b.play('glock', 86 + STEP[i], t + .05, .035, p, .8); },
    };
    const run = (ins, ms, gap, vol, wetness = .5, t = now()) => on(() => ms.forEach((m, i) => b.play(ins, m, t + i * gap, vol, (i % 2 ? .3 : -.3), wetness)));
    let turnNo = 0;
    return {
      place, whoosh, pop, thunder(p) { thunder(now(), p); },
      // follows the icons drawn by ART.scene({gain}): the two largest changes, up to four each
      gain(f, delay = 0) { const t = now() + delay; on(() => Object.keys(f || {}).filter(k => GIVE[k] && f[k]).sort((x, y) => Math.abs(f[y]) - Math.abs(f[x])).slice(0, 2).forEach((k, j) => { for (let i = 0; i < Math.min(4, 1 + Math.ceil(Math.abs(f[k]) / 3)); i++) { const x = t + .35 + i * .38 + j * .2, p = j ? .3 : -.3; if (f[k] > 0) GIVE[k](x, i, p); else { b.play('marimba', 59 - i * 2 - j * 3, x, .075, p, .4, 1500); } } })); },
      // moments of a life
      grow() { const t = now(); run('harp', [62, 66, 69, 74, 76, 78, 81], .075, .11, .6, t); on(() => { b.sing('flute', 81, t + .5, 1.1, .04, .1); b.play('piano', 50, t, .13, 0, .5, 2800); }); },
      wish() { const t = now(); on(() => { b.swell(t, .5, .03); [[62, 66, 69], [67, 71, 74], [69, 73, 76, 81]].forEach((ch, i) => ch.forEach((m, j) => b.play('piano', m, t + .45 + i * .24 + j * .012, .1, j * .15 - .2, .5))); [86, 90, 93, 98].forEach((m, i) => b.play('glock', m, t + 1.2 + i * .07, .05, i % 2 ? .4 : -.4, .8)); b.sing('cello', 62, t + .45, 1.6, .05, -.2); }); },
      medal() { const t = now(); on(() => { b.thump(t, .16, 150, 60, .2); [74, 78, 81, 86].forEach((m, i) => { b.play('box', m, t + .05 + i * .1, .1, i * .2 - .3, .5); b.play('harp', m - 12, t + .05 + i * .1, .1, .3 - i * .2, .5); }); b.play('glock', 98, t + .5, .05, 0, .9); }); },
      // the children's game
      clouds() { const t = now(); whoosh(t, .75, .2, 300, 1500, -.7, 0); whoosh(t + .7, .75, .18, 1500, 320, 0, .7); },
      stamp(delay = 0) { const t = now() + delay; on(() => { b.thump(t, .26, 190, 60, .16); b.hiss(t, .05, .12, 900, 'bandpass'); b.play('marimba', 60, t, .1, 0, .3); }); },
      stick() { const t = now(); pop(t, .14, 300); on(() => { b.hiss(t + .05, .09, .1, 3000, 'bandpass'); b.play('marimba', 79, t + .09, .12, 0, .4); b.play('glock', 91, t + .17, .05, .2, .7); }); },
      flip(up = true) { const t = now(); whoosh(t, .13, .14, up ? 700 : 1500, up ? 1900 : 700); on(() => b.play('marimba', up ? 76 : 69, t + .07, .06, 0, .3)); },
      lamp(i = 0) { const t = now(); on(() => { b.hiss(t, .02, .06, 4200); b.play('kalimba', 67 + [0, 2, 4, 7, 9, 12, 14, 16][i % 8], t + .02, .13, (i % 5 - 2) * .2, .5); }); },
      turn(who = 0) { const t = now(); run(who ? 'kalimba' : 'box', who ? [72, 79, 76, 84] : [79, 76, 84, 88], .1, .12, .45, t); on(() => b.thump(t, .1, 170, 80, .12)); },
      // several ways to say well done, so that it does not wear out
      yes() { const t = now(), S = [[72, 76, 79, 84], [79, 76, 79, 84], [72, 79, 84, 88], [76, 79, 81, 84]][turnNo++ % 4]; on(() => S.forEach((m, i) => { b.play('marimba', m, t + i * .085, .16, i * .16 - .24, .4); if (i === 3) { b.play('glock', m + 12, t + i * .085, .06, .2, .7); b.play('uke', m - 12, t + i * .085, .08, -.2, .3); } })); },
      no() { const t = now(); on(() => { b.play('marimba', 67, t, .1, -.1, .4, 2600); b.play('marimba', 64, t + .16, .1, .1, .4, 2200); }); },
      win() { const t = now(); on(() => { [72, 76, 79, 84, 79, 84, 88].forEach((m, i) => { b.play('marimba', m, t + i * .1, .14, i % 2 ? .3 : -.3, .4); if (i > 3) b.play('glock', m + 12, t + i * .1, .045, i % 2 ? -.4 : .4, .7); }); [60, 64, 67, 72].forEach((m, i) => b.play('uke', m, t + .62 + i * .015, .09, -.2, .4)); b.thump(t, .16); b.thump(t + .6, .2); b.swell(t, .55, .025); }); },
      // a globe spinning down: rushing air and a ratchet that slows
      spin(secs) { const t = now(); whoosh(t, secs * .8, .28, 1500, 260, -.6, .6); for (let u = 0; u < .97; u += .022 + u * u * .075) b.via(dry, () => b.hiss(t + u * secs, .035, .16 * (1 - u * .4), 2600 + 900 * (1 - u), 'bandpass', (u * 8 % 2) - 1)); },
      // take-off, a humming engine that crosses from right to left, touch-down
      plane(secs) { const t = now(), d = secs * .92; whoosh(t, d, .16, 380, 1100, .5, -.4); for (const [r, a] of [[1, .08], [1.5, .05], [2.02, .045]]) glide(t, ['sawtooth', [70 * r, 118 * r, 124 * r, 82 * r], d, a, 760, 17], 0); on(() => [67, 72, 76, 79, 84].forEach((m, i) => b.play('harp', m, t + .1 + i * .09, .07, -.3 + i * .15, .5))); },
      land(delay = 0) { const t = now() + delay; pop(t, .17, 380); on(() => { b.thump(t + .09, .16, 170, 70, .16); [79, 84, 88].forEach((m, i) => b.play('glock', m, t + .1 + i * .07, .06, i * .2 - .2, .6)); }); },
      steps(n = 5, gap = .17) { const t = now(); on(() => { for (let i = 0; i < n; i++) { b.thump(t + i * gap, .1, 190, 100, .07); b.hiss(t + i * gap, .05, .06, 1100, 'bandpass', i % 2 ? .15 : -.15); } }); },
      sparkle(delay = 0) { const t = now() + delay; on(() => [84, 88, 91, 96, 100].forEach((m, i) => b.play('glock', m, t + i * .06, .06, i % 2 ? .4 : -.4, .7))); },
      animal(kind, delay = 0) { const t = now() + delay; if (VOICE[kind]) { let x = t; for (const v of VOICE[kind]) { glide(x, v, 0); x += v[2] + .06; } } else if (MOTIF[kind]) { const [ins, ns] = MOTIF[kind], gap = kind === 'sloth' ? .34 : .15; on(() => ns.forEach((m, i) => b.play(ins, m, t + i * gap, .14, 0, .4))); } },
      good() { const t = now(); on(() => { [62, 66, 69, 74, 78, 81].forEach((m, i) => b.play('harp', m, t + i * .055, .17, i * .12 - .3, .5)); b.play('glock', 86, t + .36, .075, .2, .7); b.play('glock', 90, t + .46, .06, -.2, .7); }); },
      bad() { const t = now(); on(() => { b.thump(t, .13, 100, 46, .5); b.sing('cello', 50, t, .9, .09, -.1); b.sing('cello', 51, t + .04, .7, .05, .2); b.play('piano', 38, t, .14, 0, .6, 1400); }); },
      birth() { const t = now(); on(() => { [50, 57, 62, 66, 69, 74, 78, 81, 86, 90].forEach((m, i) => b.play('harp', m, t + i * .06, .1, i * .13 - .6, .6)); [81, 86, 85, 81, 78].forEach((m, i) => b.play('box', m, t + .7 + i * .22, .1, .1, .6)); b.pad([50, 57, 62, 66], t, 1.8, .024, 900); }); whoosh(t, .9, .05, 500, 3200); },
      // the last chord of a life
      farewell() { const t = now(); on(() => { [38, 50, 57, 62, 66, 69, 74].forEach((m, i) => b.play('piano', m, t + i * .11, .13 - i * .008, i * .1 - .3, .7, 3000)); b.sing('cello', 62, t + .5, 2.6, .05, -.2); b.sing('flute', 78, t + 1.2, 2.2, .035, .2); }); },
    };
  }
  return { band, life, kids, effects, LEN };
})();
if (typeof module !== 'undefined') module.exports = MUS;
