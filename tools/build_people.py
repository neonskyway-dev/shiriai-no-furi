"""MakeHuman の CC0 データから、ゲーム用の人物(js + テクスチャ)を作る。
usage: python3 build_people.py <vrm-avatar-maker/web/assets> <出力先>
出力: 腕を下ろした姿勢・17本の骨・表情モーフ・頂点AO を持つメッシュ。"""
import sys, json, gzip, base64, os
import numpy as np
from PIL import Image, ImageFilter
import trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector

A, OUT = sys.argv[1], sys.argv[2]
DT = {'f': '<f4', 'I': '<u4', 'h': '<i2', 'H': '<u2'}

def load(name, layout):
    raw = gzip.open(f'{A}/{name}.gz').read()
    out = {}
    for k, v in layout.items():
        off, cnt, kind = v[:3]
        flag = v[3] if len(v) > 3 else None
        n = cnt * int(DT[kind][-1])
        b = np.frombuffer(raw[off:off + n], np.uint8)
        if flag:
            lo, hi = b[:cnt].astype(np.uint16), b[cnt:].astype(np.uint16)
            a = (lo | (hi << 8)).astype('<u2').view(DT[kind])
            if flag == 'xyz': a = a.reshape(3, -1).T.reshape(-1)
        else: a = np.frombuffer(raw[off:off + n], DT[kind])
        out[k] = a
    return out

J = lambda p: json.load(open(f'{A}/{p}'))
base_i, mac_i, rig, face_i, mod_i, index = (J(p) for p in ('base.json', 'macros.json', 'rig.json', 'faces.json', 'modifiers.json', 'index.json'))
B = load('base.bin', base_i['layout']); SK = load('skin.bin', rig['layout'])
MAC = load('macros.bin', mac_i['layout'])
MORE = load(mac_i['more']['file'], mac_i['more']['layout']) if mac_i.get('more') else {}
FC = load('faces.bin', face_i['layout']); MD = load('modifiers.bin', mod_i['layout'])
N, U = base_i['vertexCount'], base_i['unitsPerMeter']

def dense(tab, name, s):
    o = np.zeros((N, 3))
    for t in tab:
        if name + ':g' in t:
            o[np.cumsum(t[name + ':g'].astype(np.int64)) - 1] = t[name + ':d'].reshape(-1, 3) * s
            return o
    raise KeyError(name)

def parts_of(axis, v):
    out = []
    for p in mac_i['macro']['macrotargets'][axis]['parts']:
        if p['lowest'] < v < p['highest']:
            t = (v - p['lowest']) / (p['highest'] - p['lowest'])
            if p.get('low'): out.append((p['low'], 1 - t))
            if p.get('high'): out.append((p['high'], t))
    return out

def morph(body, face):
    P = B['positions'].reshape(-1, 3).astype(float).copy()
    c = {k: parts_of(k, body[k]) for k in ('gender', 'age', 'muscle', 'weight')}
    st = [(f'{r}-{g}-{a}', rw * gw * aw) for r, rw in body['race'].items() for a, aw in c['age'] for g, gw in c['gender']]
    st += [(f'universal-{g}-{a}-{m}-{w}', gw * aw * mw * ww) for g, gw in c['gender'] for a, aw in c['age'] for m, mw in c['muscle'] for w, ww in c['weight']]
    for n, w in st:
        if w > .01:
            try: P += dense((MAC, MORE), n, mac_i['quant'] * w)
            except KeyError: print('  no target', n)
    for m in mod_i['modifiers']:
        v = face.get(m['id'], 0)
        for t in (m.get('decr') if v < 0 else m.get('incr')) or []:
            if v: P += dense((MD,), t, mac_i['quant'] * abs(v))
    return P

# --- 骨 ---
KEEP = ['pelvis', 'spine_02', 'neck_01', 'head', 'eye_l', 'eye_r', 'upperarm_l', 'lowerarm_l', 'hand_l', 'upperarm_r', 'lowerarm_r', 'hand_r',
        'thigh_l', 'calf_l', 'foot_l', 'thigh_r', 'calf_r', 'foot_r']
