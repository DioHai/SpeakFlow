import subprocess,json,re,statistics
from pathlib import Path
folder=Path('samples/coach')
rows=json.loads((folder/'inputs.json').read_text(encoding='utf8'))
def norm(s):return ' '.join(re.findall("[a-z']+",s.lower()))
texts=[r['text'] for r in rows]
reviews=json.loads(subprocess.check_output(['node','coach-test.cjs','--batch'],input=json.dumps(texts).encode()))
for i,(r,m) in enumerate(zip(rows,reviews)):
 r['review']=m['review'];r['coach_ms']=m['ms']
 c=r['review'] or {}
 r['flag']=bool(c.get('issues'))
 r['pass']=r['flag'] and norm(c['corrected'])==r['expected'] if r['expected'] else not r['flag']
 print(i,r['pass'],c.get('corrected',''),c.get('natural','') if c.get('reason') else '')
print('average ms',*[round(statistics.mean(r[k] for r in rows),3) for k in ('gap','coach_ms')],statistics.mean(r['ms'][-1] for r in rows))
(folder/'results.json').write_text(json.dumps(rows,indent=2,ensure_ascii=False),encoding='utf8')
