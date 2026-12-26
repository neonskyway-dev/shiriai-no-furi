// 人物。people/*.js(tools/build_people.py が生成、元は MakeHuman の CC0 データ)を組み立てて動かす。
import * as THREE from '../lib/three.module.min.js';

const PI = Math.PI;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// 歩く速さ → 足の回転(rad/秒)。走っても足がばたつかないように頭打ちにする
export const cadence = (v) => (v <= 1.3 ? v * 4.6 : 5.98 + (v - 1.3) * 1.9);
const kits = {};

function texture(file, color = true) {
  return new Promise((res, rej) => new THREE.TextureLoader().load(new URL(`../people/${file}`, import.meta.url).href, (t) => {
    t.flipY = true; t.anisotropy = 8;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    res(t);
  }, undefined, () => rej(new Error('texture ' + file))));
}

// 読み込みの進み具合。モデルの大きさで重みを付ける
const WEIGHT = { stranger: 50, woman: 25, man: 25 };
export async function loadKit(name, onDone = () => {}) {
  const { meta, data } = await import(`../people/${name}.js`);
  onDone(WEIGHT[name] * 0.6);
  const s = atob(data), u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  const buf = u8.buffer;
  // 差分と上位/下位バイト分けを戻す（tools/pack_people.mjs と対）
  const u16 = ([o, n], s) => { const a = new Uint16Array(n); for (let c = 0, w = 0; c < s; c++) for (let i = c, p = 0; i < n; i += s, w++) { const z = (u8[o + w] << 8) | u8[o + n + w]; p = (p + (z & 1 ? -((z + 1) >> 1) : z >> 1)) & 65535; a[i] = p; } return a; };
  const real = (q, s) => { const a = u16(q, s), f = new Float32Array(a.length); for (let i = 0; i < f.length; i++) f[i] = q[2][i % s] + a[i] * q[3][i % s]; return f; };
  const parts = await Promise.all(meta.parts.map(async (p) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(real(p.pos, 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, ...p.nor), 3, true));
    g.setAttribute('uv', new THREE.BufferAttribute(real(p.uv, 2), 2));
    const ao = new Uint8Array(buf, ...p.ao), col = new Float32Array(ao.length * 3);
    for (let i = 0; i < ao.length; i++) {
      const a = p.kind === 'eye' ? 1 : p.kind === 'teeth' ? 0.45 + 0.4 * ao[i] / 255 : ['lash', 'brow'].includes(p.kind) ? 1 : Math.pow(ao[i] / 255, 1.15);
      // 肌は影が赤みに寄る
      const skin = p.kind === 'skin';
      col[i * 3] = skin ? Math.pow(a, 0.75) : a; col[i * 3 + 1] = a; col[i * 3 + 2] = a;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(buf, ...p.ji), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(buf, ...p.jw), 4, true));
    g.setIndex(new THREE.BufferAttribute(u16(p.idx, 3), 1));
    const names = Object.keys(p.morph);
    if (names.length) {
      g.morphTargetsRelative = true;
      const dec = (q, k) => { const f = new Float32Array(q.length); for (let i = 0; i < f.length; i++) f[i] = q[i] * k; return new THREE.BufferAttribute(f, 3); };
      g.morphAttributes.position = names.map((n) => dec(new Int16Array(u16(p.morph[n][0], 3).buffer), 1e-5));
      g.morphAttributes.normal = names.map((n) => dec(new Int8Array(buf, ...p.morph[n][1]), 1 / 63));
    }
    const [map, bump] = await Promise.all([texture(p.tex), p.bump ? texture(p.bump, false) : null]);
    return { kind: p.kind, g, names, map, bump };
  }));
  kits[name] = { bones: meta.bones, parts };
  onDone(WEIGHT[name] * 0.4);
}
export function loadPeople(onProgress = () => {}) {
  let sum = 0;
  return Promise.all(['stranger', 'man', 'woman'].map((n) => loadKit(n, (w) => { sum += w; onProgress(sum / 100); })));
}

