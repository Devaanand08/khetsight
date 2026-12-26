"""District crop-yield forecast, tested on later years than it was trained on.

usage: python train_yield.py DATA_DIR
Inputs a farmer can supply before harvest: district, crop, season (plus the district's past yields).
"""
import sys, json
import numpy as np, pandas as pd, lightgbm as lgb
DATA = sys.argv[1]
CROPS = ['Rice','Wheat','Maize','Jowar','Bajra','Ragi','Groundnut','Sugarcane','Potato','Onion','Gram','Arhar/Tur','Moong(Green Gram)',
         'Urad','Masoor','Soyabean','Rapeseed &Mustard','Sunflower','Sesamum','Barley','Dry chillies','Small millets','Tomato','Banana','Turmeric']
KEY = ['State','District','Crop','Season']
FIX = {'THE DADRA AND NAGAR HAVELI':'Dadra and Nagar Haveli','CHANDIGARH':'Chandigarh','Laddak':'Ladakh','Andaman and Nicobar Island':'Andaman and Nicobar Islands'}

def clean():
    x = pd.read_csv(f'{DATA}/yield1/Crop_Production_Statistics.csv'); x.columns = [c.strip() for c in x]
    for c in KEY: x[c] = x[c].astype(str).str.strip()
    x['State'] = x.State.replace(FIX)
    x = x[x.Crop.isin(CROPS) & (x.Area >= 50) & (x.Production > 0) & (x.Crop_Year <= 2019)]
    x = x.groupby(KEY+['Crop_Year'], as_index=False)[['Area','Production']].sum()
    x['y'] = x.Production / x.Area
    # impossible values: bounds come from training years only
    b = x[x.Crop_Year <= 2012].groupby('Crop').y.quantile([.005,.995]).unstack()
    lo, hi = x.Crop.map(b[.005])/2, x.Crop.map(b[.995])*1.5
    print('rows', len(x), 'dropped as impossible', int((~x.y.between(lo,hi)).sum()))
    return x[x.y.between(lo,hi)].copy()

def features(x):
    """Every feature for year t uses only years before t."""
    x = x.sort_values(KEY+['Crop_Year'])
    full = []
    for k,g in x.groupby(KEY, sort=False):
        yr, y, a = g.Crop_Year.values, g.y.values, g.Area.values
        for i in range(len(g)):
            p = (yr < yr[i]) & (yr >= yr[i]-8); q = y[p]
            if len(q) < 3: continue
            r = yr[p]
            full.append((*k, yr[i], y[i], a[i], q[-1], yr[i]-r[-1], q[-3:].mean(), q[-5:].mean(), np.median(q), q.std()/q.mean(), q.min()/q.mean(), q.max()/q.mean(),
                         np.polyfit(r, q, 1)[0]/q.mean(), len(q)))
    f = pd.DataFrame(full, columns=KEY+['year','y','area','last','gap','m3','m5','med8','cv','lo','hi','trend','n'])
    s = x.groupby(['State','Crop','Season','Crop_Year'])[['Area','Production']].sum().reset_index()
    s['sy'] = s.Production/s.Area
    s = s.sort_values('Crop_Year'); s['year'] = s.Crop_Year+1
    f = f.merge(s[['State','Crop','Season','year','sy']], how='left', on=['State','Crop','Season','year'])
    s5 = s.assign(s5=s.groupby(['State','Crop','Season']).sy.transform(lambda v: v.rolling(5,min_periods=2).mean()))
    f = f.merge(s5[['State','Crop','Season','year','s5']], how='left', on=['State','Crop','Season','year'])
    f['base'] = f.med8*.5 + f.m3*.5
    for c in ['last','m3','m5','med8']: f['r_'+c] = f[c]/f.base
    f['r_state'] = f.sy/f.s5; f['r_vs_state'] = f.base/f.s5; f['larea'] = np.log(f.area)
    return f
NUM = ['r_last','r_m3','r_m5','r_med8','gap','cv','lo','hi','trend','n','r_state','r_vs_state']
CAT = ['State','Crop','Season']

