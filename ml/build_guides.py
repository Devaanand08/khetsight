"""Turn the crop guide text files into small searchable passages. usage: python build_guides.py KB_DIR OUT.json"""
import sys, re, glob, os, json
out = []
for f in sorted(glob.glob(sys.argv[1]+'/*.txt')):
    t = re.sub(r'\s+', ' ', os.path.basename(f)[:-4]).strip(); b = open(f, errors='replace').read()
    b = re.sub(r'(?<!\n)\n(?!\n)', ' ', b.replace('~',''))
    cur = ''
    for p in [re.sub(r'\s+',' ',q).strip() for q in b.split('\n\n')]+[None]:
        if p is None or len(cur)+len(p) > 700:
            w = cur.split(); good = sum(bool(re.fullmatch(r"[A-Za-z]{2,}[.,;:)]?|\d[\d.,%-]*", x)) for x in w)
            if len(w) >= 25 and good/len(w) > .72: out.append([t, cur.strip()])     # drop badly scanned passages
            cur = ''
        if p: cur += ' '+p
json.dump(out, open(sys.argv[2],'w'), ensure_ascii=False, separators=(',',':')); print(len(out),'passages')
