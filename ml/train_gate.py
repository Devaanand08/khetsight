"""Teaches the shipped model two extra questions: "is this a leaf at all?" and "is it a crop I know?".

usage: python train_gate.py PREPARED_DIR WEB_MODEL_DIR UNKNOWN_DIR PHOTO_DIR CACHE.npz
UNKNOWN_DIR: leaves of plants the model never learned, one folder per plant. PHOTO_DIR: everyday photos (see get_data.sh).
The leaf model itself does not change. Two linear checks on its 768 features are added as a small extra file.
The first run reads about 6,700 photos (roughly 25 minutes on two cores) and saves the features in CACHE.npz.
"""
import sys, os, json, glob, numpy as np, onnx
from onnx import helper, numpy_helper, TensorProto as TP
from sklearn.linear_model import LogisticRegression as LR
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
DIR, OUT, UNK, PHO, CACHE = sys.argv[1:6]; FEAT = '/head/flatten/Flatten_output_0'; GATE = 'leaf.gate1.onnx'; CUT = .6
meta = json.load(open(f'{OUT}/leaf.json')); C = meta['classes']; T = meta['temperature']; S = meta['size']
info = json.load(open(os.path.join(OUT, '..', 'data', 'diseases.json'))); crop = np.array([info[c]['crop'] for c in C]); crops = np.array(sorted(set(crop)))

def features():
    import cv2, onnxruntime as ort
    m = onnx.load_from_string(b''.join(open(f'{OUT}/{p}', 'rb').read() for p in meta['parts'] if p != GATE)); del m.graph.output[1:]
    m.graph.output.append(helper.make_tensor_value_info(FEAT, TP.FLOAT, [2, 768])); s = ort.InferenceSession(m.SerializeToString())
    d = np.load(f'{DIR}/meta.npz'); X = np.load(f'{DIR}/X.npy', mmap_mode='r'); g = np.random.default_rng(0); jobs = []
    for src, (a, b, c) in dict(field=(700, 999, 999), leaf=(450, 300, 300), rice=(450, 200, 250), lab=(450, 150, 200)).items():
        for part, k in (('train', a), ('val', b), ('test', c)): jobs += [(f'{src}_{part}', int(d['y'][i]), int(i)) for i in g.permutation(np.where((d['src'] == src) & (d['split'] == part))[0])[:k]]
    jobs += [('unk_' + os.path.relpath(f, UNK).split('_')[0], -1, f) for f in sorted(glob.glob(f'{UNK}/**/images/*', recursive=True))]
    for tag, pat in dict(photo1='imagenet-sample-images/*.JPEG', photo2='sample-images/docs/*.jpg', clothes='clothing-dataset-small/**/*.jpg').items(): jobs += [(tag, -1, f) for f in sorted(glob.glob(f'{PHO}/{pat}', recursive=True))]
    jobs = jobs[:: int(os.environ.get('EVERY', 1))]; n, y, L, F = [], [], [], []
    for tag, k, i in jobs:
        im = np.array(X[i]) if isinstance(i, int) else cv2.imread(i, 1)
        if im is None: continue
        if not isinstance(i, int): im = cv2.resize(im[:, :, ::-1], (S, S), interpolation=cv2.INTER_AREA)
        x = np.ascontiguousarray(im.astype(np.float32).transpose(2, 0, 1)); l, f = s.run(None, {'image': np.stack([x, x[..., ::-1]])}); n.append(tag); y.append(k); L.append(l.mean(0)); F.append(f.mean(0))
    np.savez(CACHE, n=n, y=y, L=np.array(L), F=np.array(F))
if not os.path.exists(CACHE): features()
if 'EVERY' in os.environ: sys.exit('smoke test done')
z = np.load(CACHE); n, y, L, F = (z[k] for k in 'nyLF'); n = n.astype('U20')
tr, va, U, ph = np.char.endswith(n, '_train'), np.char.endswith(n, '_val'), np.char.startswith(n, 'unk'), n == 'photo1'; fv = np.isin(n, ['field_val', 'leaf_val'])
fit = lambda t, on: make_pipeline(StandardScaler(), LR(C=.001, class_weight='balanced', max_iter=5000)).fit(F[t], on[t])

leaf = fit(tr | U | ph, tr | U); a = leaf.decision_function(F); cut_leaf = float(np.quantile(a[fv], .02))      # 2 in 100 good validation photos may be refused
# "known crop": the cut-off comes from validation photos the check was not fitted on
half = np.random.default_rng(1).random(len(n)) < .5; held = np.full(len(n), np.nan)
for s in (0, 1): q = va & (half != s); held[q] = fit(tr | (va & (half == s)) | ph | U, tr | va).decision_function(F[q])
cut_known = float(np.quantile(held[fv], .08)); known = fit(tr | va | ph | U, tr | va); b = known.decision_function(F)
for u in np.unique(n[U]): b[n == u] = fit(tr | va | ph | (U & (n != u)), tr | va).decision_function(F[n == u])   # each plant is scored by a check that never saw it

p = np.exp(L/T - (L/T).max(1, keepdims=True)); p /= p.sum(1, keepdims=True); Q = np.stack([p[:, crop == c].sum(1) for c in crops], 1); c = crops[Q.argmax(1)]; q = Q.max(1)
ok = a > cut_leaf; auto = ok & (b > cut_known) & (q >= CUT); r = lambda v: round(float(np.mean(v)), 3); rep = dict(cut=CUT)
for k in ('field', 'leaf', 'rice'):
    m = n == f'{k}_test'; t = crop[y[m]]; use = np.where(auto[m], c[m], t); hit = np.where(crop[None] == use[:, None], p[m], 0).argmax(1) == y[m]
    rep[k] = dict(photos=int(m.sum()), refused_as_not_a_leaf=r(~ok[m]), named_by_itself=r(auto[m]), crop_right_when_named=r((c[m] == t)[auto[m]]), disease_right=r(hit))
rep['unknown_crops'] = dict(photos=int(U.sum()), wrongly_named=r(auto[U]), by_plant={u[4:]: r(auto[n == u]) for u in np.unique(n[U])})
m = np.isin(n, ['photo2', 'clothes']); rep['not_a_leaf'] = dict(photos=int(m.sum()), refused=r(~ok[m]))
meta['auto'] = rep; meta['gate'] = dict(leaf=round(cut_leaf, 4), known=round(cut_known, 4))

M = [leaf, known]; W = np.stack([x[-1].coef_[0]/x[0].scale_ for x in M], 1).astype(np.float32); B = np.array([x[-1].intercept_[0] - (x[-1].coef_[0]*x[0].mean_/x[0].scale_).sum() for x in M], np.float32)
# An ONNX file is a protobuf, and joining two protobufs merges them. So this small file simply goes after the others.
extra = onnx.ModelProto(); g = extra.graph; g.node.append(helper.make_node('Gemm', [FEAT, 'gate_w', 'gate_b'], ['gate'])); g.initializer.extend([numpy_helper.from_array(W, 'gate_w'), numpy_helper.from_array(B, 'gate_b')]); g.output.append(helper.make_tensor_value_info('gate', TP.FLOAT, [2, 2]))
open(f'{OUT}/{GATE}', 'wb').write(extra.SerializePartialToString()); meta['parts'] = [x for x in meta['parts'] if x != GATE] + [GATE]
json.dump(meta, open(f'{OUT}/leaf.json', 'w'), indent=1); print(json.dumps(rep, indent=1), meta['gate'])
