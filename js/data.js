// 『知り合いのふり』 データ定義
// 相手の台詞はすべて { text, uses } を持つ。uses に書いた事実が
// すべて leaked（プレイヤーが漏らした事実）に入っている時だけ発話できる。
// 具体的な情報を漏らされる前に言えるのは、STARE の homeDirection だけ。

export const FACTS = {
  name:          { label: '名字（佐伯）',            keywords: /佐伯/ },
  workplace:     { label: '勤め先（印刷会社）',      keywords: /印刷/ },
  mother:        { label: '母親のこと（腰・実家）',  keywords: /腰|実家|お母さん|母/ },
  homeDirection: { label: '家の場所（公園の手前）',  keywords: /公園/ },
  livesAlone:    { label: '一人暮らしであること',    keywords: /一人/ },
};

// 相手が「漏らされた情報」を何回使ったかで、違和感が 0→1 に育つ。使うまでは、ただの感じのいい人。
export const unease = (used) => 1 - Math.pow(0.72, used);

export const TUNING = {
  startDistance: 70,
  startAttitude: 10,
  agree:   { d: -5, a: -10, drain: 0.22 },
  deflect: { d: -1, a: 3, aStreak: 6, drain: 0.04, drainKeep: 0.55 },
  deny:    { d: 9, a: 30 },
  // 返事を迷った時。step 秒で半歩寄り、nudge 秒で間を突いてくる。寄るだけでは捕まらない(floor)
  hesitate: { extra: 3, step: { at: 3.4, d: -4 }, nudge: { at: 6.2, d: -2, a: 2 }, floor: 4 },
  // 小道で走って逃げきれなかった時
  chase: { d: -14, a: 12, floor: 8 },
  calloutPassed: { d: 0, a: 3 },
  held: { d: -4 },            // 漏らした情報で引き止められた時。断っても離れられず、逆に寄られる
  calloutCovered: { d: 4, a: 8 },
  calloutWeak: { d: 7, a: 8 },
  calloutNone: { a: 24 },
  silence: { a: 5 },
  drainMax: 1.6,
  farewellDistance: 32,
  detourFarewellDistance: 48,   // 遠回りの先では、送り届けたがって離れにくい
  detourFirmDistance: 30,
  firmFarewellDistance: 15,   // 最後の角で、はっきり断った時に必要な距離
  calm: 0.14,                 // 何もなければ相手は少しずつ落ち着く(/秒)
};

// length は道のり(m)。crowd / light は 0..1。
export const ZONES = [
  { id: 'main_street', name: '大通り',       crowd: 0.8, light: 0.8, length: 90 },
  { id: 'alley',       name: '小道',         crowd: 0.1, light: 0.2, length: 75 },
  { id: 'shops',       name: '商店の明かり', crowd: 0.4, light: 0.9, length: 70 },
  { id: 'home_corner', name: '自宅近くの角', crowd: 0.1, light: 0.4, length: 60 },
  { id: 'detour',      name: 'コンビニの通り', crowd: 0.5, light: 0.9, length: 60 }, // 遠回りした時だけ、最後の区間がこちらになる
];

// 走った時の判定。need は必要な distance。これより近い間は、相手の足音がこちらの歩調に重なる（走っても逃げきれない合図）。
export const RUN_RULES = {
  main_street: { need: 0,  success: 'station' },
  alley:       { need: 75, success: 'shop' },
  shops:       { need: 45, success: 'shop' },
  home_corner: { need: 50, success: 'home_seen' },
  detour:      { need: 25, success: 'shop' },
};

const NOBODY = { type: 'callout', callout: 'none', text: '（あたりを見回す。誰もいない）',
  reply: '……大丈夫? 誰か、探してる?' };

