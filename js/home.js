// 帰り着いた玄関。街から離れた所に置いた小部屋で、最後の場面だけに使う。
import * as THREE from '../lib/three.module.min.js';

const PI = Math.PI, OX = 400, OZ = 400, W = 1.9, LEN = 4.4, H = 2.5;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const HAND = '"Shiriai Hand", "Zen Kaku Gothic New", sans-serif'; // fonts/hand.woff2 は使う文字だけを抜き出したもの。文面を変えたら tools/hand_font.sh で作り直す
// 人が書いた字に見せる。1文字ごとに大きさ・傾き・高さ・太さを変え、行は少しずつ右上がりに。seed が同じなら毎回同じ字になる
export function pen(c, text, x, y, size, { align = 'left', seed = 1, rise = -0.012, weight = 1 } = {}) {
  let q = seed * 9301 + text.length * 49297; const rnd = () => { q = (q * 9301 + 49297) % 233280; return q / 233280 - 0.5; };
  const glyphs = [...text].map((ch) => {
    const z = size * (/[ぁ-んァ-ヶ]/.test(ch) ? 0.93 : /[一-龠]/.test(ch) ? 1.08 : 1) * (1 + rnd() * 0.16); c.font = `${z.toFixed(1)}px ${HAND}`;
    return { ch, z, w: ch === ' ' ? size * 0.4 : c.measureText(ch).width * (0.93 + rnd() * 0.09) };
  });
  const all = glyphs.reduce((n, g) => n + g.w, 0); let at = align === 'center' ? -all / 2 : align === 'right' ? -all : 0, sway = 0, press = 0;
  c.save(); c.translate(x, y); c.rotate(rise + rnd() * 0.008); c.textAlign = 'center'; c.lineJoin = c.lineCap = 'round'; c.strokeStyle = c.fillStyle;
  for (const g of glyphs) {
    sway = sway * 0.6 + rnd() * size * 0.07; press = press * 0.75 + rnd() * 0.35;
    c.save(); c.translate(at + g.w / 2, sway); c.transform(1, rnd() * 0.05, -0.03 + rnd() * 0.12, 0.97 + rnd() * 0.1, 0, 0); c.rotate(rnd() * 0.1);
    c.font = `${g.z.toFixed(1)}px ${HAND}`; c.globalAlpha = Math.min(1, 0.92 + press * 0.12); c.lineWidth = size * (0.026 + press * 0.012) * weight; c.fillText(g.ch, 0, 0); c.strokeText(g.ch, 0, 0); c.restore();
    at += g.w;
  }
  c.restore(); return all;
}

function tex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const LETTER = ['さっき 隣を歩いていた人は', 'あなたの夫です。', '', 'あなたは 毎日、彼を忘れます。', 'こわがらせないように', '「知り合いのふり」を', 'してくれています。'];
// 2回目からは、前の日に何と言ったかが書き足されている
const PS = {
  welcome: ['きのうは「おかえり」と 言えました。', '彼は うつむいて、それから 笑いました。'],
  who: ['きのうは「どちら様」と 言いました。', 'きょうは、おかえりと 言えますように。'],
  shut: ['きのうは ドアを 押さえました。', 'きょうは、開けられますように。'],
};
const CAPS = ['はじめて会った日', '結婚式', '引っ越しの夜', '新婚旅行', 'わすれはじめた日', 'きのう'];
const MEMOS = ['この人は\nこわくない', '鍵は\n彼も持っている', '名前を聞くと\n少し 泣く', '毎晩 むかえに\n来てくれる', '「だれ?」と\n言わないこと'];

