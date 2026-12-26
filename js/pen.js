// 手書きの字。書体は使わず、書き順の線をペンでなぞるように一画ずつ描く。
import { STROKES } from './strokes.js';
const MARKS = { // 書き順データにない記号
  '「': [[62, 14, 40, 13, 39, 34, 40, 55]], '」': [[60, 52, 61, 74, 60, 95, 38, 95]], '、': [[22, 80, 29, 86, 34, 95]], '。': [[30, 80, 21, 84, 22, 94, 31, 96, 37, 88, 31, 80, 27, 81]],
  '―': [[8, 55, 35, 52, 65, 54, 98, 51]], '?': [[32, 30, 42, 15, 62, 15, 70, 30, 60, 46, 50, 56, 50, 70], [50, 88, 51, 91, 50, 92]],
};
const mix = (a, b, t) => a + (b - a) * t;

// 1本の線。書き始めに力が入り、終わりは抜ける
function line(c, p, w, press, lift) {
  const n = p.length; if (n < 2) return;
  for (let i = 0; i < n - 1; i++) {
    const t = i / (n - 1), a = i ? [(p[i - 1][0] + p[i][0]) / 2, (p[i - 1][1] + p[i][1]) / 2] : p[0], b = i < n - 2 ? [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2] : p[n - 1];
    c.lineWidth = Math.max(0.5, w * press * (t < 0.15 ? 1.18 : 1) * (t > 0.6 ? mix(1, lift, (t - 0.6) / 0.4) : 1) * (0.94 + 0.12 * Math.sin(i * 1.7 + n)));
    c.beginPath(); c.moveTo(a[0], a[1]); c.quadraticCurveTo(p[i][0], p[i][1], b[0], b[1]); c.stroke();
  }
}

// seed が同じなら毎回同じ字。messy が大きいほど急いで書いた字になる
export function pen(c, text, x, y, size, { align = 'left', seed = 1, rise = -0.012, weight = 1, messy = 1 } = {}) {
  let q = (seed * 7919 + text.length * 104729) % 233280; const rnd = () => { q = (q * 9301 + 49297) % 233280; return q / 233280 - 0.5; };
  for (let i = 0; i < 5; i++) rnd();
  let at = 0, sway = 0, press = 0, grow = 0; const glyphs = [];
  for (const ch of text) {
    if (ch === ' ') { at += size * (0.3 + rnd() * 0.14); continue; }
    const raw = STROKES[ch] || MARKS[ch]; if (!raw) continue;
    const kana = /[ぁ-んァ-ヶ]/.test(ch), mark = !STROKES[ch];
    grow = grow * 0.5 + rnd() * 0.16 * messy; const k = size / 109 * (kana ? 0.86 : mark ? 0.9 : 1.04) * (1 + grow);
    const slant = -0.09 + rnd() * 0.13 * messy, tilt = rnd() * 0.11 * messy, wide = 0.95 + rnd() * 0.16 * messy;
    sway = sway * 0.55 + rnd() * size * 0.1 * messy; press = press * 0.7 + rnd() * 0.3;
    const strokes = raw.map((s) => {
      const ox = rnd() * 7 * messy, oy = rnd() * 7 * messy, turn = rnd() * 0.13 * messy, len = 1 + rnd() * 0.16 * messy, bend = rnd() * 5 * messy; let p = [];
      const n = s.length / 2;
      for (let i = 0; i < n; i++) { const t = i / (n - 1), dx = (s[i * 2] - s[0]) * len, dy = (s[i * 2 + 1] - s[1]) * len; p.push([s[0] + ox + dx * Math.cos(turn) - dy * Math.sin(turn), s[1] + oy + dx * Math.sin(turn) + dy * Math.cos(turn) + Math.sin(t * Math.PI) * bend]); }
      for (let r = 0; r < 2; r++) p = p.map((v, i) => (i && i < n - 1 ? [0, 1].map((m) => (p[i - 1][m] + v[m] * 1.6 + p[i + 1][m]) / 3.6) : v)); // 角を丸める
      return p.map(([a, b]) => { const u = (a - 54) * wide, v = b - 54; return [(u - v * slant) * k, (v + u * tilt) * k]; });
    });
    const xs = strokes.flat().map((p) => p[0]), lo = Math.min(...xs), hi = Math.max(...xs);
    glyphs.push({ strokes, dx: at - lo, dy: sway, press: 1 + press, kana, last: raw.length });
    at += hi - lo + size * (0.12 + rnd() * 0.09 * messy) * (mark ? 1.6 : 1);
  }
  c.save(); c.translate(x - (align === 'center' ? at / 2 : align === 'right' ? at : 0), y - size * 0.36); c.rotate(rise + rnd() * 0.01);
  c.lineCap = c.lineJoin = 'round'; c.strokeStyle = c.fillStyle; const w = size * 0.062 * weight; let prev = null;
  for (const g of glyphs) {
    g.strokes.forEach((s, i) => {
      const p = s.map(([a, b]) => [a + g.dx, b + g.dy]), a = prev, b = p[0];
      if (a && Math.hypot(b[0] - a[0], b[1] - a[1]) < size * (i ? 0.5 : 0.34) && rnd() + 0.5 < (i ? 0.42 : g.kana ? 0.2 : 0) * messy) { // ペンが紙から離れきらず、薄くつながる
        line(c, [a, [mix(a[0], b[0], 0.4) + size * 0.03, mix(a[1], b[1], 0.35)], [mix(a[0], b[0], 0.75), mix(a[1], b[1], 0.8)], b], w * 0.42, g.press, 0.8);
      }
      line(c, p, w, g.press * (1 + rnd() * 0.2), 0.35 + (rnd() + 0.5) * 0.5); prev = p[p.length - 1];
    });
  }
  c.restore(); return at;
}

// 書き損じを、ぐしゃぐしゃと消した跡
export function scribble(c, x, y, w, h, seed = 1) {
  c.save(); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = c.fillStyle; c.lineWidth = 2.3; c.beginPath(); c.moveTo(x, y + h / 2);
  for (let i = 1; i < 22; i++) { const t = i / 21; c.lineTo(x + w * (t * 0.86 + 0.14 * Math.sin(i * 2.4 + seed)), y + (i % 2 ? 0.08 : 0.92) * h + Math.sin(i * 5.1 + seed) * h * 0.14); } c.stroke();
  c.beginPath(); c.moveTo(x - 3, y + h * 0.6); c.bezierCurveTo(x + w * 0.4, y + h * 0.2, x + w * 0.5, y + h * 0.9, x + w + 6, y + h * 0.4); c.stroke(); c.restore();
}
