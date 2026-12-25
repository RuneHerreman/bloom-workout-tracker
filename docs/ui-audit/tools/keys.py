import re,json,subprocess,glob
ks=lambda c:set(json.loads('"'+m+'"') for m in re.findall(r'(?<![\w.])t\(\s*"((?:[^"\\]|\\.)*)"',c))|set(json.loads(x) for m in re.findall(r'(?<![\w.])tn\([^"\n]+?, ("(?:[^"\\]|\\.)*"), ("(?:[^"\\]|\\.)*")',c) for x in m)
now=set(); alltext=""
for p in glob.glob("src/**/*.ts*",recursive=True):
    if "test." in p: continue
    c=open(p,encoding="utf8").read(); now|=ks(c); alltext+=c
old=set()
for p in subprocess.run(["git","diff","--name-only","--relative","HEAD"],capture_output=True,text=True).stdout.split():
    if p.endswith((".ts",".tsx")): old|=ks(subprocess.run(["git","show","HEAD:./"+p],capture_output=True).stdout.decode("utf8"))
loc=json.load(open("src/i18n/locales/nl.json",encoding="utf8"))
missing=sorted(k for k in now if k not in loc)
gone=sorted(k for k in old-now if k in loc and json.dumps(k,ensure_ascii=False)[1:-1] not in alltext)
