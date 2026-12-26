# 知り合いのふり

仕事帰りの夜道。知らない人が「久しぶり」と笑って、隣を歩きはじめた。……誰だっけ。
一人称の会話型ホラー。約5分、結末は6つ。スマホとPCのブラウザで動きます。音ありを推奨。

## 手元で動かす

```
python3 -m http.server 8000
```

`http://localhost:8000/` を開きます（`index.html` を直接開いても動きません）。

## 中身

- `js/data.js` 台詞と数値
- `js/logic.js` 判定
- `js/world.js` / `js/figure.js` 街と人物の描画
- `js/audio.js` 音（録音は `sound/`、声や残響は合成）
- URLの末尾に `?fps` を付けると、読込時間・毎秒のコマ数・画質を表示
- `test/rules.test.mjs` ルールの確認: `node test/rules.test.mjs`

素材の出典は [CREDITS.md](CREDITS.md) にあります。
