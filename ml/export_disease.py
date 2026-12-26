"""Choose settings on validation photos, test once on held-out photos, and write a small ONNX file for the browser.

usage: python export_disease.py PREPARED_DIR MODEL.pt WEB_MODEL_DIR [LAB_ONLY.pt]
"""
import sys, json, os, numpy as np, torch, timm, torch.nn.functional as F, onnxruntime as ort
from onnxruntime.quantization import quantize_dynamic, QuantType
DIR, PT, OUT = sys.argv[1:4]; LAB = sys.argv[4] if len(sys.argv) > 4 else None
torch.set_grad_enabled(False); torch.set_num_threads(2)
d = np.load(f'{DIR}/meta.npz'); X = np.load(f'{DIR}/X.npy', mmap_mode='r'); y,src,split = d['y'],d['src'],d['split']; classes = d['classes'].tolist()
INFO = json.load(open(os.path.join(OUT,'..','data','diseases.json'))); assert set(INFO) == set(classes)
crop = np.array([INFO[c]['crop'] for c in classes]); SAME = torch.from_numpy(crop[:,None] == crop[None])
class Net(torch.nn.Module):
    """Takes plain 0-255 pixels. Returns class scores and, per class, a coarse map of where the evidence is."""
    def __init__(s, pt):
        super().__init__(); c = torch.load(pt); assert c['classes'] == classes; s.n = timm.create_model(c['arch'], num_classes=len(classes)); s.n.load_state_dict(c['ema']); s.eval()
        s.register_buffer('m', torch.tensor([.485,.456,.406]).view(1,3,1,1)*255); s.register_buffer('d', torch.tensor([.229,.224,.225]).view(1,3,1,1)*255)
    def forward(s, image):
        f = s.n.forward_features((image-s.m)/s.d); return s.n.forward_head(f), s.n.head.fc(s.n.head.norm(f).permute(0,2,3,1)).permute(0,3,1,2)
def batch(ix, size):
    b = torch.from_numpy(np.array(X[ix])).permute(0,3,1,2).float(); return b if size == b.shape[-1] else F.interpolate(b, size=(size,size), mode='bilinear', antialias=True)
def torch_scores(net, ix, size):
    o = []
    for i in range(0,len(ix),32):
        b = batch(ix[i:i+32], size)
        with torch.autocast('cpu', torch.bfloat16): o.append((net(b)[0].float()+net(b.flip(3))[0].float())/2)
    return torch.cat(o)
mask = lambda L,t: L.masked_fill(~SAME[t], -1e9); top = lambda L,t: float((L.argmax(1).numpy()==t).mean())
idx = lambda s,p: np.where((src==s)&(split==p))[0]
net = Net(PT); V = {s:idx(s,'val') for s in ('field','leaf','rice')}; best = None
for size in (224,256,288):
    L = {s:torch_scores(net,v,size) for s,v in V.items()}; a = {s:round(top(mask(L[s],y[v]),y[v]),4) for s,v in V.items()}; m = np.mean(list(a.values())); print('validation, size', size, a, flush=True)
    if best is None or m > best[0]+.003: best = (m, size, L)
_, size, L = best; av = np.concatenate(list(V.values())); t = torch.from_numpy(y[av]); m = mask(torch.cat(list(L.values())), y[av])
Tm = float(min(np.arange(.4,3,.05), key=lambda q: F.cross_entropy(m/q, t).item()))
fl = len(V['field'])+len(V['leaf']); pr, pi = (m[:fl]/Tm).softmax(1).max(1); hit = pi==t[:fl]; mu = SAME[y[av[:fl]]].sum(1) > 1    # cut-off from field photos only: the hard case
sure = next((float(c) for c in np.arange(.4,.96,.05) if hit[(pr>=c)&mu].float().mean() >= .9), .95)
os.makedirs(OUT, exist_ok=True); big, fn = '/tmp/leaf32.onnx', '/tmp/leaf8.onnx'
torch.onnx.export(net, torch.zeros(2,3,size,size), big, input_names=['image'], output_names=['logits','cam'], opset_version=17, dynamo=False)
quantize_dynamic(big, fn, weight_type=QuantType.QInt8, op_types_to_quantize=['MatMul','Gemm'], per_channel=True)
s = ort.InferenceSession(fn, providers=['CPUExecutionProvider'])
def file_scores(ix): return torch.stack([torch.from_numpy(s.run(['logits'], {'image': torch.stack([b, b.flip(2)]).numpy()})[0]).mean(0) for i in range(0,len(ix),32) for b in batch(ix[i:i+32], size)])
raw = open(fn,'rb').read(); C = 20_000_000; parts = [f'leaf.onnx.{i}' for i in range(-(-len(raw)//C))]      # GitHub's upload page refuses files over 25 MB
for f in os.listdir(OUT):
    if f.startswith('leaf.onnx'): os.remove(f'{OUT}/{f}')
for i,n in enumerate(parts): open(f'{OUT}/{n}','wb').write(raw[i*C:(i+1)*C])
rep = dict(classes=classes, parts=parts, size=size, temperature=round(Tm,2), sure=round(sure,2), mb=round(os.path.getsize(fn)/1e6,1), test={})
for g in ('field','leaf','rice','lab'):          # the exact shipped file, with the exact two views the browser uses
    ix = idx(g,'test'); tt = y[ix]; L = file_scores(ix); M = mask(L,tt); p,c = (M/Tm).softmax(1).max(1); hit = c.numpy()==tt; mu = (SAME[tt].sum(1)>1).numpy(); ok = (p.numpy()>=sure)&mu; k = hit.mean()
    f1 = [2*((c.numpy()==j)&(tt==j)).sum()/((c.numpy()==j).sum()+(tt==j).sum()) for j in sorted(set(tt))]; r3 = L.topk(3).indices.numpy()
    n = len(set(d['group'][ix])); rep['test'][g] = dict(photos=len(ix), source_photos=n, top1=round(top(L,tt),3), top3=round(float((r3==tt[:,None]).any(1).mean()),3), top1_crop_known=round(float(k),3), plus_minus=round(1.96*float((k*(1-k)/n)**.5),3),
        crop_known_excluding_single_class_crops=round(float(hit[mu].mean()),3), macro_f1_crop_known=round(float(np.mean(f1)),3), says_sure=round(float(ok.sum()/mu.sum()),3), right_when_sure=round(float(hit[ok].mean()),3))
    print(g, rep['test'][g], flush=True)
if LAB:
    l = Net(LAB); rep['trained_without_field_photos'] = {g:dict(top1=round(top(q:=torch_scores(l,idx(g,'test'),size),y[idx(g,'test')]),3), top1_crop_known=round(top(mask(q,y[idx(g,'test')]),y[idx(g,'test')]),3)) for g in ('field','leaf','lab')}; print(rep['trained_without_field_photos'])
json.dump(rep, open(f'{OUT}/leaf.json','w'), indent=1)