export const NODES = [
  // ───────── 区間1 大通り ─────────
  {
    id: 'm1', zone: 0, at: 0.45, timeLimit: 9,
    variants: [{ uses: [], text: 'あれ? ……やっぱり。久しぶり!' }],
    choices: [
      { type: 'agree',   text: 'あ……どうも、お久しぶりです', reply: 'だよね。変わってないなあ' },
      { type: 'deflect', text: 'あ、どうも。今日は冷えますね', reply: 'ほんと、急に寒くなったよね' },
      { type: 'deny',    text: 'すみません、どちら様でしょうか', reply: 'え、忘れちゃった? まあ、だいぶ経つもんね' },
      { type: 'callout', callout: 'weak', text: '（通りすがりの人に目を向ける）',
        reply: 'あ、邪魔になってるね。こっち寄ろうか' },
    ],
    alt: { // 2回目以降の別の会話
      variants: [
        { uses: [], text: '……ああ。今日は、その顔か。……うん。久しぶり!' },
      ],
      choices: [
        { type: 'agree', text: 'あ……ああ、どうも。お久しぶりです', reply: 'うん、久しぶり。元気そうでよかった' },
        { type: 'deflect', text: 'びっくりしました。風、冷たいですね', reply: 'ごめんごめん。ほんと、寒いね' },
        { type: 'deny', text: 'すみません、どなたですか', reply: 'ひどいなあ。……まあ、暗いしね' },
        { type: 'callout', callout: 'weak', text: '（すれ違う人に、目で訴える）', reply: 'ん? 誰か探してる?' },
      ],
    },
  },
  {
    id: 'm3', zone: 0, at: 0.68, timeLimit: 8,
    variants: [{ uses: [], text: 'ごめん、ど忘れ。……名前、なんて呼んでたっけ' }],
    choices: [
      { type: 'agree',   text: 'えっと……たしか、佐伯さん、って', leaks: ['name'],
        reply: { uses: ['name'], text: 'そうそう、佐伯さん。佐伯さんだ' } },
      { type: 'deflect', text: '呼び方なんて、何でもいいですよ', reply: 'そう? じゃあ、今まで通りで' },
      { type: 'deny',    text: '名前をご存じないなら、やっぱり人違いです', reply: 'ほんとごめん。顔は覚えてるんだけどなあ' },
      { type: 'callout', callout: 'weak', text: '（信号待ちの人たちの方へ寄る）',
        reply: 'そっち混んでるよ。大丈夫?' },
    ],
    alt: { // 2回目以降の別の会話
      variants: [
        { uses: [], text: '連絡先、整理しててさ。名前の漢字、どう書くんだっけ' },
      ],
      choices: [
        { type: 'agree', text: 'にんべんのほうです。佐伯の、佐', leaks: ['name'], reply: { uses: ['name'], text: '佐伯さん。そうだ、それだ' } },
        { type: 'deflect', text: '普通の字ですよ', reply: '普通、か。今度、教えてよ' },
        { type: 'deny', text: '知らない方に、名前は教えません', reply: '……厳しいなあ。忘れただけなのに' },
        { type: 'callout', callout: 'weak', text: '（信号待ちの人たちの方へ寄る）', reply: 'そっち混んでるよ。大丈夫?' },
      ],
    },
  },
  {
    id: 'm4', zone: 0, at: 0.87, timeLimit: 8,
    variants: [
      { uses: ['name'], text: '佐伯さん、仕事はまだ、あそこ?' },
      { uses: [], text: '仕事はまだ、あそこ?' },
    ],
    choices: [
      { type: 'agree',   text: 'ええ、まあ。今日も刷り直しで、この時間で', leaks: ['workplace'],
        reply: { uses: ['workplace'], text: '印刷かあ。大変だよね、あそこ' } },
      { type: 'deflect', text: 'まあ、ぼちぼちです', reply: 'ぼちぼちが一番だよ' },
      { type: 'deny',    text: '「あそこ」って、どこのことですか', reply: 'あ、ごめん。変わってたら失礼だったね' },
      { type: 'callout', callout: 'weak', text: '「すみません、今何時ですか」（通行人に）',
        reply: '七時過ぎだね。急いでた?' },
    ],
    alt: { // 2回目以降の別の会話
      variants: [
        { uses: ['name'], text: '佐伯さん、今日も残業?' },
        { uses: [], text: '今日も残業? 遅いね' },
      ],
      choices: [
        { type: 'agree', text: 'ええ。……まだ、インクの匂いします?', leaks: ['workplace'], reply: { uses: ['workplace'], text: '印刷か。体、壊さないでよ' } },
        { type: 'deflect', text: 'そちらこそ、遅いですね', reply: '俺? 俺はいつも、これくらい' },
        { type: 'deny', text: '仕事の話は、したくないです', reply: 'そっか。疲れてるんだね' },
        { type: 'callout', callout: 'weak', text: '「すみません、今何時ですか」（通行人に）', reply: '七時過ぎだね。急いでた?' },
      ],
    },
  },

  // ───────── 区間2 小道 ─────────
  {
    id: 'a1', zone: 1, at: 0.12, timeLimit: 8,
    variants: [{ uses: [], text: '静かだね、この道。……足元、見える?' }],
    choices: [
      { type: 'agree',   text: 'ええ。急いで帰っても、誰も待ってないので', leaks: ['livesAlone'],
        reply: { uses: ['livesAlone'], text: 'そっか。……ちゃんと食べてる?' } },
      { type: 'deflect', text: '猫がよくいるんですよ、このへん', reply: '猫かあ。今日はいないね' },
      { type: 'deny',    text: 'あの、どこまで付いてくるんですか', reply: '付いてくる、って。……言い方' },
      NOBODY,
    ],
    alt: { // 2回目以降の別の会話
      variants: [
        { uses: [], text: 'この道、いつも通るの? ……誰とも会わないね' },
      ],
      choices: [
        { type: 'agree', text: '近いので。……まあ、待ってる人もいないですし', leaks: ['livesAlone'], reply: { uses: ['livesAlone'], text: '一人、か。……気楽でいいね' } },
        { type: 'deflect', text: '星、今日はよく見えますね', reply: 'ほんとだ。……こういう時間、いいね' },
        { type: 'deny', text: '少し、離れて歩いてもらえますか', reply: '……うん。これくらい?' },
        NOBODY,
      ],
    },
  },
  {
    id: 'a2', zone: 1, at: 0.42, timeLimit: 8,
    variants: [
      { uses: ['livesAlone'], text: '一人だと、ご家族も心配するでしょ。元気にしてる?' },
      { uses: [], text: 'ご家族は元気? 最近、会えてる?' },
    ],
    choices: [
      { type: 'agree',   text: 'まあ、元気です。母の腰が、ちょっとあれですけど', leaks: ['mother'],
        reply: { uses: ['mother'], text: '腰かあ。お母さん、心配だね' } },
      { type: 'deflect', text: 'どうでしょう。そちらは、お変わりないですか', reply: '俺? 俺はずっとこんな感じ' },
      { type: 'deny',    text: '家族の話は、ちょっと', reply: '……そう。聞いちゃいけなかった?' },
      NOBODY,
    ],
    alt: { // 2回目以降。真相を知って聞くと、夫の言葉だと分かる
      variants: [{ uses: [], text: '困った時に、電話できる人はいる? ……いるなら、いいんだ' }],
      choices: [
        { type: 'agree', text: 'あ、母に電話……。腰、痛いって言ってたな', leaks: ['mother'], reply: { uses: ['mother'], text: 'うん。……お母さん、声を聞くだけで喜ぶよ' } },
        { type: 'deflect', text: 'まあ、なんとかなってます', reply: 'そっか。……なんとか、してるんだね' },
        { type: 'deny', text: 'なんでそんなこと、聞くんですか', reply: '……心配だから。それだけ' },
        NOBODY,
      ],
    },
  },
  {
    id: 'a3', zone: 1, at: 0.72, timeLimit: 8,
    variants: [{ uses: [], text: '前もこうやって歩いたよね。覚えてる?' }],
    choices: [
      { type: 'agree',   text: 'ああ……ありましたね、そんなことも', d: -3, reply: 'でしょ。あの時も寒かった' },
      { type: 'deflect', text: '最近、物覚えが悪くて', reply: 'はは。俺はよく覚えてるよ' },
      { type: 'deny',    text: '覚えていません。初めてだと思います', reply: '……そういうこと、言うんだ' },
      NOBODY,
    ],
    alt: { // 2回目以降の別の会話
      variants: [
        { uses: [], text: 'こういう夜、前にもあったよね。風の匂いが、同じだ' },
      ],
      choices: [
        { type: 'agree', text: '言われてみれば、そうかも', d: -3, reply: 'でしょ。俺、こういうの忘れないんだ' },
        { type: 'deflect', text: '冬の匂いがしますね', reply: 'うん。……この匂い、好きだな' },
        { type: 'deny', text: 'それは、私じゃないと思います', reply: '……間違えないよ。俺は' },
        NOBODY,
      ],
    },
  },

  // ───────── 区間3 商店の明かり ─────────
  {
    id: 's2', zone: 2, at: 0.26, timeLimit: 9,
    variants: [
      { uses: ['workplace'], text: '印刷の仕事って、毎日こんな時間まで? 大変だね' },
      { uses: [], text: '毎日、この時間なの? 大変だね' },
    ],
    choices: [
      { type: 'agree',   text: 'だいたい毎日、この時間です', d: -3, reply: 'そっか。毎日、おつかれさま' },
      { type: 'deflect', text: '今日はたまたまです', reply: 'たまたま、か。……会えて、よかった' },
      { type: 'deny',    text: '答える必要、ありますか', reply: 'ないよ。ないけどさ' },
      { type: 'callout', callout: 'strong', text: '「すみません!」（店先を掃く店員に）', reply: '' },
    ],
    alt: { // 2回目以降。真相を知って聞くと、夫の言葉だと分かる
      variants: [{ uses: [], text: '今日は、どんな日だった? ……聞くのが、習慣でさ' }],
      choices: [
        { type: 'agree', text: 'いつもどおりです。毎日、同じで', d: -3, reply: 'うん。……同じ毎日が、一番いいよ' },
        { type: 'deflect', text: '特に、なにも', reply: 'なにもない日の話も、聞きたいんだ' },
        { type: 'deny', text: '話すことは、ありません', reply: '……昨日も、そう言ってた' },
        { type: 'callout', callout: 'strong', text: '「すみません!」（店先を掃く店員に）', reply: '' },
      ],
    },
  },
  {
    id: 's3', zone: 2, at: 0.58, timeLimit: 9,
    variants: [{ uses: [], text: '家、もうすぐだよね。送ってくよ' }],
    choices: [
      { type: 'agree',   text: '大丈夫です、公園まで行かないくらいなんで', leaks: ['homeDirection'],
        reply: 'うん。……知ってる' },
      { type: 'deflect', text: 'まだ少し歩きます', reply: 'じゃあ、まだ話せるね' },
      { type: 'deny',    text: 'ここで結構です。ここで別れましょう', reply: 'ここで? ……もうちょっとだけ、いいでしょ' },
      { type: 'callout', callout: 'strong', text: '「あの、すみません!」（店の中へ）', reply: '' },
    ],
    alt: { // 2回目以降。真相を知って聞くと、夫の言葉だと分かる
      variants: [{ uses: [], text: '夕飯、何がいい? ……あ、いや。何、食べるのかなって' }],
      choices: [
        { type: 'agree', text: '近所のお惣菜ですかね。公園の手前の', leaks: ['homeDirection'], reply: { uses: ['homeDirection'], text: '公園の手前の。……あそこ、おいしいよね' } },
        { type: 'deflect', text: 'まだ、決めてません', reply: 'じゃあ、温かいものにしよう。……しなよ、温かいもの' },
        { type: 'deny', text: 'あなたには、関係ないです', reply: '……そうだね。ごめん' },
        { type: 'callout', callout: 'strong', text: '「あの、すみません!」（店の中へ）', reply: '' },
      ],
    },
  },

  // ───────── 区間4 自宅近くの角 ─────────
  {
    id: 'h2', zone: 3, at: 0.28, timeLimit: 8,
    variants: [
      { uses: ['livesAlone'], text: '一人だと、帰ってから、さみしくない?',
        choices: [
          { type: 'agree',   text: '少しだけ、そうかもしれません', d: -6, reply: 'うん。……だよね' },
          { type: 'deflect', text: 'テレビ、つけっぱなしなので', reply: 'はは。それ、いいね' },
          { type: 'deny',    text: '放っておいてください', reply: '……うん。ごめん' },
          NOBODY,
        ] },
      { uses: [], text: '帰ったら、まず何するの?' },
    ],
    choices: [
      { type: 'agree',   text: 'ごはんですね。誰も待ってないので、適当に', leaks: ['livesAlone'],
        reply: { uses: ['livesAlone'], text: 'そっか。……適当でも、ちゃんと食べなよ' } },
      { type: 'deflect', text: 'どうでしょうね', reply: 'はは。決めてないんだ' },
      { type: 'deny',    text: 'あなたには関係ありません', reply: '……関係ない、か' },
      NOBODY,
    ],
    alt: { // 2回目以降。真相を知って聞くと、夫の言葉だと分かる
      variants: [{ uses: [], text: '今日、楽しかった? ……俺は、楽しかったよ' }],
      choices: [
        { type: 'agree', text: 'はい。……なんだか、懐かしくて', d: -6, reply: '……うん。懐かしい、か。……うん' },
        { type: 'deflect', text: '寒かったです', reply: 'はは。早く、あったまらないとね' },
        { type: 'deny', text: '楽しいわけ、ないでしょう', reply: '……そうだよね。毎回、ごめん' },
        NOBODY,
      ],
    },
  },
  {
    id: 'h4', zone: 3, at: 0.8, timeLimit: 10, final: true,
    variants: [{ uses: [], text: '……じゃあ、ここで?' }],
    choices: [
      { type: 'agree',   text: '家の前まで、お願いします', d: -100, reply: 'もちろん' },
      { type: 'deflect', text: '今日はここで。おやすみなさい', d: 0, reply: '' },
      { type: 'deny',    text: 'ここで帰ってください。本当に', reply: '' },
      { type: 'callout', callout: 'none', text: '（窓の明かりに向かって声を上げる）', reply: '……大丈夫。落ち着いて' },
    ],
    alt: { // 2回目以降。真相を知って聞くと、夫の言葉だと分かる
      variants: [{ uses: [], text: '……今日は、ここまで?' }],
    },
  },

  // ───────── 遠回り コンビニの通り ─────────
  {
    id: 't1', zone: 4, at: 0.15, timeLimit: 8,
    variants: [
      { uses: ['homeDirection'], text: '公園の手前、じゃなかったっけ。……こっち、反対だよ' },
      { uses: [], text: 'あれ、こっち? ……そっか。じゃあ、遠回りしよう' },
    ],
    choices: [
      { type: 'agree',   text: 'ちょっと、寄りたいところがあって', reply: 'そうなんだ。……言ってくれればいいのに' },
      { type: 'deflect', text: 'こっちのほうが、明るいので', reply: '……明るいほうが、安心?' },
      { type: 'deny',    text: '家までは、ついてこないでください', reply: '……そっか。うん。近くまでにする' },
      { type: 'callout', callout: 'weak', text: '（明かりの下を歩く人に目を向ける）', reply: '知り合い? ……違うか' },
    ],
  },
  {
    id: 't3', zone: 4, at: 0.7, timeLimit: 10, final: true,
    variants: [{ uses: [], text: '着いたね。……入らないの?' }],
    choices: [
      { type: 'agree',   text: 'やっぱり、家まで一緒にお願いします', d: -100, reply: 'うん。そうしよう' },
      { type: 'deflect', text: '今日はここで。おやすみなさい', d: 0, reply: '' },
      { type: 'deny',    text: 'ここで帰ってください。本当に', reply: '' },
      { type: 'callout', callout: 'strong', inside: true, text: '「あの、すみません」（店の中へ入る）', reply: '' },
    ],
  },
];

