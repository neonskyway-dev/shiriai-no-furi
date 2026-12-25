// 判定ロジック（DOM / 3D に依存しない純粋関数群）
import { TUNING as T, ZONES, NODES, FAREWELL, RUN_RULES, DEFLECT_WARN, NUDGES, PASSERBY, COVER, COVER_NAMED, HOLD, AFTERMATH, AFTERMATH_NONE, CHASE_LINES, FORK, unease } from './data.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// varied: 2回目以降。いくつかの会話が、別の話題に入れ替わる
export function createState(varied = false) {
  return {
    distance: T.startDistance, attitude: T.startAttitude,
    drain: 0, agreeStreak: 0, deflectStreak: 0,
    alts: varied ? NODES.filter((n) => n.alt && Math.random() < 0.6).map((n) => n.id) : [],
    leaked: [], used: 0, passed: false, covered: 0, held: [], exploited: [], agreed: 0, chases: 0, nudges: 0, route: null, showedHome: false, nodeIdx: 0, coldRead: false,
  };
}

export const cover = (zone) => Math.max(zone.crowd, zone.light * 0.6);

function usable(v, st) {
  if (!v.uses.every((f) => st.leaked.includes(f))) return false;
  const w = v.when;
  if (w && w.attMin != null && st.attitude < w.attMin) return false;
  if (w && w.usedMin != null && st.used < w.usedMin) return false;
  if (w && w.shown && !st.showedHome) return false;
  if (w && w.told && st.showedHome) return false; // 曲がるのを見ただけでは、場所の名前は言えない
  if (w && w.agreedMin != null && st.agreed < w.agreedMin) return false;
  if (w && w.attMax != null && st.attitude > w.attMax) return false;
  return true;
}

// 先頭から評価して、最初に条件を満たした台詞を返す。
export function pickVariant(node, st) {
  const v = node.variants.find((x) => usable(x, st));
  return { text: v.text, uses: v.uses, choices: v.choices || node.choices };
}

function pickReply(reply, st) {
  if (!reply) return null;
  if (typeof reply === 'string') return { text: reply, uses: [] };
  const list = Array.isArray(reply) ? reply : [reply];
  const hit = list.find((r) => usable({ uses: r.uses || [], when: r.when }, st));
  return hit ? { text: hit.text, uses: hit.uses || [] } : null;
}

export function pickFarewell(st) {
  return FAREWELL.find((x) => usable(x, st));
}

// choiceIdx = -1 は時間切れ（無言）。
// 戻り値: { type, playerText, reply, ending }
export function applyChoice(st, node, variant, choiceIdx) {
  const zone = ZONES[node.zone];
  const c = cover(zone);
  const silent = choiceIdx < 0;
  const ch = silent ? { type: 'deflect', text: '……', reply: '……聞いてる?' } : variant.choices[choiceIdx];
  let d = 0, a = 0, ending = null, passed = false, covered = null, held = null;

  if (ch.type === 'agree') {
    d = T.agree.d; a = T.agree.a;
    st.agreeStreak++; st.agreed++; st.deflectStreak = 0;
    st.drain += T.agree.drain;
  } else if (ch.type === 'deflect') {
    st.deflectStreak++; st.agreeStreak = 0;
    d = T.deflect.d;
    a = st.deflectStreak >= 3 ? T.deflect.aStreak : T.deflect.a;
    if (silent) a += T.silence.a;
    st.drain = st.drain * T.deflect.drainKeep + T.deflect.drain;
  } else if (ch.type === 'deny') {
    d = T.deny.d * c; a = T.deny.a * (1 - c);
    st.agreeStreak = st.deflectStreak = 0; st.drain = 0;
    // 小道から先では、漏らした情報を使って引き止められる。断った分の距離は開かない
    if (node.zone >= 1 && !node.final) held = st.leaked.find((f) => HOLD[f] && !st.held.includes(f)) || null;
    if (held) { st.held.push(held); exploit(st, held); d = T.held.d; }
  } else if (ch.type === 'callout') {
    st.agreeStreak = st.deflectStreak = 0;
    if (ch.callout === 'strong' && (ch.inside || st.covered >= (st.leaked.includes('name') ? 2 : 1))) ending = 'shop';
    else if (ch.callout === 'strong') {
      const named = st.leaked.includes('name');
      covered = named ? { ...COVER_NAMED[Math.min(+st.covered, 1)], uses: ['name'] } : { ...COVER, uses: [] };
      if (named) exploit(st, 'name');
      st.covered = +st.covered + 1; st.drain = 0; d = T.calloutCovered.d; a = T.calloutCovered.a;
    }
    else if (ch.callout === 'weak' && node.zone === 0 && !st.passed) {
      st.passed = passed = true; d = T.calloutPassed.d; a = T.calloutPassed.a;
    } else if (ch.callout === 'weak') { d = T.calloutWeak.d; a = T.calloutWeak.a; st.drain = 0; }
    else a = T.calloutNone.a;
  }
  d += ch.d || 0; a += ch.a || 0;
  st.drain = clamp(st.drain, 0, T.drainMax);
  st.distance = clamp(st.distance + d, 0, 100);
  st.attitude = clamp(st.attitude + a, 0, 100);
  for (const f of ch.leaks || []) if (!st.leaked.includes(f)) st.leaked.push(f);

  let reply = ending ? null : passed ? { text: PASSERBY.stranger, uses: [] } : covered ? { text: covered.stranger, uses: covered.uses } : held ? { text: HOLD[held], uses: [held] } : pickReply(ch.reply, st);
  if (reply && ch.type === 'deflect' && st.deflectStreak >= 3 && !node.final) {
    reply = { text: DEFLECT_WARN[(st.deflectStreak - 3) % DEFLECT_WARN.length], uses: [], warn: true };
  }
  st.used += (variant.uses?.length ? 1 : 0) + (reply?.uses?.length ? 1 : 0);
  st.nodeIdx++;

  if (!ending) ending = checkEnd(st);
  if (!ending && node.final) {
    const need = node.zone === 4 ? (ch.type === 'deny' ? T.detourFirmDistance : T.detourFarewellDistance) : ch.type === 'deny' ? T.firmFarewellDistance : T.farewellDistance;
    ending = ch.type === 'agree' || st.distance < need ? 'escort' : 'farewell';
    if (ending === 'escort' && !st.leaked.includes('homeDirection')) { st.leaked.push('homeDirection'); st.showedHome = true; }
  }
  return { type: ch.type, playerText: ch.text, reply, ending, d, a, passed, covered, held };
}