names = [b['name'] for b in rig['bones']]; par = [b['parent'] for b in rig['bones']]
def kept(i):
    while i >= 0 and names[i] not in KEEP: i = par[i]
    return KEEP.index(names[i]) if i >= 0 else 0
REMAP = np.array([kept(i) for i in range(len(names))])
KPAR = [-1 if n == 'pelvis' else kept(par[names.index(n)]) for n in KEEP]
def bone_pt(P, spec):
    if 'cube' in spec: return P[rig['cubes'][spec['cube']]].mean(0)
    if 'verts' in spec: return P[spec['verts']].mean(0)
    if 'vert' in spec: return P[spec['vert']]
    raise ValueError(spec)

W = np.zeros((N, len(KEEP)))
sj, sw = SK['joints'].reshape(N, -1).astype(int), SK['weights'].reshape(N, -1).astype(float)
if sw.max() > 1.01: sw /= sw.max()
for k in range(sj.shape[1]): np.add.at(W, (np.arange(N), REMAP[sj[:, k]]), sw[:, k])
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

# --- 肩をなだらかにする ---
def edges(src, idx):
    t = src[idx.reshape(-1, 3)]; e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); return np.unique(np.sort(e, 1), axis=0)
def diffuse(X, e, mask, n, k=.6):
    # 隣の頂点との平均に寄せる。mask(0..1) の範囲だけ
    X = X.copy(); deg = np.maximum(np.bincount(e.ravel(), minlength=len(X)), 1)[:, None]
    for _ in range(n):
        a = np.zeros_like(X); np.add.at(a, e[:, 0], X[e[:, 1]]); np.add.at(a, e[:, 1], X[e[:, 0]])
        X += (a / deg - X) * mask[:, None] * k
    return X
ARM = [KEEP.index(f'upperarm_{s}') for s in 'lr']
def near_shoulder(P, r0, r1):
    H = [bone_pt(P, rig['bones'][names.index(KEEP[a])]['head']) for a in ARM]
    d = np.min([np.linalg.norm(P - h, axis=1) for h in H], 0) / U
    return np.clip((r1 - d) / (r1 - r0), 0, 1)
_P0 = B['positions'].reshape(-1, 3).astype(float)
W = diffuse(W, edges(B['source'].astype(int), B['indices'].astype(int)), near_shoulder(_P0, .09, .17), 14)
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

FACE = {k: dense((FC,), k, face_i['quant']) for k in face_i['targets']}
MIX = {
    'smile':  {'mouthSmileLeft': 1, 'mouthSmileRight': .92, 'cheekSquintLeft': .3, 'cheekSquintRight': .25},
    'grin':   {'ey_eh_uh_04': .6, 'aa_02': .32},
    'squint': {'eyeSquintLeft': 1, 'eyeSquintRight': 1},
    'wide':   {'eyeWideLeft': 1, 'eyeWideRight': 1},
    'blink':  {'eyeBlinkLeft': 1, 'eyeBlinkRight': 1},
    'brow':   {'browInnerUp': .7, 'browOuterUpLeft': .7, 'browOuterUpRight': .7},
    'frown':  {'browDownLeft': 1, 'browDownRight': 1},
    'open':   {'aa_02': .85},
    'press':  {'mouthPressLeft': .7, 'mouthPressRight': .7},
}
MORPHS = {k: sum(FACE[t] * w for t, w in m.items()) for k, m in MIX.items()}

def rot(axis, ang):
    x, y, z = np.asarray(axis, float) / np.linalg.norm(axis); c, s = np.cos(ang), np.sin(ang); C = 1 - c
    return np.array([[c + x*x*C, x*y*C - z*s, x*z*C + y*s], [y*x*C + z*s, c + y*y*C, y*z*C - x*s], [z*x*C - y*s, z*y*C + x*s, c + z*z*C]])
