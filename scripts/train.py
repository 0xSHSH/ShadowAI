"""Train bounded, feature-hashed models; exports no raw messages or vocabulary."""
from pathlib import Path
from collections import Counter,defaultdict
import argparse,csv,json,re,unicodedata
import numpy as np
from scipy.sparse import csr_matrix
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report,confusion_matrix,accuracy_score
from sklearn.model_selection import train_test_split
N=8192
def normalize(s):
    s=unicodedata.normalize('NFKC',s).lower()
    s=re.sub(r'https?://[^\s]+|www\.[^\s]+',' urltoken ',s)
    s=re.sub(r'[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}',' emailtoken ',s)
    return re.sub(r'[0-9]+',' numtoken ',s)
def features(s):
    w=re.findall(r'[^\W_]+',normalize(s), re.UNICODE)[:2000]
    return set(['w:'+x for x in w]+['b:'+a+' '+b for a,b in zip(w,w[1:])])
def fnv(s):
    h=2166136261
    for c in s:
        h=((h^ord(c))*16777619)&0xffffffff
    return h%N
def template(s):
    return ' '.join(re.findall(r'[^\W_]+',normalize(s),re.UNICODE))
def matrix(texts):
    indices=[]; ptr=[0]
    for text in texts:
        fs=sorted(set(fnv(f) for f in features(text)))
        indices.extend(fs);ptr.append(len(indices))
    return csr_matrix((np.ones(len(indices),np.float32),indices,ptr),(len(texts),N))
def train(rows,channel):
    groups=defaultdict(set)
    for text,label in rows:
        key=template(text)
        if key:groups[key].add(label)
    clean=[(k,next(iter(v))) for k,v in sorted(groups.items()) if len(v)==1]
    # Use original representatives, not pre-normalized strings (avoid normalizing placeholder tokens again)
    originals={}
    for text,label in rows:
        key=template(text)
        if key in groups and len(groups[key])==1: originals.setdefault(key,text)
    X,y=zip(*[(originals[k],v) for k,v in clean])
    a,b,c,d=train_test_split(X,y,test_size=.25,random_state=42,stratify=y)
    # Rare hash buckets suppressed: reduce memorization of unusual features.
    A=matrix(a);B=matrix(b); mask=np.asarray(A.sum(axis=0)).ravel()>=(3 if channel=='sms' else 2)
    A=A.multiply(mask).tocsr();B=B.multiply(mask).tocsr()
    model=LogisticRegression(C=1,max_iter=1000,random_state=42)
    model.fit(A,c)
    coef=model.coef_[0]*mask; inter=float(model.intercept_[0]); pred=(np.array(B@coef).ravel()+inter>=0).astype(int)
    report=classification_report(d,pred,output_dict=True,zero_division=0)
    return {'kind':'feature-hashed binary word and bigram logistic regression','dimensions':N,'intercept':round(inter,6),'weights':[round(float(x),5) for x in coef],
      'metrics':{'source_rows':len(rows),'unique_templates':len(clean),'training':len(a),'test':len(b),'accuracy':round(float(accuracy_score(d,pred)),6),'precision':round(report['1']['precision'],6),'recall':round(report['1']['recall'],6),'f1':round(report['1']['f1-score'],6),'matrix':confusion_matrix(d,pred,labels=[0,1]).tolist()},
      'data_note':('Inherited merged SMS labels; normalized exact/template deduplication before split; independent provenance and near-duplicate audit still pending.' if channel=='sms' else 'Only 40 supplied labelled email examples, provenance unverified. Exploratory result, not a generalization benchmark.')}
def main():
    p=argparse.ArgumentParser();p.add_argument('--source',required=True);p.add_argument('--output',default='public/models.json');a=p.parse_args()
    root=Path(a.source)
    rows=[]
    with (root/'sms_analyzer/merged_sms_dataset.csv').open(encoding='utf-8-sig',errors='replace') as f:
        for r in csv.DictReader(f):
            if r['label'] in ('0','1'):rows.append((r['text'],int(r['label'])))
    emails=json.loads((root/'email_analyzer/new_data.json').read_text())
    erows=[(str(x['subject'])+' '+str(x['body']),int(x['label']=='phishing')) for x in emails if x['label'] in ('genuine','phishing')]
    m={'version':'3.0','sms':train(rows,'sms'),'email':train(erows,'email')}
    Path(a.output).write_text(json.dumps(m,separators=(',',':')))
    print(json.dumps({k:v['metrics'] for k,v in m.items() if isinstance(v,dict)},indent=2))
if __name__=='__main__':main()
