"""Fine-tune ConvNeXt (ImageNet-22k weights) on field, close-up, rice and lab leaves.

usage: python train_disease.py PREPARED_DIR BACKBONE.pt convnext_tiny OUT.pt PHOTOS [lab]
'lab' leaves out field photos, to show what a lab-only model does in real fields.
"""
import sys, time, numpy as np, torch, timm, torch.nn.functional as F
from torchvision.transforms import v2 as T
DIR, W, ARCH, OUT, TOTAL = sys.argv[1:5]+[int(sys.argv[5])]; LAB = 'lab' in sys.argv[6:]
torch.manual_seed(0); rng = np.random.default_rng(0); torch.set_num_threads(2); CL = torch.channels_last
d = np.load(f'{DIR}/meta.npz'); X = np.load(f'{DIR}/X.npy', mmap_mode='r'); y, src, split, classes = d['y'], d['src'], d['split'], d['classes']
K = len(classes); crop = np.array([c.split('___')[0] for c in classes]); SAME = torch.from_numpy(crop[:,None]==crop[None])
net = timm.create_model(ARCH, num_classes=K, drop_path_rate=.15); r = net.load_state_dict(torch.load(W), strict=False); assert set(r.missing_keys)=={'head.fc.weight','head.fc.bias'}, r
torch.nn.init.normal_(net.head.fc.weight, std=.01); torch.nn.init.zeros_(net.head.fc.bias); net = net.to(memory_format=CL)
for p in list(net.stem.parameters())+[p for s in net.stages[:2] for p in s.parameters()]: p.requires_grad = False
MEAN, STD = torch.tensor([.485,.456,.406]).view(3,1,1)*255, torch.tensor([.229,.224,.225]).view(3,1,1)*255
aug = T.Compose([T.RandomResizedCrop(224, scale=(.4,1), ratio=(.7,1.4), antialias=True), T.RandomHorizontalFlip(), T.RandomVerticalFlip(.3), T.ColorJitter(.3,.3,.3)])
tr = np.where((split=='train') & (np.isin(src,['lab','rice']) if LAB else True))[0]
w = np.select([src[tr]=='field', src[tr]=='leaf', src[tr]=='rice'], [2.5, 1.2, .7], .35); w = w/np.sqrt(np.bincount(y[tr], w, K)[y[tr]]); w /= w.sum()
B = 24; steps = TOTAL//B; EV = max(1, steps//(5 if ARCH != "convnext_tiny" else 10))
def depth(n):                                       # deeper layers learn faster than early ones
    if n.startswith('head'): return 0
    i = int(n.split('.')[1]); b = int(n.split('.')[3]) if '.blocks.' in n else 0
    return 1 if i==3 else 2+(len(net.stages[2].blocks)-1-b)//3
groups = {}
for n,p in net.named_parameters():
    if p.requires_grad: groups.setdefault((depth(n), p.ndim>1), []).append(p)
opt = torch.optim.AdamW([dict(params=v, lr=1e-3 if k[0]==0 else 2.5e-4*.75**(k[0]-1), weight_decay=.05 if k[1] else 0) for k,v in groups.items()])
sch = torch.optim.lr_scheduler.OneCycleLR(opt, [g['lr'] for g in opt.param_groups], total_steps=steps, pct_start=.1, final_div_factor=50)
def forward(b):
    with torch.autocast('cpu', torch.bfloat16): return net(b.to(memory_format=CL)).float()
def predict(ix):
    net.eval()
    with torch.no_grad(): return torch.cat([forward((F.interpolate(torch.from_numpy(np.array(X[ix[i:i+32]])).permute(0,3,1,2).float(), size=(224,224), mode='bilinear', antialias=True)-MEAN)/STD) for i in range(0,len(ix),32)])
def acc(L, t):
    M = L.masked_fill(~SAME[t], -1e9); t = torch.from_numpy(t)
    return round((L.argmax(1)==t).float().mean().item(),3), round((M.argmax(1)==t).float().mean().item(),3)
val = {s:np.where((split=='val')&(src==s))[0] for s in ('field','leaf','rice')}; val['lab'] = np.where((split=='val')&(src=='lab'))[0][::3]
ema = {k:v.clone() for k,v in net.state_dict().items()}; t0 = time.time(); run = 0
for st in range(1, steps+1):
    net.train(); j = rng.choice(tr, B, p=w); b = (torch.stack([aug(torch.from_numpy(np.array(X[k])).permute(2,0,1)) for k in j]).float()-MEAN)/STD
    t = torch.from_numpy(y[j]); q = torch.randperm(B); lam = float(rng.beta(.2,.2)) if rng.random()<.5 else 1.; b = lam*b+(1-lam)*b[q]
    L = forward(b); ce = lambda t: .5*F.cross_entropy(L, t, label_smoothing=.1) + .5*F.cross_entropy(L.masked_fill(~SAME[t], -20.), t)     # half the lesson is telling apart diseases of the same crop
    loss = lam*ce(t)+(1-lam)*ce(t[q]); opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_([p for g in opt.param_groups for p in g['params']], 3.); opt.step(); sch.step(); run += loss.item()
    a = min(.998, st/(st+20))
    for k,v in net.state_dict().items(): ema[k].mul_(a).add_(v, alpha=1-a)
    if st%EV==0 or st==steps:
        keep = {k:v.clone() for k,v in net.state_dict().items()}; net.load_state_dict(ema)
        print(st, 'loss', round(run/EV,3), 'val top1/crop-known', {s:acc(predict(v), y[v]) for s,v in val.items()}, round((time.time()-t0)/60), 'min', flush=True); run = 0
        torch.save(dict(ema=ema, arch=ARCH, classes=classes.tolist()), OUT); net.load_state_dict(keep)
