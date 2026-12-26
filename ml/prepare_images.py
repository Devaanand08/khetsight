"""Build one clean leaf-image set: PlantVillage (lab), PlantDoc (field), leaves cut out of field photos, and rice.

Near-duplicate photos are grouped with a perceptual hash. A group, and every leaf cut out of it, stays in one split.
usage: python prepare_images.py DATA_DIR OUT_DIR
"""
import sys, os, random, collections, csv, urllib.parse, glob
import numpy as np, cv2
from concurrent.futures import ProcessPoolExecutor
DATA, OUT = sys.argv[1], sys.argv[2]
SIZE = 256
DOC = {'Apple Scab Leaf':'Apple___Apple_scab','Apple leaf':'Apple___healthy','Apple rust leaf':'Apple___Cedar_apple_rust',
'Bell_pepper leaf':'Pepper,_bell___healthy','Bell_pepper leaf spot':'Pepper,_bell___Bacterial_spot','Blueberry leaf':'Blueberry___healthy',
'Cherry leaf':'Cherry_(including_sour)___healthy','Corn Gray leaf spot':'Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot',
'Corn leaf blight':'Corn_(maize)___Northern_Leaf_Blight','Corn rust leaf':'Corn_(maize)___Common_rust_','Peach leaf':'Peach___healthy',
'Potato leaf early blight':'Potato___Early_blight','Potato leaf late blight':'Potato___Late_blight','Raspberry leaf':'Raspberry___healthy',
'Soyabean leaf':'Soybean___healthy','Squash Powdery mildew leaf':'Squash___Powdery_mildew','Strawberry leaf':'Strawberry___healthy',
'Tomato Early blight leaf':'Tomato___Early_blight','Tomato Septoria leaf spot':'Tomato___Septoria_leaf_spot','Tomato leaf':'Tomato___healthy',
'Tomato leaf bacterial spot':'Tomato___Bacterial_spot','Tomato leaf late blight':'Tomato___Late_blight',
'Tomato leaf mosaic virus':'Tomato___Tomato_mosaic_virus','Tomato leaf yellow virus':'Tomato___Tomato_Yellow_Leaf_Curl_Virus',
'Tomato mold leaf':'Tomato___Leaf_Mold','Tomato two spotted spider mites leaf':'Tomato___Spider_mites Two-spotted_spider_mite',
'grape leaf':'Grape___healthy','grape leaf black rot':'Grape___Black_rot'}
RICE = {'Bacterial Leaf Blight':'Rice___Bacterial_leaf_blight','Brown Spot':'Rice___Brown_spot','Healthy Rice Leaf':'Rice___healthy',
'Leaf Blast':'Rice___Leaf_blast','Leaf scald':'Rice___Leaf_scald','Sheath Blight':'Rice___Sheath_blight'}

def phash(im):
    g = cv2.resize(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (32,32), interpolation=cv2.INTER_AREA).astype(np.float32)
    d = cv2.dct(g)[:8,:8].flatten()[1:]
    return np.packbits((d > np.median(d)).astype(np.uint8), bitorder='little')
small = lambda im: cv2.resize(im, (SIZE,SIZE), interpolation=cv2.INTER_AREA)[:,:,::-1]
def load(a):
    p, boxes = a; im = cv2.imread(p, cv2.IMREAD_COLOR)
    if im is None: return None
    H, W = im.shape[:2]; cut = []
    for x0,y0,x1,y1,w,h in boxes:                      # box, with a tenth of its size as margin
        x0,x1,y0,y1 = x0*W/w, x1*W/w, y0*H/h, y1*H/h; mx, my = .1*(x1-x0), .1*(y1-y0)
        x0,y0,x1,y1 = int(max(0,x0-mx)), int(max(0,y0-my)), int(min(W,x1+mx)), int(min(H,y1+my))
        cut.append(small(im[y0:y1,x0:x1]) if min(x1-x0,y1-y0) >= 48 else None)
    return small(im), phash(im), cut

