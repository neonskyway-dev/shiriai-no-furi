// 内部フラグ規則の検証: node test/rules.test.mjs
import assert from 'node:assert/strict';
import { FACTS, NODES, FAREWELL, ENDINGS, ZONES, DEFLECT_WARN, NUDGES, CHASE_LINES, PASSERBY, COVER, COVER_NAMED, HOLD, GREET, STARE, FORK, RUN_RULES } from '../js/data.js';
import { createState, pickVariant, applyChoice, pickFarewell, tick, currentNode, hesitate, tryRun, tooClose, atFork, applyFork } from '../js/logic.js';

// 1) 静的検査: 事実に触れる台詞には必ず uses タグが付いている
const strangerLines = [];
for (const n of [...NODES, ...NODES.filter((x) => x.alt).map((x) => ({ ...x, ...x.alt }))]) {
  for (const v of n.variants) {
    strangerLines.push({ where: n.id, text: v.text, uses: v.uses });
    for (const c of v.choices || []) pushReply(n.id, c.reply);
  }
  for (const c of n.choices) pushReply(n.id, c.reply);
  assert.equal(n.variants.at(-1).uses.length, 0, `${n.id}: 末尾は uses:[] の台詞`);
  assert.ok(!n.variants.at(-1).when, `${n.id}: 末尾の台詞は無条件`);
  for (const v of n.variants) {
    const cs = v.choices || n.choices;
    assert.deepEqual(cs.map((c) => c.type), ['agree', 'deflect', 'deny', 'callout'], `${n.id}: 4種が固定順`);
  }
}
function pushReply(where, r) {
  if (!r) return;
  for (const x of Array.isArray(r) ? r : [r]) {
    strangerLines.push(typeof x === 'string' ? { where, text: x, uses: [] } : { where, text: x.text, uses: x.uses || [] });
  }
}
for (const f of FAREWELL) strangerLines.push({ where: 'farewell', ...f });
for (const v of STARE.variants) strangerLines.push({ where: 'stare', ...v, except: STARE.except });
strangerLines.push({ where: 'stare', text: STARE.back, uses: [] });
for (const t of DEFLECT_WARN) strangerLines.push({ where: 'warn', text: t, uses: [] });
for (const [id, e] of Object.entries(ENDINGS)) for (const t of e.lines) strangerLines.push({ where: id, text: t, uses: [] });

let cold = 0;
for (const l of strangerLines) {
  if (l.coldRead) {
    cold++;
    assert.match(l.text, /お母さん/);
    assert.doesNotMatch(l.text, /腰|実家/, '例外台詞は具体情報を含まない');
    continue;
  }
  for (const [id, f] of Object.entries(FACTS)) {
    if (f.keywords.test(l.text)) assert.ok(l.uses.includes(id) || l.except?.includes(id), `${l.where}: 「${l.text}」に uses:${id} がない`);
  }
}
assert.equal(cold, 1, '例外台詞は1つだけ');
assert.deepEqual(STARE.except, ['homeDirection'], '漏らされていない具体情報は、家の場所だけ'); assert.equal(STARE.variants.at(-1).uses.length, 0);