const nodeAt = (id) => NODES.findIndex((n) => n.id === id);

// 自宅の角の手前で、1回だけ選ぶ。before 番目の会話に入る前に出る。
export const FORK = {
  before: nodeAt('h2'), stopAt: 231, timeLimit: 9, detourNode: nodeAt('t1'),
  hint: 'ここを曲がれば、家。……たぶん。', nudge: '……どっち?',
  silent: '（足が、勝手に角を曲がる）',
  choices: [
    { type: 'home',   text: '角を曲がる。いつもの暗い道', d: 0, a: -4 },
    { type: 'detour', text: 'まっすぐ行く。明るいコンビニのほうへ', d: 6, a: 16 },
  ],
  // 曲がった瞬間に、家の方角を知られる
  seen: { fresh: '……うん。曲がるんだね', known: 'うん。……覚えてるね' },
};

// 別れ際の台詞。coldRead は「具体的な事実を一切含まない」ことを示す唯一の例外タグ。
// 「ずらす」が3回続いた時の相手の反応。豹変の前に必ず言葉で警告する。
export const DEFLECT_WARN = ['……あれ、話しづらい?', 'また話、変えたね', '……ほんとは、分からない?'];

// 黙っている時に間を突く一言。early は普通の人、later は違和感が育ってから。
export const NUDGES = {
  early: ['あれ、覚えてない?', 'ごめん、急に話しかけすぎた?', '……考えごと?', 'あ、聞こえなかった?'],
  later: ['……思い出せそう?', '……誰だろう、って顔してる', '……覚えてない?', 'いいよ、待ってる。急がないから'],
};

