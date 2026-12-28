"""Can the shipped model name the crop from the photo alone? Picks the cut-off on validation photos and on photos
of crops it never learned (at least 98% of named crops right, at most 20% of unknown crops named), then tests on held-out photos.

usage: python test_crop.py PREPARED_DIR WEB_MODEL_DIR UNKNOWN_DIR
UNKNOWN_DIR holds photos of crops the model never learned, one folder per crop (bean, tea, java plum, chilli, papaya, black gram).
"""
import sys, json, os, glob, numpy as np, cv2, onnxruntime as ort
DIR, OUT, UNK = sys.argv[1:4]; meta = json.load(open(f'{OUT}/leaf.json')); C = meta['classes']; T = meta['temperature']; S = meta['size']
info = json.load(open(os.path.join(OUT, '..', 'data', 'diseases.json'))); crop = np.array([info[c]['crop'] for c in C]); crops = np.array(sorted(set(crop)))
s = ort.InferenceSession(b''.join(open(f'{OUT}/{p}', 'rb').read() for p in meta['parts']))
def run(a):                                   # the photo and its mirror image, as in the browser
    x = np.ascontiguousarray(a.astype(np.float32).transpose(2, 0, 1)); L = s.run(['logits'], {'image': np.stack([x, x[..., ::-1]])})[0].mean(0)/T; p = np.exp(L-L.max()); return p/p.sum()
d = np.load(f'{DIR}/meta.npz'); X = np.load(f'{DIR}/X.npy', mmap_mode='r'); assert d['classes'].tolist() == C; g = np.random.default_rng(0)
def known(src, part, n=300):
    ix = g.permutation(np.where((d['src'] == src) & (d['split'] == part))[0])[:n]; return np.stack([run(np.array(X[i])) for i in ix]), d['y'][ix]
def name(P): Q = np.stack([P[:, crop == c].sum(1) for c in crops], 1); return crops[Q.argmax(1)], Q.max(1), Q
val = [known(k, 'val') for k in ('field', 'leaf')]; P = np.concatenate([v[0] for v in val]); y = np.concatenate([v[1] for v in val]); c, q, _ = name(P)
fs = sorted(glob.glob(f'{UNK}/**/images/*', recursive=True)); P = np.stack([run(cv2.resize(cv2.imread(f)[:, :, ::-1], (S, S), interpolation=cv2.INTER_AREA)) for f in fs]); uq = name(P)[1]
P = np.concatenate([v[0] for v in val]); cut = next(float(t) for t in np.arange(.4, .96, .05) if (c == crop[y])[q >= t].mean() >= .98 and (uq >= t).mean() <= .2); rep = dict(cut=round(cut, 2))
for k in ('field', 'leaf', 'rice'):
    P, y = known(k, 'test'); c, q, Q = name(P); t = crop[y]; a = q >= cut; use = np.where(a, c, t); hit = np.where(crop[None] == use[:, None], P, 0).argmax(1) == y
    rep[k] = dict(photos=len(y), named_by_itself=round(float(a.mean()), 3), crop_right_when_named=round(float((c == t)[a].mean()), 3), disease_right=round(float(hit.mean()), 3))
rep['unknown_crops'] = dict(photos=len(fs), wrongly_named=round(float((uq >= cut).mean()), 3)); meta['auto'] = rep
json.dump(meta, open(f'{OUT}/leaf.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
