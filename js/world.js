// 3D の街と人物。ゲーム判定は持たず、main.js から渡された状態を描くだけ。
import * as THREE from '../lib/three.module.min.js';
import { ZONES, NOTICE } from './data.js';
import { makeFigure, loadPeople, cadence } from './figure.js';
import { makeHome } from './home.js';

const PI = Math.PI;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (t) => t * t * (3 - 2 * t);
let seed = 7;
const rnd = (a = 1, b) => { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; return b == null ? r * a : a + r * (b - a); };
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const FONT = '"Zen Kaku Gothic New", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';

// ───────── 道（プレイヤーが歩く線） ─────────
const PTS = [[0, 0], [0, -90], [75, -90], [75, -160], [135, -160]];
const DETOUR_END = [75, -220]; // 角を曲がらず、まっすぐコンビニへ
const SEG = [];
export function setRoute(route) {
  PTS[4] = route === 'detour' ? DETOUR_END : [135, -160];
  SEG.length = 0;
  let acc = 0;
  for (let i = 0; i < PTS.length - 1; i++) {
    const [x0, z0] = PTS[i], [x1, z1] = PTS[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    SEG.push({ x0, z0, dx: (x1 - x0) / len, dz: (z1 - z0) / len, start: acc, len });
    acc += len;
  }
}
setRoute('home');
export const PATH_LENGTH = SEG.reduce((a, s) => a + s.len, 0);
export const ZONE_START = [...SEG.map((s) => s.start), SEG[3].start];
const CORNER_R = 3;

export function pathAt(s) {
  for (let i = 1; i < SEG.length; i++) {
    const c = SEG[i].start;
    if (s > c - CORNER_R && s < c + CORNER_R) {
      const a = SEG[i - 1], b = SEG[i], t = (s - (c - CORNER_R)) / (2 * CORNER_R);
      const ax = b.x0 - a.dx * CORNER_R, az = b.z0 - a.dz * CORNER_R;
      const bx = b.x0 + b.dx * CORNER_R, bz = b.z0 + b.dz * CORNER_R;
      const u = 1 - t;
      const x = u * u * ax + 2 * u * t * b.x0 + t * t * bx;
      const z = u * u * az + 2 * u * t * b.z0 + t * t * bz;
      let dx = lerp(a.dx, b.dx, t), dz = lerp(a.dz, b.dz, t);
      const l = Math.hypot(dx, dz);
      return { x, z, dx: dx / l, dz: dz / l };
    }
  }
  let g = SEG[0];
  for (const q of SEG) if (s >= q.start) g = q;
  const t = s - g.start;
  return { x: g.x0 + g.dx * t, z: g.z0 + g.dz * t, dx: g.dx, dz: g.dz };
}
export function zoneAt(s) {
  let z = 0;
  for (let i = 0; i < SEG.length; i++) if (s >= SEG[i].start) z = i;
  return z;
}

// ───────── テクスチャ ─────────
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
// 建物の細部だけに使う乱数。街の並びを決める rnd() には触らない
let detailSeed = 77;
const dr = (a = 1, b) => { detailSeed = (detailSeed * 16807) % 2147483647; const t = detailSeed / 2147483647; return b === undefined ? t * a : a + t * (b - a); };
const dpick = (l) => l[Math.floor(dr(l.length))];
function windowTex(cols, rows, lit, wall) {
  const cells = [];
  for (let i = 0; i < cols * rows; i++) cells.push(rnd() < lit ? pick(['#ffd9a0', '#ffe7c2', '#cfe4ff', '#ffc98a']) : null);
  const looks = cells.map(() => ({ curtain: dr() < 0.55, side: dr(0.12, 0.38), blind: dr() < 0.3, ac: dr() < 0.22, dim: dr(0.35, 0.95) }));
  const stains = Array.from({ length: 26 }, () => [dr(512), dr(512), dr(2, 7), dr(40, 170), dr(0.03, 0.1)]);
  const draw = (emissive) => (g, w, h) => {
    g.fillStyle = emissive ? '#000' : wall; g.fillRect(0, 0, w, h);
    if (!emissive) for (const [x, y, sw, sh, o] of stains) { g.fillStyle = `rgba(0,0,0,${o})`; g.fillRect(x, y, sw, sh); }
    const cw = w / cols, chh = h / rows;
    cells.forEach((col, i) => {
      const k = looks[i], x = (i % cols) * cw + cw * 0.2, y = Math.floor(i / cols) * chh + chh * 0.2, ww = cw * 0.6, wh = chh * 0.5;
      if (!emissive) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x - 3, y - 3, ww + 6, wh + 6); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x - 5, y + wh + 3, ww + 10, 3); }
      if (col) {
        // 明かりは天井側が強く、カーテンと桟で切れる
        g.globalAlpha = k.dim; const gr = g.createLinearGradient(0, y, 0, y + wh); gr.addColorStop(0, col); gr.addColorStop(1, emissive ? '#4a3420' : '#8a6a46'); g.fillStyle = gr; g.fillRect(x, y, ww, wh); g.globalAlpha = 1;
        if (k.curtain) { g.fillStyle = 'rgba(40,24,14,.55)'; g.fillRect(x, y, ww * k.side, wh); g.fillRect(x + ww * (1 - k.side * 0.7), y, ww * k.side * 0.7, wh); }
        if (k.blind) { g.fillStyle = 'rgba(0,0,0,.28)'; for (let q = 0; q < wh; q += 5) g.fillRect(x, y + q, ww, 2); }
      } else if (!emissive) { const gr = g.createLinearGradient(x, y, x + ww, y + wh); gr.addColorStop(0, '#1b2130'); gr.addColorStop(1, '#0a0c13'); g.fillStyle = gr; g.fillRect(x, y, ww, wh); }
      g.fillStyle = emissive ? '#000' : '#23262c'; g.fillRect(x + ww / 2 - 1.5, y, 3, wh);
      if (!emissive && k.ac) { g.fillStyle = '#8d9094'; g.fillRect(x + ww * 0.55, y + wh + 7, ww * 0.42, chh * 0.13); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(x + ww * 0.6, y + wh + 10, ww * 0.2, chh * 0.08); }
    });
  };
  return { map: canvasTex(512, 512, draw(false)), emissive: canvasTex(512, 512, draw(true)) };
}
function signTex(text, bg, fg, w = 512, h = 128) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    let size = h * 0.62;
    g.font = `700 ${size}px ${FONT}`;
    const m = g.measureText(text).width;
    if (m > w * 0.9) { size *= (w * 0.9) / m; g.font = `700 ${size}px ${FONT}`; }
    g.fillText(text, w / 2, h / 2 + size * 0.04);
  });
}
function frontTex(kind, force) {
  return canvasTex(kind === 'shutter' ? 512 : 1024, kind === 'shutter' ? 256 : 512, (g, w, h) => {
    if (kind === 'shutter') {
      g.fillStyle = '#4a4d52'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;
      for (let y = 6; y < h; y += 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      return;
    }
    const conv = kind === 'conv';
    for (let i = 0; i < (conv ? 36 : 20); i++) rnd();   // 街の並びを変えないための空回し
    // 奥の壁と天井の照明
    const grad = g.createLinearGradient(0, 0, 0, h);
    if (conv) { grad.addColorStop(0, '#f1f8fb'); grad.addColorStop(0.55, '#cfdfe8'); grad.addColorStop(1, '#8fa3b0'); }
    else { const b = dpick([['#f3d6a4', '#b98a52', '#4a3018'], ['#f7e2ba', '#a98a62', '#3d2e20'], ['#e9c994', '#94683a', '#36220f']]); b.forEach((c, i) => grad.addColorStop(i / 2, c)); }
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = conv ? '#ffffff' : 'rgba(255,240,205,.9)';
    for (let i = 0; i < 3; i++) g.fillRect(w * (0.08 + i * 0.32), h * 0.13, w * 0.2, conv ? 7 : 4);
    // 棚。小さな商品を段ごとに並べ、手前ほど暗くする
    const cols = conv ? 6 : dpick([3, 4, 5]), tone = conv ? ['#b9564b', '#c99c45', '#5d8f70', '#56779f', '#d9dde0', '#a9b6bf'] : ['#8f4a34', '#a87b35', '#566b45', '#5b5f6b', '#c9b08a', '#6e4a30'];
    const style = conv ? 'shelf' : force || 'shelf';
    if (style !== 'shelf') {
      // 吊り照明と、奥の台や椅子の影
      for (let i = 0; i < 4; i++) { const x = w * (0.12 + i * 0.25), y = h * dr(0.24, 0.32); g.strokeStyle = 'rgba(40,24,10,.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, y); g.stroke(); const r = g.createRadialGradient(x, y, 2, x, y, 120); r.addColorStop(0, 'rgba(255,244,214,.95)'); r.addColorStop(0.12, 'rgba(255,232,180,.5)'); r.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = r; g.fillRect(x - 120, y - 120, 240, 240); }
      g.fillStyle = 'rgba(52,32,16,.72)';
      if (style === 'counter') { g.fillRect(0, h * 0.62, w, h * 0.38); g.fillStyle = 'rgba(120,82,46,.8)'; g.fillRect(0, h * 0.6, w, 12); for (let i = 0; i < 12; i++) { g.globalAlpha = 0.6; g.fillStyle = dpick(tone); const bw = dr(14, 30), bh = dr(24, 60); g.fillRect(w * i / 12 + 20, h * 0.6 - bh, bw, bh); } g.globalAlpha = 1; }
      else for (let i = 0; i < 5; i++) { const x = w * (i + 0.5) / 5 + dr(-20, 20); g.fillRect(x - 58, h * 0.68, 116, 9); g.fillRect(x - 5, h * 0.68, 10, h * 0.3); for (const q of [-82, 62]) { g.fillRect(x + q, h * 0.6, 7, h * 0.36); g.fillRect(x + q, h * 0.77, 26, 7); } }
      for (let i = 0; i < 3; i++) { const x = w * (0.2 + i * 0.3), pw = dr(50, 90); g.fillStyle = 'rgba(60,36,18,.7)'; g.fillRect(x, h * 0.36, pw, pw * 0.7); g.fillStyle = dpick(['#b8a27a', '#8f9a8a', '#a58768']); g.fillRect(x + 5, h * 0.36 + 5, pw - 10, pw * 0.7 - 10); }
    }
    for (let c = 0; c < cols && style === 'shelf'; c++) {
      const cw = w / cols, x = c * cw + 10, sw = cw - 20, top = h * dr(0.42, 0.6);
      g.fillStyle = conv ? 'rgba(66,82,96,.5)' : 'rgba(46,28,12,.6)'; g.fillRect(x, top, sw, h - top);
      for (let y = top + 8; y < h - 30; y += 34) {
        for (let q = x + 4; q < x + sw - 8;) { const iw = dr(12, 34), ih = dr(9, 24); g.globalAlpha = dr(0.45, 0.85); g.fillStyle = dpick(tone); g.fillRect(q, y + 26 - ih, iw, ih); q += iw + dr(1, 5); }
        g.globalAlpha = 1; g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, y + 26, sw, 3);
      }
    }
    const floor = g.createLinearGradient(0, h * 0.55, 0, h); floor.addColorStop(0, 'rgba(0,0,0,0)'); floor.addColorStop(1, conv ? 'rgba(20,30,40,.4)' : 'rgba(20,10,0,.55)'); g.fillStyle = floor; g.fillRect(0, h * 0.55, w, h * 0.45);
    // 貼り紙
    for (let i = 0; i < 3; i++) { const x = dr(30, w - 110), y = h * dr(0.42, 0.62), pw = dr(38, 66), ph = pw * 1.35; g.fillStyle = dpick(['#e9e4d6', '#d9cfb4', '#cfd8dc']); g.fillRect(x, y, pw, ph); g.fillStyle = dpick(['#9c3b30', '#2f5a86', '#4a4a4a']); g.fillRect(x + 5, y + 7, pw - 10, ph * 0.22); g.fillStyle = 'rgba(40,40,40,.55)'; for (let q = 0; q < 4; q++) g.fillRect(x + 6, y + ph * (0.42 + q * 0.13), (pw - 12) * dr(0.5, 1), 3); }
    // ガラスの映り込み
    g.save(); g.globalAlpha = 0.09; g.fillStyle = '#fff'; for (const x of [w * 0.12, w * 0.6]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 90, 0); g.lineTo(x - 60, h); g.lineTo(x - 150, h); g.fill(); } g.restore();
    // サッシと腰の板
    g.fillStyle = conv ? '#7c868e' : '#2b1f15';
    for (const x of [0, 0.25, 0.5, 0.75]) g.fillRect(x * w - 4, 0, 8, h);
    g.fillRect(w - 4, 0, 4, h); g.fillRect(0, 0, w, 12); g.fillRect(0, h - 26, w, 26);
    g.fillStyle = conv ? '#c9d2d8' : '#8d7a5e'; g.fillRect(w * 0.5 - 16, h * 0.5, 5, 52); g.fillRect(w * 0.5 + 11, h * 0.5, 5, 52);
    if (conv) { g.fillStyle = '#d8ad2c'; g.fillRect(0, 12, w, 20); }
  });
}
// 袖看板の縦書き
function tallSign(text, bg, fg) {
  return canvasTex(96, 288, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const ch = [...text].slice(0, 8), size = Math.min(70, (h - 20) / ch.length); g.font = `700 ${size * 0.92}px ${FONT}`;
    ch.forEach((c, i) => { g.save(); g.translate(w / 2, h / 2 + (i - (ch.length - 1) / 2) * size); if (c === 'ー') g.rotate(PI / 2); g.fillText(c, 0, 0); g.restore(); });
  });
}
function blockTex() {
  const t = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#7d7b76'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${rnd(0.03, 0.12)})`; g.fillRect(rnd(w), rnd(h), 3, 3); }
    g.strokeStyle = 'rgba(30,30,30,.7)'; g.lineWidth = 2;
    for (let r = 0; r < 4; r++) {
      g.beginPath(); g.moveTo(0, r * 32); g.lineTo(w, r * 32); g.stroke();
      for (let x = (r % 2) * 32; x < w; x += 64) { g.beginPath(); g.moveTo(x, r * 32); g.lineTo(x, r * 32 + 32); g.stroke(); }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function asphaltTex() {
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4a4b50'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd(0.03, 0.1)})`; g.fillRect(rnd(w), rnd(h), 2, 2); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(120, 120);
  return t;
}
function glowTex() {
  return canvasTex(128, 128, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
}
function vendingTex() {
  return canvasTex(128, 256, (g, w, h) => {
    g.fillStyle = '#eef3f7'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) {
      g.fillStyle = pick(['#d43d32', '#2f6fbf', '#e9b730', '#3c8f58', '#7a4a2a', '#f4f4f4']);
      g.fillRect(8 + c * 19, 14 + r * 46, 14, 30);
    }
    g.fillStyle = '#c8d0d6'; g.fillRect(0, 150, w, 106);
    g.fillStyle = '#20262c'; g.fillRect(20, 205, w - 40, 30);
  });
}
// ───────── 街 ─────────
export async function createWorld(canvas, onProgress) {
  try { await Promise.race([document.fonts.load(`700 48px ${FONT}`, '薬青果居酒屋ひまわりマート'), new Promise((r) => setTimeout(r, 1500))]); } catch (e) { /* 既定フォントで描く */ }

  await loadPeople(onProgress);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const sharp = Math.min(window.devicePixelRatio || 1, 1.75); let ratio = sharp;
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2('#4a3a4a', 0.016);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 600);
  camera.rotation.order = 'YXZ';

  const mats = {};
  const lam = (c) => (mats[c] ??= new THREE.MeshLambertMaterial({ color: c }));
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const box = (w, h, d, mat, x, y, z) => {
    const m = new THREE.Mesh(unit, typeof mat === 'string' ? lam(mat) : mat);
    m.scale.set(w, h, d); m.position.set(x, y + h / 2, z); scene.add(m); return m;
  };
  // 細かな部材は色ごとにまとめて1回で描く（スマホでも重くしない）
  const bits = new Map();
  const bit = (color, w, h, d, x, y, z, rx = 0, ry = 0) => { if (!bits.has(color)) bits.set(color, []); bits.get(color).push([w, h, d, x, y, z, rx, ry]); };
  function flushBits() {
    const o = new THREE.Object3D();
    for (const [color, list] of bits) {
      const m = new THREE.InstancedMesh(unit, lam(color), list.length);
      list.forEach(([w, h, d, x, y, z, rx, ry], i) => { o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.scale.set(w, h, d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
      scene.add(m);
    }
  }
  const planeGeo = new THREE.PlaneGeometry(1, 1);
  const plane = (w, h, mat, x, y, z, rotY) => {
    const m = new THREE.Mesh(planeGeo, mat); m.scale.set(w, h, 1); m.position.set(x, y, z); m.rotation.y = rotY; scene.add(m); return m;
  };
  const lit = (tex, bright = 1) => new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(bright, bright, bright) });
  const glowMap = glowTex();
  const glow = (x, y, z, size, color, opacity = 0.8) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.set(size, size, 1); s.position.set(x, y, z); scene.add(s); return s;
  };
  const discGeo = new THREE.CircleGeometry(1, 24);
  const pool = (x, z, r, color, opacity = 0.16, y = 0.03) => {
    const m = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ map: glowMap, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -PI / 2; m.scale.set(r, r, 1); m.position.set(x, y, z); scene.add(m); return m;
  };
  const sources = [];
  const source = (x, y, z, color, intensity, dist = 16) => { const s = { x, y, z, color: new THREE.Color(color), intensity, dist, k: 1 }; sources.push(s); return s; };

  // 地面
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshLambertMaterial({ map: asphaltTex(), color: '#c4c4cc' }));
  ground.rotation.x = -PI / 2; ground.position.set(60, 0, -80); scene.add(ground);

  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  const cyl = (r, h, mat, x, y, z) => { const m = new THREE.Mesh(cylGeo, typeof mat === 'string' ? lam(mat) : mat); m.scale.set(r, h, r); m.position.set(x, y + h / 2, z); scene.add(m); return m; };

  // 街灯。ax, az は腕の向き。
  function lamp(x, z, ax, az, o = {}) {
    const h = o.h || 5.2, color = o.color || '#ffd9a8';
    cyl(0.07, h, '#3c3f45', x, 0, z);
    box(Math.abs(ax) * 1.2 + 0.08, 0.08, Math.abs(az) * 1.2 + 0.08, '#3c3f45', x + ax * 0.6, h - 0.1, z + az * 0.6);
    const hx = x + ax * 1.2, hz = z + az * 1.2;
    const head = box(0.5, 0.1, 0.26, new THREE.MeshBasicMaterial({ color }), hx, h - 0.24, hz);
    if (az) head.rotation.y = PI / 2;
    const g1 = glow(hx, h - 0.3, hz, o.glow || 2.6, color, 0.75);
    const p = pool(hx, hz, o.pool || 5.5, color, o.poolOpacity || 0.2);
    const s = source(hx, h - 0.6, hz, color, (o.intensity || 70) * 0.5, o.dist || 17);
    return { s, g1, p, head };
  }
  // 電柱と電線
  const wireMat = new THREE.LineBasicMaterial({ color: '#07080a' });
  function poles(list) {
    for (const [x, z] of list) {
      cyl(0.13, 8.2, '#55524c', x, 0, z);
      box(1.6, 0.1, 0.1, '#55524c', x, 7.4, z).rotation.y = rnd(PI);
      box(0.35, 0.6, 0.35, '#6a6a6a', x + 0.25, 6.2, z);
    }
    for (let i = 0; i < list.length - 1; i++) {
      for (const off of [-0.5, 0.5]) {
        const [x0, z0] = list[i], [x1, z1] = list[i + 1], pts = [];
        for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push(new THREE.Vector3(lerp(x0, x1, t) + off * 0.3, 7.4 - Math.sin(t * PI) * 0.55 + off * 0.5, lerp(z0, z1, t) + off * 0.3)); }
        scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
      }
    }
  }

  // ビル
  const winSets = [windowTex(5, 8, 0.4, '#5a5d66'), windowTex(4, 6, 0.3, '#6a6259'), windowTex(6, 10, 0.5, '#4d5560'), windowTex(3, 5, 0.25, '#5d5a55'), windowTex(5, 4, 0.2, '#494d55')];
  const bldMats = winSets.map((t) => new THREE.MeshLambertMaterial({ map: t.map, emissiveMap: t.emissive, emissive: '#ffffff', emissiveIntensity: 0.9 }));
  const building = (x0, x1, z0, z1, h, mi) => {
    const w = Math.abs(x1 - x0), d = Math.abs(z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, trim = dpick(['#4b4a48', '#565049', '#43474f']);
    bit(trim, w + 0.3, 0.45, d + 0.02, cx, h + 0.1, cz);                       // 屋上の縁
    bit(trim, w + 0.24, 0.16, d + 0.02, cx, 4.35, cz);                         // 1階と2階の境
    for (let y = 7.6; y < h - 1.5; y += 3.2) if (dr() < 0.6) bit(trim, w + 0.14, 0.09, d + 0.02, cx, y, cz);
    for (const s of [-1, 1]) bit('#2f3237', 0.1, h, 0.1, cx + s * (w / 2 + 0.06), h / 2, cz + d / 2 - 0.35);   // 雨どい
    if (h > 8) { bit('#6b6e70', 1.8, 1.5, 1.8, cx + dr(-2, 2), h + 1.2, cz + dr(-1.5, 1.5)); for (const s of [-1, 1]) bit('#9a9c9c', 0.42, 0.62, 0.85, cx + s * (w / 2 + 0.24), dr(5, h - 1.5), cz + dr(-d / 3, d / 3)); }
    return box(Math.abs(x1 - x0), h, Math.abs(z1 - z0), bldMats[mi ?? Math.floor(rnd(bldMats.length))], (x0 + x1) / 2, 0, (z0 + z1) / 2);
  };

  const shutterMat = new THREE.MeshLambertMaterial({ map: frontTex('shutter') });
  const shopMat = lit(frontTex('shop'), 0.8), convMat = lit(frontTex('conv'), 1.0);
  // 店ごとに違う内装。街の並びに使う乱数は、作り直した分だけ元に戻す
  const keep = seed; const shopMats = [shopMat, ...['table', 'counter', 'table'].map((k) => lit(frontTex('shop', k), 0.8))]; seed = keep;
  // 店の正面。nx は正面の法線の X 向き（-1: -X を向く / +1: +X を向く）。
  function storefront(x, zc, w, nx, sign, kind = 'shop', signColors = ['#f3efe6', '#2a2a2a']) {
    const rot = nx < 0 ? -PI / 2 : PI / 2, fx = x + nx * 0.03;
    const base = kind === 'shutter' ? shutterMat : kind === 'conv' ? convMat : /喫茶|カフェ|牛丼|中華|カラオケ/.test(sign) ? shopMats[1] : /理容|歯科|不動産|学習塾|居酒屋/.test(sign) ? shopMats[2] : shopMat, fm = base.clone();
    fm.map = base.map.clone(); fm.map.wrapS = THREE.RepeatWrapping; fm.map.repeat.x = Math.max(1, Math.round(w / 4.5)); fm.map.needsUpdate = true;
    plane(w - 0.6, 2.7, fm, fx, 1.45, zc, rot);
    if (sign) plane(Math.min(w - 0.8, 6.5), 0.95, kind === 'shutter' ? new THREE.MeshLambertMaterial({ map: signTex(sign, signColors[0], signColors[1]) }) : lit(signTex(sign, signColors[0], signColors[1]), kind === 'conv' ? 1.2 : 0.8), fx, 3.5, zc, rot);
    // ひさし・袖看板・店先の物
    if (kind === 'shop') {
      const ac = dpick(['#3a211d', '#1f2f27', '#3b3224', '#222b3a']);
      bit(ac, 0.34, 0.04, w - 0.7, x + nx * 0.18, 2.94, zc); bit(ac, 0.03, 0.16, w - 0.7, x + nx * 0.34, 2.87, zc);
      for (let i = 0; i < 3; i++) if (dr() < 0.6) { const z = zc + dr(-w / 2 + 0.8, w / 2 - 0.8); if (dr() < 0.5) { bit('#6e5a3e', 0.36, 0.3, 0.52, x + nx * 0.3, 0.27, z); bit('#5b4a32', 0.36, 0.3, 0.5, x + nx * 0.3, 0.58, z + 0.03); } else { bit('#3f2d25', 0.3, 0.34, 0.3, x + nx * 0.3, 0.3, z); for (let k = 0; k < 9; k++) bit(k % 2 ? '#1a281d' : '#22331f', 0.05, dr(0.3, 0.55), 0.16, x + nx * (0.3 + dr(-0.12, 0.12)), 0.66 + dr(0, 0.1), z + dr(-0.14, 0.14), dr(-0.6, 0.6), dr(3)); } }
    }
    if (sign && kind !== 'shutter' && sign.length > 1 && dr() < 0.75) {
      const m = lit(tallSign(sign.replace(/ .*/, ''), signColors[0], signColors[1]), 0.62), zz = zc + w / 2 - 0.7, px = x + nx * 0.48;
      bit('#2b2d31', 0.66, 1.9, 0.12, px, 5.7, zz); plane(0.6, 1.8, m, px, 5.7, zz + 0.07, 0); plane(0.6, 1.8, m, px, 5.7, zz - 0.07, PI);
    }
    if (kind !== 'shutter') {
      const c = kind === 'conv' ? '#dff1ff' : '#ffcf96', k = kind === 'conv' ? 2.2 : 1;
      pool(x + nx * 2.2, zc, w * 0.55 * (kind === 'conv' ? 1 : 0.9), c, 0.22 * k);
      source(x + nx * 1.6, 2.2, zc, c, 55 * k, 15);
    }
  }

  // ── 区間1: 大通り ──
  box(4.4, 0.12, 190, '#5f5f64', 0.4, 0, -45);            // 手前の歩道
  box(3.2, 0.12, 190, '#5f5f64', -13.4, 0, -45);          // 向かいの歩道
  for (let z = 46; z > -138; z -= 7) box(0.14, 0.02, 3, '#b9b9b2', -6.8, 0.005, z);   // 中央線
  for (let i = 0; i < 9; i++) box(0.55, 0.02, 3.4, '#c9c9c2', -11 + i * 1.1, 0.006, -40); // 横断歩道
  const mainSigns = [['薬', '#1f7a4a', '#fff'], ['カフェ', '#3b2a22', '#f3e6cf'], ['不動産', '#f5f1e8', '#b3261e'], ['学習塾', '#22407a', '#fff'], ['カラオケ', '#c2255c', '#fff'], ['歯科', '#eef6f6', '#1d6f80'], ['牛丼', '#e2722a', '#fff'], ['携帯', '#f2f2f2', '#d23']];
  for (const side of [1, -1]) {
    let z0 = 46, n = 0;
    while (z0 > -136) {
      let z1 = z0 - rnd(8, 14);
      if (side > 0) { if (z0 > -88 && z1 < -88) z1 = -88; if (z0 <= -88 && z0 > -92) { z0 = -92; z1 = z0 - rnd(8, 12); } }
      const front = side > 0 ? 2.6 : -15;
      building(front, front + side * 14, z0, z1, rnd(9, 23));
      const sg = mainSigns[(n++ + (side > 0 ? 0 : 3)) % mainSigns.length];
      if (rnd() < 0.8) storefront(front, (z0 + z1) / 2, z0 - z1, -side, sg[0], 'shop', [sg[1], sg[2]]);
      else storefront(front, (z0 + z1) / 2, z0 - z1, -side, null, 'shutter');
      z0 = z1;
    }
  }
  for (let z = 30; z > -130; z -= 24) { lamp(-1.5, z, -1, 0, { h: 6.5, color: '#fff1d6', intensity: 110, dist: 22, pool: 7 }); lamp(-12.2, z - 12, 1, 0, { h: 6.5, color: '#fff1d6', intensity: 110, dist: 22, pool: 7 }); }
  poles([[2.2, 40], [2.2, 10], [2.2, -20], [2.2, -50], [2.2, -84], [2.2, -118]]);
  // 信号
  cyl(0.09, 3.6, '#3c3f45', -1.6, 0, -37.5);
  box(0.3, 0.7, 0.2, '#16181b', -1.6, 2.9, -37.5);
  const sig = glow(-1.6, 3.1, -37.35, 0.9, '#ff3b30', 0.9);

  // ── 区間2: 小道 ──
  const wallTex = blockTex();
  function wallRun(x0, x1, z, gaps = []) {
    let a = x0;
    for (const gp of [...gaps, x1 + 9]) {
      const b = Math.min(gp, x1);
      if (b - a > 0.3) {
        const t = wallTex.clone(); t.needsUpdate = true; t.repeat.set((b - a) / 3.2, 1.6);
        bit('#5f5e5a', b - a + 0.06, 0.08, 0.26, (a + b) / 2, 1.69, z);
        box(b - a, 1.65, 0.18, new THREE.MeshLambertMaterial({ map: t }), (a + b) / 2, 0, z);
      }
      a = gp + 1.6;
      if (a >= x1) break;
    }
  }
  const winWarm = new THREE.MeshBasicMaterial({ color: '#f2c58a' }), winCool = new THREE.MeshBasicMaterial({ color: '#9fc4e8' }), winDark = lam('#0d1017');
  const tvWindows = [];
  // 民家。frontZ は道に面した壁の Z、dir は家が奥へ伸びる向き(±1)。
  function house(xc, frontZ, dir, w = 8) {
    const d = rnd(6, 7.5), h = rnd(5.2, 6.2), zc = frontZ + dir * (1.8 + d / 2);
    box(w, h, d, pick(['#8b857a', '#77736d', '#8f8778', '#6f7275']), xc, 0, zc);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 4), lam(pick(['#2b2e36', '#3a2f2c', '#2a3331'])));
    roof.rotation.y = PI / 4; roof.scale.set(w * 0.78, 1.9, d * 0.78); roof.position.set(xc, h + 0.95, zc); scene.add(roof);
    const fz = frontZ + dir * 1.8 - dir * 0.02, rot = dir > 0 ? PI : 0;
    for (const [ox, oy] of [[-w * 0.25, 1.5], [w * 0.22, 1.5], [-w * 0.2, 4.1], [w * 0.24, 4.1]]) {
      const r = rnd();
      const m = r < 0.3 ? winWarm : r < 0.4 ? winCool : winDark;
      const p = plane(1.5, 1.15, m === winCool ? winCool.clone() : m, xc + ox, oy, fz, rot);
      if (m === winCool) tvWindows.push(p.material);
      if (m !== winDark) glow(xc + ox, oy, fz - dir * 0.3, 3.2, m === winWarm ? '#f2c58a' : '#9fc4e8', 0.22);
    }
    box(0.9, 2, 0.08, '#3b3029', xc + w * 0.02, 0, fz);
    if (rnd() < 0.6) { box(0.4, 0.35, 0.4, '#6b5646', xc - w * 0.4, 0, frontZ + dir * 0.6); const pl = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), lam('#2f4a35')); pl.position.set(xc - w * 0.4, 0.6, frontZ + dir * 0.6); scene.add(pl); }
  }
  wallRun(16.6, 71.5, -88, [24, 36, 48, 60]);
  wallRun(16.6, 71.5, -92, [30, 42, 54, 66]);
  for (let x = 21; x < 70; x += 10.5) { house(x + 0.5, -88, 1, 8.5); house(x + 0.5, -92, -1, 8.5); }
  poles([[17.5, -91.6], [43, -91.6], [69.5, -91.6]]);
  const flick = lamp(38, -88.3, 0, -1, { h: 4.6, color: '#e9f0d8', intensity: 34, dist: 13, pool: 4, poolOpacity: 0.16, glow: 1.8 });
  // 自販機
  box(1, 1.85, 0.7, '#dfe5ea', 61, 0, -91.45);
  plane(0.92, 1.75, lit(vendingTex(), 1.2), 61, 0.95, -91.09, 0);
  pool(61, -90.2, 2.6, '#dfefff', 0.3); glow(61, 1.2, -90.9, 2.4, '#dfefff', 0.35);
  source(61, 1.3, -90.3, '#dfefff', 16, 9);
  // カーブミラー
  function mirror(x, z) { cyl(0.05, 2.9, '#d9722a', x, 0, z); const m = new THREE.Mesh(new THREE.CircleGeometry(0.4, 16), new THREE.MeshBasicMaterial({ color: '#39424d', side: THREE.DoubleSide })); m.position.set(x, 2.9, z); m.rotation.y = PI / 4; scene.add(m); const r = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 6, 20), lam('#d9722a')); r.position.copy(m.position); r.rotation.y = PI / 4; scene.add(r); }
  mirror(70.8, -88.5);

  // ── 区間3: 商店の通り ──
  const shopsR = [['shutter', 7, null], ['shop', 8, '青果 やおまさ', '#1f6b3a', '#fff'], ['conv', 18, 'ひまわりマート', '#f7f7f2', '#d98a00'], ['shutter', 7, 'クリーニング', '#dfe8ee', '#2a5d8a'], ['izakaya', 9, '居酒屋 とり吉', '#2a1c14', '#f1d9a6'], ['shutter', 7, null], ['shop', 7.5, '喫茶 灯', '#3a2a20', '#f0dcb8']];
  const shopsL = [['shop', 7, '理容 サカイ', '#f4f4f4', '#1d4f9a'], ['shop', 8, '酒 みやこ', '#5a1f1f', '#f4e6c8'], ['shutter', 7, null], ['shop', 7, '古書', '#39453a', '#e9e2c9'], ['shutter', 8, '金物店', '#d8d2c4', '#333'], ['shop', 8, '惣菜 まるや', '#c9502a', '#fff']];
  function shopRow(x, nx, zStart, zEnd, list, skip) {
    let z = zStart, i = 0;
    while (z > zEnd + 3) {
      const [kind, w0, sign, bg, fg] = list[i++ % list.length];
      let w = Math.min(w0, z - zEnd);
      if (skip && z > skip[1] && z - w < skip[0]) { if (z - skip[0] > 3) w = z - skip[0]; else { z = skip[1]; continue; } }
      const zc = z - w / 2;
      building(x, x - nx * 9, z, z - w, rnd(6, 8.5), 3 + (i % 2));
      storefront(x, zc, w, nx, sign, kind === 'izakaya' ? 'shop' : kind, [bg || '#eee', fg || '#222']);
      if (kind === 'izakaya') for (const dz of [-2.6, 2.6]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), new THREE.MeshBasicMaterial({ color: '#e0412b' })); l.scale.y = 1.3; l.position.set(x + nx * 0.5, 2.5, zc + dz); scene.add(l); glow(x + nx * 0.5, 2.5, zc + dz, 1.6, '#ff5a3c', 0.5); }
      z -= w;
    }
  }
  shopRow(78.5, -1, -93, -157.5, shopsR);
  shopRow(78.5, -1, -162.5, -203, shopsL);
  // 遠回りの先のコンビニ。角からも、まっすぐ先に明るく見える
  building(78.5, 88, -203, -225, 4.6, 4); storefront(78.5, -214, 21, -1, 'ミナミマート', 'conv', ['#f4f8f4', '#1c7a52']); sources[sources.length - 1].intensity = 42;
  box(0.3, 5.6, 0.3, '#8d938f', 77.6, 0, -203.6); { const m = lit(signTex('24', '#1c7a52', '#ffffff'), 0.95); m.fog = false; plane(3, 2.1, m, 76.4, 5.4, -203.3, 0); glow(76.4, 5.2, -203, 9, '#9fe8c4', 0.28); }
  for (const z of [-172, -186, -200]) source(75, 3.4, z, '#ffd9a0', 45, 15);
  shopRow(78.5, -1, -58, -93, [['shutter', 8, null], ['shutter', 9, '文具', '#ddd', '#444']]);
  shopRow(71.5, 1, -92, -226, shopsL);
  shopRow(71.5, 1, -58, -88, [['shutter', 8, null], ['shop', 7, '中華 珍来', '#b3261e', '#ffe9a8']]);
  building(60, 90, -44, -58, 16); building(60, 90, -238, -254, 16);
  for (let z = -98; z > -222; z -= 15) for (const x of [72.1, 77.9]) {
    cyl(0.05, 3.6, '#4a4034', x, 0, z);
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffe2b8' })); b.position.set(x, 3.7, z); scene.add(b);
    glow(x, 3.7, z, 1.7, '#ffd9a0', 0.6); pool(x, z, 3.2, '#ffd9a0', 0.14);
  }
  for (let z = -100; z > -160; z -= 20) source(75, 3.4, z, '#ffd9a0', 45, 15);
  // アーチ
  cyl(0.1, 5, '#5b4a3c', 71.8, 0, -95); cyl(0.1, 5, '#5b4a3c', 78.2, 0, -95);
  box(6.6, 0.9, 0.15, '#5b4a3c', 75, 4.4, -95);
  plane(6.2, 0.75, lit(signTex('ひだまり通り', '#f3e9d2', '#7a3b22'), 0.75), 75, 4.85, -94.9, 0);
  plane(6.2, 0.75, lit(signTex('ひだまり通り', '#f3e9d2', '#7a3b22'), 0.75), 75, 4.85, -95.1, PI);
  // 理容店のサインポール
  const barber = cyl(0.11, 0.9, new THREE.MeshBasicMaterial({ map: canvasTex(32, 64, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 32, 64); g.fillStyle = '#d23'; for (let i = -2; i < 6; i++) { g.beginPath(); g.moveTo(0, i * 16); g.lineTo(32, i * 16 + 16); g.lineTo(32, i * 16 + 24); g.lineTo(0, i * 16 + 8); g.fill(); } }) }), 71.75, 1.2, -94.2);
  mirror(78.1, -162.1);

  // ── 区間4: 自宅近くの角 ──
  wallRun(79.5, 133, -157.5, [88, 99, 110, 121]);
  wallRun(79.5, 121, -162.5, [93, 104, 115]);
  for (let x = 84; x < 131; x += 11) house(x, -157.5, 1, 8.5);
  for (let x = 88; x < 118; x += 11) house(x, -162.5, -1, 8.5);
  // アパート
  box(12, 6, 9, '#8a8478', 128, 0, -168.8);
  for (let i = 0; i < 4; i++) { plane(1, 2, lam('#4c4a46'), 123.5 + i * 3, 1, -164.28, 0); plane(1, 2, lam('#4c4a46'), 123.5 + i * 3, 4, -164.28, 0); glow(124.2 + i * 3, 5.3, -164.1, 0.9, '#fff0d0', i === 2 ? 0.5 : 0.25); }
  box(12.4, 0.12, 1.2, '#6c6860', 128, 2.95, -163.7);
  poles([[80.5, -162.1], [106, -162.1], [133.6, -162.1]]);
  lamp(104, -157.8, 0, -1, { h: 4.8, color: '#eef3e2', intensity: 46, dist: 15, pool: 4.6 });
  const cornerLamp = lamp(134.2, -157.6, 0, -1, { h: 5, color: '#fff0d2', intensity: 75, dist: 17, pool: 5.6, poolOpacity: 0.26 });
  mirror(134.4, -162.6);
  // 公園
  box(26, 0.06, 26, '#3c4636', 152.5, 0, -163);
  for (let i = 0; i < 9; i++) {
    const x = 141 + rnd(22), z = -175 + rnd(24);
    cyl(0.16, 2.4, '#3a2e25', x, 0, z);
    const c = new THREE.Mesh(new THREE.SphereGeometry(rnd(1.5, 2.3), 8, 7), lam('#22352a')); c.position.set(x, 3.6, z); scene.add(c);
  }
  for (let z = -176; z <= -150; z += 2) cyl(0.04, 1, '#4c5148', 139.4, 0, z);
  box(0.06, 0.06, 26, '#4c5148', 139.4, 0.95, -163);
  lamp(146, -160, 1, 0, { h: 4.4, color: '#e6f0ff', intensity: 40, dist: 14, pool: 4.5 });
  for (const sx of [0, 2.4]) { cyl(0.05, 2.2, '#8a3b2e', 149 + sx, 0, -164); }
  box(2.5, 0.06, 0.06, '#8a3b2e', 150.2, 2.2, -164);
  for (const sx of [0.7, 1.7]) { box(0.02, 1.6, 0.02, '#777', 149 + sx, 0.6, -164); box(0.4, 0.04, 0.2, '#5a4636', 149 + sx, 0.58, -164); }
  building(139, 170, -190, -177, 11); building(166, 180, -177, -148, 12); building(139, 170, -148, -136, 10);
  for (let x = 84; x < 131; x += 11) building(x - 5, x + 5, -176, -186, 7, 4);
  building(118, 139, -178, -196, 12);

  // ── 空 ──
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying vec3 vDir; void main(){ float h = clamp(vDir.y * 1.5 + 0.04, 0.0, 1.0); gl_FragColor = vec4(mix(hor, top, pow(h, 0.55)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(480, 24, 12), skyMat); scene.add(sky);
  const starPos = [];
  for (let i = 0; i < 260; i++) { const a = rnd(PI * 2), e = rnd(0.25, 1.4); starPos.push(Math.cos(a) * Math.cos(e) * 440, Math.sin(e) * 440, Math.sin(a) * Math.cos(e) * 440); }
  const starGeo = new THREE.BufferGeometry(); starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#cfd8ff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);
  const hemi = new THREE.HemisphereLight('#8f9bd0', '#3a3026', 1); scene.add(hemi);
  const moon = new THREE.DirectionalLight('#8ea2e8', 0.55); moon.position.set(-40, 80, 30); scene.add(moon);
  const fill = new THREE.PointLight('#ffe6cf', 2.4, 10, 1.5); scene.add(fill);
  // 相手の顔にだけ届く弱い光。顔の凹凸が夜道でも読めるようにする
  let bright = 2;
  const faceLight = new THREE.PointLight('#ffd9b4', 0.85, 5, 1.8); scene.add(faceLight);
  const lights = [];
  for (let i = 0; i < 6; i++) { const l = new THREE.PointLight('#fff', 0, 18, 1.7); scene.add(l); lights.push(l); }
  const SKY = [
    { t: 0, top: '#232a5c', hor: '#c9734f', fog: '#55414c', hemi: 1.5 },
    { t: 0.3, top: '#0c1029', hor: '#43314f', fog: '#1d1a29', hemi: 0.75 },
    { t: 0.55, top: '#04050d', hor: '#111528', fog: '#0b0c14', hemi: 0.62 },
    { t: 1, top: '#03040a', hor: '#0b0e1c', fog: '#08090f', hemi: 0.55 },
  ].map((k) => ({ ...k, top: new THREE.Color(k.top), hor: new THREE.Color(k.hor), fog: new THREE.Color(k.fog) }));

  // ── 人と車 ──
  const stranger = makeFigure({ kit: 'stranger', face: true, bag: true });
  scene.add(stranger.group);
  const coats = ['#ffffff', '#c9c4bc', '#9aa3b5', '#b3a08c', '#8d9a8c', '#a98f98'];
  const walkers = [];
  const addWalker = (o) => {
    const w = rnd() < 0.45; const f = makeFigure({ kit: w ? 'woman' : 'man', tint: pick(coats), hair: pick(['#3a3230', '#4a403a', '#5a5450']), bag: rnd() < 0.5 });
    scene.add(f.group); walkers.push({ f, ...o, t: rnd() });
  };
  for (let i = 0; i < 11; i++) addWalker({ x0: rnd(-1.5, -0.7), z0: -100, x1: rnd(-1.5, -0.7), z1: 44, speed: rnd(1.1, 1.5) });
  for (let i = 0; i < 6; i++) { const up = rnd() < 0.5; addWalker({ x0: rnd(-14, -12.6), z0: up ? -130 : 44, x1: rnd(-14, -12.6), z1: up ? 44 : -130, speed: rnd(1, 1.5) }); }
  for (let i = 0; i < 3; i++) addWalker({ x0: -1.3 - i * 0.5, z0: -37 + i * 0.4, x1: -1.3 - i * 0.5, z1: -37 + i * 0.4, speed: 0, yaw: -PI / 2 });
  addWalker({ x0: 72.8, z0: -190, x1: 72.8, z1: -96, speed: 1.2 });
  addWalker({ x0: 73.4, z0: -100, x1: 73.4, z1: -188, speed: 1.05 });
  addWalker({ x0: 73.1, z0: -188, x1: 73.1, z1: -98, speed: 0.95 });
  addWalker({ x0: 72.6, z0: -97, x1: 72.6, z1: -188, speed: 1.25 });
  for (const [x, sp] of [[72.8, 1.1], [73.3, 0.95]]) addWalker({ x0: x, z0: -168, x1: x, z1: -234, speed: sp });
  addWalker({ x0: 77.1, z0: -209, x1: 77.1, z1: -209, speed: 0, yaw: -PI / 2 });
  flushBits();
  const clerk = makeFigure({ kit: 'man', tint: '#ffffff' });
  clerk.group.position.set(77.3, 0, -124); clerk.group.rotation.y = -PI / 2 + 0.6; scene.add(clerk.group);
  { // 店のエプロン。体に沿う半筒で、相手のスーツ姿と見分けがつくようにする
    const cloth = new THREE.MeshLambertMaterial({ color: '#16291f', side: THREE.DoubleSide });
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.23, 0.5, 14, 1, true, -1.0, 2.0), cloth); skirt.position.set(0, 0.83, 0); skirt.scale.z = 0.86;
    const bib = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.2, 10, 1, true, -0.55, 1.1), cloth); bib.position.set(0, 1.18, 0); bib.scale.z = 0.95;
    clerk.group.add(skirt, bib);
  }
  const broom = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.3, 5), lam('#b08d57')); broom.position.set(0.12, -0.3, 0.25); broom.rotation.x = 0.5; clerk.parts.handR.add(broom);
  const grocer = makeFigure({ kit: 'woman', tint: '#a9b8a4' });
  grocer.group.position.set(77.6, 0, -98.5); grocer.group.rotation.y = PI * 0.8; scene.add(grocer.group);

  const pair = [makeFigure({ kit: 'woman', tint: '#d8c4b4', hair: '#3a3230' }), makeFigure({ kit: 'man', tint: '#8f9bb0', hair: '#3a3230' })];
  for (const f of pair) { f.group.visible = false; scene.add(f.group); }

  const cars = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group(), dir = i % 2 ? 1 : -1;
    const body = new THREE.Mesh(unit, lam(pick(['#2a2f3a', '#565a60', '#3a2326', '#8e8e8a']))); body.scale.set(1.75, 0.7, 4.2); body.position.y = 0.65;
    const cab = new THREE.Mesh(unit, lam('#15181d')); cab.scale.set(1.6, 0.6, 2.2); cab.position.set(0, 1.25, -0.2);
    g.add(body, cab);
    for (const sx of [-0.6, 0.6]) {
      const hl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: '#fff6d8', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); hl.scale.set(1.8, 1.8, 1); hl.position.set(sx, 0.7, 2.15); g.add(hl);
      const tl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: '#ff2a1a', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })); tl.scale.set(0.9, 0.9, 1); tl.position.set(sx, 0.75, -2.15); g.add(tl);
    }
    const beam = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({ map: glowMap, color: '#fff2cc', transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.rotation.x = -PI / 2; beam.scale.set(3, 6, 1); beam.position.set(0, 0.04, 6.5); g.add(beam);
    g.rotation.y = dir > 0 ? 0 : PI;
    scene.add(g); cars.push({ g, dir, x: dir > 0 ? -9.2 : -4.4, z: rnd(-140, 60), speed: rnd(9, 13) });
  }

  // ───────── 毎フレームの更新 ─────────
  const st = { glance: 0, chaseK: 0, stepK: 0, pairS: null, pairYaw: 0, zoom: 1, faceK: 0, leaveLat: 0, shift: 0, peer: 0, headYaw: 0, sYaw: null, strS: 0, strPos: new THREE.Vector3(), leaveS: null, bob: 0, time: 0, camYaw: null };
  // [距離0..1, 横(m), 前(m)] 相手の立ち位置。縮むほど、背後から真横、半歩前の視界の端へ
  const NEAR_P = [[0, 0.5, 0.75], [0.2, 0.72, 0.95], [0.35, 0.9, 1], [0.5, 1, 0.95], [0.62, 1.05, -0.5], [0.72, 1.08, -2.2], [1, 1.15, -3.9]];
  const NEAR_L = [[0, 0.52, 0.42], [0.2, 0.72, 0.45], [0.35, 0.9, 0.42], [0.5, 1, 0.4], [0.62, 1.05, -0.5], [0.72, 1.08, -2.2], [1, 1.15, -3.9]];
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const tmpC = new THREE.Color(), tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();

  // 商店街の立て看板
  let setSign; // 真相を知っているかで、看板の文を替える
  const sign = new THREE.Group(), signS = ZONE_START[2] + NOTICE.sign * ZONES[2].length;
  { const q = pathAt(signS); sign.position.set(q.x + q.dz * 1.05, 0, q.z - q.dx * 1.05); sign.rotation.y = Math.atan2(-q.dx, -q.dz) + 0.32; scene.add(sign);
    const wood = lam('#5b4028'), leg = (x, z, rx) => { const b = new THREE.Mesh(unit, wood); b.scale.set(0.035, 1.5, 0.035); b.position.set(x, 0.74, z); b.rotation.x = rx; sign.add(b); };
    for (const x of [-0.31, 0.31]) { leg(x, 0, 0); leg(x, -0.22, 0.28); }
    const board = (lines) => canvasTex(600, 860, (g, w, h) => {
      g.fillStyle = '#e9e2cf'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a2f28'; g.lineWidth = 8; g.strokeRect(20, 20, w - 40, h - 40); g.textAlign = 'center';
      lines.forEach((t, i) => { const top = i === 0, last = i === lines.length - 1; g.fillStyle = top ? '#8a2f28' : '#26242a'; g.font = `700 ${top ? 74 : last ? 32 : i === 2 || i === 3 ? 56 : 44}px ${FONT}`; g.fillText(t, w / 2, top ? 128 : 144 + i * 90 - (last ? 4 : 0)); });
    });
    const maps = [board(NOTICE.first), board(NOTICE.lines)], face = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.86), new THREE.MeshBasicMaterial({ map: maps[0], color: '#c9c0ae' }));
    setSign = (known) => { face.material.map = maps[+!!known]; }; face.position.set(0, 1.18, 0.025); sign.add(face);
    const back = new THREE.Mesh(unit, wood); back.scale.set(0.66, 0.92, 0.02); back.position.set(0, 1.18, 0.005); sign.add(back); }
  st.focus = 0;

  const home = makeHome({ scene, camera, stranger, faceLight, fill, lights, hemi, moon: moon });
  // 1秒ごとに速さを見て、重ければ画質を一段ずつ下げる（上げ直しはしない。行き来すると画面がちらつくため）
  const pace = { n: 0, t: 0, slow: 0, fps: 0 };
  function adapt(ms) {
    if (ms > 250) return; // 画面を離れていた時など
    pace.n++; pace.t += ms;
    if (pace.t < 1000) return;
    pace.fps = 1000 * pace.n / pace.t; pace.n = pace.t = 0;
    const set = (r) => { ratio = r; renderer.setPixelRatio(r); resize(); };
    if (pace.was) { // 下げても速くならないなら、原因は画質ではない（省電力の30コマ固定など）。戻して、もう触らない
      const was = pace.was; if (++pace.wait < 2) return;
      pace.was = 0; if (pace.fps < was.fps * 1.1) { pace.stop = true; set(was.ratio); return; }
    }
    pace.slow = pace.fps < 40 ? pace.slow + 1 : 0;
    if (!pace.stop && pace.slow >= 2 && ratio > 0.75) { pace.slow = pace.wait = 0; pace.was = { fps: pace.fps, ratio }; set(Math.max(0.75, ratio * 0.8)); }
  }
  // 途中で引っかからないよう、結末の部屋の描画も先に準備する
  function warm() { home.show(true); renderer.compile(scene, camera); home.show(false); }
  function updateHome(dt, v) { home.update(dt, v, canvas.clientWidth / canvas.clientHeight); renderer.render(scene, camera); }

  function update(dt, v) {
    home.leave();
    st.time += dt;
    const p = pathAt(v.s);
    st.bob += dt * cadence(v.speed);
    const bobY = Math.abs(Math.sin(st.bob)) * 0.035 * clamp(v.speed, 0, 1.9);
    camera.position.set(p.x, 1.56 + bobY, p.z);

    // 相手の位置: 距離が縮むほど、斜め後ろから真横へ寄ってくる
    const d = clamp(v.distance / 100, 0, 1);
    const K = camera.aspect < 1 ? NEAR_P : NEAR_L;
    let ki = 0; while (ki < K.length - 2 && d > K[ki + 1][0]) ki++;
    const kt = smooth(clamp((d - K[ki][0]) / (K[ki + 1][0] - K[ki][0]), 0, 1));
    let lat = lerp(K[ki][1], K[ki + 1][1], kt), back = -lerp(K[ki][2], K[ki + 1][2], kt) - st.peer * 0.12;
    // 話す時は半歩下がって、こちらへ向き直る
    back += Math.max(0, -back - 0.05) * v.look; lat = Math.max(lat, lerp(lat, 0.68, v.look));
    // 走って逃げている間は、すぐ後ろ
    st.chaseK += ((v.chase ? 1 : 0) - st.chaseK) * Math.min(1, dt * (v.chase ? 2.5 : 1.6));
    lat = lerp(lat, 0.35, st.chaseK); back = lerp(back, 1.15, st.chaseK);
    // 通行人の前では、連れのように並んで歩く
    lat = lerp(lat, 0.74, v.pairK); back = lerp(back, -1.3, v.pairK);
    // 返事を迷うと、半歩寄る
    st.stepK += (v.step - st.stepK) * Math.min(1, dt * (v.step > st.stepK ? 3.5 : 0.8));
    lat *= 1 - 0.28 * st.stepK; back *= 1 - 0.28 * st.stepK;
    // 別れ際だけは、正面で向き合う距離まで歩み寄る
    st.faceK = v.mode === 'walk' ? 0 : v.approach ? Math.min(1, st.faceK + dt / 1.8) : st.faceK;
    lat = lerp(lat, 0.7, smooth(st.faceK)); back = lerp(back, 1.25, smooth(st.faceK));
    const ox = stranger.group.position.x, oz = stranger.group.position.z;
    let q, sp;
    if (v.mode === 'leave') {
      if (st.leaveS == null) { st.leaveS = v.s - back; st.leaveLat = lat; }
      st.sYaw += wrap(Math.atan2(-pathAt(st.leaveS).dx, -pathAt(st.leaveS).dz) - st.sYaw) * Math.min(1, dt * 3);
      sp = 1.15; st.leaveS -= dt * sp; st.leaveLat += (0.2 - st.leaveLat) * Math.min(1, dt * 0.5);
      q = pathAt(st.leaveS);
      stranger.group.position.set(q.x - q.dz * st.leaveLat, 0, q.z + q.dx * st.leaveLat);
      stranger.group.rotation.y = st.sYaw;
    } else {
      st.leaveS = null;
      q = pathAt(v.s - back); sp = v.speed;
      stranger.group.position.set(q.x - q.dz * lat, 0, q.z + q.dx * lat);
      let yaw = Math.atan2(q.dx, q.dz) + 0.6 * v.look * smooth(clamp((0.62 - d) / 0.3, 0, 1));
      if (v.mode === 'face') yaw = Math.atan2(p.x - stranger.group.position.x, p.z - stranger.group.position.z);
      st.sYaw = st.sYaw == null ? yaw : st.sYaw + wrap(yaw - st.sYaw) * Math.min(1, dt * 4);
      stranger.group.rotation.y = st.sYaw;
    }
    if (v.mode === 'face' && dt > 0) sp = Math.min(1.3, Math.hypot(stranger.group.position.x - ox, stranger.group.position.z - oz) / dt);
    stranger.walk(dt, sp * (v.syncSteps ? 1 : 0.94));
    if (v.syncSteps) stranger.phase += wrap(st.bob - stranger.phase) * Math.min(1, dt * 2);
    // 首と上体。こちらが迷っているあいだ、横からのぞき込んでくる
    const sx = stranger.group.position.x, sz = stranger.group.position.z;
    const rel = wrap(Math.atan2(p.x - sx, p.z - sz) - stranger.group.rotation.y), side = rel >= 0 ? 1 : -1;
    const leaving = v.mode === 'leave';
    st.peer += ((leaving ? 0 : v.peer) - st.peer) * Math.min(1, dt * 2.2);
    const want = leaving ? 0 : clamp(rel, -1.4, 1.4) * v.gaze;
    st.headYaw += (want - st.headYaw) * Math.min(1, dt * (v.snapHead ? 14 : 5));
    stranger.spine.rotation.x = st.peer * 0.24;
    stranger.spine.rotation.z = -side * st.peer * 0.2;
    stranger.head.rotation.y = st.headYaw - stranger.spine.rotation.y;
    stranger.head.rotation.z = -side * st.peer * 0.34 + Math.sin(st.time * 0.7) * 0.03 * (1 - v.unease);
    stranger.head.rotation.x = -st.peer * 0.1 + (v.talking ? Math.sin(st.time * 5.2) * 0.035 * (1 - v.unease) : 0);
    const shown = Math.max(v.reveal, v.faceLit); stranger.shade.reveal.value = shown; bright += ((v.sunny ? 2 : v.stare ? 2.1 : 1) - bright) * Math.min(1, dt * (v.stare ? 2.5 : 0.8)); faceLight.intensity = 1.5 * shown * bright;
    stranger.face(dt, { ...v.face, talking: v.talking, px: (rel - st.headYaw) * v.gaze, py: clamp((stranger.eyeY - 1.58) / Math.max(0.6, Math.hypot(p.x - sx, p.z - sz)), -0.2, 0.25) });
    faceLight.position.set(p.x + (sx - p.x) * 0.25 + (sz - p.z) * 0.35, 1.95, p.z + (sz - p.z) * 0.25 - (sx - p.x) * 0.35);

    // カメラの向き
    const ahead = pathAt(v.s + 2.2);
    const fwdYaw = Math.atan2(-ahead.dx, -ahead.dz);
    const strYaw = Math.atan2(-(sx - p.x), -(sz - p.z));
    // 前を向いて歩いている間も、近い相手は視界の端に入る。遠いうちは映らず、縮むほど肩、横顔の順に入ってくる
    const halfH = Math.atan(Math.tan(camera.fov * PI / 360) * camera.aspect), off = wrap(strYaw - fwdYaw);
    const edge = halfH * lerp(1.5, 0.72, clamp((0.66 - d) / 0.5, 0, 1));
    const aside = v.pairK > 0.02 ? off * 0.42 * v.pairK : v.mode === 'walk' ? Math.sign(off) * clamp(Math.abs(off) - edge, 0, 0.48 * smooth(clamp((0.68 - d) / 0.16, 0, 1))) : 0;
    const target = fwdYaw + lerp(aside * (1 - st.chaseK), off, v.look);
    st.camYaw = st.camYaw == null ? target : st.camYaw + wrap(target - st.camYaw) * Math.min(1, dt * 3.2);
    camera.rotation.y = st.camYaw + v.userYaw + st.pairYaw + (st.glance += (v.glance - st.glance) * Math.min(1, dt * 2.6));
    camera.rotation.x = v.userPitch - 0.02 + v.look * 0.03;
    st.focus += ((v.focus || 0) - st.focus) * Math.min(1, dt * 2.2);
    if (st.focus > 0.004) { // 看板へ目が留まる
      const dx = sign.position.x - p.x, dz = sign.position.z - p.z, f = smooth(clamp(st.focus, 0, 1));
      camera.rotation.y += wrap(Math.atan2(-dx, -dz) - camera.rotation.y) * f;
      camera.rotation.x += (Math.atan2(1.16 - camera.position.y, Math.hypot(dx, dz)) - camera.rotation.x) * f;
    }
    fill.position.set(p.x, 1.7, p.z);

    // 笑って通り過ぎる2人連れ。v.pair は始まってからの秒数(null で不在)
    if (v.pair == null) { st.pairS = null; st.pairYaw *= 1 - Math.min(1, dt * 2); for (const f of pair) f.group.visible = false; } else {
      if (st.pairS == null) st.pairS = v.s + 11.5;
      st.pairS -= dt * 1.15;
      let near = 9;
      pair.forEach((f, i) => {
        const g = pathAt(st.pairS + i * 0.12), l = lerp(-0.68, 0.12, smooth(clamp((st.pairS - v.s - 2) / 4, 0, 1))) - i * 0.56;
        f.group.visible = true; f.group.position.set(g.x - g.dz * l, 0.12, g.z + g.dx * l);
        const back2 = Math.atan2(-g.dx, -g.dz); f.group.rotation.y = back2; f.walk(dt, 1.15);
        const dx = p.x - f.group.position.x, dz = p.z - f.group.position.z, gapP = Math.hypot(dx, dz);
        // こちらを見て、笑って、顔を見合わせる
        const toYou = clamp(wrap(Math.atan2(dx, dz) - back2), -1, 1), toEach = i ? -1.1 : 1.1;
        f.head.rotation.y += ((v.pair > 3.4 ? toEach : v.pair > 0.8 ? toYou : 0) - f.head.rotation.y) * Math.min(1, dt * 5);
        f.head.rotation.x = v.pair > 2 && v.pair < 5 ? Math.sin(v.pair * 9 + i) * 0.05 - 0.05 : 0;
        if (!i) near = st.pairS > v.s ? gapP : 0;
      });
      const wantY = near ? clamp(wrap(Math.atan2(-(pair[0].group.position.x - p.x), -(pair[0].group.position.z - p.z)) - st.camYaw), -0.2, 0.2) * 0.25 : 0;
      st.pairYaw += (wantY - st.pairYaw) * Math.min(1, dt * 2.5);
    }

    // 顔を見せる間だけ、遠い相手にはゆっくり目が寄る
    const gap = Math.hypot(p.x - sx, p.z - sz);
    st.zoom += (1 + (leaving ? 0 : v.reveal) * (clamp(gap / 1.9, 1, 1.8) - 1) - 0.14 * v.pairK + (v.meet || 0) * v.look * v.look * (camera.aspect < 1 ? 1.5 : 1.9) + (v.focus || 0) * (camera.aspect < 1 ? 3 : 3.4) - st.zoom) * Math.min(1, dt * 2.2);
    camera.fov = 2 * Math.atan(Math.tan(baseFov() * PI / 360) / st.zoom) * 180 / PI; camera.updateProjectionMatrix();

    // 空と霧
    const t = clamp(v.s / PATH_LENGTH, 0, 1);
    let i = 0; while (i < SKY.length - 2 && t > SKY[i + 1].t) i++;
    const a = SKY[i], b = SKY[i + 1], k = smooth(clamp((t - a.t) / (b.t - a.t), 0, 1));
    skyMat.uniforms.top.value.lerpColors(a.top, b.top, k);
    skyMat.uniforms.hor.value.lerpColors(a.hor, b.hor, k);
    scene.fog.color.lerpColors(a.fog, b.fog, k);
    hemi.intensity = lerp(a.hemi, b.hemi, k);
    stars.material.opacity = clamp((t - 0.2) * 2.5, 0, 0.8);
    sky.position.copy(camera.position); stars.position.copy(camera.position);

    // 近い光源から順に実ライトを割り当てる
    flick.s.k = Math.sin(st.time * 31) > 0.86 || Math.sin(st.time * 2.3) > 0.94 ? 0.25 : 1;
    flick.g1.material.opacity = 0.7 * flick.s.k; flick.p.material.opacity = 0.16 * flick.s.k;
    if (v.lampDim != null) { cornerLamp.s.k = v.lampDim; cornerLamp.g1.material.opacity = 0.75 * v.lampDim; cornerLamp.p.material.opacity = 0.26 * v.lampDim; }
    for (const s of sources) s.dd = Math.hypot(s.x - p.x, s.z - p.z);
    sources.sort((m, n) => m.dd - n.dd);
    lights.forEach((l, j) => {
      const s = sources[j];
      l.position.set(s.x, s.y, s.z); l.color.copy(s.color); l.distance = s.dist;
      l.intensity = s.intensity * s.k * (1 - smooth(clamp((s.dd - 20) / 12, 0, 1)));
    });
    for (const m of tvWindows) m.color.copy(tmpC.set('#9fc4e8')).multiplyScalar(0.7 + 0.3 * Math.sin(st.time * 5 + Math.sin(st.time * 13) * 2));
    sig.material.color.set(Math.floor(st.time / 14) % 2 ? '#2fd27a' : '#ff3b30');
    barber.rotation.y = st.time * 1.5;

    for (const w of walkers) {
      if (w.speed) {
        const len = Math.hypot(w.x1 - w.x0, w.z1 - w.z0);
        w.t = (w.t + dt * w.speed / len) % 1;
        w.f.group.position.set(lerp(w.x0, w.x1, w.t), 0, lerp(w.z0, w.z1, w.t));
        w.f.group.rotation.y = Math.atan2(w.x1 - w.x0, w.z1 - w.z0);
        w.f.walk(dt, w.speed);
      } else { w.f.group.position.set(w.x0, w.x0 < 3 ? 0.12 : 0, w.z0); w.f.group.rotation.y = w.yaw; }
      if (w.z0 > -140 && w.x0 < 3 && w.speed) w.f.group.position.y += 0.12;
    }
    clerk.parts.armR.rotation.x = -0.5 + Math.sin(st.time * 2.2) * 0.25;
    clerk.parts.armR.rotation.z = Math.sin(st.time * 2.2) * 0.12; clerk.parts.elbowR.rotation.x = -0.5;
    for (const c of cars) { c.z += c.dir * c.speed * dt; if (c.z > 80) c.z = -150; if (c.z < -150) c.z = 80; c.g.position.set(c.x, 0, c.z); }

    for (const w of walkers) w.f.group.visible = Math.hypot(w.f.group.position.x - p.x, w.f.group.position.z - p.z) < 55;

    // 構図: 相手を見ている間、両目が字幕より上の空き(v.frameTop〜v.frameBottom, px)の中央に来るよう画面をずらす
    const W = canvas.clientWidth, H2 = canvas.clientHeight;
    camera.clearViewOffset(); camera.updateMatrixWorld();
    let want2 = 0;
    if (v.look > 0.3 && !leaving) {
      stranger.group.updateMatrixWorld(true);
      stranger.eyePos(tmpV); const chin = tmpV2.copy(tmpV); chin.y -= 0.14;
      const inView = tmpV3.copy(tmpV).applyMatrix4(camera.matrixWorldInverse).z < -0.15;
      if (inView) {
        const ey = (1 - tmpV.project(camera).y) * H2 / 2, cy = (1 - chin.project(camera).y) * H2 / 2;
        const mid = (v.frameTop + v.frameBottom) / 2;
        want2 = Math.max(ey - mid, cy - (v.frameBottom - 10)) * clamp((v.look - 0.3) / 0.35, 0, 1);
        want2 = clamp(want2, -H2 * 0.1, H2 * 0.4);
      }
    }
    st.shift += (want2 - st.shift) * Math.min(1, dt * 5);
    if (Math.abs(st.shift) > 0.5) camera.setViewOffset(W, H2, 0, st.shift, W, H2);
    renderer.render(scene, camera);
    // pan: 足音の左右。chin/brow: 顔の画面上の位置(px, 検証用)
    camera.updateMatrixWorld(); stranger.group.updateMatrixWorld(true);
    stranger.eyePos(tmpV); tmpV2.copy(tmpV).setY(tmpV.y - 0.13); const ey = (1 - tmpV.project(camera).y) * H2 / 2;
    return { pan: Math.sin(-wrap(strYaw - camera.rotation.y)) * lerp(1, 0.6, d), eyeX: (tmpV.x + 1) * W / 2, eyeY: ey, chinY: (1 - tmpV2.project(camera).y) * H2 / 2, front: tmpV.z < 1 };
  }
  function baseFov() { return canvas.clientWidth < canvas.clientHeight ? 78 : 62; }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = baseFov();
    camera.updateProjectionMatrix();
  }
  resize();
  // 店の人が後ろになる時は、少し先に立ち直させる（こちらは彼のほうを向いていて見えない）
  const meetClerk = (at) => { if (at == null) { clerk.group.position.z = -124; return; } const z = -90 - (at - ZONE_START[2]); if (clerk.group.position.z > z - 2.5) clerk.group.position.z = z - 5; };
  return { setSign, adapt, warm, stats: () => ({ fps: Math.round(pace.fps), ratio: +ratio.toFixed(2), tris: renderer.info.render.triangles, calls: renderer.info.render.calls }), updateHome, prepareHome: home.prepare, noticeHome: home.notice, meetClerk, update, resize, ZONES };
}
