// 進行と画面。判定は logic.js、描画は world.js に任せる。
import { ZONES, ENDINGS, TUNING, PASSERBY, GREET, HOMECOMING, RECALL, RECALL_NONE, WHAT_IF, ALL_SEEN, POST_LINES, NODES, FAREWELL, HOLD, NUDGES, DEFLECT_WARN, CHASE_LINES, COVER, COVER_NAMED, COACH, REMINDER, STARE, BLACKOUT, NOTICE, HOME_LINES, FORK, unease } from './data.js';
import { createState, pickVariant, applyChoice, pickFarewell, tick, tryRun, tooClose, hesitate, chaseLine, atFork, applyFork, currentNode, canRun } from './logic.js';
import { createWorld, PATH_LENGTH, ZONE_START, zoneAt, setRoute } from './world.js';
import { createAudio } from './audio.js';
import { cadence } from './figure.js';
import { lay } from './phrase.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const STORE_KEY = 'shiriai.endings';
const WALK_KEY = 'shiriai.walk.2', PLAYS_KEY = 'shiriai.plays', REPLY_KEY = 'shiriai.reply';
const START_S = 40; // 約5分で終わるよう、大通りの途中から始める
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存なしで続ける */ } } };

const audio = createAudio();
const game = {
  phase: 'title', st: createState(), s: START_S, speed: 0, run: 0,
  shownDist: TUNING.startDistance, look: 0, lookTarget: 0, gaze: 0.3,
  mode: 'walk', talking: false, userYaw: 0, userPitch: 0, dragging: false,
  lampDim: 1, clock: 0, waits: [], choice: null, runHold: 0, zone: -1, strPhase: 0, bob: 0,
  chase: false, flee: false, step: 0, pair: null, pairK: 0, inNode: false, shownIn: -1, glance: 0,
  faceDrop: 0, reveal: 0, faceLit: 0.8, revealHold: 0, unease: 0, turnPhase: '', pan: 0.4, zoneUntil: 0, surge: 0, extraStep: 0, stutter: 6, wasMoving: false, quote: null, ending: null, paused: false, walk: { cps: [], done: true },
};
const CANCEL = Symbol('cancel');
const zoneIdx = () => { const z = zoneAt(game.s); return z === 3 && game.st.route === 'detour' ? 4 : z; };
// 小道へ入ってすぐなら、走る先はまだ大通り。返事がゆっくりな人も「駅前に戻る」に届く
const runZone = () => (zoneIdx() === 1 && !game.st.first && game.s < ZONE_START[1] + 16 ? 0 : zoneIdx());

// ───────── 時間待ち（ゲーム内時間で進む） ─────────
function wait(sec, run) {
  return new Promise((res, rej) => game.waits.push({ at: game.clock + sec, run, res, rej }));
}
function until(cond, run) {
  return new Promise((res, rej) => game.waits.push({ cond, run, res, rej }));
}
function pumpWaits() {
  game.waits = game.waits.filter((w) => {
    if (w.run !== game.run) { w.rej(CANCEL); return false; }
    if (w.cond ? w.cond() : game.clock >= w.at) { w.res(); return false; }
    return true;
  });
}

// ───────── 字幕と選択肢 ─────────
async function say(text, run, who = '', quiet = false) {
  const el = $('line');
  $('who').textContent = who;
  $('reply').textContent = '';
  el.textContent = ''; el.classList.add('on');
  game.talking = true;
  const near = 1 - game.shownDist / 100, sec = audio.speak(text, who ? { pan: -0.4, vol: 0.8 } : { pan: game.pan, vol: 0.6 + near * 0.4 });
  await typing(text, sec, quiet ? 0.28 : 0.2, quiet ? 0.09 : 0.055, (i) => { lay(el, text, i, true); if (i % 2 && !sec) quiet ? audio.blip(true, game.pan, 0.15) : voice(who); }, run);
  game.talking = false;
  await wait(0.45, run);
}
// 文字を1つずつ出す。声がある台詞（sec > 0）は、声の再生位置に文字を合わせる。
// 音が止められた時も進むよう、ゲーム内の時計でも遅れて進める
async function typing(text, sec, stop, step, show, run, alive = () => true) {
  const one = (c) => (/[、。…?!]/.test(c) ? stop : step);
  if (!sec) { for (let i = 1; i <= text.length && alive(); i++) { show(i); await wait(one(text[i - 1]), run); } return; }
  const all = [...text].reduce((n, c) => n + one(c), 0), a0 = audio.now(), c0 = game.clock; let i = 0, t = 0;
  await until(() => {
    const k = Math.max(audio.now() - a0, (game.clock - c0) * 0.7) / sec * all;
    while (i < text.length && t <= k) { t += one(text[i]); show(++i); }
    return k >= all || !alive();
  }, run);
}
const voice = (who) => (who ? audio.blip(false, -0.45, 0.6, 1.7) : audio.blip(game.st.attitude >= 70, game.pan, 1 - game.shownDist / 100));

// 黙っている相手に、間を突く。選択肢は出したまま、台詞だけが差し替わる。
async function nudge(text, c, run) {
  const el = $('line');
  try {
    el.textContent = ''; el.classList.add('on'); await wait(0.35, run);
    game.talking = true;
    const sec = audio.speak(text, { pan: game.pan, vol: 0.9 });
    await typing(text, sec, 0.18, 0.06, (i) => { lay(el, text, i, true); if (i % 2 && !sec) voice(''); }, run, () => game.choice === c);
  } catch (e) { if (e !== CANCEL) throw e; }
  if (game.choice === c || !game.choice) game.talking = false;
  if (!game.choice && el.classList.contains('on')) lay(el, text, Infinity, true);
}
function clearLines() { $('who').textContent = ''; $('line').classList.remove('on'); $('line').textContent = ''; $('reply').textContent = ''; }

