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
    return { play, sing, pad, bass, hiss, thump };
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
    const S = STAGE[st.stage] || STAGE.title; let q = step % LEN, sec = 0; while (q >= FORM[sec][1].length * 8) { q -= FORM[sec][1].length * 8; sec++; }
    const [mel, chords] = FORM[sec], bar = Math.floor(q / 8), ph = q % 8, k = S.b, N = st.dark ? minor : m => m, [root, ch0] = chords[bar], ch = ch0.map(N), cyc = Math.floor(step / LEN), quiet = st.hush ? .55 : 1;
    const hum = () => (Math.random() - .5) * .018, mid = sec === 2, last = sec === 4;
    if (ph === 0) {
      b.pad([N(root) + 12, ...ch], t, k * 8, last ? .02 : .026, st.dark ? 480 : S.drum ? 820 : 640);
      b.bass(N(root), t, k * 7, .13);
      if (S.drum === 2 && !st.hush) b.bass(N(root) + 12, t + k * 5, k * 2, .06);
    }
    let note = mel ? mel[q] : 0;
    if (note) {
      let held = 1; while (q + held < mel.length && !mel[q + held] && held < 8) held++;
      const m = N(note), v = (ph === 0 ? .2 : ph === 4 ? .17 : .145) * (st.stage === 'title' || st.stage === 'end' ? .85 : 1), col = mid && st.stage !== 'title' && st.stage !== 'end' ? COLOUR[st.reg] : null;
      if (col === 'flute' || (S.flute && mid && !col)) { b.sing('flute', m, t, held * k * .95, .062, .15); b.play('harp', m - 12, t + .01, v * .35, -.2, .5); }
      else if (col === 'cello' || (S.cello && mid && !col)) { b.sing('cello', m - 12, t, held * k * .95, .07, -.15); b.play('piano', m, t + hum(), v * .35, .15, .5, 3000); }
      else if (col) { if (col === 'lute' && ph === 0) b.play('lute', N(note) + (st.dark ? 1 : 2), t - .07 > 0 ? t - .07 : t, v * .35, .1, .4); b.play(col, m, t + hum(), v * 1.15, .12, .5); if (held > 2) b.play(col, m - 12, t + k, v * .4, -.2, .5); }
      else { const old = st.stage === 'old' && cyc % 2; if (old) b.sing('flute', m, t, held * k * .9, .055, .1); else b.play(S.lead, m + S.oct, t + hum(), v, .08, S.lead === 'box' ? .55 : .45, st.stage === 'end' ? 2600 : 5200); }
      if (S.lead === 'piano' && ph === 0 && !col) b.play('piano', ch[0], t + hum(), v * .4, -.15, .45, 2600); // left hand
      if (st.stage === 'mid' && sec === 1 && held > 1) b.sing('cello', N(ch0[0]), t, held * k, .03, -.3);
    }
    // the accompaniment opens out as a life fills up, and thins again
    if (S.arp && Math.random() < S.d * (ph % 2 ? 1 : .55) * (last ? 1.4 : 1)) { const order = [0, 1, 2, 1, 2, 1, 0, 2], m = ch[order[ph]] + (ph > 3 && !mid ? 12 : 0); b.play(S.arp, m, t + hum(), .062 * quiet, ph % 2 ? .4 : -.4, .45, 4200); }
    if (S.drum && !st.hush && !last) {
      if (S.drum === 2) { if (ph === 0 || ph === 5) b.thump(t, .16); if (ph === 4) b.hiss(t, .12, .035, 1800, 'bandpass'); }
      else if (ph === 0) b.thump(t, .09);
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
  // Each tune plays A A B A twice, then hands over to the next one.
  function kids(b, t, step) {
    const T = TUNES[Math.floor(step / 256) % TUNES.length], s = step % 128, part = Math.floor(s / 32), second = step % 256 > 127, B2 = part === 2, q = s % 32, bar = q >> 3, ph = q % 8, tt = t + (ph % 2 ? .016 : 0), [root, ch] = (B2 ? T.CB : T.CA)[bar], n = (B2 ? T.B : T.A)[q];
    if (n) { b.play(T.lead, n, tt, ph === 0 ? .17 : .135, ph % 2 ? .2 : -.2, .35); if (second && ph % 4 === 0) b.play('glock', n + 12, tt, .035, .35, .6); }
    if (ph === 0) { b.bass(root, t, T.b * 3.4, .17); b.thump(t, .16); b.pad(ch, t, T.b * 8, .009, 900); }
    if (ph === 4) { b.bass(root + 7, t, T.b * 2, .12); b.thump(t, .12); }
    // ukulele: strum down on the beat, up in between
    if (part > 0 || second) { const down = ph === 2 || ph === 6, up = ph === 3 || ph === 7; if (down || up) (up ? [...ch].reverse() : ch).forEach((m, i) => b.play('uke', m, tt + i * .014, down ? .06 : .038, -.35, .25, 4000)); }
    if (ph % 2) b.hiss(tt, .05, ph === 3 || ph === 7 ? .03 : .016, 6800, 'highpass', .3);
    if (B2 && (ph === 2 || ph === 6)) b.hiss(t, .09, .06, 1500, 'bandpass', .1); // hand claps
    return T.b;
  }
  return { band, life, kids, LEN };
})();
if (typeof module !== 'undefined') module.exports = MUS;