// 2) 動的検査: ランダムに遊び、発話時点で uses ⊆ leaked を確認
function play(pick, secPerNode = 15, fork = Math.random() < 0.5 ? 0 : 1) {
  const st = createState(Math.random() < 0.5);
  let ending = null;
  while (!ending) {
    if (atFork(st)) { const f = applyFork(st, fork); if (f.line) assert.ok(f.line.uses.every((x) => st.leaked.includes(x))); ending = f.ending; continue; }
    const node = currentNode(st);
    const v = pickVariant(node, st);
    assert.ok(v.uses.every((f) => st.leaked.includes(f)));
    const r = applyChoice(st, node, v, pick(node, st, v));
    if (r.reply) assert.ok(r.reply.uses.every((f) => st.leaked.includes(f)));
    ending = r.ending || tick(st, secPerNode);
  }
  if (ending === 'farewell') {
    const f = pickFarewell(st);
    assert.equal(!!f.coldRead, !st.leaked.includes('mother'), '母の話をしていない時だけ「よろしく」');
  }
  return { ending, st };
}
const tally = {}; let coldN = 0;
for (let i = 0; i < 20000; i++) {
  const { ending, st } = play(() => Math.floor(Math.random() * 4));
  tally[ending] = (tally[ending] || 0) + 1;
  if (ending === 'farewell' && !st.leaked.includes('mother')) coldN++;
}
console.log('random:', tally, '母の話なしの別れ際:', coldN);
// 強い拒否や声かけを避ける「普通の人」の遊び方
const t2 = {}; let c2 = 0;
for (let i = 0; i < 20000; i++) {
  const { ending, st } = play((n) => { const r = Math.random(); const lit = ZONES[n.zone].light >= 0.8; return r < 0.3 ? 0 : r < 0.75 ? 1 : r < (lit ? 0.97 : 0.9) ? 2 : 3; });
  t2[ending] = (t2[ending] || 0) + 1; if (ending === 'farewell' && !st.leaked.includes('mother')) c2++;
}
console.log('cautious-random:', t2, '母の話なしの別れ際:', c2);

