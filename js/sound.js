// Sound to light: the computer's microphone drives the painted edges, with effects ported from the
// Teensy controller (hdlo_controller/colorfunctions.h and the audio examples), fixed up for the browser:
//   fire      FFTFireColorFunction: heat rises from each edge's start, sparked by sound. The heat lives per edge
//             ORBIT (not per edge), so every image of an edge burns the same and the group's symmetry is kept;
//             each orbit listens to its own slice of the spectrum, and burns in its own colour (black -> the
//             orbit's colour -> white hot), as the controller's HeatColor does with one palette.
//   spectrum  FFTSpectrumColorFunction: low to high frequencies along each edge, brightness = level, colours
//             from the orbit's own slice of its gradient, still rolling (the controller's "motion").
//   balls     FFTBouncingBallsColorFunction: a ball per sound onset (the controller spawned one every frame,
//             threshold unused), its colour from the loudest band within the orbit's slice; gravity really pulls
//             toward the start (the controller added it the other way), physics in seconds rather than per frame.
//   pulse     BassPulseFunction: the painting breathes with the bass, a white flash on bass peaks.
// (beat removed, user 2026-12-07.) Different orbits always get different colours (user, 2026-12-07): main.js gives
// every painted edge an effect slice of its gradient, one per orbit (fxInfo), and the effects colour from that.
// Levels are auto-gained against a decaying peak (the controller's constants were "not on the same scale"),
// and, as the controller's audio palettes did, the painting returns when it has been quiet for 2 seconds.

const NB = 24;                         // log-spaced bands, 50 Hz .. 10 kHz
const QUIET_S = 2;                     // AUDIO_TIMEOUT_SECONDS
export const EFFECTS = [
  ['fire', 'Fire: sound sparks heat that rises along each edge, each orbit in its own colour'],
  ['spectrum', 'Spectrum: low to high frequencies along each edge'],
  ['balls', 'Balls: each sound bounces a ball down every edge'],
  ['pulse', 'Pulse: the painting breathes with the bass'],
];