// 大通りで初めて助けを求めた時。向こうは、2人を見慣れている。
export const PASSERBY = { text: 'あら、こんばんは。今日も、お二人?', stranger: 'はは。そうなんです', thought: '……今日も?' };

// 出会ってすぐ、手の中のスマホが震える。登録したのは、昨日の自分
export const REMINDER = {
  before: 'm3', text: '隣の人は、大丈夫。', thought: '自分の登録。……こんなの、入れた?',
  again: { welcome: 'きのうは、おかえりと言えた。', who: 'きょうは、「おかえり」と言う。', shut: 'きょうは、ドアを開ける。' },
  line: '……通知? 見なくて、大丈夫?',
};

// 小道に入ってすぐ、音も足も止まり、彼が知らないはずの家の場所を口にする。
// except に書いた事実だけは、漏らされていなくても言う。uses の決まりの例外はここだけにする
export const STARE = { before: 'a2', hold: 3, after: 1, except: ['homeDirection'],
  variants: [{ uses: ['name'], text: '……佐伯さんって、公園の手前だよね' }, { uses: [], text: '公園の手前だよね、家' }], back: 'ごめん、行こうか', thought: '……家の場所なんて、言ってない。' };

// 家の近くの角の手前で、通りの明かりが消える。初回は怖く、真相を知ると、体だけが彼を覚えていたと分かる
export const BLACKOUT = { s: 223, dark: '通りの明かりが、ぜんぶ消えた。', text: '……大丈夫。ここにいるよ', again: '……大丈夫。ここにいるよ。いつも', thought: '気づくと、彼の袖をつかんでいた。……自分から?' };