// 3) バランス確認
const idx = { agree: 0, deflect: 1, deny: 2, callout: 3 };
const strategies = {
  '全部合わせる': () => idx.agree,
  '全部ずらす': () => idx.deflect,
  '全部否定': () => idx.deny,
  '明るい所で否定・暗い所でずらす': (n) => (ZONES[n.zone].light >= 0.8 ? idx.deny : idx.deflect),
  '明るい所で否定・暗い所は合わせ/ずらし交互': (n, st) =>
    ZONES[n.zone].light >= 0.8 ? idx.deny : st.nodeIdx % 2 ? idx.deflect : idx.agree,
  '慎重: 明所は否定(態度<55)、暗所はずらし、態度が高ければ無害な同意': (n, st, v) => {
    const lit = ZONES[n.zone].light >= 0.8;
    if (st.attitude >= 55 && !v.choices[0].leaks) return idx.agree;
    if (lit) return idx.deny;
    return st.deflectStreak >= 2 && !v.choices[0].leaks ? idx.agree : idx.deflect;
  },
  '合わせ2:ずらし1': (n, st) => (st.nodeIdx % 3 === 2 ? idx.deflect : idx.agree),
  '情報を漏らさず交互(ずらす多め)': (n, st, v) => {
    if (ZONES[n.zone].light >= 0.8 && st.nodeIdx % 2 === 0) return idx.deny;
    return v.choices[0].leaks || st.attitude < 45 ? idx.deflect : idx.agree;
  },
};
for (const [name, fn] of Object.entries(strategies)) {
  for (const f of [0, 1]) {
  const { ending, st } = play(fn, 15, f);
  console.log(`${name} [${f ? '遠回り' : '曲がる'}]: ${ending} (node ${st.nodeIdx}, 距離 ${st.distance.toFixed(0)}, 態度 ${st.attitude.toFixed(0)}, 漏洩 ${st.leaked.join(',') || 'なし'})`);
  }
}
// 5) 分かれ道: 1回だけ。曲がると家を知られ、遠回りは離れるが不審がられる
{
  assert.equal(NODES[FORK.before].zone, 3); assert.equal(NODES[FORK.before - 1].zone, 2); assert.equal(NODES[FORK.detourNode].zone, 4); assert.ok(NODES[FORK.detourNode - 1].final && NODES.at(-1).final);
  const mk = () => Object.assign(createState(), { nodeIdx: FORK.before, attitude: 30 });
  const h = mk(); assert.ok(atFork(h)); applyFork(h, 0); assert.ok(!atFork(h) && h.leaked.includes('homeDirection') && h.showedHome);
  const d = mk(); applyFork(d, 1); assert.ok(!atFork(d) && !d.leaked.includes('homeDirection') && d.distance > 70 && d.attitude > 30 && d.nodeIdx === FORK.detourNode);
  const s = mk(); assert.equal(applyFork(s, -1).route, 'home');
  assert.ok(RUN_RULES.detour.need < RUN_RULES.home_corner.need);
  for (const [id, f] of Object.entries(FACTS)) for (const t of [FORK.nudge, FORK.seen.fresh, FORK.seen.known]) assert.ok(!f.keywords.test(t), id + t);
}
// 4) 沈黙・追いかけ・通行人の台詞に、漏らしていない事実が混じらない
for (const t of [...NUDGES.early, ...NUDGES.later, ...CHASE_LINES, PASSERBY.text, PASSERBY.stranger, COVER.text, COVER.stranger, ...DEFLECT_WARN])
  for (const [id, f] of Object.entries(FACTS)) assert.ok(!f.keywords.test(t), `${id}: ${t}`);
{ // 迷うだけで捕まることはないが、確実に寄られる
  const st = createState(); st.distance = 50; hesitate(st, 'step'); assert.ok(st.distance < 50);
  assert.ok(typeof hesitate(st, 'nudge') === 'string');
  for (let i = 0; i < 60; i++) hesitate(st, 'step'); assert.ok(st.distance > 0);
}
{ // 小道: 近いと逃げきれず、十分離れていれば店へ逃げ込める
  const a = createState(); assert.equal(tryRun(a, 1), 'chase'); assert.ok(a.distance < 70);
  const b = createState(); b.distance = 80; assert.equal(tryRun(b, 1), 'shop');
  const f = createState(); f.first = true; f.distance = 100; assert.equal(tryRun(f, 1), 'chase'); f.greeted = true; f.distance = 100; assert.equal(tryRun(f, 2), 'shop'); // 初回は、店の人に声をかけられるまで逃げきれない
  const c = createState(); let r; for (let i = 0; i < 9 && (r = tryRun(c, 1)) === 'chase'; i++); assert.equal(r, 'turn');
}
{ // 大通りで最初に助けを求めた時だけ、笑って通り過ぎられる。明るい店の声かけは今まで通り助かる
  const st = createState(); const n = NODES[1]; const r = applyChoice(st, n, pickVariant(n, st), 3); assert.ok(r.passed && !r.ending);
  const m = NODES[2]; assert.ok(!applyChoice(st, m, pickVariant(m, st), 3).passed);
}
{ // 店の人への声かけ: 1回目は取り繕われ、2回目で助かる。最後に店へ入るのは必ず助かる
  const st = createState(); const at = (id) => NODES.find((n) => n.id === id);
  const go = (id) => applyChoice(st, at(id), pickVariant(at(id), st), 3);
  const r = go('s2'); assert.ok(r.covered && !r.ending); assert.equal(go('s3').ending, 'shop');
  const f = createState(); assert.equal(applyChoice(f, at('t3'), pickVariant(at('t3'), f), 3).ending, 'shop');
}
{ // 足音が重なっている間だけ逃げきれない。いきなり終わりにはならない
  for (const z of [0, 1, 2, 3, 4]) for (let d = 0; d <= 100; d++) { const s = createState(); s.distance = d; const near = tooClose(s, z); assert.equal(tryRun(s, z) === 'chase', near); }
}
{ // 家に着く結末は、最後の会話だけ。遠回りでも家まで来られたら「知られていない」にならない
  for (let i = 0; i < 5000; i++) { const { ending, st } = play(() => Math.floor(Math.random() * 3)); if (ending === 'escort') { assert.ok(st.nodeIdx === FORK.detourNode || st.nodeIdx === NODES.length); assert.ok(st.leaked.includes('homeDirection')); } }
}
{ // 漏らした情報が後で効く
  const at = (id) => NODES.find((n) => n.id === id), mk = (leaked, o = {}) => Object.assign(createState(), { leaked: [...leaked], distance: 50, attitude: 20 }, o);
  const go = (s, id, c) => applyChoice(s, at(id), pickVariant(at(id), s), c);
  const has = (text, uses) => { for (const [id, f] of Object.entries(FACTS)) if (f.keywords.test(text)) assert.ok(uses.includes(id), `${text}: ${id}`); };
  for (const [f, t] of Object.entries(HOLD)) has(t, [f]);
  for (const c of COVER_NAMED) { has(c.text, []); has(c.stranger, ['name']); }
  has(GREET.text, []); has(GREET.stranger, []); assert.equal(NODES[GREET.before].zone, 2);
  // 断っても引き止められて離れられない。同じ情報は1回だけ。話していなければ普通に離れる
  const w = mk(['workplace']), r = go(w, 's2', 2); assert.equal(r.held, 'workplace'); assert.ok(w.distance < 50); go(w, 's3', 2); assert.ok(w.distance > 46);
  const n = mk([]); assert.equal(go(n, 's2', 2).held, null); assert.ok(n.distance > 50);
  // 名字を話していると、声かけで助かるまでに1回多くかかる
  const a = mk(['name']); assert.ok(go(a, 's2', 3).covered); assert.ok(!go(a, 's3', 3).ending); assert.equal(go(a, 't3', 3).ending, 'shop');
  const inside = mk(['name']); assert.equal(go(inside, 't3', 3).ending, 'shop');
  // 家の場所を話していると、遠回りで距離が開かない
  const h = mk(['homeDirection'], { nodeIdx: FORK.before }); applyFork(h, 1); assert.equal(h.distance, 50);
  // 漏らしやすい人ほど、逃げきれない
  const rate = (leaky) => { let ok = 0; for (let i = 0; i < 20000; i++) { const { ending } = play((nd, s, v) => { const k = Math.floor(Math.random() * 4); return k === 0 && !leaky && v.choices[0].leaks ? 1 : leaky && v.choices[0].leaks ? 0 : k; }); if (['farewell', 'shop'].includes(ending)) ok++; } return ok / 20000; };
  const lo = rate(true), hi = rate(false); console.log('逃げきれる割合 全部漏らす', lo.toFixed(2), '一度も漏らさない', hi.toFixed(2)); assert.ok(hi - lo > 0.15);
}
console.log('OK');

