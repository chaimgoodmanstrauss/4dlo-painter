// Sound to light: the computer's microphone drives the painted edges, with effects ported from the
// Teensy controller (hdlo_controller/colorfunctions.h and the audio examples), fixed up for the browser:
//   fire      FFTFireColorFunction: heat rises from each edge's start, sparked by sound. The heat lives per edge
//             ORBIT (not per edge), so every image of an edge burns the same and the group's symmetry is kept;
//             each orbit listens to its own slice of the spectrum, and burns in its own colour (black -> the
//             orbit's colour -> white hot), as the controller's HeatColor does with one palette.
//   spectrum  FFTSpectrumColorFunction: low to high frequencies along each edge (the range of pitches in use, spread),
//             only the strongest pitches lit; colours from the whole gradient, no orbits, still rolling.
//   balls     FFTBouncingBallsColorFunction: a ball per sound onset (the controller spawned one every frame,
//             threshold unused), its colour from the loudest band within the orbit's slice; gravity really pulls
//             toward the start (the controller added it the other way), physics in seconds rather than per frame.
//   pulse     was BassPulseFunction; now a deep, drum-like vibrato (user, 2026-12-07/08): the light trembles 9 times a second, its
//             colour set by the pitch (the spectrum's centroid, read along the gradient from the orbit's place in it),
//             its intensity by the volume; each orbit answers its own slice of the pitches in use most (all a little).
// (beat removed, user 2026-12-07.) Different orbits always get different colours (user, 2026-12-07; except spectrum, 2026-12-08): main.js gives
// every painted edge an effect slice of its gradient, one per orbit (fxInfo), and the effects colour from that.
// Levels are auto-gained against a decaying peak (the controller's constants were "not on the same scale"),
// and, as the controller's audio palettes did, the painting returns when it has been quiet for a while.
// Effects show against black, as at first (user, 2026-12-07 evening: "make sound against black as before but fade to
// transparent on silent then bring up color"): while sound is present the unlit parts are black; after QUIET_S of
// quiet the black fades to the blank edges' translucent look (BLACK_FADE), and only then does the painting's colour
// come back (COLOR_FADE).

const NB = 24;                         // log-spaced bands, 50 Hz .. 10 kHz
const QUIET_S = 1.2;                   // AUDIO_TIMEOUT_SECONDS (was 2; shorter, user 2026-12-07)
// Tuning (user, 2026-12-07): spectrum and pulse respond more, fire toned down, every effect more persistent (levels
// rise at once and fall slowly). Dark parts are black while there is sound, then fade to the unpainted look (light
// grey, 35% opaque, like the blank edges), as colour + alpha (see S.blk).
const RELEASE = .7;                    // held levels fall at most this much a second
const GREY = .6, CLEAR_A = .35;        // the blank edges' look: 0xcccccc (linear ~.6) at 35% opacity
const BLACK_FADE = .5, COLOR_FADE = .5; // seconds: black -> translucent, then translucent -> the painting
// pulse (user 2026-12-08: "deeper and a little slower, like a big drum vibrating"): was 14 Hz, depth .55
const VIB_HZ = 9, VIB_DEPTH = .9;      // pulse vibrato: 1/9 s period; how deep the intensity trembles (.9: nearly dark in the troughs)
const ORB_FLOOR = .2;                  // pulse: every orbit answers every pitch this much; its own pitches at full
const SPEC_RELEASE = 3;                // spectrum's own held level falls this much a second (quick: follows pitch changes)
// icons for the effect buttons (kit cgsUI.choices: icons, names in hover tips; user 2026-12-08)
export const EFFECT_ICONS = {
  "fire": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.4-5.4 3.8-8.3.4 1.9 1.4 3 2.6 3.6C12 7 12.6 4.6 14.6 3c.2 3.4 3.9 5.8 3.9 11.6 0 3.8-2.6 6.4-6.5 6.4z\"/><path d=\"M12 21c-1.6 0-2.8-1.1-2.8-2.8 0-1.8 1.6-2.7 2.3-4.4.9 1.2 3.3 2.3 3.3 4.4 0 1.7-1.2 2.8-2.8 2.8z\"/></svg>",
  "spectrum": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 20h18\"/><path d=\"M3 17c2.5 0 2.5-9 5-9s2.5 7 4.5 7 2-11 4.5-11 2.5 13 4 13\"/></svg>",
  "balls": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 21h18\"/><circle cx=\"18\" cy=\"7.5\" r=\"2.8\"/><path d=\"M4 20.5C5 13 7.5 9.5 11 9\" stroke-dasharray=\"1.2 2.6\"/><circle cx=\"12.6\" cy=\"9\" r=\".1\"/></svg>",
  "pulse": "<svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"3.2\"/><path d=\"M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14\"/></svg>"
};
export const EFFECTS = [
  ['fire', 'Fire: sound sparks heat that rises along each edge, each orbit in its own colour'],
  ['spectrum', 'Spectrum: low to high frequencies along each edge'],
  ['balls', 'Balls: each sound bounces a ball down every edge'],
  ['pulse', 'Pulse: a deep drum-like vibrato, 9 times a second; colour by pitch, each orbit strongest on its own pitches'],
];