// 商店街の立て看板。1周目は不審者への注意に見え、真相を見たあとは、自分のことだと分かる
export const NOTICE = {
  before: 's3', at: 0.46, sign: 0.53,
  first: ['お願い', '夜七時ごろ、この通りで', '知らない人に声を', 'かけられた方へ', 'あわてず、いつもどおり', 'お帰りください。', '', 'ひまわり商店会'],
  lines: ['お願い', '夜七時ごろ、この通りで', '「知らない人が', 'ついてくる」', 'と話す方がいます。', 'あわてず、いつもどおり', '見守ってください。', 'ひまわり商店会'],
  text: '……寒いし、行こうか', again: '……それ、俺が頼んで、置いてもらったんだ', firstThought: '……さっき、声をかけられた。', thought: '今のは、……誰のこと?',
};

// 店の人に初めて助けを求めた時。相手がうまく取り繕う。2回目か、店の中へ入れば助かる。
export const COVER = { text: 'どうしました? ……いつも一緒の方じゃないですか', stranger: 'すみません。今日、ちょっと疲れてるみたいで', thought: '自分だけが、この人を知らない。' };

// 商店街に入ると必ず聞こえる。周りの人は、2人のことを知っている。
export const GREET = { before: nodeAt('s2'), who: '店の奥の声', text: 'お、今日も二人か。おかえり', stranger: 'ただいま', thought: '店の人も、この人を知っている。' };