def align(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); ax = np.cross(a, b)
    return rot(ax, np.arctan2(np.linalg.norm(ax), a @ b)) if np.linalg.norm(ax) > 1e-6 else np.eye(3)

def pose(P):
    """腕を体の横へ下ろす。各骨の行列(4x4)と新しい関節位置を返す。"""
    H = np.array([bone_pt(P, rig['bones'][names.index(n)]['head']) for n in KEEP]); T = np.array([bone_pt(P, rig['bones'][names.index(n)]['tail']) for n in KEEP])
    M = [np.eye(4) for _ in KEEP]
    for s, sg in (('l', 1), ('r', -1)):
        u, f, h = (KEEP.index(f'{b}_{s}') for b in ('upperarm', 'lowerarm', 'hand'))
        sg = np.sign(H[u][0])
        R1 = align(H[f] - H[u], np.array([sg * .13, -1, -.02])); m1 = np.eye(4); m1[:3, :3] = R1; m1[:3, 3] = H[u] - R1 @ H[u]
        e, w = R1 @ H[f] + m1[:3, 3], R1 @ H[h] + m1[:3, 3]
        R2 = align(w - e, np.array([sg * .02, -1, .12])); m2 = np.eye(4); m2[:3, :3] = R2; m2[:3, 3] = e - R2 @ e
        sh = np.eye(4); sh[:3, 3] = np.array([-sg * .014, -.012, 0]) * U  # 肩先を少し内へ、下へ
        m1 = sh @ m1; m2 = sh @ m2 @ np.linalg.inv(sh)
        M[u], M[f], M[h] = m1, m2 @ m1, m2 @ m1
    M = np.array(M)
    return M, np.einsum('bij,bj->bi', M, np.c_[H, np.ones(len(H))])[:, :3]

def skin(P, w, M):
    return np.einsum('vb,bij,vj->vi', w, M, np.c_[P, np.ones(len(P))])[:, :3]