export function createSound({ toast, onChange }) {
  const S = { on: false, effect: 'fire', sens: .5, mix: 0, blk: 0 };   // mix: sound vs painting; blk: dark = black (1) or translucent (0)
  let ac = null, stream = null, an = null, fbuf = null, edges = null;
  const lev = new Float32Array(NB);   // held level per band: up at once, down by RELEASE a second
  const levS = new Float32Array(NB);  // spectrum's held level: quicker release, so it follows pitch
  const act = new Float32Array(NB);   // recent activity per band (8 s memory): the range of pitches in use
  let rLo = 0, rHi = NB;               // that range, in bands, smoothed: spectrum and pulse spread it across edges / orbits
  const orbW = new Float32Array(128);  // pulse: each orbit's response to the current pitches (ORB_FLOOR..1)
  let heldAll = 0, pitch = .5;         // held loudest band; smoothed pitch (0 = 50 Hz .. 1 = 10 kHz, log)
  const band = new Float32Array(NB), prevBand = new Float32Array(NB), db = new Float32Array(NB);
  const noise = new Float32Array(NB).fill(-80);   // each band's ambient level
  let peakDb = -100, lastLoud = -1e9, now = 0, bass = 0, lastSpawn = -1e9;
  const balls = [];
  const fire = new Map();              // orbit -> Float32Array heat cells
  const NF = 32;
  const GLOW = .5;                     // afterglow: a lit spot fades at most this much a second (user 2026-12-08: sparks more persistent)
  const fireN = new Map();            // orbit -> its level at the last fire step (sparks follow rises)
  let fireAcc = 0, nOrbits = 1;

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) { toast('No microphone access in this browser'); return false; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      toast(e.name === 'NotAllowedError' ? 'Microphone permission denied' : 'No microphone found');
      return false;
    }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state !== 'running') await ac.resume().catch(() => {});
    an = ac.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = .5;
    ac.createMediaStreamSource(stream).connect(an);      // not connected to the speakers: no feedback
    fbuf = new Float32Array(an.frequencyBinCount);
    const hz = ac.sampleRate / an.fftSize;
    edges = [];
    for (let b = 0; b <= NB; b++) edges.push(Math.max(1, Math.round(50 * Math.pow(200, b / NB) / hz)));
    for (let b = 0; b < NB; b++) if (edges[b + 1] <= edges[b]) edges[b + 1] = edges[b] + 1;
    peakDb = -100; noise.fill(-80); S.mix = 0; S.blk = 0; balls.length = 0; fire.clear();
    stream.getAudioTracks()[0]?.addEventListener('ended', () => stop());
    return true;
  }
  function stop() {
    stream?.getTracks().forEach(t => t.stop()); stream = null;
    ac?.close?.().catch(() => {}); ac = null; an = null;
    S.on = false; S.mix = 0; S.blk = 0; band.fill(0); onChange?.();
  }
  async function toggle() {
    if (S.on) { stop(); return; }
    if (await start()) { S.on = true; onChange?.(); }
  }

  // one analysis step per animation frame
  function tick(dt) {
    if (!S.on || !an) return false;
    now += dt;
    an.getFloatFrequencyData(fbuf);
    let top = -200;
    prevBand.set(band);
    for (let b = 0; b < NB; b++) {
      let p = 0; const lo = edges[b], hi = Math.min(fbuf.length, edges[b + 1]);
      for (let i = lo; i < hi; i++) p += Math.pow(10, fbuf[i] / 10);
      db[b] = 10 * Math.log10(p / Math.max(1, hi - lo) + 1e-12);
      if (db[b] > top) top = db[b];
    }
    peakDb = Math.max(top, peakDb - 4 * dt);                       // auto gain: the peak sinks 4 dB a second
    // noise gate: a band must beat both a fixed threshold (set by sensitivity) and its own ambient level by 12 dB
    const gate = -48 - 24 * S.sens;
    let mx = 0;
    for (let b = 0; b < NB; b++) {
      if (db[b] > -110) noise[b] = db[b] < noise[b] ? noise[b] + (db[b] - noise[b]) * Math.min(1, dt * 4) : Math.min(db[b], noise[b] + .2 * dt);   // ambient rises slowly (was 1.5 dB/s: steady music got gated out in ~10 s)
      const bottom = Math.max(gate, noise[b] + 12, peakDb - 30);
      const v = Math.max(0, Math.min(1, (db[b] - bottom) / Math.max(18, peakDb - bottom)));
      band[b] = v * v; if (band[b] > mx) mx = band[b];
      lev[b] = Math.max(v, lev[b] - RELEASE * dt);
      levS[b] = Math.max(v, levS[b] - SPEC_RELEASE * dt);
      act[b] = Math.max(v, act[b] - dt / 8);
    }
    // the range of pitches in use (a voice uses ~65 Hz-1 kHz, the lower half of the bands): at least 6 bands wide
    let aLo = 0, aHi = NB; while (aLo < NB - 1 && act[aLo] < .2) aLo++; while (aHi > aLo + 1 && act[aHi - 1] < .2) aHi--;
    if (aHi - aLo < 6) { const c = (aLo + aHi) / 2; aLo = Math.max(0, Math.min(NB - 6, c - 3)); aHi = aLo + 6; }
    rLo += (aLo - rLo) * Math.min(1, dt / .5); rHi += (aHi - rHi) * Math.min(1, dt / .5);
    // pulse: orbit o of n listens most to its own slice of that range
    let lmax = .05; for (let b = 0; b < NB; b++) lmax = Math.max(lmax, lev[b]);
    for (let o = 0; o < Math.min(nOrbits, orbW.length); o++) {
      const a = rLo + (rHi - rLo) * o / nOrbits, z = rLo + (rHi - rLo) * (o + 1) / nOrbits;
      let m = 0; for (let b = Math.floor(a); b < Math.max(Math.floor(a) + 1, Math.ceil(z)); b++) m = Math.max(m, lev[Math.min(NB - 1, b)]);
      orbW[o] = ORB_FLOOR + (1 - ORB_FLOOR) * Math.min(1, m / lmax);
    }
    let bs = 0; for (let b = 0; b < 5; b++) bs += band[b]; bass = bs / 5;
    let ha = 0, cw = 0, cs = 0; for (let b = 0; b < NB; b++) { ha = Math.max(ha, lev[b]); cw += band[b]; cs += band[b] * b; }
    heldAll = ha;
    if (cw > .02) pitch += (cs / cw / (NB - 1) - pitch) * Math.min(1, dt / .08);   // pitch: the spectrum's centroid, smoothed
    if (mx > .3) lastLoud = now;
    // sound: the effect comes up at once, against black. Quiet: the black fades to translucent, then the colour returns.
    if (now - lastLoud < QUIET_S) {
      S.mix += (1 - S.mix) * Math.min(1, dt / .15); S.blk += (1 - S.blk) * Math.min(1, dt / .15);
    } else if (S.blk > .01) S.blk = Math.max(0, S.blk - dt / BLACK_FADE);
    else { S.blk = 0; S.mix = Math.max(0, S.mix - dt / COLOR_FADE); }
    // balls: one per onset, coloured by the loudest band
    let lb = 0; for (let b = 1; b < NB; b++) if (band[b] > band[lb]) lb = b;
    if (band[lb] > .25 && band[lb] - prevBand[lb] > .08 && now - lastSpawn > .06 && balls.length < 60) {
      lastSpawn = now; balls.push({ x: 1, v: -(.6 + 1.6 * band[lb]), hue: Math.max(0, Math.min(1, (lb - rLo) / Math.max(1, rHi - rLo - 1))), life: 0 });   // colour: place in the pitches in use (2026-12-08)
    }
    for (let i = balls.length - 1; i >= 0; i--) {
      const B = balls[i]; B.life += dt; B.v -= 2.5 * dt; B.x += B.v * dt;
      if (B.x <= 0) { B.x = -B.x; B.v = -B.v * .7; if (B.v < .15) balls.splice(i, 1); continue; }
      if (B.x > 1) { B.x = 2 - B.x; B.v = -Math.abs(B.v); }
      if (B.life > 9) balls.splice(i, 1);
    }
    // fire runs at a fixed 60 steps a second, as the controller's frame loop
    fireAcc = Math.min(fireAcc + dt, .1);
    while (fireAcc >= 1 / 60) { fireAcc -= 1 / 60; fire.forEach(stepFire); }
    return true;
  }
  // Fire2012, one heat strip per orbit: cool, drift up the edge, spark near the start from the orbit's own bands
  function stepFire(h, o) {
    // cooling near Fire2012 strength (~.018 a step; was ~.0056, which let cells 0-1 saturate and flood the edge; any lower
    // and a steady tone floods again, so persistence comes from the afterglow below instead)
    for (let i = 0; i < NF; i++) h[i] = Math.max(0, h[i] - Math.random() * .035);
    for (let k = NF - 1; k >= 2; k--) h[k] = (h[k - 1] + 2 * h[k - 2]) / 3;                          // heat drifts up
    // orbit o of n listens to its own slice of the pitches in use (rLo..rHi; was all 24 bands, so with a voice the
    // orbits given the upper bands rarely lit; 2026-12-08), slices of at least one band
    const no = Math.max(1, nOrbits), oo = o % no, a = rLo + (rHi - rLo) * oo / no;
    const lo = Math.max(0, Math.min(NB - 1, Math.floor(a))), hi = Math.min(NB, Math.max(lo + 1, Math.ceil(rLo + (rHi - rLo) * (oo + 1) / no)));
    let n = 0; for (let b = lo; b < hi; b++) n = Math.max(n, band[b]);
    n = Math.max(n, .6 * bass);                                                                      // the bass feeds every fire
    // sparks follow the rise in level (an onset flares, a steady drone settles to embers), not the auto-gained level
    const rise = Math.max(0, n - (fireN.get(o) ?? 0)); fireN.set(o, n);
    const amt = Math.min(1, 1.6 * rise + .12 * n * n);
    if (amt > .03 && Math.random() < .3 + .7 * Math.min(1, 3 * amt)) { const k = Math.floor(Math.random() * 4); h[k] = Math.min(1, h[k] + amt); }
    // (no damping of cell 2 as the controller does: with sparks only in cells 0-3 it chokes the flames; tried, 2026-12-08)
    // afterglow: what is shown (the second half of the array) holds each spot's heat and fades it slowly
    for (let i = 0; i < NF; i++) h[NF + i] = Math.max(h[i], h[NF + i] - GLOW / 60);
  }

  const tmp = [0, 0, 0], oc = [0, 0, 0];
  const lutAt = (F, x) => {                     // the orbit's slice of its gradient at x in [0,1]
    const lut = F.lut, u = F.s + F.c * Math.max(0, Math.min(1, x));
    return lut[Math.max(0, Math.min(lut.length - 1, Math.round(u * (lut.length - 1))))];
  };
  const rolling = (F, t, phase) => { let x = t - phase; x -= Math.floor(x); return lutAt(F, x); };
  // the orbit's colour for fire: the middle of its slice, brought up to full brightness
  function orbitColor(F, out) {
    const c = lutAt(F, .5), m = Math.max(c[0], c[1], c[2]);
    if (m < .02) { out[0] = 1; out[1] = .25; out[2] = .05; return out; }
    out[0] = c[0] / m; out[1] = c[1] / m; out[2] = c[2] / m; return out;
  }
  // colour of edge e at position t along it (from its start), where the painting shows `base`; F = {o, lut, s, c}.
  // Writes out[0..2] colour and out[3] alpha (1 = solid).
  function color(e, t, base, F, phase, out) {
    if (S.mix < .002 || !F) return base;
    const fx = tmp;
    let L = 1;                                   // how lit: 0 = the blank look, 1 = the colour fx at full
    switch (S.effect) {
      case 'fire': {
        let h = fire.get(F.o); if (!h) { h = new Float32Array(2 * NF); fire.set(F.o, h); }
        const x = t * (NF - 1), i = Math.min(NF - 2, Math.floor(x)), v = h[NF + i] + (h[NF + i + 1] - h[NF + i]) * (x - i);   // the afterglow
        orbitColor(F, oc);
        L = Math.min(1, v / .6);
        const w = v > .6 ? Math.min(1, (v - .6) / .4) * .45 : 0;     // white hot, toned down (was up to .85)
        fx[0] = oc[0] + (1 - oc[0]) * w; fx[1] = oc[1] + (1 - oc[1]) * w; fx[2] = oc[2] + (1 - oc[2]) * w;
        break;
      }
      case 'spectrum': {
        // (user 2026-12-08) dramatic in pitch: the range of pitches in use is spread along the edge, and only the
        // strongest pitches light (level against the loudest, to the 2.5th power); no orbits: every painted edge alike,
        // coloured from its whole gradient, still rolling
        const x = rLo + t * Math.max(1, rHi - rLo - 1), i = Math.max(0, Math.min(NB - 2, Math.floor(x)));
        const v = levS[i] + (levS[i + 1] - levS[i]) * Math.min(1, x - i);
        let sm = .05; for (let b = 0; b < NB; b++) sm = Math.max(sm, levS[b]);
        L = Math.min(1, 1.3 * Math.pow(v / sm, 2.5)) * Math.min(1, 2 * sm);
        let u = t - phase; u -= Math.floor(u);
        const lut = F.lut, c = lut[Math.min(lut.length - 1, Math.round(u * (lut.length - 1)))];
        fx[0] = c[0]; fx[1] = c[1]; fx[2] = c[2]; break;
      }
      case 'balls': {
        let r = 0, g = 0, b = 0;
        for (const B of balls) {
          const d = Math.abs(B.x - t); if (d >= .08) continue;
          const w = (1 - d / .08) ** 2, c = lutAt(F, B.hue);
          r += c[0] * w; g += c[1] * w; b += c[2] * w; L += w;
        }
        L -= 1; const k = L > 0 ? 1 / L : 0; L = Math.min(1, L);
        fx[0] = r * k; fx[1] = g * k; fx[2] = b * k; break;
      }
      case 'pulse': {
        // a vibrato (user, 2026-12-07): colour by pitch, read along the whole gradient from the orbit's own place in
        // it (so orbits still differ), with a slight colour wobble; intensity by volume, trembling 14 times a second.
        const vib = Math.sin(2 * Math.PI * VIB_HZ * now);
        let u = F.s + pitch + .03 * vib; u -= Math.floor(u);
        const lut = F.lut, c = lut[Math.min(lut.length - 1, Math.round(u * (lut.length - 1)))];
        const mx = Math.max(c[0], c[1], c[2], 1e-3), mn = Math.min(c[0], c[1], c[2]);
        for (let j = 0; j < 3; j++) fx[j] = Math.max(0, (c[j] - .7 * mn) / (mx - .7 * mn + 1e-3));   // vibrant: full brightness and saturation
        L = Math.min(1, 1.6 * heldAll) * orbW[F.o % orbW.length] * (1 - VIB_DEPTH * (.5 + .5 * vib));   // each orbit strongest on its own pitches
        break;
      }
    }
    // dark parts: black while sound is present (blk = 1), fading to the blank edges' translucent grey on silence;
    // lit parts keep the painting's opacity there (base[3], from the gradient stops' opacity)
    const dk = GREY * (1 - S.blk), da = CLEAR_A + (1 - CLEAR_A) * S.blk, ba = base[3] ?? 1;
    const a = da + (ba - da) * L;
    for (let j = 0; j < 3; j++) fx[j] = dk + (fx[j] - dk) * L;
    const m = S.mix;
    out[0] = base[0] + (fx[0] - base[0]) * m; out[1] = base[1] + (fx[1] - base[1]) * m; out[2] = base[2] + (fx[2] - base[2]) * m;
    out[3] = ba + (a - ba) * m;
    return out;
  }

  return {
    S, toggle, stop, tick, color, level: () => band,
    get active() { return S.on; },
    setOrbits(n) { if (n !== nOrbits) { nOrbits = n; fire.clear(); fireN.clear(); } },
    setEffect(name) { if (!EFFECTS.some(x => x[0] === name)) name = 'fire'; S.effect = name; balls.length = 0; fire.clear(); fireN.clear(); },
  };
}