function choose(variant, limit, run) {
  const box = $('choices');
  box.innerHTML = '';
  // 並びは毎回変える。種類は書かないので、台詞を読んで選ぶ
  const order = variant.choices.map((_, i) => i);
  if (!variant.fixed) for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  order.forEach((o, i) => {
    const c = variant.choices[o];
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'choice'; b.dataset.i = i;
    b.innerHTML = `<span class="key">${i + 1}</span><span class="say"></span>`;
    lay(b.querySelector('.say'), c.text);
    box.appendChild(b);
  });
  $('hud-choices').classList.add('on');
  return new Promise((res, rej) => {
    limit += TUNING.hesitate.extra;
    game.choice = { res, deadline: game.clock + limit, limit, at: game.clock, stage: 0, run, n: variant.choices.length, order, nudge: variant.nudge };
    game.waits.push({
      run, rej: (e) => { closeChoices(); rej(e); }, res: () => { if (game.choice) pickChoice(-1); },
      cond: () => !game.choice || game.clock >= game.choice.deadline,
    });
  });
}
// いまの会話と次の会話、途中で挟まるかもしれない台詞
const linesOf = (n) => { const r = (x) => (Array.isArray(x) ? x : [x]).map((y) => (typeof y === 'string' ? y : y?.text)); return !n ? [] : [n, ...n.variants].flatMap((v) => [v.text, ...(v.choices || []).flatMap((c) => r(c.reply))]).filter(Boolean); };
const HOME_VOICES = ['……ただいま', '……あ、すみません。部屋、間違えました', '……うん', 'それだけで、いい', '……うん。開けなくて、いいよ', 'また明日、駅で待ってる', '……あれ? 久しぶり!'];
function preload(st) {
  const i = st.nodeIdx, near = [i, i + 1, ...(atFork(st) ? [FORK.detourNode] : [])].map((k) => currentNode({ ...st, nodeIdx: k })), zone = NODES[Math.min(i, NODES.length - 1)].zone;
  audio.want([...near.flatMap(linesOf), ...NUDGES.early, ...NUDGES.later, ...DEFLECT_WARN, '……聞いてる?', ...CHASE_LINES, ...st.leaked.map((f) => HOLD[f]),
    ...(zone === 0 ? [REMINDER.line, PASSERBY.text, PASSERBY.stranger] : []), ...(zone === 2 ? [BLACKOUT.text, BLACKOUT.again] : []), ...(zone === 0 || zone === 1 ? [GREET.text, GREET.stranger] : []),
    ...(zone === 1 || zone === 2 ? [NOTICE.text, NOTICE.again, ...[COVER, ...COVER_NAMED].flatMap((c) => [c.text, c.stranger]), GREET.text, GREET.stranger] : []),
    ...(zone >= 2 ? [FORK.nudge, FORK.seen.fresh, FORK.seen.known, ...FAREWELL.map((f) => f.text)] : [])].filter(Boolean));
}
function closeChoices() { game.choice = null; $('hud-choices').classList.remove('on'); }
function pickChoice(i) {
  const c = game.choice;
  if (!c || i >= c.n || game.paused) return;
  if (i >= 0) audio.tick();
  closeChoices();
  c.res(i < 0 ? -1 : c.order[i]);
}

// ───────── 会話の進行 ─────────
async function conversation(run) {
  const st = game.st;
  try {
    if (st.nodeIdx === 0) {
      hint('仕事帰り。いつもの道。……いつもの、はず。', 4.2);
      await wait(2.6, run);
    } else await wait(1.2, run);
    for (;;) {
      checkpoint(); preload(st);
      if (atFork(st) && !st.seenDark) { st.seenDark = true; await blackout(run); }
      if (atFork(st)) { if (await fork(run)) return; continue; }
      if (st.nodeIdx === GREET.before && !st.greeted) { st.greeted = true; await greet(run); }
      const node = currentNode(st);
      if (!node) return;
      if (node.id === REMINDER.before && !st.seenNote) { st.seenNote = true; await reminder(run); }
      if (node.id === STARE.before && !st.seenStare) { st.seenStare = true; await stare(run); }
      if (node.id === NOTICE.before && !st.seenNotice) { st.seenNotice = true; await notice(run); }
      const at = ZONE_START[node.zone] + node.at * ZONES[node.zone].length;
      await until(() => game.s >= at, run);
      const v = pickVariant(node, st);
      game.inNode = true;
      game.lookTarget = 1; game.gaze = 1;
      game.meet = st.nodeIdx === 0 ? 1 : 0; // 出会いの一言だけ、笑顔に目が寄る
      await say(v.text, run);
      if (game.meet) { await wait(0.7, run); game.meet = 0.45; }
      game.lookTarget = innerWidth < innerHeight ? 0.98 : 0.8;
      if (st.nodeIdx === 0) hint('……誰だっけ。思い出せない。とりあえず、話を合わせよう。', 7);
      $('coach').textContent = st.first && st.nodeIdx === 0 ? COACH : '';
      const idx = await choose(v, node.timeLimit, run);
      const r = applyChoice(st, node, v, idx);
      game.inNode = false; game.talking = false; game.meet = 0;
      game.surge = 1.2;
      // 拒まれた瞬間と、はぐらかしに気づいた瞬間、笑顔が一度消えて街の音が止む
      // 顔がはっきり見えるのは、その区間で最初に拒んだ瞬間だけ
      if (r.type === 'deny' && game.shownIn !== node.zone) { game.revealHold = 2.1; game.shownIn = node.zone; }
      if (!r.passed && !r.held && (r.type === 'deny' || r.type === 'callout' || r.reply?.warn)) { game.faceDrop = r.reply?.warn ? 1.6 : 0.9; audio.hush(r.reply?.warn ? 4.5 : 2.6 + st.attitude / 40); }
      snapshot();
      lay($('reply'), r.playerText);
      game.lookTarget = 1;
      await wait(1.5, run);
      if (r.passed) { await passBy(run); } else if (r.covered) { await cover(r.covered, run); } else if (r.reply && r.reply.text) { await say(r.reply.text, run); await wait(1.5, run); }
      if (r.ending) return finish(r.ending);
      clearLines();
      game.lookTarget = 0; game.gaze = 0.25 + 0.75 * unease(st.used);
      await wait(1.2, run);
    }
  } catch (e) { if (e !== CANCEL) throw e; }
}

// 区間に入るたびに控えておき、続きから・途中からやり直せるようにする
const CP_NAME = { 1: '小道', 2: '商店街', fork: '分かれ道' };
function checkpoint() {
  const st = game.st, node = currentNode(st), key = atFork(st) ? 'fork' : node && node.zone < 3 ? node.zone : 0;
  if (!key || game.walk.cps.some((c) => c.key === key)) return;
  game.walk.cps.push({ key, s: game.s, st: JSON.parse(JSON.stringify(st)) });
  store.set(WALK_KEY, game.walk);
}
function restart(i) {
  const cps = game.walk.cps.slice(0, i + 1), c = cps[i];
  audio.start(); startGame({ s: c.s, st: JSON.parse(JSON.stringify(c.st)), cps });
}

// 自宅の角の手前。右は暗い家路、まっすぐは明るいコンビニ。立ち止まって、1回だけ選ぶ
async function fork(run) {
  const st = game.st;
  await until(() => game.s >= FORK.stopAt - 0.7, run);
  hint(FORK.hint, 60);
  game.lookTarget = 0; game.gaze = 1;
  await wait(0.5, run); game.glance = -0.85;     // 曲がる先へ目をやる
  await wait(2, run); game.glance = 0;           // まっすぐ先の明かりへ戻す
  await wait(0.8, run);
  const r = applyFork(st, await choose({ choices: FORK.choices, fixed: true, nudge: FORK.nudge }, FORK.timeLimit, run));
  setRoute(r.route); hintTimer = 0; $('hint').classList.remove('on'); $('hint').textContent = '';
  clearLines(); lay($('reply'), r.playerText);
  snapshot();
  if (r.ending) { finish(r.ending); return true; }
  await wait(1.6, run);
  $('reply').textContent = '';
  if (r.line) { await wait(1, run); game.lookTarget = 1; await say(r.line.text, run); await wait(1.4, run); }
  clearLines(); game.lookTarget = 0; game.gaze = 0.25 + 0.75 * unease(st.used);
  return false;
}

