# 素材

- 人物の体・顔・表情・服・髪・靴: MakeHuman チームの素材 (CC0)。変換済みデータは vrm-avatar-maker (github.com/ffunch/vrm-avatar-maker) 同梱の CC0 アセットから取得し、`tools/build_people.py` で本作用に組み立て、`tools/pack_people.mjs` で軽量化。
- three.js r160: MIT License
- 効果音の録音 `sound/`（すべて CC0、OpenGameArt.org で配布。切り出しと音量調整をして使用）
  - 足音: Fantozzi's Footsteps (Grass/Sand & Stone)
  - ドアの開閉: Door Open, Door Close Set
  - 錠: Door Lock Sounds ／ 鍵: 100 CC0 SFX #2
  - 照明のスイッチ: Light Switch Turn On And Off SFX
  - 道路: High traffic road sounds
- 彼の声（大事な場面だけ） `sound/v_*.mp3`: 音声合成 Qwen3-TTS（Apache-2.0）で生成したAI音声。文章で指定して作った架空の声で、実在の人の声は使っていません
- 日本語の文の区切り `js/phrase.js`: BudouX のモデル（© Google LLC、Apache-2.0、https://github.com/google/budoux）を使用
- 街・小物、ほかの話し声・心音・残響などの合成音: 本作のために生成
- 手紙・写真・付箋の手書き文字: 書き順データ KanjiVG © Ulrich Apel（CC BY-SA 3.0、https://kanjivg.tagaini.net）を点の列に変換した `js/strokes.js` を、`js/pen.js` で一画ずつ描画。`js/strokes.js` は同じ CC BY-SA 3.0
