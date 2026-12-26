// 効果音はすべて WebAudio で合成する（音声ファイルなし）。
// 街の音は bed にまとめてあり、hush() で街だけを消せる。足音と心音は消えない。
export function createAudio() {
  let ctx = null, master, bed, city, drone, ring, noiseBuf, muted = false;
  let hushUntil = 0, beatT = 0, chirpT = 2, chirpN = 0, clock = 0;

  function start() {
    if (ctx) { ctx.resume?.(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; return; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ctx.destination);
    bed = ctx.createGain(); bed.gain.value = 1; bed.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = (freq, q, type, vol) => {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(bed); src.start();
      return g;
    };
    loop(140, 0.5, 'lowpass', 0.17);            // 夜の底鳴り
    city = loop(700, 0.4, 'bandpass', 0);       // 人通りのざわめき
    drone = ctx.createGain(); drone.gain.value = 0; drone.connect(master);
    for (const f of [55, 58.2, 82.6]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(drone); o.start(); }
    // 街の音が消えたあとに残る、かすかな耳鳴り
    ring = ctx.createGain(); ring.gain.value = 0; ring.connect(master);
    const ro = ctx.createOscillator(); ro.type = 'sine'; ro.frequency.value = 6100; ro.connect(ring); ro.start();
  }
  // 一時停止と、画面を離れた時
  function pause(on) { if (ctx) (on ? ctx.suspend?.() : ctx.resume?.()); }
  function burst(freq, dur, vol, pan = 0, type = 'bandpass', dest = master) {
    if (!ctx) return;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 1.2;
    const g = ctx.createGain(), t = ctx.currentTime;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    src.connect(f); f.connect(g); out.connect(dest);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  function tone(f0, f1, dur, vol, dest = master, type = 'sine', delay = 0) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  return {
    start, pause,
    // far(0..1): 遠いほどこもった音になる
    step(vol, pan, hard, far = 0) {
      burst((hard ? 950 : 520) * (1 - far * 0.55), 0.09, vol, pan);
      burst(160, 0.07, vol * 0.8, pan, 'lowpass');
    },
    // 声。near(0..1) が上がるほど大きく、こもりが取れ、最後は息づかいまで混じる
    blip(low, pan = 0, near = 0.5, pitch = 1) {
      if (!ctx) return;
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420 + near * near * 3200;
      let out = f;
      if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; f.connect(p); out = p; }
      out.connect(master); setTimeout(() => out.disconnect(), 400);
      tone(((low ? 105 : 150) + Math.random() * 22) * pitch, 90 * pitch, 0.05, 0.018 + near * near * 0.075, f, 'triangle');
      if (near > 0.72) burst(2300, 0.06, (near - 0.72) * 0.09, pan);
    },
    // 玄関の音
    thump: (far = 0) => { burst(170, 0.22, 0.5 * (1 - far), 0, 'lowpass'); burst(900, 0.05, 0.14 * (1 - far)); },
    click: () => { burst(3200, 0.025, 0.3); burst(1500, 0.05, 0.16); },
    keys: () => { for (let i = 0; i < 5; i++) tone(3300 + Math.random() * 1500, 2900, 0.05, 0.02, master, 'triangle', i * 0.07 + Math.random() * 0.03); },
    // 低い音が、ふくらんで消える
    swell: () => { for (const f of [49, 51.5, 73, 98.6]) { if (!ctx) return; const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + 5.5); o.connect(g); g.connect(master); o.start(t); o.stop(t + 5.6); } },
    tick: () => burst(2400, 0.03, 0.05),
    // 街の音だけを sec 秒消す。相手が黙った瞬間に使う。
    hush(sec) {
      if (!ctx) return;
      const t = ctx.currentTime;
      hushUntil = Math.max(hushUntil, clock + sec);
      bed.gain.cancelScheduledValues(t); bed.gain.setTargetAtTime(0.02, t, 0.07);
      ring.gain.cancelScheduledValues(t); ring.gain.setTargetAtTime(0.006, t, 0.3);
    },
    // 毎フレーム呼ぶ。near(0..1) は相手の近さ。
    frame(dt, { crowd, attitude, near, zone }) {
      clock += dt;
      if (!ctx) return;
      const t = ctx.currentTime;
      if (hushUntil && clock >= hushUntil) {
        hushUntil = 0;
        bed.gain.setTargetAtTime(1, t, 1.4); ring.gain.setTargetAtTime(0, t, 0.8);
      }
      city.gain.setTargetAtTime(0.02 + crowd * 0.16, t, 1.2);
      drone.gain.setTargetAtTime(Math.max(0, attitude - 35) / 65 * 0.1, t, 0.8);
      // 心音
      if (near > 0.05) {
        beatT -= dt;
        if (beatT <= 0) {
          beatT = 1.05 - near * 0.5;
          tone(62, 38, 0.16, 0.5 * near); tone(56, 36, 0.14, 0.36 * near, master, 'sine', 0.17);
        }
      }
      // 大通りの歩行者信号
      if (zone === 0) {
        chirpT -= dt;
        if (chirpT <= 0) {
          const two = chirpN++ % 2;
          chirpT = two ? 1.5 : 0.9;
          tone(2900, 2150, 0.09, 0.013, bed);
          if (two) tone(2900, 2150, 0.09, 0.013, bed, 'sine', 0.16);
        }
      }
    },
    toggle() { muted = !muted; if (ctx) master.gain.value = muted ? 0 : 0.9; return muted; },
  };
}