// 助けを求めた相手は、2人を見慣れている
async function passBy(run) {
  game.lookTarget = 0; game.pair = 0; game.gaze = 0.45;
  await wait(1.5, run);
  await say(PASSERBY.text, run, '近所の人');
  await wait(0.5, run);
  await say(PASSERBY.stranger, run);
  await wait(1.6, run);
  clearLines(); hint(PASSERBY.thought, 3.5);
  await wait(1.6, run);
  game.pair = null;
}

const at = (z, k) => ZONE_START[z] + k * ZONES[z].length;
const again = () => game.st.alts.length > 0;

// 知らないうちに、自分が登録していたリマインダー
async function reminder(run) {
  await wait(0.6, run);
  audio.phone(); audio.hush(7);
  $('note-text').textContent = (again() && REMINDER.again[store.get(REPLY_KEY, '')]) || REMINDER.text;
  $('note').classList.add('on');
  await wait(2.6, run); hint(REMINDER.thought, 3.6);
  await wait(2.4, run);
  $('note').classList.remove('on'); game.lookTarget = 0.7;
  await say(REMINDER.line, run);
  await wait(0.9, run);
  clearLines(); game.lookTarget = 0;
}

// 音も足も止まる。笑顔の消えた顔で黙って見て、知らないはずのことを言い、何もなかったように笑う
async function stare(run) {
  clearLines(); hintTimer = 0; $('hint').classList.remove('on'); $('hint').textContent = ''; $('coach').textContent = ''; game.zoneUntil = 0; $('run').hidden = true;
  game.meet = innerWidth < innerHeight ? 2.3 : 1.6;     // 目が見えるところまで、ゆっくり寄る
  audio.still(true); game.stare = 'hold'; game.stareFace = false; game.halt = true; game.lookTarget = 1; game.gaze = 1; game.surge = 0; game.faceDrop = 0;
  await wait(1.1, run);                          // 立ち止まって、向き合う
  game.stareFace = true; await wait(STARE.hold, run);
  await say(STARE.variants.find((v) => v.uses.every((f) => game.st.leaked.includes(f))).text, run, '', true);
  await wait(STARE.after - 0.45, run);           // say の終わりの間と合わせて1秒
  game.stare = 'smile'; game.halt = false; game.meet = 0.5; audio.still(false);
  await say(STARE.back, run);
  await wait(0.9, run);
  clearLines(); game.stare = ''; game.meet = 0; game.lookTarget = 0; game.gaze = 0.25 + 0.75 * unease(game.st.used);
  await wait(0.6, run); hint(STARE.thought, 3.6);
  await wait(2.4, run);
}

// 小道で、明かりが消える。戻った時には、彼がすぐ隣にいる。つかんでいるのは、自分の手
async function blackout(run) {
  await until(() => game.s >= BLACKOUT.s, run);
  const lamp = (on) => $('dark').classList.toggle('on', !on);
  game.halt = true; game.lookTarget = 0; audio.click(false); lamp(false); await wait(0.09, run); lamp(true); await wait(0.22, run);
  audio.lampOff(); game.lampOut = true; lamp(false); audio.hush(11);
  await wait(1.3, run); hint(BLACKOUT.dark, 2.2);
  await wait(2.6, run);
  for (let k = 0; k < 3; k++) { audio.step(0.12 + k * 0.07, 0.5 - k * 0.12, true, 0.4 - k * 0.15); await wait(0.75, run); }
  game.clasp = true;
  await wait(1.3, run);
  await say(again() ? BLACKOUT.again : BLACKOUT.text, run);
  audio.cloth(); game.look = game.lookTarget = 1; game.gaze = 1; // 店の横で明るいので、顔には光を足さない
  await wait(1.2, run);
  clearLines(); audio.click(); lamp(true); await wait(0.07, run); lamp(false); await wait(0.13, run); lamp(true); game.lampOut = false; audio.unhush();
  await wait(1.5, run);
  hint(BLACKOUT.thought, 4.2);
  await wait(3, run);
  game.clasp = false; game.halt = false; game.lookTarget = 0; game.gaze = 0.25 + 0.75 * unease(game.st.used);
  await wait(1.6, run);
}

// 商店街の立て看板に、目が留まる
async function notice(run) {
  await until(() => game.s >= at(2, NOTICE.at), run);
  game.halt = true; game.lookTarget = 0; game.focus = 1;
  await wait(1.4, run); audio.hush(8);
  await wait(5.4, run);
  game.focus = 0; game.lookTarget = 1; game.gaze = 1;
  await wait(1, run);
  const known = store.get(HOME_KEY, false); await say(known ? NOTICE.again : NOTICE.text, run);
  await wait(1.2, run);
  clearLines(); hint(known ? NOTICE.thought : NOTICE.firstThought, 4); game.halt = false; game.lookTarget = 0; game.gaze = 0.25 + 0.75 * unease(game.st.used);
  await wait(2.4, run);
}
const calm = () => { audio.hushVoice(); audio.still(false); Object.assign(game, { stare: '', halt: false, clasp: false, meet: 0, lampOut: false, focus: 0 }); $('dark').classList.remove('on'); $('note').classList.remove('on'); };

// 商店街の入口。店の人は、2人に「おかえり」と言う
async function greet(run) {
  await until(() => game.s >= ZONE_START[2] + 1.5, run);
  audio.hush(5);
  await say(GREET.text, run, GREET.who);
  await wait(0.5, run);
  game.lookTarget = 0.6;
  await say(GREET.stranger, run);
  await wait(0.9, run);
  clearLines(); game.lookTarget = 0; hint(GREET.thought, 4.5);
  await wait(2.4, run);
}

// 店の人に助けを求めても、店の人のほうが彼を知っている
async function cover(c, run) {
  game.slow = true; world.meetClerk(game.s); game.lookTarget = 0.35;
  await say(c.text, run, '店の人');
  await wait(0.4, run);
  game.lookTarget = 1;
  await say(c.stranger, run);
  await wait(1.4, run);
  clearLines(); audio.hush(6); hint(c.thought, 4.5); game.slow = false;
  await wait(2.6, run);
}

// 走っても、息が切れて止まる。彼は追ってこない。遅れて、歩いてくる
async function chase() {
  const st = game.st, run = ++game.run;
  pumpWaits(); closeChoices(); clearLines(); audio.hush(6);
  if (game.inNode && !currentNode(st).final) st.nodeIdx++;
  game.inNode = false; game.glance = 0; hintTimer = 0; $('hint').classList.remove('on'); $('hint').textContent = ''; // 走って遮った会話は戻らない
  Object.assign(game, { slow: false, chase: true, talking: false, lookTarget: 0, faceDrop: 0, pair: null });
  $('run').disabled = true;
  try {
    await wait(5.2, run);
    game.chase = false;                    // 息が切れて、立ち止まる
    await wait(1.4, run);
    for (let k = 0; k < 5; k++) { audio.step(0.05 + k * 0.05, -0.3, true, 0.8 - k * 0.15); await wait(0.62, run); }
    game.lookTarget = 1; game.gaze = 1;
    await wait(1.1, run);
    await say(chaseLine(st), run);
    await wait(1.6, run);
    clearLines(); game.lookTarget = 0; game.gaze = 0.25 + 0.75 * unease(st.used);
    snapshot();
    $('run').disabled = false;
    conversation(run);
  } catch (e) { if (e !== CANCEL) throw e; } finally { if (run === game.run) game.chase = false; $('run').disabled = false; }
}

