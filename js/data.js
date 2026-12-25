// 『知り合いのふり』 データ定義
// 相手の台詞はすべて { text, uses } を持つ。uses に書いた事実が
// すべて leaked（プレイヤーが漏らした事実）に入っている時だけ発話できる。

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
  deflect: { d: -1, a: 3, aStreak: 5, drain: 0.04, drainKeep: 0.55 },
  deny:    { d: 9, a: 17 },
  // 返事を迷った時。step 秒で半歩寄り、nudge 秒で間を突いてくる。寄るだけでは捕まらない(floor)
  hesitate: { extra: 3, step: { at: 3.4, d: -4 }, nudge: { at: 6.2, d: -2, a: 2 }, floor: 4 },
  // 小道で走って逃げきれなかった時
  chase: { d: -14, a: 12, floor: 8 },
  calloutPassed: { d: 0, a: 3 },
  held: { d: -4 },            // 漏らした情報で引き止められた時。断っても離れられず、逆に寄られる
  calloutCovered: { d: 4, a: 8 },
  calloutWeak: { d: 7, a: 8 },
  calloutNone: { a: 22 },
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
  reply: '……誰を探してるの?' };

export const NODES = [
  // ───────── 区間1 大通り ─────────
  {
    id: 'm1', zone: 0, at: 0.02, timeLimit: 9,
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
        { uses: [], text: 'あ、やっぱりそうだ。……後ろ姿で、分かったよ' },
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
    id: 'm2', zone: 0, at: 0.28, timeLimit: 8,
    variants: [{ uses: [], text: '駅前、昔とだいぶ変わったよね' }],
    choices: [
      { type: 'agree',   text: 'そうですね。前は、もっと静かでした', d: -3, reply: 'だよね。俺、あの頃のほうが好きだったな' },
      { type: 'deflect', text: '今日は、人が多いですね', reply: 'ほんと。昔はこんなじゃなかったのにね' },
      { type: 'deny',    text: 'いえ、たぶん人違いだと思います', reply: '人違い? はは、ごめん、急に声かけたからね' },
      { type: 'callout', callout: 'weak', text: '「あの、すみません」（前を歩く人に）',
        reply: 'あ、道? 俺も分かるよ、このへんなら' },
    ],
    alt: { // 2回目以降の別の会話
      variants: [
        { uses: [], text: 'この通り、前はもっと暗かったよね' },
      ],
      choices: [
        { type: 'agree', text: 'そうでしたね。明かり、増えましたよね', d: -3, reply: 'うん。明るいと、安心だよね' },
        { type: 'deflect', text: '車、多いですね', reply: 'この時間はね。危ないから、内側歩きなよ' },
        { type: 'deny', text: 'どこかで、お会いしましたっけ', reply: '会ってるよ。……ゆっくり思い出せばいい' },
        { type: 'callout', callout: 'weak', text: '「すみません、駅はどっちですか」（前の人に）', reply: '駅? 今、来た方だよ' },
      ],
    },
  },
  {
    id: 'm3', zone: 0, at: 0.48, timeLimit: 8,
    variants: [{ uses: [], text: 'ごめん、ど忘れ。……名前、なんて呼んでたっけ' }],
    choices: [
      { type: 'agree',   text: '佐伯ですよ。忘れないでください', leaks: ['name'],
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
        { type: 'agree', text: '佐伯です。にんべんの、佐伯', leaks: ['name'], reply: { uses: ['name'], text: '佐伯さん。そうだ、それだ' } },
        { type: 'deflect', text: '普通の字ですよ', reply: '普通、か。今度、教えてよ' },
        { type: 'deny', text: '知らない方に、名前は教えません', reply: '……厳しいなあ。忘れただけなのに' },
        { type: 'callout', callout: 'weak', text: '（信号待ちの人たちの方へ寄る）', reply: 'そっち混んでるよ。大丈夫?' },
      ],
    },
  },
  {
    id: 'm4', zone: 0, at: 0.68, timeLimit: 8,
    variants: [
      { uses: ['name'], text: '佐伯さん、仕事はまだ、あそこ?' },
      { uses: [], text: '仕事はまだ、あそこ?' },
    ],
    choices: [
      { type: 'agree',   text: 'ええ、まだ印刷会社です。残業ばっかりで', leaks: ['workplace'],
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
        { type: 'agree', text: 'ええ。印刷会社なんて、残業ばっかりで', leaks: ['workplace'], reply: { uses: ['workplace'], text: '印刷か。体、壊さないでよ' } },
        { type: 'deflect', text: 'そちらこそ、遅いですね', reply: '俺? 俺はいつも、これくらい' },
        { type: 'deny', text: '仕事の話は、したくないです', reply: 'そっか。疲れてるんだね' },
        { type: 'callout', callout: 'weak', text: '「すみません、今何時ですか」（通行人に）', reply: '七時過ぎだね。急いでた?' },
      ],
    },
  },
  {
    id: 'm5', zone: 0, at: 0.88, timeLimit: 8,
    variants: [{ uses: [], text: 'あそこ、前は別の店だったよね。……あ、曲がるんだ。俺もこっち' }],
    choices: [
      { type: 'agree',   text: '近道なんですよ、ここ', reply: 'へえ、いい道知ってるね' },
      { type: 'deflect', text: '暗いので、足元気をつけてくださいね', reply: '優しいなあ。ありがと' },
      { type: 'deny',    text: 'ここからは一人で大丈夫です', reply: 'そう? でも暗いし、そこまでは一緒に' },
      { type: 'callout', callout: 'weak', text: '（大通りの人波を振り返る）',
        reply: '誰か知り合いでもいた?' },
    ],
  },

  // ───────── 区間2 小道 ─────────
  {
    id: 'a1', zone: 1, at: 0.1, timeLimit: 8,
    variants: [{ uses: [], text: '静かだね、この道。……夜のひとり歩き、怖くない?' }],
    choices: [
      { type: 'agree',   text: '慣れてますから。一人暮らしも長いので', leaks: ['livesAlone'],
        reply: { uses: ['livesAlone'], text: 'そっか。一人なんだ' } },
      { type: 'deflect', text: '猫がよくいるんですよ、このへん', reply: '猫かあ。今日はいないね' },
      { type: 'deny',    text: 'あの、どこまで付いてくるんですか', reply: '付いてくる、って。……言い方' },
      NOBODY,
    ],
    alt: { // 2回目以降の別の会話
      variants: [
        { uses: [], text: 'この道、いつも通るの? ……誰とも会わないね' },
      ],
      choices: [
        { type: 'agree', text: '近いので。帰っても一人ですし、急ぎませんけど', leaks: ['livesAlone'], reply: { uses: ['livesAlone'], text: '一人、か。……気楽でいいね' } },
        { type: 'deflect', text: '星、今日はよく見えますね', reply: 'ほんとだ。……こういう時間、いいね' },
        { type: 'deny', text: '少し、離れて歩いてもらえますか', reply: '離れて? ……声、聞こえなくなるよ' },
        NOBODY,
      ],
    },
  },
  {
    id: 'a2', zone: 1, at: 0.3, timeLimit: 8,
    variants: [
      { uses: ['livesAlone'], text: '一人だと、ご家族も心配するでしょ。元気にしてる?' },
      { uses: [], text: 'ご家族は元気? 最近、会えてる?' },
    ],
    choices: [
      { type: 'agree',   text: '母が腰を悪くして。実家にはよく電話してます', leaks: ['mother'],
        reply: { uses: ['mother'], text: '腰かあ。お母さん、心配だね' } },
      { type: 'deflect', text: 'どうでしょう。そちらは、お変わりないですか', reply: '俺? 俺はずっとこんな感じ' },
      { type: 'deny',    text: '家族の話は、ちょっと', reply: '……そう。聞いちゃいけなかった?' },
      NOBODY,
    ],
  },
  {
    id: 'a3', zone: 1, at: 0.5, timeLimit: 8,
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
  {
    id: 'a4', zone: 1, at: 0.7, timeLimit: 8,
    variants: [
      { uses: [], when: { attMin: 50 }, text: 'さっきから、なんか他人行儀じゃない?',
        choices: [
          { type: 'agree',   text: 'いえ、そんなつもりじゃ。少し疲れてて', d: -3, reply: 'そっか。じゃあ、ゆっくり歩こう' },
          { type: 'deflect', text: '敬語、癖なんです', reply: '真面目だなあ' },
          { type: 'deny',    text: '他人、ですから', reply: '……他人。そう見えてるんだ' },
          NOBODY,
        ] },
      { uses: [], text: '歩くの速いね。急いでる?' },
    ],
    choices: [
      { type: 'agree',   text: 'いえ、そんな。ゆっくり行きましょう', d: -3, reply: 'うん。そのほうがいい' },
      { type: 'deflect', text: '明日も早いので', reply: '真面目だなあ' },
      { type: 'deny',    text: '急いでいます。先に行ってください', reply: '先に? ……一緒に帰ってるのに?' },
      NOBODY,
    ],
  },
  {
    id: 'a5', zone: 1, at: 0.9, timeLimit: 8,
    variants: [
      { uses: [], when: { usedMin: 1 }, text: 'あ、明るくなってきた。……もう少し暗い道でも、よかったのにね' },
      { uses: [], text: 'あ、明るくなってきた。ちょっと、ほっとするね' },
    ],
    choices: [
      { type: 'agree',   text: 'ふふ、そうですね', reply: 'ね' },
      { type: 'deflect', text: 'あ、お店、まだ開いてますね', reply: 'ほんとだ。遅くまでやってるんだ' },
      { type: 'deny',    text: '私は、明るい方が安心です', reply: '……安心、ね' },
      { type: 'callout', callout: 'none', text: '（明かりの方へ声を出そうとする。まだ遠い）',
        reply: '急に大きい声出すと、近所迷惑だよ' },
    ],
  },

  // ───────── 区間3 商店の明かり ─────────
  {
    id: 's1', zone: 2, at: 0.1, timeLimit: 8,
    variants: [{ uses: [], text: '何か買ってく? 付き合うよ' }],
    choices: [
      { type: 'agree',   text: 'じゃあ、ちょっとだけ', reply: 'いいね。ゆっくり選びなよ' },
      { type: 'deflect', text: '今日は買うもの、ないんです', reply: 'そっか。じゃあ、まっすぐ帰ろう' },
      { type: 'deny',    text: '買い物は一人でしますから', reply: 'ああ、うん。……そうだよね' },
      { type: 'callout', callout: 'weak', text: '「こんばんは」（シャッターを下ろす店主に）',
        reply: '知り合い? 顔が広いね' },
    ],
    alt: { // 2回目以降の別の会話
      variants: [
        { uses: [], text: 'お腹、すいてない? 何か食べてく?' },
      ],
      choices: [
        { type: 'agree', text: 'いいですね。今度、ぜひ', reply: '今度、ね。約束だよ' },
        { type: 'deflect', text: '家に作り置きがあるので', reply: 'ちゃんとしてるなあ' },
        { type: 'deny', text: 'あなたとは、行きません', reply: '……はっきり言うね' },
        { type: 'callout', callout: 'weak', text: '「こんばんは」（シャッターを下ろす店主に）', reply: '知り合い? 顔が広いね' },
      ],
    },
  },
  {
    id: 's2', zone: 2, at: 0.26, timeLimit: 9,
    variants: [
      { uses: ['workplace'], text: '印刷の仕事って、毎日こんな時間まで? 大変だね' },
      { uses: [], text: '毎日、この時間なの? 大変だね' },
    ],
    choices: [
      { type: 'agree',   text: 'だいたい毎日、この時間です', d: -3, reply: 'そうなんだ。毎日、この時間' },
      { type: 'deflect', text: '今日はたまたまです', reply: 'たまたま、か。運がよかった' },
      { type: 'deny',    text: '答える必要、ありますか', reply: 'ないよ。ないけどさ' },
      { type: 'callout', callout: 'strong', text: '「すみません!」（店先を掃く店員に）', reply: '' },
    ],
  },
  {
    id: 's3', zone: 2, at: 0.42, timeLimit: 9,
    variants: [{ uses: [], text: '家、もうすぐだよね。送ってくよ' }],
    choices: [
      { type: 'agree',   text: 'この先の、公園の手前を曲がったところです', leaks: ['homeDirection'],
        reply: { uses: ['homeDirection'], text: '公園の手前ね。うん、分かった' } },
      { type: 'deflect', text: 'まだ少し歩きます', reply: 'じゃあ、まだ話せるね' },
      { type: 'deny',    text: 'ここで結構です。ここで別れましょう', reply: 'ここで? ……もうちょっとだけ、いいでしょ' },
      { type: 'callout', callout: 'strong', text: '「あの、すみません!」（店の中へ）', reply: '' },
    ],
  },
  {
    id: 's4', zone: 2, at: 0.58, timeLimit: 8,
    variants: [
      { uses: [], when: { attMin: 50 }, text: '……ねえ。本当は、迷惑?' },
      { uses: [], text: 'こうして話すの、楽しいね',
        choices: [
          { type: 'agree',   text: 'ええ、楽しいです', reply: 'よかった。俺も' },
          { type: 'deflect', text: '夜は冷えますね、やっぱり', reply: '……うん。冷えるね' },
          { type: 'deny',    text: '正直に言うと、少し困っています', reply: '困ってる。……そっか、困らせてるか' },
          { type: 'callout', callout: 'weak', text: '（自転車の人に会釈する）', reply: '今の人も、知り合い?' },
        ] },
    ],
    choices: [
      { type: 'agree',   text: '迷惑なんて。楽しいですよ', reply: 'よかった。俺も' },
      { type: 'deflect', text: '夜は冷えますね、やっぱり', reply: '……うん。冷えるね' },
      { type: 'deny',    text: '正直に言うと、少し困っています', reply: '困ってる。……そっか、困らせてるか' },
      { type: 'callout', callout: 'weak', text: '（自転車の人に会釈する）', reply: '今の人も、知り合い?' },
    ],
  },
  {
    id: 's5', zone: 2, at: 0.74, timeLimit: 8,
    variants: [
      { uses: ['homeDirection'], text: '公園の手前、だったね。じゃあ、あっちだ' },
      { uses: [], text: '次、どっち?' },
    ],
    choices: [
      { type: 'agree',   text: 'もう少し、まっすぐです', reply: 'うん。行こう' },
      { type: 'deflect', text: 'どっちでしたっけ', reply: 'はは。自分の家でしょ' },
      { type: 'deny',    text: 'ここから先は、付いてこないでください', reply: '……まだ、明るいとこだからって' },
      { type: 'callout', callout: 'weak', text: '（店じまいの音がする方を見る）', reply: 'もう閉まるみたいだよ' },
    ],
  },

  // ───────── 区間4 自宅近くの角 ─────────
  {
    id: 'h1', zone: 3, at: 0.12, timeLimit: 8,
    variants: [{ uses: [], text: 'このへん、落ち着いてていいね。長いの?' }],
    choices: [
      { type: 'agree',   text: 'もう五年になります', d: -2, reply: '五年。じゃあ、すっかり地元だ' },
      { type: 'deflect', text: '静かすぎるくらいです', reply: '静かなのは、いいことだよ' },
      { type: 'deny',    text: 'それは、お話しできません',
        reply: [{ when: { agreedMin: 3 }, text: '……さっきは普通に話してくれたのに' }, { text: '……そう。秘密が多いね' }] },
      NOBODY,
    ],
    alt: { // 2回目以降の別の会話
      variants: [
        { uses: [], text: 'この時間、誰も歩いてないね。……いつも、こう?' },
      ],
      choices: [
        { type: 'agree', text: 'そうですね。だいたい、いつも', d: -2, reply: 'だいたい、いつも、か。……覚えとく' },
        { type: 'deflect', text: '早寝の人が多いんです', reply: 'いい町だね' },
        { type: 'deny', text: 'どうして、そんなこと聞くんですか', reply: '……ただの世間話だよ' },
        NOBODY,
      ],
    },
  },
  {
    id: 'h2', zone: 3, at: 0.36, timeLimit: 8,
    variants: [
      { uses: ['livesAlone'], text: '一人だと、帰っても部屋、暗いでしょ。……寄ってこうか?',
        choices: [
          { type: 'agree',   text: 'じゃあ、お茶くらいなら', d: -12, reply: 'うん。ありがとう' },
          { type: 'deflect', text: '部屋が散らかってるので', reply: '気にしないのに' },
          { type: 'deny',    text: '来ないでください', reply: '……来ないで、か' },
          NOBODY,
        ] },
      { uses: [], text: '帰ったら、誰か待ってるの?' },
    ],
    choices: [
      { type: 'agree',   text: 'いえ、誰も。一人なので', leaks: ['livesAlone'],
        reply: { uses: ['livesAlone'], text: 'そう。一人、なんだ' } },
      { type: 'deflect', text: 'どうでしょうね', reply: '秘密? まあ、いいけど' },
      { type: 'deny',    text: 'あなたには関係ありません', reply: '……関係ない、か' },
      NOBODY,
    ],
  },
  {
    id: 'h3', zone: 3, at: 0.6, timeLimit: 8,
    variants: [
      { uses: ['homeDirection'], when: { told: true }, text: '公園、見えてきた。あの角だね' },
      { uses: [], text: 'そろそろ、かな' },
    ],
    choices: [
      { type: 'agree',   text: 'ええ、もうすぐそこです', reply: 'あっという間だったね' },
      { type: 'deflect', text: '今日は、ありがとうございました', reply: 'まだ着いてないよ' },
      { type: 'deny',    text: 'ここで、帰ってください', reply: '……あと少しなのに?' },
      NOBODY,
    ],
  },
  {
    id: 'h4', zone: 3, at: 0.92, timeLimit: 10, final: true,
    variants: [{ uses: [], text: '……じゃあ、ここで?' }],
    choices: [
      { type: 'agree',   text: '家の前まで、お願いします', d: -100, reply: 'もちろん' },
      { type: 'deflect', text: '今日はここで。おやすみなさい', d: 0, reply: '' },
      { type: 'deny',    text: 'ここで帰ってください。本当に', reply: '' },
      { type: 'callout', callout: 'none', text: '（窓の明かりに向かって声を上げる）', reply: '……誰も出てこないよ' },
    ],
  },

  // ───────── 遠回り コンビニの通り ─────────
  {
    id: 't1', zone: 4, at: 0.12, timeLimit: 8,
    variants: [
      { uses: ['homeDirection'], text: '公園の手前、じゃなかったっけ。……こっち、反対だよ' },
      { uses: [], text: 'あれ、こっち? ……さっき、曲がるほう見てなかった?' },
    ],
    choices: [
      { type: 'agree',   text: 'ちょっと、寄りたいところがあって', reply: 'そうなんだ。……言ってくれればいいのに' },
      { type: 'deflect', text: 'こっちのほうが、明るいので', reply: '……明るいほうが、安心?' },
      { type: 'deny',    text: '家の場所は、知られたくないので', reply: '……そっか。疑われてるんだ、俺' },
      { type: 'callout', callout: 'weak', text: '（明かりの下を歩く人に目を向ける）', reply: '知り合い? ……違うか' },
    ],
  },
  {
    id: 't2', zone: 4, at: 0.42, timeLimit: 8,
    variants: [{ uses: [], text: 'コンビニ、寄るの? 付き合うよ' }],
    choices: [
      { type: 'agree',   text: 'すぐ済みますから', reply: 'うん。ゆっくりでいいよ。待ってるから' },
      { type: 'deflect', text: '飲み物を切らしてて', reply: 'そっか。喉、渇くよね' },
      { type: 'deny',    text: '一人で行きます', reply: 'わかった。……じゃあ、見えるところにいる' },
      { type: 'callout', callout: 'strong', text: '「すみません!」（店先の店員に）', reply: '' },
    ],
  },
  {
    id: 't3', zone: 4, at: 0.76, timeLimit: 10, final: true,
    variants: [{ uses: [], text: '着いたね。……入らないの?' }],
    choices: [
      { type: 'agree',   text: 'やっぱり、家まで一緒にお願いします', d: -100, reply: 'うん。そうしよう' },
      { type: 'deflect', text: '今日はここで。おやすみなさい', d: 0, reply: '' },
      { type: 'deny',    text: 'ここで帰ってください。本当に', reply: '' },
      { type: 'callout', callout: 'strong', inside: true, text: '「あの、すみません」（店の中へ入る）', reply: '' },
    ],
  },
];

// 自宅の角の手前で、1回だけ選ぶ。before 番目の会話に入る前に出る。
export const FORK = {
  before: 15, stopAt: 231, timeLimit: 9, detourNode: 19,
  hint: 'ここを曲がれば、家。', nudge: '……どっち?',
  silent: '（足が、いつもの角を曲がる）',
  choices: [
    { type: 'home',   text: '角を曲がる。いつもの暗い道', d: 0, a: -4 },
    { type: 'detour', text: 'まっすぐ行く。明るいコンビニのほうへ', d: 6, a: 16 },
  ],
  // 曲がった瞬間に、家の方角を知られる
  seen: { fresh: '……へえ。ここ、曲がるんだ', known: '……やっぱり、ここだ' },
  note: { home: '曲がる角を見せた。家の場所は、知られている。', kept: '遠回りをした。家の場所は、知られていない。', told: '遠回りをした。けれど、家の場所はもう話している。', escorted: '遠回りをした。それでも、家まで付いてこられた。' },
};

// 別れ際の台詞。coldRead は「具体的な事実を一切含まない」ことを示す唯一の例外タグ。
// 「ずらす」が3回続いた時の相手の反応。豹変の前に必ず言葉で警告する。
export const DEFLECT_WARN = ['……あれ、話しづらい?', 'また話、変えたね', 'ねえ。ちゃんと答えてよ'];

// 黙っている時に間を突く一言。early は普通の人、later は違和感が育ってから。
export const NUDGES = {
  early: ['あれ、覚えてない?', 'ごめん、急に話しかけすぎた?', '……考えごと?', 'あ、聞こえなかった?'],
  later: ['……どうして黙るの?', 'ねえ。今、何か考えてたでしょ', '……覚えてない?', 'いいよ、待ってる。急がないから'],
};

// 大通りで初めて助けを求めた時。仲のいい2人に見えて、笑って通り過ぎられる。
export const PASSERBY = { text: 'ふふ。仲いいですね', stranger: 'はは。よく言われます' };

// 店の人に初めて助けを求めた時。相手がうまく取り繕う。2回目か、店の中へ入れば助かる。
export const COVER = { text: 'はい? ……ああ、お連れさんですか', stranger: 'すみません。この人、ちょっと疲れてるみたいで' };

// 名字を話していると、名前を呼んで信用させる。助かるまでにもう1回かかる。
export const COVER_NAMED = [
  { text: 'はい? ……ああ、お連れさんですか', stranger: '佐伯さん、お店の人、困ってるよ。……すみません' },
  { text: '……早く、仲直りしてくださいね', stranger: 'ほら、佐伯さん。行こう' },
];

// 断られた時、漏らされた情報を1つずつ使って引き止める。各1回だけ。脅さず、心配する口ぶりで。
export const HOLD = {
  workplace:  '疲れてるんだよ。印刷の仕事、残業ばっかりなんでしょ',
  mother:     'そんな言い方。……お母さんが聞いたら、心配するよ。腰、悪いのに',
  livesAlone: 'でも、一人なんでしょ。……何かあったら、困るじゃない',
};

// 後日談。uses を全部話していた時、上から最初の1つだけが結末に付く。
export const AFTERMATH = [
  { uses: ['name', 'mother'], text: '日曜、母から電話が来た。「お友達って人から電話があってね。腰の具合、聞いてくれたよ」' },
  { uses: ['workplace'], text: '翌週、会社の受付に伝言が残っていた。「この前はどうも。また一緒に帰ろう」' },
  { uses: ['name', 'homeDirection'], text: '翌朝、郵便受けに切手のない封筒があった。宛名は「佐伯さん」。' },
  { uses: ['homeDirection'], when: { told: true }, text: '数日後の夜、公園のベンチに彼が座っていた。' },
  { uses: ['homeDirection'], when: { shown: true }, text: '次の夜、角の街灯の下に、彼が立っていた。' },
  { uses: ['name'], text: '次の日、駅前で名前を呼ばれた。「佐伯さん」' },
  { uses: ['livesAlone'], text: 'その夜は、部屋の明かりを消せなかった。' },
];
export const AFTERMATH_NONE = 'それきり、彼には会っていない。';

// 走って逃げきれず、振り向いた時の一言
export const CHASE_LINES = ['びっくりした。……急に走るから', '……また走る? いいよ、付き合うよ'];

export const FAREWELL = [
  { uses: ['mother'], text: 'じゃあね。お母さんの腰、お大事にって伝えて' },
  { uses: [], coldRead: true, text: 'じゃあ、お母さんによろしく' },
];

export const ENDINGS = {
  farewell: {
    title: '別れ際',
    lines: ['彼は来た道を、同じ歩幅で戻っていった。', '角を曲がるまで、一度も振り返らなかった。'],
  },
  escort: {
    title: '家の前まで',
    lines: ['家まで、肩が触れそうな距離で歩いた。', '玄関の前で、彼は表札のあたりを少し眺めた。', '「じゃ、また明日」'],
  },
  turn: {
    title: '知らないふり',
    lines: ['笑顔が消えるのに、音はしなかった。', '「……なんで、知らないふりするの」', '彼は一歩も動かない。あなたも、動けない。'],
  },
  shop: {
    title: '明かりの中',
    lines: ['店の中へ駆け込む。明かりがまぶしい。', 'ガラスの向こうで、彼は小さく手を振っている。',
      '店の人が言った。「お連れの方、外で待ってるそうですよ」'],
  },
  station: {
    title: '駅前に戻る',
    lines: ['人波に紛れて、息を整える。', '振り返ると、彼は横断歩道の向こうで手を振っていた。', '帰り道は、あの小道しかない。'],
  },
  home_seen: {
    title: '鍵をかける',
    lines: ['走って、玄関に飛び込んで、鍵をかけた。', 'ドアスコープの向こう、角の街灯の下に、彼が立っている。', 'こちらを見て、軽く会釈をした。'],
  },
};