def items():
    rng = random.Random(0); out = []                    # path, class, source, split, boxes, box classes
    pv = f'{DATA}/pv/raw/color'
    for c in sorted(os.listdir(pv)):
        fs = sorted(os.listdir(f'{pv}/{c}')); rng.shuffle(fs)
        out += [(f'{pv}/{c}/{f}', c, 'lab', 'train', [], []) for f in fs[:150]]
        out += [(f'{pv}/{c}/{f}', c, 'lab', 'test', [], []) for f in fs[150:180]]
    for s in ('train','test'):
        for k,c in DOC.items():
            d = f'{DATA}/plantdoc/{s}/{k}'
            if os.path.isdir(d): out += [(f'{d}/{f}', c, 'field', s, [], []) for f in sorted(os.listdir(d))]
    for s,n in (('TRAIN','train_labels.csv'),('TEST','test_labels.csv')):
        by = collections.defaultdict(list)
        for r in csv.DictReader(open(f'{DATA}/pdod/{n}')): by[r['filename']].append(r)
        for f,rs in sorted(by.items()):
            p = next((q for q in (f'{DATA}/pdod/{s}/{f}', f'{DATA}/pdod/{s}/{urllib.parse.unquote(f)}') if os.path.exists(q)), None)
            rs = [r for r in rs if r['class'] in DOC and int(r['width'])>0 and int(r['height'])>0]
            if p and rs: out.append((p, None, 'boxed', 'train', [tuple(int(r[k]) for k in ('xmin','ymin','xmax','ymax','width','height')) for r in rs][:12], [DOC[r['class']] for r in rs][:12]))
    for k,c in RICE.items():
        d = f'{DATA}/rice/data/origin/{k}'
        out += [(f'{d}/{f}', c, 'rice', '?', [], []) for f in sorted(os.listdir(d))]
    return out

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    it = items()
    with ProcessPoolExecutor(2) as ex: res = list(ex.map(load, [(i[0],i[4]) for i in it], chunksize=32))
    ok = [k for k,r in enumerate(res) if r is not None]; print('unreadable', len(it)-len(ok))
    it = [it[k] for k in ok]; res = [res[k] for k in ok]; H = np.stack([r[1] for r in res])
    src = np.array([i[2] for i in it]); split = np.array([i[3] for i in it], dtype='<U5'); lab = np.array([i[1] or '' for i in it])
    pop = np.array([bin(i).count('1') for i in range(256)], np.uint8); parent = list(range(len(it)))
    def find(a):
        while parent[a] != a: parent[a] = parent[parent[a]]; a = parent[a]
        return a
    for ss in (('field','boxed'),('rice',)):
        idx = np.where(np.isin(src, ss))[0]
        for n,a in enumerate(idx):
            for b in idx[n+1:][pop[H[a] ^ H[idx[n+1:]]].sum(1) <= 4]: parent[find(a)] = find(b)
    g = np.array([find(a) for a in range(len(it))])
    tg = set(g[(src=='field')&(split=='test')])
    is_dup = np.array([src[k]=='field' and split[k]=='train' and g[k] in tg for k in range(len(it))])
    rg = sorted(set(g[src=='rice'])); random.Random(1).shuffle(rg); te = set(rg[:len(rg)//5])
    for k in np.where(src=='rice')[0]: split[k] = 'test' if g[k] in te else 'train'
    for k in np.where(src=='boxed')[0]: split[k] = 'test' if g[k] in tg else 'train'
    m = collections.defaultdict(set)
    for k in range(len(it)):
        if lab[k]: m[g[k]].add(lab[k])
    r2 = random.Random(2); vg = {x for x in sorted(set(g[split=='train'])) if r2.random() < .12}
    for k in range(len(it)):
        if split[k]=='train' and g[k] in vg: split[k]='val'
    X, Y, S, P, G = [], [], [], [], []
    def add(x,y,s,p,q): X.append(x); Y.append(y); S.append(s); P.append(p); G.append(q)
    for k,r in enumerate(res):
        clash = len(m[g[k]]) > 1 and split[k] != 'test'
        if src[k] == 'boxed':
            if not clash: [add(c, y, 'leaf', split[k], g[k]) for c,y in zip(r[2], it[k][5]) if c is not None]
        elif not is_dup[k] and not clash: add(r[0], lab[k], src[k], split[k], g[k])
        res[k] = None
    classes = sorted(set(l for l in lab if l)); Y = np.array([classes.index(l) for l in Y]); S, P, G = map(np.array, (S,P,G))
    assert not (set(G[P=='test']) & set(G[P!='test'])) and not (set(G[P=='val']) & set(G[P=='train']))
    f = np.lib.format.open_memmap(f'{OUT}/X.npy', 'w+', np.uint8, (len(X),SIZE,SIZE,3))
    for i,x in enumerate(X): f[i] = x; X[i] = None
    f.flush(); np.savez(f'{OUT}/meta.npz', y=Y, src=S, split=P, group=G, classes=np.array(classes))
    for k,v in sorted(collections.Counter(zip(S,P)).items()): print(*k, v)
