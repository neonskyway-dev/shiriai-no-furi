# 知り合いのふり

仕事帰りの夜道。見覚えのない人が、親しげな顔で隣を歩きはじめる。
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
- `js/audio.js` 音の合成
- `test/rules.test.mjs` ルールの確認: `node test/rules.test.mjs`

素材の出典は [CREDITS.md](CREDITS.md) にあります。
