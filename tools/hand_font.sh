#!/bin/sh
# 手紙に使う文字だけを抜き出して fonts/hand.woff2 を作る。使い方: sh tools/hand_font.sh <元の書体.ttf>（要 fonttools, brotli）
cd "$(dirname "$0")/.." && python3 -m fontTools.subset "$1" --text="$(sed -n '/^const LETTER/,/^const MEMOS/p' js/home.js)― わたしより" --flavor=woff2 --output-file=fonts/hand.woff2 && ls -l fonts/hand.woff2