def normals(P, src, idx):
    n = np.zeros_like(P); t = src[idx.reshape(-1, 3)]
    f = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]])
    for k in range(3): np.add.at(n, t[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)

def item(id_, P):
    info = J(f'items/{id_}.json'); L = load(f'items/{id_}.bin', info['layout']); sc = info['scale']
    s = np.array([abs(P[sc[a][0]][k] - P[sc[a][1]][k]) / sc[a][2] if a in sc else 1 for k, a in enumerate('xyz')])
    r, w = L['refs'].reshape(-1, 3).astype(int), L['weights'].reshape(-1, 3)
    pos = (P[r] * w[..., None]).sum(1) + L['offsets'].reshape(-1, 3) * s
    ww = (W[r] * np.abs(w)[..., None]).sum(1); ww /= np.maximum(ww.sum(1, keepdims=True), 1e-9)
    return dict(id=id_, P=pos, W=ww, src=L['source'].astype(int), uv=L['uv'].reshape(-1, 2), idx=L['indices'].astype(int),
                hide=L.get('delete', np.zeros(0)).astype(int), morph={k: (m[r] * w[..., None]).sum(1) for k, m in MORPHS.items()}, tex=info.get('texture'))

def compact(p):
    used = np.unique(p['idx']); m = np.full(len(p['src']), -1); m[used] = np.arange(len(used))
    p['idx'] = m[p['idx']]; p['src'] = p['src'][used]; p['uv'] = p['uv'][used]; return p

rng = np.random.default_rng(3); D = rng.normal(size=(140, 3)); D /= np.linalg.norm(D, axis=1, keepdims=True)
def bake_ao(parts):
    V, F, o = [], [], 0
    for p in parts:
        if p['kind'] in ('lash', 'brow', 'eye'): continue
        V.append(p['Q']); F.append(p['src'][p['idx']].reshape(-1, 3) + o); o += len(p['Q'])
    ray = RayMeshIntersector(trimesh.Trimesh(np.concatenate(V), np.concatenate(F), process=False))
    for p in parts:
        q, n = p['Q'][p['src']], p['n'][p['src']]; hit = np.zeros(len(q)); tot = np.zeros(len(q))
        for d in D:
            dd = np.where((n @ d)[:, None] < 0, -d, d); c = np.abs(n @ d)
            sky = .55 + .45 * np.clip(dd[:, 1] * .5 + .5, 0, 1)
            loc = ray.intersects_first(q + n * .025, dd) >= 0
            hit += np.where(loc, 0, c * sky); tot += c * sky
        p['ao'] = np.clip(hit / np.maximum(tot, 1e-9), 0, 1)

def build(name, r):
    print(name)
    P = morph(r['body'], r.get('face', {})); M, joints = pose(P)
    worn = [(r['outfit'], 'cloth'), (r['shoes'], 'shoes'), (r['hair'], 'hair')] + ([('low-poly', 'eye'), ('eyelashes01', 'lash'), (r['brows'], 'brow'), ('teeth_front', 'teeth')] )
    parts, hide = [], np.zeros(N, bool)
    for id_, kind in worn:
        p = item(id_, P); p['kind'] = kind; hide[p['hide']] = True; parts.append(p)
    src, idx = B['source'].astype(int), B['indices'].astype(int).reshape(-1, 3)
    idx = idx[~hide[src[idx]].any(1)]
    # 表情を焼き込む(モーフを持たない通行人用)。素の顔だと怒って見えるため
    for k, w in r.get('bake', {}).items():
        for p in parts: p['P'] = p['P'] + p['morph'][k] * w
    PB = P + sum(MORPHS[k] * w for k, w in r.get('bake', {}).items()) if r.get('bake') else P
    parts.insert(0, dict(id='body', kind='skin', P=PB, W=W, src=src, uv=B['uv'].reshape(-1, 2), idx=idx.reshape(-1), morph=MORPHS, tex=index['skins'][r['skin']]['texture']))
    low = min(skin(p['P'], p['W'], M)[p['src'][p['idx']], 1].min() for p in parts)
    for p in parts:
        compact(p); p['Q'] = skin(p['P'], p['W'], M)
        if p['kind'] in ('cloth', 'skin'):
            hs = joints[ARM]; d = np.min([np.linalg.norm(p['Q'] - h, axis=1) for h in hs], 0) / U
            p['Q'] = diffuse(p['Q'], edges(p['src'], p['idx']), np.clip((.17 - d) / .09, 0, 1) * (p['kind'] == 'cloth'), r.get('relax', 7), .5)
        p['n'] = normals(p['Q'], p['src'], p['idx'])
    bake_ao(parts)
    blob, meta = bytearray(), {'bones': [{'n': n, 'p': KPAR[i], 'h': [round(float(x), 5) for x in (joints[i] - [0, low, 0]) / U]} for i, n in enumerate(KEEP)], 'parts': []}
    def put(a):
        while len(blob) % 4: blob.append(0)
        o = len(blob); blob.extend(a.tobytes()); return [o, int(a.size)]
    for p in parts:
        s = p['src']; q = (p['Q'][s] - [0, low, 0]) / U
        o4 = np.argsort(-p['W'][s], 1)[:, :4]; w4 = np.take_along_axis(p['W'][s], o4, 1); w4 /= w4.sum(1, keepdims=True)
        wi = np.round(w4 * 255).astype(int); wi[:, 0] += 255 - wi.sum(1)
        m = {'kind': p['kind'], 'count': len(s), 'pos': put(q.astype('<f4')), 'nor': put(np.round(p['n'][s] * 127).astype('i1')), 'uv': put(p['uv'].astype('<f4')),
             'ao': put(np.round(p['ao'] * 255).astype('u1')), 'ji': put(o4.astype('u1')), 'jw': put(wi.astype('u1')), 'idx': put(p['idx'].astype('<u2')), 'morph': {}}
        if r.get('morphs'):
            for k, d in p['morph'].items():
                if np.abs(d[s]).max() < .004: continue
                n2 = normals(p['Q'] + d, p['src'], p['idx'])
                m['morph'][k] = [put(np.round(d[s] / U * 1e5).astype('<i2')), put(np.round((n2 - p['n'])[s] * 63).astype('i1'))]
        t = f"{name}_{p['kind']}"
        im = Image.open(f"{A}/textures/{p['tex']}") if p['tex'] else Image.open(f'{A}/textures/eye_brown.jpg')
        size = r['tex'].get(p['kind'], r['tex']['*'])
        if p['kind'] in ('hair', 'lash', 'brow'):
            im = im.convert('RGBA'); im.thumbnail((size, size), Image.LANCZOS); m['tex'] = t + '.webp'; im.save(f'{OUT}/{m["tex"]}', quality=88)
        else:
            im = im.convert('RGB')
            if p['kind'] == 'skin' and r.get('morphs'):
                g = np.asarray(im.convert('L').resize((2048, 2048)), float); bl = np.asarray(Image.fromarray(g.astype('u1')).filter(ImageFilter.GaussianBlur(7)), float)
                Image.fromarray(np.clip(128 + (g - bl) * 3, 0, 255).astype('u1')).save(f'{OUT}/{name}_bump.jpg', quality=82); m['bump'] = f'{name}_bump.jpg'
            if p['kind'] == 'eye':  # 虹彩の赤みを抜いて、ごく普通の焦げ茶にする
                a = np.asarray(im, float); mx, mn = a.max(2), a.min(2); k = np.clip(((mx - mn) / np.maximum(mx, 1) - .22) / .2, 0, 1)[..., None]
                lum = (a @ [.45, .4, .15])[..., None]; im = Image.fromarray(np.clip(a * (1 - k) + lum * np.array([.95, .68, .5]) * k, 0, 255).astype('u1'))
            if p['kind'] == 'skin':  # 赤みを少し抑える
                a = np.asarray(im, float); lum = a.mean(2, keepdims=True); im = Image.fromarray(np.clip(lum + (a - lum) * .82, 0, 255).astype('u1'))
            im.thumbnail((size, size), Image.LANCZOS); m['tex'] = t + '.jpg'; im.save(f'{OUT}/{m["tex"]}', quality=86)
        meta['parts'].append(m); print('  ', p['kind'], len(s), 'v', len(p['idx']) // 3, 't', list(m['morph']))
    open(f'{OUT}/{name}.js', 'w').write(f"// tools/build_people.py が生成。元データは MakeHuman (CC0)\nexport const meta = {json.dumps(meta, separators=(',', ':'))};\nexport const data = '{base64.b64encode(bytes(blob)).decode()}';\n")

asian = {'asian': .93, 'caucasian': .05, 'african': .02}
if __name__ == '__main__':
    print([m['id'] for m in mod_i['modifiers']])
    build('stranger', dict(body=dict(gender=1, age=.6, muscle=.42, weight=.5, race=asian), face=dict(eyeSize=.55, noseWidth=-.45, noseNostrils=-.3, noseSize=-.2, mouthWidth=.35, lips=-.8, chinWidth=-.15), skin='young_asian_male', outfit='male_elegantsuit01', shoes='shoes01', hair='short01', brows='eyebrow009', morphs=True, tex={'skin': 2048, 'cloth': 1024, 'hair': 1024, '*': 512}))
    low = {'skin': 512, 'cloth': 512, 'hair': 512, '*': 128}
    build('man', dict(bake=dict(smile=.6, brow=.55, squint=.3), body=dict(gender=1, age=.66, muscle=.4, weight=.62, race=asian), skin='middleage_asian_male', outfit='male_elegantsuit01', shoes='shoes02', hair='short04', brows='eyebrow003', tex=low))
    build('woman', dict(bake=dict(smile=.6, brow=.4, squint=.3), relax=2, body=dict(gender=0, age=.55, muscle=.42, weight=.48, race=asian), skin='young_asian_female', outfit='female_elegantsuit01', shoes='shoes04', hair='bob01', brows='eyebrow004', tex=low))