export function createSound({ toast, onChange }) {
  const S = { on: false, effect: 'fire', sens: .5, mix: 0 };
  let ac = null, stream = null, an = null, fbuf = null, edges = null;
  const band = new Float32Array(NB), prevBand = new Float32Array(NB), db = new Float32Array(NB);
  const noise = new Float32Array(NB).fill(-80);   // each band's ambient level
  let peakDb = -100, lastLoud = -1e9, now = 0, bass = 0, bassPeak = 0, bassPeakT = 0, lastSpawn = -1e9;
  const balls = [];
  const fire = new Map();              // orbit -> Float32Array heat cells
  const NF = 32;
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
    peakDb = -100; noise.fill(-80); S.mix = 0; balls.length = 0; fire.clear();
    stream.getAudioTracks()[0]?.addEventListener('ended', () => stop());
    return true;
  }
  function stop() {
    stream?.getTracks().forEach(t => t.stop()); stream = null;
    ac?.close?.().catch(() => {}); ac = null; an = null;
    S.on = false; S.mix = 0; band.fill(0); onChange?.();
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
      if (db[b] > -110) noise[b] = db[b] < noise[b] ? noise[b] + (db[b] - noise[b]) * Math.min(1, dt * 4) : Math.min(db[b], noise[b] + 1.5 * dt);
      const bottom = Math.max(gate, noise[b] + 12, peakDb - 30);
      const v = Math.max(0, Math.min(1, (db[b] - bottom) / Math.max(18, peakDb - bottom)));
      band[b] = v * v; if (band[b] > mx) mx = band[b];
    }
    let bs = 0; for (let b = 0; b < 5; b++) bs += band[b]; bass = bs / 5;
    if (mx > .3) lastLoud = now;
    const target = now - lastLoud < QUIET_S ? 1 : 0;
    S.mix += (target - S.mix) * Math.min(1, dt / (target ? .15 : 1));

    // pulse: bass peak with hold and decay
    if (bass > bassPeak) { bassPeak = bass; bassPeakT = now; }
    else if (now - bassPeakT > .2) bassPeak *= Math.exp(-dt * 6);
    // balls: one per onset, coloured by the loudest band
    let lb = 0; for (let b = 1; b < NB; b++) if (band[b] > band[lb]) lb = b;
    if (band[lb] > .25 && band[lb] - prevBand[lb] > .08 && now - lastSpawn > .06 && balls.length < 60) {
      lastSpawn = now; balls.push({ x: 1, v: -(.6 + 1.6 * band[lb]), hue: lb / (NB - 1), life: 0 });
    }
    for (let i = balls.length - 1; i >= 0; i--) {
      const B = balls[i]; B.life += dt; B.v -= 2.5 * dt; B.x += B.v * dt;
      if (B.x <= 0) { B.x = -B.x; B.v = -B.v * .7; if (B.v < .15) balls.splice(i, 1); continue; }
      if (B.x > 1) { B.x = 2 - B.x; B.v = -Math.abs(B.v); }
      if (B.life > 6) balls.splice(i, 1);
    }
    // fire runs at a fixed 60 steps a second, as the controller's frame loop
    fireAcc = Math.min(fireAcc + dt, .1);
    while (fireAcc >= 1 / 60) { fireAcc -= 1 / 60; fire.forEach(stepFire); }
    return true;
  }
  // Fire2012, one heat strip per orbit: cool, drift up the edge, spark near the start from the orbit's own bands
  function stepFire(h, o) {
    for (let i = 0; i < NF; i++) h[i] = Math.max(0, h[i] - Math.random() * (.012 + .5 / NF));          // cooling
    for (let k = NF - 1; k >= 2; k--) h[k] = (h[k - 1] + 2 * h[k - 2]) / 3;                          // heat drifts up
    const span = NB / Math.max(1, nOrbits), lo = Math.floor((o % NB) * Math.min(1, span)) % NB;
    const hi = Math.min(NB, Math.max(lo + 1, Math.floor(lo + span)));
    let n = 0; for (let b = lo; b < hi; b++) n = Math.max(n, band[b]);
    n = Math.max(n, .6 * bass);                                                                      // the bass feeds every fire
    if (n > .04 && Math.random() < .35 + .65 * n) { const k = Math.floor(Math.random() * 4); h[k] = Math.min(1, h[k] + .35 + .9 * n); }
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
  // colour of edge e at position t along it (from its start), where the painting shows `base`; F = {o, lut, s, c}
  function color(e, t, base, F, phase, out) {
    if (S.mix < .002 || !F) return base;
    const fx = tmp;
    switch (S.effect) {
      case 'fire': {
        let h = fire.get(F.o); if (!h) { h = new Float32Array(NF); fire.set(F.o, h); }
        const x = t * (NF - 1), i = Math.min(NF - 2, Math.floor(x)), v = h[i] + (h[i + 1] - h[i]) * (x - i);
        orbitColor(F, oc);
        if (v < .55) { const k = Math.pow(v / .55, 1.6); fx[0] = oc[0] * k; fx[1] = oc[1] * k; fx[2] = oc[2] * k; }
        else { const w = Math.min(1, (v - .55) / .45) * .85; fx[0] = oc[0] + (1 - oc[0]) * w; fx[1] = oc[1] + (1 - oc[1]) * w; fx[2] = oc[2] + (1 - oc[2]) * w; }
        break;
      }
      case 'spectrum': {
        const x = t * (NB - 1), i = Math.min(NB - 2, Math.floor(x)), v = band[i] + (band[i + 1] - band[i]) * (x - i);
        const c = rolling(F, t, phase);
        fx[0] = c[0] * v; fx[1] = c[1] * v; fx[2] = c[2] * v; break;
      }
      case 'balls': {
        fx[0] = fx[1] = fx[2] = 0;
        for (const B of balls) {
          const d = Math.abs(B.x - t); if (d >= .06) continue;
          const w = (1 - d / .06) ** 2, c = lutAt(F, B.hue);
          fx[0] += c[0] * w; fx[1] += c[1] * w; fx[2] += c[2] * w;
        }
        fx[0] = Math.min(1, fx[0]); fx[1] = Math.min(1, fx[1]); fx[2] = Math.min(1, fx[2]); break;
      }
      case 'pulse': {
        const c = rolling(F, t, phase);
        const k = .06 + Math.min(1, bass * 1.3), w = bass > .3 && bass >= bassPeak * .9 ? bass * .45 : 0;
        for (let j = 0; j < 3; j++) fx[j] = Math.min(1, c[j] * k + w); break;
      }
    }
    const m = S.mix;
    out[0] = base[0] + (fx[0] - base[0]) * m; out[1] = base[1] + (fx[1] - base[1]) * m; out[2] = base[2] + (fx[2] - base[2]) * m;
    return out;
  }

  return {
    S, toggle, stop, tick, color, level: () => band,
    get active() { return S.on; },
    setOrbits(n) { if (n !== nOrbits) { nOrbits = n; fire.clear(); } },
    setEffect(name) { if (!EFFECTS.some(x => x[0] === name)) name = 'fire'; S.effect = name; balls.length = 0; fire.clear(); },
  };
}