async function finish(id, fled = false) {
  if (game.phase !== 'play') return;
  calm(); game.phase = 'ending'; game.flee = fled; game.chase = false; game.pair = null; game.talking = false;
  const run = ++game.run;
  pumpWaits(); closeChoices(); audio.want([...FAREWELL.map((f) => f.text), ...HOME_VOICES, HOMECOMING[id], ...game.st.leaked.map((f) => RECALL[f]).filter(Boolean), RECALL_NONE]);
  $('hud').classList.add('off');
  let quote = null;
  try {
    if (id === 'farewell') {
      clearLines(); $('hud').classList.add('speak');
      game.mode = 'face'; game.lookTarget = 1; game.gaze = 1;
      await wait(1.8, run);
      const f = pickFarewell(game.st);
      game.st.coldRead = !!f.coldRead; quote = f.text;
      if (f.coldRead) audio.hush(12);
      await say(f.text, run);
      await wait(2.8, run);
      clearLines(); game.mode = 'leave';
      await wait(5, run);
    } else if (id === 'turn') {
      clearLines();
      game.mode = 'face'; game.lookTarget = 1; game.gaze = 1; game.turnPhase = 'smile'; audio.hush(10);
      await wait(1.9, run);               // まだ笑っている。顔がはっきり見える
      game.turnPhase = 'blank';
      await wait(1.7, run);               // 笑顔だけが消える
      game.turnPhase = 'dark'; game.lampDim = 0.35;
      await wait(1.8, run);
    } else {
      await wait(fled ? 2.6 : 0.6, run);
    }
    $('fade').classList.add('on');
    await wait(1.6, run);
  } catch (e) { if (e !== CANCEL) throw e; return; }
  clearLines(); game.flee = false;
  game.quote = quote; game.ending = id;
  let reply;
  try { reply = await atHome(id, run); } catch (e) { if (e !== CANCEL) throw e; return; }
  showResult(id, reply);
}

// ───────── 玄関 ─────────
const HOME_KEY = 'shiriai.home';
let homeActs = null;
function homeText(text = '', cls = '', n) { const el = $('home-text'); if (text) lay(el, text, n, n !== undefined); else el.textContent = ''; el.className = cls; el.classList.toggle('on', !!text); }
// 押すまで進まない。手を止めて、よく見てもらう場面なので時間制限はない
async function act(labels, run) {
  let picked = -1;
  $('home-acts').replaceChildren(...labels.map((t, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'choice'; lay(b, t); b.addEventListener('click', () => { picked = i; }); return b; }));
  homeActs = (i) => { if (i < labels.length) picked = i; };
  try { await until(() => picked >= 0, run); } finally { homeActs = null; $('home-acts').replaceChildren(); }
  audio.tick(); homeText();
  return picked;
}
const ENOUGH = [1.35, 1.99]; // 声の中で、言葉が詰まる秒と、「いい」が出る秒（sound/v_enough.mp3 に合わせる）
async function hisLine(text, run, far = 0) {
  // 声があるのは「それだけで、いい」だけ。ほかは文字と間だけで見せる
  const h = game.home, sec = audio.speak(text, { far });
  await typing(text, sec, sec ? 0.4 : 0.3, sec ? 0.1 : 0.085, (i) => { homeText(text, 'say', i); h.talking = sec ? audio.voicing() : /[ぁ-んァ-ヶ一-龠]/.test(text[i - 1]); }, run, () => { if (sec) h.talking = audio.voicing(); return true; });
  h.talking = false; await wait(1.5, run);
}
async function atHome(id, run) {
  const h = game.home = { cut: true, view: 'dark', light: 0, door: 0, lock: 1, himX: 0, himTurn: 0, himWalk: 0, close: 0, still: false, bow: 0.12, gazeY: -0.2, sigh: 0, tremble: 0, step: 0, talking: false, face: { smile: 0.1, brow: 0.35 } };
  const slide = async (key, to, sec) => { const from = h[key], t0 = game.clock; await until(() => { const k = clamp((game.clock - t0) / sec, 0, 1); h[key] = from + (to - from) * k; return k >= 1; }, run); };
  const again = store.get(HOME_KEY, false);
  world.prepareHome(store.get(REPLY_KEY, null), store.get(HOME_KEY, false));
  $('home').classList.add('on');
  game.phase = 'home'; audio.hush(90);
  for (const t of ENDINGS[id].pre) { homeText(t, 'mid'); await wait(2.6, run); }
  homeText(); audio.thump(); await wait(0.7, run); audio.lock();
  await world.prepareHome(store.get(REPLY_KEY, null), store.get(HOME_KEY, false));
  $('fade').classList.remove('on');
  await wait(1.6, run);
  let skip = false;
  homeText('真っ暗だ。');
  if (again) skip = (await act(['電気をつける', '結果を見る'], run)) === 1; else await act(['電気をつける'], run);
  if (skip) { leaveHome(); return null; }
  audio.click(); h.light = 1; await wait(0.07, run); h.light = 0.05; await wait(0.16, run); h.light = 1; audio.swell();
  await wait(2.4, run);
  homeText('壁いちめんに、さっきの人。'); await wait(2.8, run);
  homeText('……どうして、うちに。'); await wait(2.2, run); homeText();
  // 正体を知る前に、本人が帰ってくる。鍵を探す音の中で、貼り紙を読む
  for (let k = 0; k < 6; k++) { audio.step(0.05 + k * 0.045, 0, true, 0.9 - k * 0.11); if (k === 3) h.view = 'door'; await wait(0.6, run); }
  await wait(0.7, run); homeText('足音が、ドアの前で止まった。');
  let fumbling = true;
  (async () => { while (fumbling) { audio.keys(); await wait(1.1 + Math.random() * 0.9, run); } })().catch((e) => { if (e !== CANCEL) throw e; });
  await wait(2.4, run); homeText('鍵を、出している。'); await wait(1.8, run);
  h.view = 'dark';
  await act(['まん中の貼り紙を読む'], run);
  h.view = 'letter'; await wait(4.8, run);
  fumbling = false; // 音がやむ。読み終わるのを待っていたように
  homeText('……自分の、字だ。'); await wait(2.6, run); homeText();
  if (!again) { // 同じ写真なのに、さっきは見えていなかった人がいる
    world.noticeHome(true); h.view = 'dark'; await wait(1.5, run);
    homeText('……写真の隣に、自分がいる。'); await wait(3, run); homeText();
  }
  h.view = 'door'; await wait(1.5, run);
  audio.unlock(); await slide('lock', 0, 0.35);
  homeText('外から、鍵が開いた。');
  let reply;
  if (await act(['ドアを開ける', 'ドアを押さえる'], run)) {
    reply = 'shut'; audio.thump(0.3); await wait(1.2, run);
    await hisLine('……うん。開けなくて、いいよ', run, 1); await hisLine('また明日、駅で待ってる', run, 1);
  } else {
    audio.open(); h.view = 'him'; await slide('door', 1, 1.3); await wait(0.5, run);
    h.bow = 0; h.gazeY = 0; h.face = { smile: 0.45, squint: 0.2, brow: 0.35 }; await wait(0.7, run); // うつむいていて、こちらに気づく
    await hisLine('……ただいま', run);
    const told = game.st.leaked.filter((f) => RECALL[f] && !(f === 'mother' && id === 'farewell')); // 話したことを、1つだけ
    if (told.length) await hisLine(RECALL[told[Math.floor(Math.random() * told.length)]], run);
    else if (!game.st.leaked.some((f) => RECALL[f])) await hisLine(RECALL_NONE, run);
    await hisLine(HOMECOMING[id], run);
    if (await act(['おかえり', '……どちら様ですか'], run)) {
      // 笑顔が抜けて、目を落とす。それから、他人用の笑顔をつくり直す
      reply = 'who'; h.close = 0.7; h.face = { smile: 0, brow: 0.5, wide: 0.2 }; await wait(1.3, run);
      h.gazeY = -0.3; h.bow = 0.16; h.sigh = 1; h.face = { smile: 0, brow: 0.9, press: 0.55 }; await wait(1.9, run);
      h.sigh = 0; h.bow = 0; h.gazeY = 0; h.face = { smile: 0.55, brow: 0.45 }; await wait(0.8, run);
      await hisLine('……あ、すみません。部屋、間違えました', run); h.bow = 0.35; h.gazeY = -0.2; await wait(1.1, run); h.bow = 0.05;
      await slide('door', 0, 1.5); audio.thump(0.2);
      for (let k = 0; k < 4; k++) { audio.step(0.2 - k * 0.045, 0, true, 0.5 + k * 0.1); await wait(0.62, run); }
    } else {
      // 固まる → うつむいて、こらえる → 顔を上げて、笑う
      reply = 'welcome'; h.still = true; h.close = 1; h.face = { smile: 0.05, wide: 0.5, brow: 0.55, noBlink: true }; await wait(1.7, run);
      h.still = false; h.gazeY = -0.35; h.bow = 0.3; h.sigh = 1; h.tremble = 1; h.face = { smile: 0.1, brow: 1, press: 0.8, shut: true }; await wait(2.4, run);
      h.bow = 0.02; h.gazeY = 0; h.sigh = 0; h.face = { smile: 0.4, squint: 0.4, brow: 1, press: 0.35, frown: 0.15 }; await wait(1.1, run);
      await hisLine('……うん', run);
      h.step = 1; h.tremble = 0.4; h.face = { smile: 0.55, squint: 0.6, brow: 1, frown: 0.12 }; await wait(1.6, run);
      // 「それだけで」で言葉が詰まり、口を結んでこらえ、「いい」で笑う
      const choke = (async () => {
        await wait(ENOUGH[0], run); h.tremble = 1; h.sigh = 0.6; h.gazeY = -0.12; h.face = { smile: 0.2, squint: 0.55, brow: 1, press: 0.85, frown: 0.3 };
        await wait(ENOUGH[1] - ENOUGH[0] - 0.12, run); h.tremble = 0.5; h.sigh = 0; h.gazeY = 0; h.face = { smile: 0.75, squint: 0.8, brow: 1, frown: 0.12 };
      })();
      await Promise.all([hisLine('それだけで、いい', run), choke]); await wait(1.2, run);
    }
  }
  homeText(); await wait(0.6, run);
  $('fade').classList.add('on'); await wait(1.8, run);
  homeText('翌日。十九時すぎ。', 'mid'); await wait(2.4, run);
  homeText('「……あれ? 久しぶり!」', 'mid big'); if (!audio.speak('……あれ? 久しぶり!')) for (let k = 0; k < 6; k++) { audio.blip(false, 0.3, 0.6); await wait(0.12, run); }
  await wait(3.8, run);
  store.set(HOME_KEY, true); leaveHome();
  return reply;
}
function leaveHome() { homeText(); $('home').classList.remove('on'); $('home-acts').replaceChildren(); $('fade').classList.add('on'); }