function exploit(st, fact) { if (!st.exploited.includes(fact)) st.exploited.push(fact); }

// 逃げきれた、または別れられた後の話。何を話したかで変わる
export function pickAftermath(st, ending) {
  if (!['farewell', 'shop', 'home_seen'].includes(ending)) return null;
  const hit = AFTERMATH.find((x) => usable(x, st));
  if (hit) { hit.uses.forEach((f) => { if (!(f === 'homeDirection' && st.showedHome)) exploit(st, f); }); return hit.text; }
  return st.leaked.length || st.coldRead ? null : AFTERMATH_NONE;
}

// 距離が 0 になっても、その場では終わらない。肩の触れる距離のまま、家まで付いてくる。
export function checkEnd(st) {
  if (st.attitude >= 100) return 'turn';
  return null;
}

// 笑顔で合わせ続けた分だけ、何もしていない間も距離が縮む。
export function tick(st, dt) {
  if (st.drain > 0) st.distance = clamp(st.distance - st.drain * dt, 0, 100);
  if (st.attitude < 100) st.attitude = clamp(st.attitude - T.calm * dt, 0, 100);
  return checkEnd(st);
}

// 走っても追いつかれる近さか。足音が重なるのは、この間だけ。
export const tooClose = (st, zoneIdx) => st.distance < RUN_RULES[ZONES[zoneIdx].id].need;

export function tryRun(st, zoneIdx) {
  const rule = RUN_RULES[ZONES[zoneIdx].id];
  if (st.distance >= rule.need) return rule.success;
  // 逃げきれない。すぐ後ろを付いてきて、何事もなかったように話しかけてくる
  st.chases++; st.drain = 0;
  st.distance = Math.max(Math.min(st.distance, T.chase.floor), st.distance + T.chase.d);
  st.attitude = clamp(st.attitude + T.chase.a * st.chases, 0, 100);
  return st.attitude < 100 ? 'chase' : 'turn';
}

// 返事を迷っている間。stage: 'step' は半歩寄る、'nudge' は間を突く一言を返す。
export function hesitate(st, stage) {
  const h = T.hesitate[stage];
  st.distance = Math.max(Math.min(st.distance, T.hesitate.floor), st.distance + h.d);
  st.attitude = Math.min(99, st.attitude + (h.a || 0));
  if (stage !== 'nudge') return null;
  const list = unease(st.used) > 0.25 || st.attitude > 55 ? NUDGES.later : NUDGES.early;
  return list[st.nudges++ % list.length];
}

// 自宅の角の手前の分かれ道。idx = -1 (黙っていた) なら、足がいつもの角を曲がる。
export const atFork = (st) => !st.route && st.nodeIdx === FORK.before;
export function applyFork(st, idx) {
  const ch = FORK.choices[Math.max(0, idx)];
  st.route = ch.type;
  // 家の場所を話していると、遠回りしても戸惑わず、そのまま付いてくる
  const expected = ch.type === 'detour' && st.leaked.includes('homeDirection');
  if (expected) exploit(st, 'homeDirection');
  st.distance = clamp(st.distance + (expected ? 0 : ch.d), 0, 100);
  st.attitude = clamp(st.attitude + ch.a, 0, 100);
  let line = null;
  if (ch.type === 'home') {
    const known = st.leaked.includes('homeDirection');
    line = { text: known ? FORK.seen.known : FORK.seen.fresh, uses: ['homeDirection'] };
    if (!known) { st.leaked.push('homeDirection'); st.showedHome = true; }
    st.used++;
  } else { st.nodeIdx = FORK.detourNode; st.drain = 0; }
  return { route: ch.type, playerText: idx < 0 ? FORK.silent : ch.text, line, ending: checkEnd(st) };
}

export const chaseLine = (st) => CHASE_LINES[Math.min(st.chases, CHASE_LINES.length) - 1];

export function currentNode(st) {
  const n = NODES[st.nodeIdx];
  return !n ? null : n.alt && st.alts.includes(n.id) ? { ...n, ...n.alt } : n;
}
// 声をかけられてすぐには走り出せない。最初の2往復が済んでから
export const canRun = (st) => st.nodeIdx >= 2;
