// 声が要る台詞を data.js から集める。台詞を足したり直したりしたら、これで足りない声が分かる
//   node tools/voice_lines.mjs          足りない台詞を JSON で出す
//   node tools/voice_lines.mjs --write  sound/ にある声だけを js/voices.js に登録し、使わなくなったものを外す
import fs from 'node:fs'; import crypto from 'node:crypto';
import * as D from '../js/data.js'; import { VOICES } from '../js/voices.js';
export const id = (t) => VOICES[t] || 'x' + crypto.createHash('md5').update(t).digest('hex').slice(0, 6);
const his = new Set(), add = (t) => t && /[ぁ-んァ-ヶ一-龠]/.test(t) && his.add(t);
const reply = (r) => (Array.isArray(r) ? r : [r]).forEach((x) => add(typeof x === 'string' ? x : x?.text));
for (const n of D.NODES) for (const v of [n, n.alt].filter(Boolean)) { v.variants?.forEach((x) => { add(x.text); x.choices?.forEach((c) => reply(c.reply)); }); v.choices?.forEach((c) => reply(c.reply)); }
[...D.DEFLECT_WARN, ...D.NUDGES.early, ...D.NUDGES.later, D.PASSERBY.stranger, D.REMINDER.line, D.BLACKOUT.text, D.BLACKOUT.again, D.NOTICE.text, D.NOTICE.again, D.GREET.stranger, D.COVER.stranger, ...D.COVER_NAMED.map((c) => c.stranger), ...Object.values(D.HOLD), ...D.CHASE_LINES, D.FORK.nudge, D.FORK.seen.fresh, D.FORK.seen.known, ...D.FAREWELL.map((f) => f.text), ...Object.values(D.HOMECOMING), ...Object.values(D.RECALL), D.RECALL_NONE, '……聞いてる?'].forEach(add);
for (const m of fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8').matchAll(/(?:hisLine|audio\.speak)\('([^']+)'/g)) add(m[1]);
const all = [...his].map((text) => ({ id: id(text), who: 'he', text }));
all.push({ id: id(D.PASSERBY.text), who: 'neighbor', text: D.PASSERBY.text }, ...[D.GREET.text, D.COVER.text, ...D.COVER_NAMED.map((c) => c.text)].map((text) => ({ id: id(text), who: 'shop', text })));
const has = (l) => fs.existsSync(new URL(`../sound/v_${l.id}.mp3`, import.meta.url));
if (process.argv[2] === '--write') {
  fs.writeFileSync(new URL('../js/voices.js', import.meta.url), '// 台詞 → 声のファイル（sound/v_*.mp3）。tools/voice_lines.mjs が書き出す\nexport const VOICES = ' + JSON.stringify(Object.fromEntries(all.filter(has).map((l) => [l.text, l.id])), null, 1) + ';\n');
  console.log('声', all.filter(has).length, '/', all.length, '足りない:', all.filter((l) => !has(l)).map((l) => l.text).join(' / ') || 'なし');
} else console.log(JSON.stringify(all.filter((l) => !has(l))));