function showResult(id, reply) {
  game.phase = 'result';
  window.claude?.hot?.snapshot?.(() => ({}));
  const e = ENDINGS[id];
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(STORE_KEY) || '[]'); } catch (err) { /* 保存なしで続ける */ }
  if (!seen.includes(id)) seen.push(id);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(seen)); } catch (err) { /* 同上 */ }
  $('end-title').textContent = e.title;
  const body = $('end-lines'); body.innerHTML = '';
  const unseen = Object.keys(WHAT_IF).filter((k) => !seen.includes(k));
  const lines = [e.lines[0], ...(reply ? [HOME_LINES[reply]] : []), unseen.length ? WHAT_IF[unseen[Math.floor(Math.random() * unseen.length)]] : ALL_SEEN];
  lines.forEach((t, i) => { const p = document.createElement('p'); lay(p, t); if (i === lines.length - 1) p.className = 'if'; p.style.animationDelay = `${0.6 + i * 1.5}s`; body.appendChild(p); });
  game.walk.done = true; store.set(WALK_KEY, game.walk); store.set(PLAYS_KEY, store.get(PLAYS_KEY, 0) + 1);
  if (reply) store.set(REPLY_KEY, reply);
  $('retry').hidden = !game.walk.cps.length;
  $('retry-at').replaceChildren(...game.walk.cps.map((c, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost'; b.textContent = CP_NAME[c.key]; b.addEventListener('click', () => restart(i)); return b; }));
  $('post').href = postUrl();
  $('seen').textContent = `見た結末 ${seen.length} / ${Object.keys(ENDINGS).length}`;
  const delay = 0.6 + lines.length * 1.5;
  $('end-detail').style.animationDelay = `${delay}s`;
  $('result').classList.add('on');
}

let hintTimer = 0;
function hint(text, sec) { const el = $('hint'); lay(el, text); el.classList.add('on'); hintTimer = game.clock + sec; }

function shareText() {
  const e = ENDINGS[game.ending];
  let seen = 1;
  try { seen = JSON.parse(localStorage.getItem(STORE_KEY) || '[]').length || 1; } catch (err) { /* 数えずに続ける */ }
  const lines = [`${POST_LINES[game.ending]}\n\n5分の心理ホラー『知り合いのふり』\n結末「${e.title}」（${seen}/${Object.keys(ENDINGS).length}）`];
  lines.push('※結末は、まだの人に言わないでください\n#知り合いのふり');
  return lines.join('\n');
}
// Xの投稿画面を開く。結末の名前と最後の一言だけで、話の中身は書かない
const PUBLIC_URL = document.querySelector('meta[property="og:url"]').content;
const postUrl = () => 'https://x.com/intent/post?text=' + encodeURIComponent(shareText()) + '&url=' + encodeURIComponent(PUBLIC_URL);
$('share').addEventListener('click', async () => {
  const text = shareText() + '\n' + PUBLIC_URL, box = $('share-text');
  box.value = text; box.hidden = false;
  try { await navigator.clipboard.writeText(text); $('share').textContent = 'コピーしました'; }
  catch (err) { box.focus(); box.select(); $('share').textContent = '下の文を選んでコピー'; }
});

function startGame(saved) {
  game.run++; pumpWaits(); leaveHome(); calm();
  const plays = Math.max(store.get(PLAYS_KEY, 0), store.get(STORE_KEY, []).length);
  game.st = saved?.st ? Object.assign(createState(), saved.st) : createState(plays > 0, plays === 1);
  if (!saved?.st) game.st.first = !plays;
  world.setSign(store.get(HOME_KEY, false));
  game.walk = { cps: saved?.cps || [], done: false }; store.set(WALK_KEY, game.walk); openSettings(false);
  game.s = saved?.s ?? START_S;
  Object.assign(game, { phase: 'play', mode: 'walk', lookTarget: 0, gaze: 0.35, lampDim: 1, shownDist: game.st.distance, runHold: 0, zone: -1, userYaw: 0, userPitch: 0 });
  clearLines(); closeChoices();
  $('share-text').hidden = true; $('share').textContent = '文をコピー'; $('hint').classList.remove('on'); $('hint').textContent = ''; hintTimer = 0;
  setRoute(game.st.route || 'home'); world.meetClerk(null);
  Object.assign(game, { slow: false, glance: 0, chase: false, flee: false, step: 0, pair: null, pairK: 0, inNode: false, shownIn: -1, talking: false, faceDrop: 0, reveal: 0, revealHold: 0, unease: unease(game.st.used), turnPhase: '', surge: 0, quote: null, ending: null });
  for (const id of ['title', 'result', 'fade']) $(id).classList.remove('on');
  $('hud').classList.remove('off', 'speak'); $('hud').classList.add('on');
  conversation(game.run);
}
function snapshot() {
  window.claude?.hot?.snapshot?.(() => (game.phase === 'play' ? { st: game.st, s: game.s } : {}));
}

// ───────── HUD ─────────
function dots(v) { const n = Math.round(v * 4); return '●'.repeat(n) + '○'.repeat(4 - n); }
function updateHud() {
  const z = zoneIdx();
  if (z !== game.zone) {
    game.zone = z;
    $('zone-name').textContent = ZONES[z].name;
    $('zone-crowd').textContent = dots(ZONES[z].crowd);
    $('zone-light').textContent = dots(ZONES[z].light);
    game.zoneUntil = game.clock + 4;
  }
  $('zone').classList.toggle('on', game.clock < game.zoneUntil);
  $('run').hidden = !canRun(game.st, z) || !!game.halt || !!game.stare;
  if (showCue) { const near = tooClose(game.st, runZone()); $('run').classList.toggle('near', near); $('run-label').textContent = near ? '走っても、追いつかれる' : RUN_LABEL; }
  if (showDist) { const d = Math.round(game.shownDist); $('dist-num').textContent = d; $('dist-fill').style.transform = `scaleX(${d / 100})`; }
  if (game.choice) $('timer-fill').style.transform = `scaleX(${clamp((game.choice.deadline - game.clock) / game.choice.limit, 0, 1)})`;
  $('run-fill').style.transform = `scaleX(${clamp(game.runHold / 1.1, 0, 1)})`;
}

// ───────── 入力 ─────────
let runKey = false;
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (homeActs && e.key >= '1' && e.key <= '2') homeActs(+e.key - 1);
  if (game.phase === 'play' && e.key >= '1' && e.key <= '4') pickChoice(+e.key - 1);
  if (e.code === 'Space') { runKey = true; e.preventDefault(); }
});
addEventListener('keyup', (e) => { if (e.code === 'Space') runKey = false; });
$('choices').addEventListener('click', (e) => { const b = e.target.closest('.choice'); if (b) pickChoice(+b.dataset.i); });
const runBtn = $('run');
for (const ev of ['pointerdown']) runBtn.addEventListener(ev, (e) => { runKey = true; e.preventDefault(); });
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) runBtn.addEventListener(ev, () => { runKey = false; });
$('start').addEventListener('click', () => { audio.start(); startGame(); });
$('again').addEventListener('click', () => { audio.start(); startGame(); });
// 設定。距離の表示は動画撮影用で、初めは出さない
const DIST_KEY = 'shiriai.showDistance';
let showDist = false;
try { showDist = localStorage.getItem(DIST_KEY) === '1'; } catch (err) { /* 保存なしで続ける */ }
function applyDist() { $('dist').hidden = !showDist; $('opt-dist').checked = showDist; }
applyDist();
$('opt-dist').addEventListener('change', (e) => { showDist = e.target.checked; applyDist(); try { localStorage.setItem(DIST_KEY, showDist ? '1' : '0'); } catch (err) { /* 同上 */ } });
// 音を出せない時のための合図。足音の代わりに、走るボタンの文字で示す
if (matchMedia('(pointer: coarse)').matches) $('run-label').textContent = '走る（長押し）'; // スマホにはキーボードがない
const CUE_KEY = 'shiriai.showCue', RUN_LABEL = $('run-label').textContent;
let showCue = store.get(CUE_KEY, false);
$('opt-cue').checked = showCue;
$('opt-cue').addEventListener('change', (e) => { showCue = e.target.checked; store.set(CUE_KEY, showCue); if (!showCue) { $('run').classList.remove('near'); $('run-label').textContent = RUN_LABEL; } });
$('opt-sound').addEventListener('change', () => { audio.start(); audio.toggle(); if (game.paused) audio.pause(true); });
function openSettings(on) { $('settings-panel').hidden = !on; $('settings-open').setAttribute('aria-expanded', on); game.paused = on && game.phase === 'play'; $('paused').hidden = !game.paused; audio.pause(game.paused); }
document.addEventListener('visibilitychange', () => audio.pause(document.hidden || game.paused));
$('settings-open').addEventListener('click', () => openSettings($('settings-panel').hidden));
const cv = $('view');
cv.addEventListener('pointerdown', (e) => { openSettings(false); game.dragging = true; cv.setPointerCapture?.(e.pointerId); audio.start(); });
cv.addEventListener('pointermove', (e) => { if (!game.dragging) return; game.userYaw = clamp(game.userYaw - e.movementX * 0.004, -1.3, 1.3); game.userPitch = clamp(game.userPitch - e.movementY * 0.003, -0.4, 0.4); });
for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, () => { game.dragging = false; });

