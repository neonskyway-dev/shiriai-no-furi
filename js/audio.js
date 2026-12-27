// 足音・ドア・錠・街は録音（sound/、CC0）。台詞は音声合成で作った声（sound/v_*.mp3）。声が読めない時の話し声・心音・低い唸り・残響は WebAudio で合成する。
// 街の音は bed にまとめてあり、hush() で街だけを消せる。足音と心音は消えない。
import { VOICES } from './voices.js';
const FILES = ['step1', 'step2', 'step3', 'step4', 'step5', 'step6', 'shut', 'open', 'lock', 'unlock', 'keys', 'on', 'off', 'road'];
// 残響の深さ。大通り / 小道 / 商店街 / 自宅の角 / コンビニの通り
const WET = [0.06, 0.42, 0.14, 0.3, 0.12];

export function createAudio() {
  let ctx = null, master, bed, city, road, drone, ring, buzz, wet, noiseBuf, muted = false;
  let hushUntil = 0, beatT = 0, chirpT = 2, chirpN = 0, clock = 0, tickT = 0, foot = 0, vowel = 0, speaking = null, silent = false;
  const raw = {}, buf = {};
  const load = (n) => { raw[n] = fetch(`sound/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null); if (ctx) decode(n); }; // なくても合成音で鳴らす
  const decode = (n) => { const p = raw[n]; p.then((a) => a && ctx.decodeAudioData(a, (b) => {
    if (raw[n] !== p) return; buf[n] = b;
    if (n === 'road') { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = 1; s.loopEnd = 21; s.connect(road); s.start(0, 1); }
  }, () => {})); };
  FILES.forEach(load);

  function start() {
    if (ctx) { ctx.resume?.(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; return; }
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -9; limit.ratio.value = 8; limit.connect(ctx.destination);
    master = ctx.createGain(); master.gain.value = muted ? 0 : 1.25; master.connect(limit);
    bed = ctx.createGain(); bed.gain.value = 1; bed.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 壁に返る響き
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.3, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const a = ir.getChannelData(c); let lp = 0; for (let i = 0; i < a.length; i++) { const t = i / ctx.sampleRate; lp += ((Math.random() * 2 - 1) - lp) * (0.55 * Math.exp(-t * 2.4) + 0.06); a[i] = t < 0.012 ? 0 : lp * Math.exp(-t * 5.2); } }
    const conv = ctx.createConvolver(); conv.buffer = ir; wet = ctx.createGain(); wet.gain.value = WET[0]; wet.connect(conv); conv.connect(master);
    const loop = (freq, q, type, vol) => {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = vol;
      src.connect(f); f.connect(g); g.connect(bed); src.start();
      return g;
    };
    loop(140, 0.5, 'lowpass', 0.1);             // 夜の底鳴り
    city = loop(700, 0.4, 'bandpass', 0);       // 人通りのざわめき
    road = ctx.createGain(); road.gain.value = 0; road.connect(bed);
    drone = ctx.createGain(); drone.gain.value = 0; drone.connect(master);
    for (const f of [55, 58.2, 82.6]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(drone); o.start(); }
    // 切れかけの街灯の唸り。消えた瞬間に、これも途切れる
    buzz = ctx.createGain(); buzz.gain.value = 0; buzz.connect(master);
    const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 900; bf.Q.value = 0.7; bf.connect(buzz);
    for (const f of [100, 100.6]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(bf); o.start(); }
    // 街の音が消えたあとに残る、かすかな耳鳴り
    ring = ctx.createGain(); ring.gain.value = 0; ring.connect(master);
    const ro = ctx.createOscillator(); ro.type = 'sine'; ro.frequency.value = 6100; ro.connect(ring); ro.start();
    Object.keys(raw).forEach(decode);
  }
  // 一時停止と、画面を離れた時
  function pause(on) { if (ctx) (on ? ctx.suspend?.() : ctx.resume?.()); }
  function panned(node, pan, dest) {
    if (!ctx.createStereoPanner) { node.connect(dest); return node; }
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); p.connect(dest); return p;
  }
  // 録音を鳴らす。cut で高い音を落とすと、遠さやドア越しになる。まだ読めていなければ false
  function sample(name, vol, { pan = 0, rate = 1, cut = 0, echo = 1, delay = 0, keep = false } = {}) {
    if (!ctx || !buf[name]) return false;
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[name]; s.playbackRate.value = rate; g.gain.value = vol;
    let n = s; if (cut) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.4; s.connect(f); n = f; }
    n.connect(g); panned(g, pan, master); if (echo) { const e = ctx.createGain(); e.gain.value = echo; g.connect(e); e.connect(wet); s.onended = () => e.disconnect(); }
    if (keep) speaking = { s, g };
    s.start(ctx.currentTime + delay); return true;
  }
  // 話の途中でやり直した時などに、声を止める
  function hushVoice() { if (speaking) { speaking.g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); try { speaking.s.stop(ctx.currentTime + 0.2); } catch (e) { /* もう終わっている */ } speaking = null; } }
  function burst(freq, dur, vol, pan = 0, type = 'bandpass', dest = master) {
    if (!ctx) return;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = 1.2;
    const g = ctx.createGain(), t = ctx.currentTime;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); panned(g, pan, dest);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  function tone(f0, f1, dur, vol, dest = master, type = 'sine', delay = 0) {
    if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  // 口の形（第1・第2共鳴）: あ い う え お
  const MOUTH = [[720, 1180], [310, 2050], [340, 1150], [500, 1780], [480, 860]];
  const thump = (far = 0) => sample('shut', 0.95 * (1 - far), { cut: far > 0.15 ? 1500 : 0, echo: 0.8 }) || (burst(170, 0.22, 0.5 * (1 - far), 0, 'lowpass'), burst(900, 0.05, 0.14 * (1 - far)));
  let said = null;
  return {
    start, pause,
    // far(0..1): 遠いほどこもった音になる。hard は相手の革靴で、自分より少し低く重い
    step(vol, pan, hard, far = 0) {
      const n = 'step' + (1 + (foot = (foot + 1 + Math.floor(Math.random() * 4)) % 6));
      if (sample(n, vol * (hard ? 1.9 : 1.1), { pan, rate: (hard ? 0.86 : 1.06) + Math.random() * 0.07, cut: (hard ? 5200 : 2600) * (1 - far * 0.8), echo: 0.7 + far * 1.3 })) return;
      burst((hard ? 950 : 520) * (1 - far * 0.55), 0.09, vol, pan);
      burst(160, 0.07, vol * 0.8, pan, 'lowpass');
    },
    // 声のある台詞。鳴らせたら長さ（秒）、声がない・まだ読めていない時は 0。far はドア越しなど
  speak(text, { pan = 0, far = 0, vol = 1 } = {}) {
    const n = 'v_' + VOICES[text]; hushVoice();
    if (!sample(n, vol, { pan, cut: far ? 900 : 0, echo: 0.35 + far * 0.6, keep: true })) { said = null; return 0; }
    said = { d: buf[n].getChannelData(0), sr: buf[n].sampleRate, t0: ctx.currentTime }; return buf[n].duration;
  },
  // いま声が出ている瞬間か。言葉が詰まった間は、口も止める
  voicing() {
    if (!said) return false;
    const i = Math.floor((ctx.currentTime - said.t0) * said.sr), n = Math.floor(said.sr * 0.03); let e = 0;
    for (let k = i; k < i + n; k += 4) e += (said.d[k] || 0) ** 2;
    return Math.sqrt(e / (n / 4)) > 0.02;
  },
  hushVoice, now: () => (ctx ? ctx.currentTime : 0),
  // これから要りそうな台詞の声だけを読んでおき、過ぎた分は捨てる
  want(texts) {
    const need = new Set(texts.filter((t) => VOICES[t]).map((t) => 'v_' + VOICES[t]));
    for (const n of Object.keys(raw)) if (n.startsWith('v_') && !need.has(n)) { delete raw[n]; delete buf[n]; }
    for (const n of need) if (!raw[n]) load(n);
  },
  // 言葉にならない話し声。near(0..1) が上がるほどこもりが取れ、最後は息づかいまで混じる
    blip(low, pan = 0, near = 0.5, pitch = 1) {
      if (!ctx) return;
      const t = ctx.currentTime, dur = 0.15, o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
      vowel = (vowel + 1 + Math.floor(Math.random() * 4)) % 5;
      const base = (low ? 98 : 116) * pitch * (0.94 + Math.random() * 0.13);
      o.type = 'sawtooth'; o.frequency.setValueAtTime(base * 1.05, t); o.frequency.linearRampToValueAtTime(base * 0.95, t + dur);
      lp.type = 'lowpass'; lp.frequency.value = 520 + near * near * 2300;
      MOUTH[vowel].forEach((f, i) => { const b = ctx.createBiquadFilter(), a = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f * (pitch > 1.2 ? 1.15 : 1); b.Q.value = 5 + i * 3; a.gain.value = i ? 0.5 : 1; o.connect(b); b.connect(a); a.connect(lp); });
      const v = 0.2 + near * near * 0.4;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.035); g.gain.setValueAtTime(v, t + 0.08); g.gain.linearRampToValueAtTime(0, t + dur);
      lp.connect(g); const p = panned(g, pan, master); p.connect(wet); o.start(t); o.stop(t + dur + 0.02); o.onended = () => p.disconnect();
      if (near > 0.72) burst(2300, 0.07, (near - 0.72) * 0.08, pan);
    },
    // 玄関の音
    thump,
    click: (on = true) => sample(on ? 'on' : 'off', 0.8) || (burst(3200, 0.025, 0.3), burst(1500, 0.05, 0.16)),
    lock: () => sample('lock', 0.8) || burst(2600, 0.04, 0.3),
    unlock: () => sample('unlock', 0.95) || burst(2600, 0.04, 0.3),
    keys: () => sample('keys', 0.4, { cut: 2600, rate: 0.95 + Math.random() * 0.1 }),
    open: () => sample('open', 0.75) || thump(0.5),
    // 街灯が落ちる。唸りごと途切れて、金属だけが冷めていく
    lampOff() { if (!ctx) return; buzz.gain.cancelScheduledValues(ctx.currentTime); buzz.gain.setValueAtTime(0, ctx.currentTime); sample('off', 1, { rate: 0.7 }); tone(70, 30, 0.35, 0.4); tone(1900, 1850, 0.5, 0.012, wet, 'sine', 0.05); },
    // 布をつかむ音
    cloth: () => { burst(1500, 0.16, 0.05, 0.3); setTimeout(() => burst(900, 0.22, 0.045, 0.3), 90); },
    // 手の中のスマホが震える
    phone: () => { for (const dt of [0, 0.42]) { tone(172, 168, 0.3, 0.2, master, 'square', dt); tone(86, 84, 0.3, 0.2, master, 'triangle', dt); } if (!muted) navigator.vibrate?.([260, 140, 260]); },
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
    // 街の音も耳鳴りも心音も、ぜんぶ消す。戻す時は、何もなかったようにすぐ戻る
    still(on) {
      if (silent === on) return;
      silent = on; hushUntil = 0;
      if (!ctx) return;
      const t = ctx.currentTime;
      for (const [g, v] of [[bed, on ? 0 : 1], [ring, 0]]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(v, t, on ? 0.04 : 0.3); }
    },
    unhush() { hushUntil = Math.min(hushUntil, clock); },
    // 毎フレーム呼ぶ。near(0..1) は相手の近さ。room は暗い玄関（時計の音だけが聞こえる）
    frame(dt, { crowd, attitude, near, zone, lamp = 0, room = false }) {
      clock += dt;
      if (!ctx) return;
      const t = ctx.currentTime;
      if (hushUntil && clock >= hushUntil) {
        hushUntil = 0;
        bed.gain.setTargetAtTime(1, t, 1.4); ring.gain.setTargetAtTime(0, t, 0.8);
      }
      if (silent) lamp = attitude = near = 0;
      const open = zone < 0 ? 0 : 1;
      city.gain.setTargetAtTime(0.01 + crowd * 0.07, t, 1.2);
      road.gain.setTargetAtTime(open * [0.4, 0.07, 0.1, 0.05, 0.22][Math.max(0, zone)], t, 1.5);
      wet.gain.setTargetAtTime(room ? 0.16 : WET[Math.max(0, zone)], t, 0.6);
      buzz.gain.setTargetAtTime(lamp * 0.1 * (Math.sin(clock * 31) > 0.86 ? 0.3 : 1), t, 0.03);
      drone.gain.setTargetAtTime(Math.max(0, attitude - 35) / 65 * 0.1, t, silent ? 0.05 : 0.8);
      if (room && (tickT -= dt) <= 0) { tickT += 1; if (tickT < 0) tickT = 1; burst(3400, 0.018, 0.035, -0.4); burst(1300, 0.03, 0.02, -0.4); }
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
    toggle() { muted = !muted; if (ctx) master.gain.value = muted ? 0 : 1.25; return muted; },
  };
}
