"""手紙に使う文字の書き順データを KanjiVG (CC BY-SA 3.0) から取り、js/strokes.js にする。
使い方: python3 tools/hand_strokes.py <SVGを置くフォルダ>  （要 fonttools。文面を変えたら作り直す）"""
import re, sys, os, subprocess, json, math
from fontTools.svgLib.path import parse_path
from fontTools.pens.recordingPen import RecordingPen
D = sys.argv[1]; src = open('js/home.js').read()
text = src[src.index('const LETTER'):src.index('export function makeHome')] + 'わたしより'
chars = sorted({c for s in re.findall(r"'([^']*)'", text) for c in s if re.match(r'[ぁ-んァ-ヶ一-龠]', c)} | set('わたしより'))
out = {}
for c in chars:
    f = f'{D}/{ord(c):05x}.svg'
    if not os.path.exists(f): subprocess.run(['curl', '-sfL', '--retry', '3', '-o', f, f'https://raw.githubusercontent.com/KanjiVG/kanjivg/master/kanji/{ord(c):05x}.svg'], check=True)
    strokes = []
    for d in re.findall(r'<path [^>]*\sd="([^"]+)"', open(f).read()):
        p = RecordingPen(); parse_path(d, p); pts = []; cur = None
        for op, a in p.value:
            if op == 'moveTo': cur = a[0]; pts.append(cur)
            elif op == 'lineTo': pts += [(cur[0] + (a[0][0] - cur[0]) * t / 8, cur[1] + (a[0][1] - cur[1]) * t / 8) for t in range(1, 9)]; cur = a[0]
            elif op == 'curveTo':
                b = (cur, *a)
                for t in range(1, 17):
                    t /= 16; k = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3); pts.append(tuple(sum(w * q[i] for w, q in zip(k, b)) for i in (0, 1)))
                cur = a[2]
        L = [0]
        for a, b in zip(pts, pts[1:]): L.append(L[-1] + math.dist(a, b))
        n = max(4, min(18, round(L[-1] / 7) + 1)); q = []; j = 0
        for i in range(n):
            s = L[-1] * i / (n - 1)
            while j < len(L) - 2 and L[j + 1] < s: j += 1
            t = (s - L[j]) / ((L[j + 1] - L[j]) or 1); q += [round(pts[j][m] + (pts[j + 1][m] - pts[j][m]) * t) for m in (0, 1)]
        strokes.append(q)
    out[c] = strokes
open('js/strokes.js', 'w').write('// tools/hand_strokes.py が生成。書き順データは KanjiVG (c) Ulrich Apel, CC BY-SA 3.0。この表も同じ条件で使えます\nexport const STROKES = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(len(out), '字', ''.join(out), os.path.getsize('js/strokes.js'), 'bytes')
