"""Indexed offline lookup. No network, model, or sentence alignment."""
from functools import lru_cache
from pathlib import Path
import re,sqlite3,unicodedata

ROOT=Path(__file__).resolve().parent/'data'/'dictionary'
def normalize(value):
    return ' '.join(unicodedata.normalize('NFKC',value).replace('’',"'").split()).strip(' \t\n.,!?;:"“”‘’()[]{}，。！？；：、（）【】')

def equivalents(entries):
    """Select complete short dictionary glosses, never truncate an explanation."""
    candidates=[]
    for entry in entries:
        for gloss in entry['translation'].split(';'):
            term=gloss.strip()
            if re.match(r'^(?:CL:|variant of\b|see\b|abbr\.?\b|surname\b|used in\b|also written\b)',term,re.I):continue
            term=re.sub(r'^to\s+','',term)
            if not re.fullmatch(r"[A-Za-z][A-Za-z '\-]*",term):continue
            if len(term)>48 or len(term.split())>4:continue
            if term.lower().startswith(('a ','an ','the ')):continue
            if term not in candidates:candidates.append(term)
    # Prefer attested English headwords over fragments of explanatory prose.
    path=ROOT/'en.sqlite3'
    if path.exists():
        with sqlite3.connect(path.as_uri()+'?mode=ro',uri=True) as c:
            attested=[s for s in candidates if c.execute('SELECT 1 FROM entries WHERE word=?',(s.lower(),)).fetchone()]
        c.close()
        if attested:candidates=attested
    return sorted(candidates,key=lambda s:len(s.split()))[:4]

@lru_cache(maxsize=2048)
def lookup(value):
    q=normalize(value)
    if not q or len(q)>100:raise ValueError('请选择100字以内的词语或短语')
    chinese=bool(re.search(r'[\u3400-\u9fff]',q))
    result={'query':q,'direction':'zh-en' if chinese else 'en-zh','source':'CC-CEDICT' if chinese else 'ECDICT','entries':[],'offline':True}
    path=ROOT/('zh.sqlite3' if chinese else 'en.sqlite3')
    if not path.exists():raise ValueError('本地词库未安装')
    c=sqlite3.connect(path.as_uri()+'?mode=ro',uri=True)
    try:
        if chinese:
            rows=c.execute('SELECT traditional,simplified,pinyin,translation FROM entries WHERE simplified=? OR traditional=? LIMIT 8',(q,q)).fetchall()
            for traditional,simplified,pinyin,translation in rows:
                result['entries'].append({'word':simplified,'traditional':traditional,'phonetic':pinyin,'translation':translation,'match':'exact'})
            result['equivalents']=equivalents(result['entries'])
        else:
            term=q.lower()
            if term.endswith("'s"):term=term[:-2]
            rows=c.execute('SELECT word,phonetic,translation FROM entries WHERE word=?',(term,)).fetchall()
            candidates=c.execute('SELECT e.word,e.phonetic,e.translation FROM forms f JOIN entries e ON e.word=f.word WHERE f.form=? AND e.word!=? ORDER BY e.rank LIMIT 4',(term,term)).fetchall()
            for word,phonetic,translation in rows+candidates:
                result['entries'].append({'word':word,'phonetic':phonetic,'translation':translation,'match':'exact' if word==term else 'inflection'})
        return result
    finally:c.close()