function material(p, o) {
  const base = { map: p.map, vertexColors: true };
  const cut = { alphaTest: 0.35, side: THREE.DoubleSide };
  if (!o.face) {
    const color = p.kind === 'cloth' ? o.tint || '#fff' : p.kind === 'hair' ? o.hair || '#4a4442' : p.kind === 'shoes' ? '#6a6562' : '#fff';
    return new THREE.MeshLambertMaterial({ ...base, color, ...(['hair', 'brow', 'lash'].includes(p.kind) ? cut : p.kind === 'cloth' ? { side: THREE.DoubleSide } : {}) });
  }
  switch (p.kind) {
    case 'skin': return new THREE.MeshPhysicalMaterial({ ...base, color: '#cfd0cf', roughness: 0.55, bumpMap: p.bump, bumpScale: 1.4, sheen: 0.18, sheenRoughness: 0.5, sheenColor: '#a5604c' });
    case 'eye': return new THREE.MeshPhysicalMaterial({ ...base, color: '#ffffff', roughness: 0.3, specularIntensity: 0.25, clearcoat: 0.25, clearcoatRoughness: 0.04 });
    case 'hair': return new THREE.MeshStandardMaterial({ ...base, ...cut, alphaTest: 0.2, alphaToCoverage: true, color: '#332d2a', roughness: 0.62 });
    case 'brow': return new THREE.MeshStandardMaterial({ ...base, color: '#1f1916', transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    case 'lash': return new THREE.MeshStandardMaterial({ ...base, color: '#2a2320', transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.9 });
    case 'teeth': return new THREE.MeshStandardMaterial({ ...base, color: '#cfc6ba', roughness: 0.35 });
    case 'shoes': return new THREE.MeshStandardMaterial({ ...base, color: '#4a4542', roughness: 0.45 });
    default: return new THREE.MeshStandardMaterial({ ...base, color: o.tint || '#fff', roughness: 0.85, side: THREE.DoubleSide });
  }
}
let shadowGeo = null, shadowMap = null;
// 足元の影。中心が濃く、縁へ溶ける
function shadowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  r.addColorStop(0, 'rgba(0,0,0,.95)'); r.addColorStop(0.35, 'rgba(0,0,0,.6)'); r.addColorStop(0.7, 'rgba(0,0,0,.16)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// 相手だけに掛ける陰影。reveal=0 では逆光（顔は暗く、輪郭だけ光る）、1 で普通の照明に戻る。
function backlit(m, u, floor, rim) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uReveal = u.reveal; sh.uniforms.uRim = u.rim; sh.uniforms.uFloor = { value: floor }; sh.uniforms.uRimK = { value: rim };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uReveal; uniform vec3 uRim; uniform float uFloor; uniform float uRimK;')
      .replace('#include <opaque_fragment>', `
        vec3 bn = normalize( normal );
        float edge = pow( 1.0 - saturate( dot( bn, normalize( vViewPosition ) ) ), 3.0 ) * saturate( dot( bn, normalize( vec3( 0.75, 0.5, -0.4 ) ) ) * 0.7 + 0.3 );
        #ifdef USE_COLOR
          edge *= smoothstep( 0.55, 0.9, vColor.g ); // 鼻や耳のくぼみは光らせない
        #endif
        // 影: 周りがどれだけ明るくても一定より暗いまま（＝逆光）。見せる時は白飛びを抑える
        float lum = dot( outgoingLight, vec3( 0.3, 0.55, 0.15 ) );
        vec3 dusk = mix( vec3( lum ), outgoingLight, 0.45 ) * vec3( 0.9, 0.94, 1.08 ) * uFloor / ( 1.0 + lum * 5.0 );
        outgoingLight /= 1.0 + max( 0.0, lum - 0.2 ) * 1.6;
        outgoingLight = mix( dusk, outgoingLight, uReveal ) + uRim * edge * uRimK * ( 1.0 - uReveal );
        #include <opaque_fragment>`);
  };
  return m;
}

// o: { kit, face, tint, hair, bag }
export function makeFigure(o) {
  const kit = kits[o.kit], group = new THREE.Group(), body = new THREE.Group(), B = {};
  group.add(body);
  const bones = kit.bones.map((b) => { const x = new THREE.Bone(); x.name = b.n; B[b.n] = x; return x; });
  kit.bones.forEach((b, i) => {
    const p = b.p < 0 ? [0, 0, 0] : kit.bones[b.p].h;
    bones[i].position.set(b.h[0] - p[0], b.h[1] - p[1], b.h[2] - p[2]);
    (b.p < 0 ? body : bones[b.p]).add(bones[i]);
  });
  body.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones), meshes = [], shade = { reveal: { value: 0 }, rim: { value: new THREE.Color('#ffd2a0') } };
  const mat = (p, m = material(p, o)) => (o.face ? backlit(m, shade, p.kind === 'cloth' || p.kind === 'shoes' ? 0.2 : 0.17, ['brow', 'lash', 'teeth', 'eye'].includes(p.kind) ? 0 : p.kind === 'skin' ? 0.55 : 0.22) : m);
  for (const p of kit.parts) {
    if (!o.face && (p.kind === 'teeth' || p.kind === 'lash')) continue;
    const m = new THREE.SkinnedMesh(p.g, mat(p));
    m.bind(skeleton, new THREE.Matrix4()); m.frustumCulled = false;
    m.renderOrder = p.kind === 'brow' ? 1 : p.kind === 'lash' ? 2 : 0;
    m.userData.names = p.names; body.add(m); meshes.push(m);
    if (o.face && p.kind === 'hair') { // 生え際と毛先をなじませる半透明の重ね描き
      const soft = new THREE.SkinnedMesh(p.g, mat(p, m.material.clone())); soft.material.alphaTest = 0.02; soft.material.alphaToCoverage = false; soft.material.transparent = true; soft.material.depthWrite = false;
      m.material.alphaTest = 0.55; m.material.alphaToCoverage = false;
      soft.bind(skeleton, new THREE.Matrix4()); soft.frustumCulled = false; soft.renderOrder = 3; soft.userData.names = p.names; body.add(soft); meshes.push(soft);
    }
  }
  if (o.bag) {
    const bm = new THREE.MeshStandardMaterial({ color: '#17161a', roughness: 0.55 });
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.27, 0.38), bm); bag.position.set(0, -0.29, 0.02);
    const grip = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.009, 6, 14, PI), bm); grip.position.set(0, 0.135, 0); grip.rotation.y = PI / 2; bag.add(grip);
    B.hand_r.add(bag);
  }
  shadowGeo ??= new THREE.PlaneGeometry(1.25, 1.25); shadowMap ??= shadowTex();
  const shadow = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: shadowMap, transparent: true, opacity: 0.75, depthWrite: false }));
  shadow.rotation.x = -PI / 2; shadow.position.y = 0.02; group.add(shadow);

  // 元データは脚を開いて立っているので、自然な幅に閉じる
  for (const [k, z] of [['l', -0.075], ['r', 0.075]]) { B['thigh_' + k].rotation.z = z; B['foot_' + k].rotation.z = -z; }

  const pelvisY = B.pelvis.position.y;
  const cur = { smile: 0.3, squint: 0.1, wide: 0, brow: 0, frown: 0, open: 0, press: 0, grin: 0, blink: 0, px: 0, py: 0 };
  const eyeY = kit.bones.find((b) => b.n === 'eye_l').h[1];
  let blinkWait = 2 + Math.random() * 3, blink = 0, shut = 0, clock = Math.random() * 9;
  return {
    group, shade, spine: B.spine_02, head: B.head, parts: { armR: B.upperarm_r, elbowR: B.lowerarm_r, handR: B.hand_r }, phase: Math.random() * 6, cur, eyeY,
    eyePos: (v) => B.eye_l.getWorldPosition(v).add(B.eye_r.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5),
    walk(dt, speed) {
      this.phase += dt * cadence(speed);
      const a = Math.min(1, speed / 1.2) * (1 + clamp((speed - 1.3) / 2, 0, 1) * 0.5), s = Math.sin(this.phase), c = Math.cos(this.phase), carry = o.bag ? 0.3 : 1;
      B.thigh_l.rotation.x = (-s * 0.42 - 0.03) * a; B.thigh_r.rotation.x = (s * 0.42 - 0.03) * a;
      B.calf_l.rotation.x = (Math.max(0, c) * 0.8 + 0.05) * a; B.calf_r.rotation.x = (Math.max(0, -c) * 0.8 + 0.05) * a;
      B.foot_l.rotation.x = (s * 0.18 - Math.max(0, c) * 0.1) * a; B.foot_r.rotation.x = (-s * 0.18 - Math.max(0, -c) * 0.1) * a;
      B.upperarm_l.rotation.x = s * 0.36 * a; B.upperarm_r.rotation.x = -s * 0.36 * a * carry;
      B.lowerarm_l.rotation.x = -0.1 - Math.max(0, -s) * 0.3 * a; B.lowerarm_r.rotation.x = -0.08 - Math.max(0, s) * 0.3 * a * carry;
      B.pelvis.position.y = pelvisY - 0.012 * a + Math.abs(c) * 0.024 * a;
      B.pelvis.rotation.y = s * 0.05 * a; B.spine_02.rotation.y = -s * 0.1 * a;
    },
    // t: 目標の表情。snap が真なら一瞬で切り替える（笑顔が「消える」瞬間に使う）。
    face(dt, t) {
      if (!o.face) return;
      clock += dt;
      const k = t.snap ? 1 : Math.min(1, dt * 6);
      for (const key of ['smile', 'squint', 'wide', 'brow', 'frown', 'press', 'grin']) cur[key] += ((t[key] || 0) - cur[key]) * k;
      // 視線は小刻みに飛ぶ。見開いている時は止まる
      const jit = t.noBlink ? 0 : Math.sin(Math.floor(clock * 1.7) * 12.9) * 0.05;
      cur.px += (clamp(t.px, -0.55, 0.55) + jit - cur.px) * Math.min(1, dt * 14);
      cur.py += ((t.py || 0) - cur.py) * Math.min(1, dt * 14);
      const openT = t.talking ? 0.08 + 0.42 * Math.abs(Math.sin(clock * 12) * Math.sin(clock * 5.3 + 1)) : 0;
      cur.open += (openT - cur.open) * Math.min(1, dt * 18);
      blinkWait -= dt;
      if (blinkWait <= 0 && !t.noBlink) { blink = 1; blinkWait = 2.2 + Math.random() * 3.5; }
      blink = Math.max(0, blink - dt * 6);
      shut += ((t.shut ? 1 : 0) - shut) * Math.min(1, dt * 7);
      cur.blink = Math.max(shut, Math.min(1, Math.sin(blink * PI) * 1.25));
      const w = { ...cur, wide: cur.wide * (1 - cur.blink), squint: cur.squint * (1 - cur.blink), smile: cur.smile * (1 - cur.open * 0.35) };
      for (const m of meshes) m.userData.names.forEach((n, i) => { m.morphTargetInfluences[i] = w[n]; });
      for (const e of [B.eye_l, B.eye_r]) e.rotation.set(cur.py, cur.px, 0);
    },
  };
}