// 名字を話していると、名前を呼んで信用させる。助かるまでにもう1回かかる。
export const COVER_NAMED = [
  { text: 'どうしました? ……いつも一緒の方じゃないですか', stranger: '佐伯さん、大丈夫だよ。……すみません', thought: '自分だけが、この人を知らない。' },
  { text: 'その人は、大丈夫な人ですよ。……ね?', stranger: 'ありがとうございます。……佐伯さん、行こう', thought: 'おかしいのは、自分のほう?' },
];

// 断られた時、漏らされた情報を1つずつ使って引き止める。各1回だけ。さっき自分で話したことなので、他人だとは言い張れない。
export const HOLD = {
  workplace:  'え? ……さっき、印刷の仕事の話、してくれたのに',
  mother:     '……お母さんの腰のこと、話してくれたばっかりだよ',
  livesAlone: '一人だって、話してくれたのに。……急に、どうしたの',
};

// 走って逃げきれず、振り向いた時の一言
export const CHASE_LINES = ['どうしたの、急に。……忘れ物?', '……大丈夫。ゆっくりで、いいから'];

// 玄関のドアを開けた時の、結末ごとの一言。初回は自分のしたことが刺さり、2回目からは別の選び方を試す理由になる
export const HOMECOMING = {
  station: '今日は、足、速かったなあ',
  shop: '店の人、心配してたよ',
  turn: '知らないって言われるの、慣れたつもりだったんだけど',
  home_seen: 'ちゃんと鍵、かけたね。えらい',
  farewell: 'お母さん、電話、待ってるって',
  escort: '今日は、最後まで一緒に歩けた',
};

