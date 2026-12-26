"""Add calibrated ranges, test on 2023-24 government data, and write the app's data files.

usage: python export_yield.py DATA_DIR UPAG_2023_CSV APP_DATA_DIR
"""
import sys, json, os, re
import numpy as np, pandas as pd
UPAG, APP = sys.argv[2:4]
from train_yield import *
UP = {'Moong':'Moong(Green Gram)','Tur':'Arhar/Tur','Lentil':'Masoor','Small Millets':'Small millets'}
nm = lambda s: re.sub(r'[^a-z]','',str(s).lower())

def q_fit(tr, va, te):
    """Point forecast plus an 80% range, widened on the calibration years until it really covers 80%."""
    m = fit(tr,va,NUM); it = m.best_iteration; full = pd.concat([tr,va])
    lo, hi = [fit(tr,None,NUM,'quantile',a,200) for a in (.1,.9)]
    r = np.log(va.y/va.base); s = np.maximum(lo.predict(va[NUM+CAT])-r, r-hi.predict(va[NUM+CAT])); k = np.quantile(s,.8)
    pt = fit(full,None,NUM,rounds=it)
    c = pt.predict(te[NUM+CAT]); l, h = lo.predict(te[NUM+CAT])-k, hi.predict(te[NUM+CAT])+k
    return te.base*np.exp(c), te.base*np.exp(np.minimum(l,c)), te.base*np.exp(np.maximum(h,c)), pt

x = clean(); f = features(x)
cats = {c:sorted(x[c].unique()) for c in CAT}
def cz(f):
    for c in CAT: f[c] = pd.Categorical(f[c], cats[c])
    return f
f = cz(f); rep = {}
tr,va,te = f[f.year<=2014], f[f.year.between(2015,2016)], f[f.year>=2017]
p,l,h,_ = q_fit(tr,va,te)
bs = {'last year':te['last'],'average of last 3 records':te.m3,'average of last 5 records':te.m5}
rep['test_2017_2019'] = dict(rows=len(te), model=score(te,p), range_coverage=round(float(te.y.between(l,h).mean())*100,1), median_range_width_pct=round(float(((h-l)/p).median())*100,1), **{k:score(te,v) for k,v in bs.items()})
c = te.assign(p=p); rep['by_crop'] = {k:{'n':len(g),'typical_error_pct':round(float(((g.y-g.p).abs()/g.y).median())*100,1)} for k,g in c.groupby('Crop',observed=True)}
# forecasts made from records up to 2019
fut = x[x.Crop_Year>=2017].sort_values('Crop_Year').groupby(KEY,as_index=False).last().assign(Crop_Year=2020,y=1.,Production=1.)
fut['Production'] = fut.Area
u = cz(features(pd.concat([x,fut]))); u = u[u.year==2020].reset_index(drop=True)
# state totals for 2020 are placeholders and are never read: features use earlier years only
P,L,H,pt = q_fit(f[f.year<=2017], f[f.year>=2018], u); u['p'],u['l'],u['h'] = P,L,H
r = pd.read_csv(UPAG, encoding='utf-8-sig'); r.columns = ['State','District','Crop','Season','Area','Production','Yield']
r['Crop'] = r.Crop.replace(UP); r = r[r.Crop.isin(CROPS) & (r.Season!='Total') & (r.Area>=.05) & (r.Production>0)]
r['y23'] = r.Production/r.Area; r['a'] = r.State.map(nm); r['b'] = r.District.map(nm)
r = r.drop_duplicates(['a','b','Crop','Season'])
u['a'] = u.State.astype(str).map(nm); u['b'] = u.District.map(nm)
j = u.astype({'Crop':str,'Season':str}).merge(r[['a','b','Crop','Season','y23']], how='left', on=['a','b','Crop','Season'])
b = x[x.Crop_Year<=2012].groupby('Crop').y.quantile([.005,.995]).unstack()
j.loc[~j.y23.between(j.Crop.map(b[.005])/2, j.Crop.map(b[.995])*1.5),'y23'] = np.nan
t = j[j.y23.notna()].copy(); t['y'] = t.y23
rep['test_2023_24'] = dict(rows=len(t), model=score(t,t.p), range_coverage=round(float(t.y.between(t.l,t.h).mean())*100,1), **{'last year':score(t,t['last']),'average of last 3 records':score(t,t.m3),'average of last 5 records':score(t,t.m5)})
imp = pd.Series(pt.feature_importance('gain'), NUM+CAT); rep['importance_pct'] = (imp/imp.sum()*100).round(1).sort_values(ascending=False).to_dict()
print(json.dumps(rep,indent=1))
# app files: one small file per state
os.makedirs(f'{APP}/yield', exist_ok=True); hist = {k:g for k,g in x.groupby(KEY)}; idx = {}
SE = {'Whole Year':'Whole year'}
for s,g in j.groupby(j.State.astype(str)):
    o = {}
    for _,q in g.iterrows():
        hh = hist[(s,q.District,q.Crop,q.Season)].tail(12)
        e = dict(p=round(q.p,2),l=round(q.l,2),h=round(q.h,2),y=[int(v) for v in hh.Crop_Year],v=[round(float(v),2) for v in hh.y])
        if q.y23==q.y23: e['n'] = round(float(q.y23),2)
        if q.sy==q.sy: e['s'] = round(float(q.sy),2)
        o.setdefault(q.District.title(),{}).setdefault(q.Crop,{})[SE.get(q.Season,q.Season)] = e
    fn = nm(s)+'.json'; json.dump(o,open(f'{APP}/yield/{fn}','w'),separators=(',',':')); idx[s] = fn
json.dump(idx,open(f'{APP}/yield/index.json','w')); json.dump(rep,open(f'{APP}/yield_report.json','w'),indent=1)
print(len(j),'forecasts',len(idx),'states')