// 声のある台詞は、本文を直したら声も作り直す必要がある。文面がずれていないこと、音声があることを確かめる
{ const { HOMECOMING } = await import('../js/data.js'); assert.deepEqual(Object.keys(HOMECOMING).sort(), Object.keys(ENDINGS).sort(), '玄関の一言が全部の結末にある'); }
{ const fs = await import('node:fs'), { VOICES } = await import('../js/voices.js'), src = ['data', 'main'].map((f) => fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8')).join('');
  for (const [text, v] of Object.entries(VOICES)) { assert.ok(src.includes(`'${text}'`) || src.includes(`「${text}」`), `声の台詞が本文にない: ${text}`); assert.ok(fs.existsSync(new URL(`../sound/v_${v}.mp3`, import.meta.url)), v); } console.log('声 OK'); }

// 手紙の文面を変えたら tools/hand_strokes.py を回す必要がある。データにない字が残っていないこと
{ const fs = await import('node:fs'), { STROKES } = await import('../js/strokes.js'), h = fs.readFileSync(new URL('../js/home.js', import.meta.url), 'utf8');
  const t = h.slice(h.indexOf('const LETTER'), h.indexOf('export function makeHome')).replace(/\/\/.*/g, '').replace(/\\n/g, ''); for (const c of t.match(/[ぁ-んァ-ヶ一-龠]/g)) assert.ok(STROKES[c], `書き順データにない字: ${c}`); console.log('手書き OK'); }
