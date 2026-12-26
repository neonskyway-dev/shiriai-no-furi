// build_people.py が出した people/*.js を、配信用に小さくする。
//   node tools/pack_people.mjs <入力フォルダ> <meshoptimizer の場所>
// 通行人は面を減らし、座標は16ビットに丸め、差分と上位/下位バイト分けで圧縮が効く並びにする。
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const [, , src, lib] = process.argv;
const { MeshoptSimplifier: M } = await import(pathToFileURL(lib).href); await M.ready;
for (const name of ['stranger', 'man', 'woman']) {
  const { meta, data } = await import(pathToFileURL(`${src}/${name}.js`).href), raw = Buffer.from(data, 'base64'), buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
  const lead = name === 'stranger', out = []; let size = 0;
  const put = (u8) => { const o = size; out.push(Buffer.from(u8.buffer, u8.byteOffset, u8.length)); size += u8.length; return o; };
  const bytes = (a) => [put(new Uint8Array(a.buffer, a.byteOffset, a.length)), a.length];
  const u16 = (a, s) => { const n = a.length, hi = new Uint8Array(n), lo = new Uint8Array(n); for (let c = 0, w = 0; c < s; c++) for (let i = c, p = 0; i < n; i += s, w++) { let d = (a[i] - p) & 65535; d = d & 32768 ? ((65535 - d) << 1) | 1 : d << 1; p = a[i]; hi[w] = d >> 8; lo[w] = d & 255; } const o = put(hi); put(lo); return [o, n]; };
  const quant = (a, s) => { const min = [], k = [], q = new Uint16Array(a.length); for (let c = 0; c < s; c++) { let lo = Infinity, hi = -Infinity; for (let i = c; i < a.length; i += s) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } min.push(lo); k.push((hi - lo) / 65535 || 1); for (let i = c; i < a.length; i += s) q[i] = Math.round((a[i] - lo) / k[c]); } return [...u16(q, s), min, k]; };
  meta.parts = meta.parts.filter((p) => lead || !['teeth', 'lash'].includes(p.kind)).map((p) => {
    const g = (A, r) => new A(buf, ...r), pos = g(Float32Array, p.pos); let idx = new Uint32Array(g(Uint16Array, p.idx)); const before = idx.length / 3;
    if (!lead && ['skin', 'cloth', 'shoes', 'hair'].includes(p.kind)) [idx] = M.simplify(idx, pos, 3, Math.floor(idx.length * (p.kind === 'hair' ? 0.6 : 0.34) / 3) * 3, 0.02);
    const map = new Map(), order = []; const ni = Uint16Array.from(idx, (i) => { if (!map.has(i)) { map.set(i, order.length); order.push(i); } return map.get(i); });
    const take = (A, r, s) => { const a = g(A, r), b = new A(order.length * s); order.forEach((v, i) => { for (let c = 0; c < s; c++) b[i * s + c] = a[v * s + c]; }); return b; };
    const m = { kind: p.kind, tex: p.tex, ...(p.bump ? { bump: p.bump } : {}), pos: quant(take(Float32Array, p.pos, 3), 3), nor: bytes(take(Int8Array, p.nor, 3)), uv: quant(take(Float32Array, p.uv, 2), 2), ao: bytes(take(Uint8Array, p.ao, 1)), ji: bytes(take(Uint8Array, p.ji, 4)), jw: bytes(take(Uint8Array, p.jw, 4)), idx: u16(ni, 3), morph: {} };
    for (const [k, [a, b]] of Object.entries(p.morph)) m.morph[k] = [u16(new Uint16Array(take(Int16Array, a, 3).buffer), 3), bytes(take(Int8Array, b, 3))];
    console.log(name, p.kind, before, '→', ni.length / 3, '面'); return m;
  });
  fs.writeFileSync(`people/${name}.js`, `// tools/build_people.py → tools/pack_people.mjs が生成。元データは MakeHuman (CC0)\nexport const meta = ${JSON.stringify(meta)};\nexport const data = '${Buffer.concat(out).toString('base64')}';\n`);
}