export function makeHome({ scene, camera, stranger, faceLight, fill, lights, hemi, moon }) {
  const g = new THREE.Group(); g.position.set(OX, 0, OZ); g.visible = false; scene.add(g);
  const lam = (c, o) => new THREE.MeshLambertMaterial({ color: c, ...o });
  const box = (w, h, d, m, x, y, z, parent = g) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); parent.add(b); return b; };
  const wall = lam('#b9ab95'), wood = lam('#6b4a31'), steel = lam('#39424a'), metal = new THREE.MeshStandardMaterial({ color: '#b8b2a6', roughness: 0.4, metalness: 0.5 });
  box(W + 0.4, 0.1, LEN, wood, 0, -0.05, LEN / 2); box(W + 0.4, 0.1, LEN, lam('#a89d8c'), 0, H + 0.05, LEN / 2);
  box(0.1, H, LEN, wall, -W / 2 - 0.05, H / 2, LEN / 2); box(0.1, H, LEN, wall, W / 2 + 0.05, H / 2, LEN / 2); box(W, H, 0.1, wall, 0, H / 2, LEN + 0.05);
  for (const x of [-W / 2 + 0.01, W / 2 - 0.01]) box(0.02, 0.1, LEN, wood, x, 0.05, LEN / 2);
  // 玄関のドアと枠。取っ手側を軸に、外へ開く
  const DW = 0.92, DH = 2.08;
  for (const x of [-1, 1]) box((W - DW) / 2, H, 0.1, wall, x * (W + DW) / 4, H / 2, -0.05);
  box(DW, H - DH, 0.1, wall, 0, (H + DH) / 2, -0.05);
  for (const x of [-1, 1]) box(0.05, DH, 0.14, wood, x * (DW / 2 + 0.025), DH / 2, -0.05);
  const door = new THREE.Group(); door.position.set(DW / 2, 0, -0.05); g.add(door);
  box(DW, DH, 0.05, steel, -DW / 2, DH / 2, 0, door);
  box(0.03, 0.16, 0.05, metal, -DW + 0.09, 1.0, 0.04, door); box(0.13, 0.025, 0.03, metal, -DW + 0.14, 1.02, 0.08, door);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.02, 20), metal); plate.rotation.x = PI / 2; plate.position.set(-DW + 0.09, 1.26, 0.035); door.add(plate);
  const knob = box(0.018, 0.062, 0.03, metal, -DW + 0.09, 1.26, 0.055, door);
  const eye = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.02, 12), metal); eye.rotation.x = PI / 2; eye.position.set(-DW / 2, 1.5, 0.03); door.add(eye);
  // 外の廊下
  const out = lam('#6d675f'); box(6, 3.2, 0.1, out, 0, 1.4, -2.6); box(6, 0.1, 2.6, lam('#4b4844'), 0, -0.05, -1.35); box(6, 0.1, 2.6, out, 0, 2.7, -1.35);
  box(6, 0.05, 0.14, lam('#8b857c'), 0, 1.05, -2.5);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 10), new THREE.MeshBasicMaterial({ color: '#fff0cf' })); bulb.position.set(0, H - 0.06, 2.5); g.add(bulb);

  // 壁の写真と貼り紙。中身は、書体と写真の読み込みを待って描く
  const paper = []; let letter = null;
  const pin = (t, w, h, x, y, z, ry, rz) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: t })); m.position.set(x, y, z); m.rotation.set(0, ry, rz); g.add(m); paper.push(m); return m; };
  let ready = null;
  function prepare(last) {
    return (ready ??= pinAll()).then(() => write(last));
  }
  function pinAll() {
    return (async () => {
      const img = new Image(); img.src = 'people/album.jpg';
      const font = document.fonts?.load(`40px "Shiriai Hand"`, LETTER.join('') + CAPS.join('') + MEMOS.join('') + Object.values(PS).flat().join('') + '―わたしより');
      await Promise.race([Promise.allSettled([img.decode(), font]), new Promise((r) => setTimeout(r, 8000))]);
      const photo = CAPS.map((cap, i) => tex(256, 304, (c) => {
        c.fillStyle = '#f1ece0'; c.fillRect(0, 0, 256, 304);
        if (img.naturalWidth) c.drawImage(img, i * 300, 0, 300, 300, 14, 14, 228, 228);
        c.fillStyle = '#2b2a33'; pen(c, cap, 128, 282, 26, { align: 'center', seed: i + 2 });
      }));
      const memo = MEMOS.map((t, k) => tex(256, 200, (c) => {
        c.fillStyle = '#e8d27c'; c.fillRect(0, 0, 256, 200); c.fillStyle = '#2b2a33'; 
        t.split('\n').forEach((l, i, a) => pen(c, l, 128, 112 + (i - (a.length - 1) / 2) * 50, 34, { align: 'center', seed: k * 3 + i + 11, weight: 1.5 }));
      }));
      let n = 0; const rot = () => Math.sin(++n * 7.3) * 0.09;
      const end = LEN - 0.012;
      // 正面。まん中の貼り紙を、写真が囲む
      for (const [x, y, k] of [[-0.72, 0.62, 2], [0.7, 0.6, 1], [-0.24, 0.55, 5], [0.24, 0.58, 3], [-0.74, 2.22, 3], [0.74, 2.2, 5], [-0.76, 1.66, 4], [0.77, 1.7, 0], [-0.74, 1.14, 5], [0.75, 1.16, 2], [-0.26, 2.2, 0], [0.24, 2.23, 2], [-0.42, 1.74, 1], [0.43, 1.72, 3], [-0.41, 1.2, 0], [0.42, 1.18, 4], [0, 1.05, 5]]) pin(photo[k], 0.44, 0.522, x, y, end - n * 0.0006, PI, rot() * 1.4);
      [[-0.3, 1.98, 0], [0.26, 1.95, 1], [-0.27, 0.92, 2], [0.29, 0.9, 3]].forEach(([x, y, k]) => pin(memo[k], 0.2, 0.156, x, y, end - 0.012 - n * 0.0006, PI, rot()));
      for (const side of [-1, 1]) for (let i = 0; i < 9; i++) pin(i % 4 === 3 ? memo[(i + (side > 0 ? 2 : 0)) % 5] : photo[(i * 2 + (side > 0 ? 1 : 0) + (i > 4 ? 1 : 0)) % 6], i % 4 === 3 ? 0.2 : 0.34, i % 4 === 3 ? 0.156 : 0.404, side * (W / 2 - 0.012), [2, 1.5, 1.02][i % 3] + rot() * 0.5, 4.1 - Math.floor(i / 3) * 0.5 - rot(), -side * PI / 2, rot());
    })();
  }
  function write(last) {
    const add = PS[last] || [], gap = add.length ? 74 : 82, h = 760 + (add.length ? 110 : 0); ps = add.length > 0;
    if (letter) { g.remove(letter); letter.material.map.dispose(); letter.material.dispose(); letter.geometry.dispose(); }
    letter = pin(tex(640, h, (c) => {
      c.fillStyle = '#f7f3e8'; c.fillRect(0, 0, 640, h); c.strokeStyle = 'rgba(80,110,150,.22)'; for (let y = 116; y < h - 20; y += gap) { c.beginPath(); c.moveTo(36, y); c.lineTo(604, y); c.stroke(); }
      c.fillStyle = '#23222b'; LETTER.forEach((l, i) => l && pen(c, l, 48 + [0, 5, 0, -3, 6, 1, 8][i], 106 + i * gap, i === 1 ? 62 : 42, { seed: i + 3, weight: i === 1 ? 1.5 : 1.1 }));
      c.lineWidth = 3; c.lineCap = 'round'; c.strokeStyle = c.fillStyle; c.beginPath(); c.moveTo(56, 124 + gap); c.quadraticCurveTo(250, 113 + gap, 462, 117 + gap); c.stroke(); // 「夫です」に、手で引いた線
      pen(c, '― わたしより', 594, 106 + 7.4 * gap, 37, { align: 'right', seed: 21, weight: 1.1 });
      c.fillStyle = '#2f4a86'; add.forEach((l, i) => pen(c, l, 48, 106 + (8.45 + i * 0.8) * gap, 32, { seed: i + 31, weight: 1.1 }));
    }), 0.36, 0.36 * h / 640, 0, 1.54, LEN - 0.042, PI, 0.012);
  }

  const act = { t: 0, step: 0, bow: 0, sigh: 0, gazeY: 0, air: 1, close: 0 };
  let ps = false; // 貼り紙に書き足しがあるか
  const cam = { yaw: PI, z: 1.7, pitch: 0, up: 0 };
  function update(dt, v, aspect) {
    g.visible = true;
    if (v.cut) { v.cut = false; Object.assign(act, { step: 0, bow: v.bow, sigh: 0, gazeY: v.gazeY, air: 1, close: 0 }); cam.yaw = PI; cam.z = 1.7; cam.pitch = 0; cam.up = 0; }
    // v.view: 'dark' 暗い廊下 / 'letter' 貼り紙 / 'door' ドア / 'him' 開いたドアの彼
    const portrait = aspect < 1, near = portrait ? 0.62 : 0.56;
    const to = { dark: [PI, portrait ? 1.7 : 2, 0], letter: [PI, LEN - near - (ps ? 0.05 : 0), ps ? -0.05 : -0.02, portrait ? (ps ? 0.07 : 0) : 0.04], door: [0, 2.3, -0.09, portrait ? 0 : 0.1], him: [0, portrait ? 0.5 : 0.55, 0, portrait ? 0.07 : 0.2] }[v.view];
    const k = Math.min(1, dt * (v.view === 'letter' ? 1.8 : 2.4));
    cam.yaw += (to[0] - cam.yaw) * k; cam.z += (to[1] - cam.z) * k; cam.pitch += (to[2] - cam.pitch) * k; cam.up += ((to[3] || 0) - cam.up) * k;
    camera.clearViewOffset(); camera.position.set(OX, 1.56, OZ + cam.z); camera.rotation.set(cam.pitch, cam.yaw, 0);
    act.close += ((v.close || 0) - act.close) * Math.min(1, dt * 0.9); camera.fov = (portrait ? 74 : 58) - (portrait ? 28 : 16) * act.close; camera.setViewOffset(1000 * aspect, 1000, 0, 1000 * cam.up, 1000 * aspect, 1000); // 文字の分だけ、絵を上へずらす
    door.rotation.y = lerp(0, 1.75, smooth(v.door)); knob.rotation.z = lerp(PI / 2, 0, v.lock);
    bulb.material.color.set(v.light > 0.3 ? '#fff0cf' : '#2a2622');
    lights.forEach((l) => { l.intensity = 0; });
    const put = (l, c, x, y, z, i) => { l.color.set(c); l.distance = 9; l.intensity = i; l.position.set(OX + x, y, OZ + z); };
    put(lights[0], '#ffdcae', 0, H - 0.35, 2.5, 7 * v.light); put(lights[1], '#cfd8ff', 0.5, 2.2, -1.2, 6 * v.door);
    hemi.intensity = 0.012 + 0.6 * v.light; moon.intensity = 0; fill.position.set(OX, 1.7, OZ + cam.z); fill.intensity = 0.03 + 0.5 * v.light;
    stranger.group.visible = v.door > 0.01;
    // 息づかいと、うつむき。固まっている間(still)は、息も止まる
    const e = (key, to, sp) => (act[key] += (to - act[key]) * Math.min(1, dt * sp));
    act.t += dt; e('step', v.step, 1.6); e('bow', v.bow, 3); e('sigh', v.sigh, 1.8); e('gazeY', v.gazeY, 5); e('air', v.still ? 0 : 1, 6);
    const breath = Math.sin(act.t * 1.7) * act.air * (1 + v.tremble), shiver = v.tremble * Math.sin(act.t * 23) * Math.sin(act.t * 3.1);
    stranger.group.position.set(OX + v.himX + Math.sin(act.t * 0.6) * 0.008 * act.air, 0, OZ - 0.62 + 0.2 * act.step); stranger.group.rotation.y = v.himTurn;
    stranger.walk(dt, v.himWalk); stranger.spine.rotation.x = breath * 0.012 + act.sigh * 0.07 + shiver * 0.004; stranger.spine.rotation.z = 0;
    stranger.head.rotation.set(act.bow - breath * 0.008, 0, Math.sin(act.t * 0.5) * 0.02 + act.bow * 0.1); stranger.shade.reveal.value = 1;
    stranger.face(dt, { ...v.face, press: (v.face.press || 0) + shiver * 0.12, talking: v.talking, px: 0, py: -act.gazeY });
    faceLight.intensity = 2 * v.door; faceLight.position.set(OX + 0.35, 1.85, OZ + 0.35);
  }
  // 街へ戻る前に、共用の明かりと人物を元に戻す
  const FILL = fill.intensity, MOON = moon.intensity;
  function leave() { if (!g.visible) return; g.visible = false; stranger.group.visible = true; fill.intensity = FILL; moon.intensity = MOON; stranger.head.rotation.set(0, 0, 0); }
  return { prepare, update, leave, show: (on) => { g.visible = on; } };
}