def rain():
    r = pd.read_csv(f'{DATA}/x_rainfall-prediction/data/rainfall_in_india_1901-2015.csv')
    M = {'ORISSA':['Odisha'],'ASSAM & MEGHALAYA':['Assam','Meghalaya'],'NAGA MANI MIZO TRIPURA':['Nagaland','Manipur','Mizoram','Tripura'],
         'HARYANA DELHI & CHANDIGARH':['Haryana','Delhi','Chandigarh'],'GANGETIC WEST BENGAL':['West Bengal'],'SAURASHTRA & KUTCH':['Gujarat'],'GUJARAT REGION':['Gujarat'],
         'KONKAN & GOA':['Goa'],'MADHYA MAHARASHTRA':['Maharashtra'],'MATATHWADA':['Maharashtra'],'VIDARBHA':['Maharashtra'],'COASTAL ANDHRA PRADESH':['Andhra Pradesh'],
         'RAYALSEEMA':['Andhra Pradesh'],'JAMMU & KASHMIR':['Jammu and Kashmir']}
    names = ['Uttar Pradesh','Rajasthan','Madhya Pradesh','Karnataka','Kerala','Tamil Nadu','Telangana','Bihar','Jharkhand','Punjab','Uttarakhand','Himachal Pradesh','Chhattisgarh','Arunachal Pradesh']
    rows = []
    for s,g in r.groupby('SUBDIVISION'):
        st = M.get(s) or [n for n in names if n.upper() in s]
        w = g[g.YEAR.between(1971,2000)]
        for q in ['Jun-Sep','Oct-Dec','ANNUAL']: g = g.assign(**{'a_'+q:g[q]/w[q].mean()})
        for t in st: rows.append(g.assign(State=t)[['State','YEAR','a_Jun-Sep','a_Oct-Dec','a_ANNUAL']])
    return pd.concat(rows).groupby(['State','YEAR'],as_index=False).mean().rename(columns={'YEAR':'year'})

def fit(tr, va, cols, obj='l1', alpha=None, rounds=None):
    P = dict(objective=obj, learning_rate=.04, num_leaves=15, min_data_in_leaf=150, feature_fraction=.8, bagging_fraction=.8, bagging_freq=1, lambda_l2=5,
             cat_smooth=50, verbose=-1, seed=0, num_threads=1)
    if alpha: P['alpha'] = alpha
    d = lgb.Dataset(tr[cols+CAT], np.log(tr.y/tr.base).clip(-1.5,1.5), categorical_feature=CAT)
    if rounds: return lgb.train(P, d, rounds)
    return lgb.train(P, d, 1500, valid_sets=[lgb.Dataset(va[cols+CAT], np.log(va.y/va.base).clip(-1.5,1.5), reference=d)], callbacks=[lgb.early_stopping(60, verbose=False)])

def score(t, p):
    """Error as a share of each crop's average yield, so sugarcane does not drown out pulses."""
    m = t.groupby('Crop').y.transform('mean'); e = (t.y-p).abs()/m
    w = 1 - ((t.y-p)**2).groupby(t.Crop).sum()/((t.y-m)**2).groupby(t.Crop).sum()
    return dict(nMAE=round(float(e.mean())*100,2), median_APE=round(float(((t.y-p).abs()/t.y).median())*100,2), R2_within_crop=round(float(w.median()),3))

if __name__ == '__main__':
    f = features(clean())
    for c in CAT: f[c] = pd.Categorical(f[c], sorted(f[c].unique()))
    base = lambda t: {'last year':t['last'],'3-record mean':t.m3,'5-record mean':t.m5,'8-year median':t.med8,'median/3-mean blend':t.base}
    out = {}
    # 1. does rainfall help? (rain data stops at 2015)
    g = f.merge(rain(), how='left', on=['State','year'])
    for c in CAT: g[c] = pd.Categorical(g[c], f[c].cat.categories)
    tr,va,te = g[g.year<=2010], g[g.year.between(2011,2012)], g[g.year.between(2013,2015)]
    R = ['a_Jun-Sep','a_Oct-Dec','a_ANNUAL']
    out['rain_test_2013_2015'] = {'n':len(te), **{k:score(te,v) for k,v in base(te).items()}}
    for nm,cols in [('model without rain',NUM),('model with actual-season rain',NUM+R)]:
        m = fit(tr,va,cols); out['rain_test_2013_2015'][nm] = score(te, te.base*np.exp(m.predict(te[cols+CAT])))
    # 2. the shipped model: choices on 2015-16, one look at 2017-19
    tr,va,te = f[f.year<=2014], f[f.year.between(2015,2016)], f[f.year>=2017]
    m = fit(tr,va,NUM); full = pd.concat([tr,va])
    p = te.base*np.exp(fit(full,None,NUM,rounds=m.best_iteration).predict(te[NUM+CAT]))
    out['final_test_2017_2019'] = {'n':len(te),'rounds':m.best_iteration, **{k:score(te,v) for k,v in base(te).items()}, 'model':score(te,p)}
    print(json.dumps(out, indent=1))