// 初めて遊ぶ人の、最初の会話にだけ出す一言。あとは自分で気づいてもらう
export const COACH = '返事を選ぶ。黙っていると、寄ってくる';

// 途中で話したことを、玄関で1つだけ彼が返す。どれも、話した時とは意味が変わって聞こえる
export const RECALL = {
  name: '佐伯さん、かあ。……今は、俺も佐伯なんだけどな',
  workplace: '印刷の仕事の話、毎日聞いてる。……毎日、楽しそうなんだ',
  livesAlone: '誰も待ってないって言われるの、毎回ちょっと効くなあ',
  mother: 'お母さんの腰、もう良くなったよ。……先週、一緒に会いに行ったんだ',
};

// 何も漏らさなかった人へ。用心したことを責めず、わかっている
export const RECALL_NONE = 'あんまり、話してくれなかったね。……うん。知らない人だもんね';

// 結果画面の最後の一文。まだ見ていない夜を、1つだけ思わせる
export const WHAT_IF = {
  shop: '店の人に、もう一度助けを求めていたら。',
  escort: '家の前まで、送ってもらっていたら。',
  turn: '最後まで、知らないと言いとおしていたら。',
  farewell: '角で、おやすみと言えていたら。',
  home_seen: '曲がってすぐ、家まで走っていたら。',
  station: '大通りで、走って逃げていたら。',
};
export const ALL_SEEN = '明日も、十九時すぎ。彼は、駅で待っている。';

// Xに投稿する文。何が起きたかは書かず、続きが気になる所で止める
export const POST_LINES = {
  farewell: '別れ際のひとことが、まだ頭から離れない。',
  escort: '断れなくて、家の前まで送ってもらった。',
  turn: '「知らない」と言い続けたら、彼の顔が変わった。',
  shop: '店に逃げこんだ。助けてもらえると、思ってた。',
  station: '走って逃げた。あの人、まだ待ってるのかな。',
  home_seen: '家まで走って、鍵をかけた。……そのあと、',
};

export const FAREWELL = [
  { uses: ['mother'], text: 'じゃあね。お母さんの腰、お大事にって伝えて' },
  { uses: [], coldRead: true, text: 'じゃあ、お母さんによろしく' },
];

// pre: 家に着くまでの一言（暗転中） / lines: 最後の画面。どの結末でも、玄関の場面（main.js の atHome）を通る
export const ENDINGS = {
  farewell: { title: '別れ際', pre: ['彼は来た道を、戻っていった。', 'やっと、ひとりになれた。'], lines: ['見送られていたのは、自分のほうだった。'] },
  escort: { title: '家の前まで', pre: ['「じゃ、また明日」', 'また、と言われた。急いで中に入る。'], lines: ['家を教える必要は、なかった。ふたりの家だった。'] },
  turn: { title: '知らないふり', pre: ['「……今日も、だめか」', '彼を置いて、家まで走った。'], lines: ['知らないと言うたび、彼は少しだけ泣きそうな顔をする。'] },
  shop: { title: '明かりの中', pre: ['店の人は、困ったように笑った。', '「今日も、思い出せませんか」', '怖くなって、家まで走った。'], lines: ['商店街の人は、みんな知っている。'] },
  station: { title: '駅前に戻る', pre: ['人波に紛れて、彼をまいた。', '遠回りをして、家に着いた。'], lines: ['彼は横断歩道の向こうで、いつまでも待っていた。'] },
  home_seen: { title: '鍵をかける', pre: ['走って、玄関に飛び込んだ。', 'すぐに、鍵をかけた。'], lines: ['鍵をかけても、彼は入れる。彼の家でもあるから。'] },
};

// 玄関で彼に何と言ったか
export const HOME_LINES = {
  welcome: '思い出せないまま、おかえりと言った。彼は、それでもうれしそうだった。',
  who: '彼は「部屋を間違えた」と言って、もう一度、知り合いのふりをした。',
  shut: '彼は鍵を閉めなおして、静かに帰っていった。ここが、彼の家なのに。',
};