// 字幕ブロックの上端(px)。顔はこれより上に収める。
const portrait = () => innerWidth < innerHeight;
let topPx = 0, topAt = -1;
function textTop() {
  if (game.clock - topAt > 0.15) { topAt = game.clock; topPx = (($('hint').textContent ? $('hint') : $('lines')).getBoundingClientRect().top) || innerHeight * 0.55; }
  return topPx;
}

// ───────── メインループ ─────────
const world = await createWorld(cv, (k) => { $('start').textContent = `夜道を用意中 ${Math.round(k * 95)}%`; }).catch((e) => { $('start').textContent = '読み込めませんでした'; $('load-error').hidden = false; throw e; });
addEventListener('resize', world.resize);
new ResizeObserver(world.resize).observe(cv);
// まだ選んでいない間は、角の手前で立ち止まる
const atCorner = () => !game.st.route && !game.flee && Math.abs(game.s - FORK.stopAt) < 0.6;
let last = performance.now();
function frame(now) {
  if (game.paused) { last = now; requestAnimationFrame(frame); return; }
  if (game.phase !== 'result') world.adapt(now - last);
  const dt = Math.min(0.05, (now - last) / 1000) * (game.timeScale || 1); last = now;
  const st = game.st;
  game.clock += dt;

  let target = 0;
  if (game.phase === 'play') {
    const node = currentNode(st);
    const nextAt = node ? ZONE_START[node.zone] + node.at * ZONES[node.zone].length : PATH_LENGTH;
    const busy = game.talking || game.choice || $('reply').textContent;
    target = game.chase ? 3.4 : game.pair != null || game.slow ? 0.5 : busy ? (game.s > nextAt + 5 ? 0.8 : 1.5) : 1.95;
    if (game.s >= PATH_LENGTH - 3 || atCorner() || game.halt) target = 0;
    const end = game.halt ? null : tick(st, dt);
    if (end) finish(end);
    if (runKey && canRun(st, zoneIdx()) && !game.halt && !game.stare && !game.chase && game.phase === 'play') {
      game.runHold += dt;
      if (game.runHold >= 1.1) { runKey = false; game.runHold = 0; const res = tryRun(st, runZone()); if (res === 'chase') chase(); else finish(res, res !== 'turn'); }
    } else game.runHold = Math.max(0, game.runHold - dt * 2);
  } else if (game.phase === 'title') {
    game.s = START_S;
  }
  if (game.flee) target = 3.4;
  game.speed += (target - game.speed) * Math.min(1, dt * (game.stare === 'hold' ? 12 : 3));
  if (game.phase === 'play' || game.flee) game.s = Math.min(atCorner() || (!st.route && !game.flee && game.s < FORK.stopAt) ? FORK.stopAt : PATH_LENGTH - 3, game.s + game.speed * dt);
  pumpWaits();

  // 返事を迷う。数秒で半歩寄り、さらに黙ると間を突いてくる
  const ch = game.choice, H = TUNING.hesitate;
  if (ch && ch.stage === 0 && game.clock - ch.at >= H.step.at) { ch.stage = 1; hesitate(st, 'step'); game.step = 1; game.extraStep = 0.12; }
  if (ch && ch.stage === 1 && game.clock - ch.at >= H.nudge.at) { ch.stage = 2; const t = hesitate(st, 'nudge'); nudge(ch.nudge || t, ch, ch.run); }
  if (!ch) game.step = 0;
  if (game.pair != null) game.pair += dt;
  game.pairK += ((game.pair != null ? 1 : 0) - game.pairK) * Math.min(1, dt * 1.6);

  // 返事の直後は、相手が一歩ぶん素早く間合いを詰める
  game.surge = Math.max(0, game.surge - dt);
  game.shownDist += ((game.clasp ? Math.min(12, st.distance) : st.distance) - game.shownDist) * Math.min(1, dt * (game.surge > 0 ? 1.4 + 2.2 * game.unease : 1.4));
  game.unease += (unease(st.used) - game.unease) * Math.min(1, dt * 0.35);
  game.faceDrop = Math.max(0, game.faceDrop - dt);
  if (hintTimer && game.clock >= hintTimer) { hintTimer = 0; $('hint').classList.remove('on'); setTimeout(() => { if (!hintTimer) $('hint').textContent = ''; }, 900); }
  game.look += (game.lookTarget - game.look) * Math.min(1, dt * 3);
  if (!game.dragging) { game.userYaw *= 1 - Math.min(1, dt * 1.5); game.userPitch *= 1 - Math.min(1, dt * 1.5); }
  if (game.flee) game.shownDist += (100 - game.shownDist) * Math.min(1, dt * 1.2);
  const sync = tooClose(st, runZone()) || game.chase; // 足音が重なる = 走っても逃げきれない

  // 足音。遠いうちは半拍ずれて背後から聞こえ、近づくと自分の歩調に重なる。
  const closeness = game.chase ? 0.93 : 1 - game.shownDist / 100, playing = game.phase === 'play' || game.phase === 'ending';
  const pb = game.bob; game.bob += dt * cadence(game.speed);
  const moving = game.speed > 0.3;
  if (Math.floor(pb / Math.PI) !== Math.floor(game.bob / Math.PI) && moving && game.stare !== 'hold') audio.step(game.speed > 2 ? 0.16 : 0.1, -0.1, false);
  const ps = game.strPhase; game.strPhase = sync ? game.bob - 0.35 : game.strPhase + dt * cadence(game.speed) * 0.94;
  // 距離の表示はないので、大きさ・こもり具合・左右の位置だけで近さが分かるようにする
  const hisStep = () => audio.step(0.025 + closeness * closeness * 0.4, game.pan, true, 1 - closeness);
  if (Math.floor(ps / Math.PI) !== Math.floor(game.strPhase / Math.PI) && moving && game.mode === 'walk' && playing && !game.chase && game.stare !== 'hold') hisStep();
  // こちらが止まっても、相手の足音は一歩多い
  if (game.wasMoving && !moving && playing && (game.unease > 0.15 || st.chases)) game.extraStep = 0.42;
  game.wasMoving = moving;
  if (game.stare === 'hold') game.extraStep = 0; // この間は、一歩多い足音も鳴らさない
  if (game.extraStep > 0 && (game.extraStep -= dt) <= 0) hisStep();
  // 機嫌が悪くなると、ときどき歩調が乱れる
  if (playing && moving && game.unease > 0.4 && (game.stutter -= dt) <= 0) { game.stutter = 5 + Math.random() * 6; game.extraStep = 0.16; }
  const zoneNow = zoneIdx();
  const buzzing = playing && zoneNow === 1 && !game.lampOut ? Math.exp(-(((game.s - ZONE_START[1] - 40) / 9) ** 2)) : playing && zoneNow === 2 && !st.seenDark ? Math.exp(-(((game.s - BLACKOUT.s) / 7) ** 2)) : 0; // 切れかけの街灯
  audio.frame(dt, { lamp: buzzing, room: game.phase === 'home' && !!game.home && !$('fade').classList.contains('on'), crowd: game.phase === 'home' || game.phase === 'result' ? 0 : ZONES[zoneNow].crowd, attitude: st.attitude, zone: game.phase === 'play' ? zoneNow : -1,
    near: game.phase === 'play' ? (game.chase ? 0.45 : Math.max(0, (38 - game.shownDist) / 38)) : 0 });

  // 表情。はじめは普通に感じのいい人。漏らした情報を使い始めてから、口は笑ったまま目だけが開いていく。
  // 彼は最後まで感じのいい人なので、表情の違和感はごく弱くとどめる
  const u = game.unease * 0.35, mix = (p, q) => { const o = {}; for (const k of new Set([...Object.keys(p), ...Object.keys(q)])) o[k] = (p[k] || 0) * (1 - u) + (q[k] || 0) * u; return o; };
  const talk = game.talking || game.choice || game.mode === 'face';
  const sunny = game.phase === 'play' && game.s < ZONE_START[1]; // 大通りでは、はっきり感じよく笑う
  let face = mix(sunny ? { smile: talk ? 1 : 0.55, squint: talk ? 0.6 : 0.3, brow: 0.3 } : { smile: talk ? 0.55 : 0.2, squint: talk ? 0.35 : 0.1, brow: talk ? 0.12 : 0 }, { smile: 0.85, wide: 0.75, brow: 0.2, grin: 0.3 });
  face.noBlink = u > 0.55;
  const brink = game.phase === 'play' && st.attitude >= 78; // 豹変の直前。怒りではなく、笑みが抜ける
  if (brink) face = { smile: 0.08, wide: 0.25, press: 0.3, noBlink: true };
  if (game.faceDrop > 0) face = u > 0.3 ? { smile: 0, wide: 0.3, press: 0.25, noBlink: true, snap: true } : { smile: 0.08, brow: 0.5, noBlink: false };
  if (game.turnPhase === 'smile') face = { smile: 0.7, squint: 0.1, brow: 0.1, noBlink: true };
  else if (game.turnPhase) face = { smile: 0, wide: 0.15, noBlink: true, snap: true };

  if (game.stare === 'hold') face = game.stareFace ? { smile: 0, wide: 0.22, noBlink: true, snap: true } : { ...face, noBlink: true };
  else if (game.stare) face = { smile: 0.75, squint: 0.4, brow: 0.2, snap: true };

  // 拒んだ瞬間・笑顔が消える直前・別れ際は、寄ってはっきり見せる。
  game.revealHold = Math.max(0, game.revealHold - dt);
  const show = game.turnPhase ? (game.turnPhase === 'dark' ? 0 : 1) : game.mode === 'face' || game.stare || game.revealHold > 0 ? 1 : brink && talk ? 0.85 : 0;
  // 顔の見え方。明るい所では普通の人。小道だけ影に沈み、街灯と自販機の前で少し戻る
  const near = (at, w) => Math.exp(-(((game.s - at) / w) ** 2));
  const lit = game.turnPhase === 'dark' ? 0 : game.clasp ? 0.15 : [1, 0.1 + 0.5 * near(ZONE_START[1] + 38, 5) + 0.4 * near(ZONE_START[1] + 61, 4), 0.75, 0.5, 0.75][zoneIdx()];
  game.faceLit += (lit - game.faceLit) * Math.min(1, dt * 1.2);
  game.reveal += (show - game.reveal) * Math.min(1, dt * (show > game.reveal ? 5 : 1.6));

  // 普通の人は、歩きながら前と相手を交互に見る。違和感が育つほど、こちらから目を離さなくなる。
  const glance = game.mode === 'walk' && !game.talking && !game.stare && Math.sin(game.clock * 0.9) < -0.1 ? 0.45 : 1;
  const gaze = game.gaze * (glance + (1 - glance) * u);

  // のぞき込み。近いほど、そして返事を迷うほど、顔が横から入ってくる。
  let peer = 0;
  if (game.mode === 'walk' && game.phase === 'play') {
    const close = clamp((62 - game.shownDist) / 45, 0, 1);
    const hes = game.choice ? clamp(1 - (game.choice.deadline - game.clock) / game.choice.limit, 0, 1) : 0;
    // はじめは返事を待って軽く振り向くだけ。のぞき込むのは、違和感が育ってから
    peer = game.choice ? hes * 0.12 + u * (close * (0.3 + 0.7 * hes) + hes * 0.25) : game.shownDist < 22 ? 0.45 * u : 0;
  }

  if (game.phase === 'home') { world.updateHome(dt, game.home); requestAnimationFrame(frame); return; }
  if (game.phase === 'result') { requestAnimationFrame(frame); return; } // 黒い画面の裏では描かない
  game.view = world.update(dt, {
    s: game.s, speed: game.speed, distance: game.shownDist, pairK: game.pairK, look: game.look, gaze,
    chase: game.chase, step: game.step, pair: game.pair, glance: game.glance,
    mode: game.stare === 'hold' ? 'face' : game.mode, talking: game.talking, userYaw: game.userYaw, userPitch: game.userPitch,
    frameTop: portrait() ? 52 : 24, frameBottom: textTop(),
    face, peer: clamp(peer, 0, 1), snapHead: game.faceDrop > 0 && u > 0.3, unease: u, reveal: game.reveal, faceLit: game.faceLit, sunny, stare: !!game.stare, meet: game.meet,
    approach: game.phase === 'ending' && game.ending !== 'turn' && !game.turnPhase,
    syncSteps: sync, lampDim: game.lampDim, focus: game.focus,
  });
  game.pan = game.view.pan;
  if (game.phase === 'play') updateHud();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
world.warm();
const readyMs = Math.round(performance.now());
if (new URLSearchParams(location.search).has('fps')) { // 実機で重さを見るための表示
  const el = document.createElement('div'); el.id = 'fps'; document.body.appendChild(el); let low = 999;
  setInterval(() => { const q = world.stats(); if (q.fps && game.phase === 'play') low = Math.min(low, q.fps); el.textContent = `読込 ${(readyMs / 1000).toFixed(1)}秒 / 毎秒 ${q.fps}コマ（最低 ${low === 999 ? '-' : low}）/ 画質 ${q.ratio}`; }, 500);
}
audio.want(NODES[0].variants.map((v) => v.text)); // 最初の一言は、歩きだす前に読んでおく
$('start').disabled = false; $('start').textContent = '歩きだす'; $('title').classList.remove('wait');
{ // 前回、途中で閉じていたら続きから歩ける
  const w = store.get(WALK_KEY, null);
  if (w && !w.done && w.cps?.length) {
    const i = w.cps.length - 1; $('resume').hidden = false; $('resume').textContent = `続きから（${CP_NAME[w.cps[i].key]}）`;
    $('resume').addEventListener('click', () => { game.walk = w; restart(i); });
  }
}

// 新しい版が配信されても、歩いている途中から再開する
const boot = (data) => { if (data && data.st) startGame(data); };
if (window.claude?.hot?.ready) window.claude.hot.ready(boot); else boot(window.claude?.hot?.data ?? {});

// 検証用（test/ のブラウザテストから使う）
window.__game = game;
window.__pick = (i) => pickChoice(i < 0 || !game.choice ? i : game.choice.order.indexOf(i)); // 元の並びの番号で選ぶ
