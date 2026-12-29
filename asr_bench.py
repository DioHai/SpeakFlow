"""Paired streaming benchmark. Frozen prompts; never supply reference text to Whisper."""
from asr_probe import d,root,clip,synth,norm,subprocess,np,json,time
import base64,statistics
cases={
'filler':["Um, can I get a menu?","Uh, I'd like some tea.","Well, um, can we sit outside?","Um, let me check the menu.","Uh, no sugar, please.","Um, I'll take the salad."],
'sound':["A table for three, please.","Could I pay by card?","I'd like an iced tea.","Just still water, thanks.","May we have the check?","Two cups of tea, please."],
'grammar':["I wants a sandwich.","She want some soup.","I need two plate.","He don't want cheese.","Can I to order a burger?","My friend like the fish."],
'control':["I want a sandwich.","She wants some soup.","I need two plates.","He doesn't want cheese.","Can I order a burger?","My friend likes the fish."]}
if '--agreement' in d.sys.argv:
    cases={'wrong':["She like coffee.","He want a hamburger.","My brother want a pizza.","My sister like tea.","I needs a fork.","We wants chicken.","They wants some soup.","She don't eat fish."],
           'correct':["She likes coffee.","He wants a hamburger.","My brother wants a pizza.","My sister likes tea.","I need a fork.","We want chicken.","They want some soup.","She doesn't eat fish."]}
def edit(a,b):
    row=list(range(len(b)+1))
    for i,x in enumerate(a):
        new=[i+1]
        for j,y in enumerate(b):new.append(min(new[-1]+1,row[j+1]+1,row[j]+(x!=y)))
        row=new
    return row[-1]
def report(rows):
    for mode in ['old','new']:
        for group in list(cases)+['all']:
            subset=[r for r in rows if r['mode']==mode and (group=='all' or r['group']==group)]
            print(mode,group,sum(not r['errors'] for r in subset),len(subset),sum(r['errors'] for r in subset),sum(len(norm(r['ref'])) for r in subset),*[round(statistics.mean(r[k] for r in subset)) for k in ('asr','first','ready')])
if __name__=='__main__':
    rows=[]
    with d.engine():
        task=0
        for group,items in cases.items():
            for s in items:
                task+=1
                x=clip(synth(d.voice,s))
                feed=np.r_[np.zeros(8000),x,np.zeros(52000)].astype('<f4')
                plan=json.loads(subprocess.check_output(['node','gate-test.cjs','--semantic'],input=feed.tobytes()))
                assert len(plan['audio'])==1 and plan['probes'],(s,plan['events'])
                probe=plan['probes'][-1]
                pcm=np.frombuffer(base64.b64decode(probe['pcm']),dtype='<i2').astype('float32')/32768
                gap=round(probe['start']-500-len(x)/16)
                for mode in (['old','new'] if task%2 else ['new','old']):
                    start=time.perf_counter()
                    first=None
                    for evt in d.stream_turn(pcm,[],2,3,mode=='new'):
                        if evt['kind']=='text':text=evt['text'];asr=evt['asr']
                        if evt['kind']=='audio' and first is None:
                            first=round(1000*(time.perf_counter()-start))
                            assert base64.b64decode(evt['audio'])[:4]==b'RIFF'
                    assert evt['kind']=='done'
                    row=dict(group=group,ref=s,text=text,mode=mode,asr=asr,first=first,gap=gap,ready=max(first+gap,round(plan['events'][-1][1]-500-len(x)/16)),errors=edit(norm(s),norm(text)))
                    rows.append(row)
                print(task,s,'|',*[r['text'] for r in rows[-2:] if r['errors']],flush=True)
                (root/('agreement.json' if '--agreement' in d.sys.argv else 'paired.json')).write_text(json.dumps(rows,indent=2),encoding='utf8')
        report(rows)
