import csv,gzip,json,pathlib,re,sqlite3,hashlib
ROOT=pathlib.Path(__file__).resolve().parents[1]
DEST=ROOT/'data'/'dictionary';DEST.mkdir(exist_ok=True,parents=True)
import argparse,urllib.request
parser=argparse.ArgumentParser(description='Build offline SQLite dictionaries; never uploads local data.')
parser.add_argument('--source-dir',type=pathlib.Path,help='Directory containing ecdict.csv and cedict.gz; skips downloads')
args=parser.parse_args()
SRC=args.source_dir or ROOT/'.cache'/'dictionary'
SRC.mkdir(exist_ok=True,parents=True)
if not args.source_dir:
    for name,url in [('ecdict.csv','https://raw.githubusercontent.com/skywind3000/ECDICT/master/ecdict.csv'),('cedict.gz','https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz')]:
        if not (SRC/name).exists():
            print('Downloading '+name,flush=True)
            urllib.request.urlretrieve(url,SRC/name)

def new(name):
    p=DEST/(name+'.building.sqlite3')
    if p.exists():p.unlink()
    c=sqlite3.connect(p);c.execute('PRAGMA journal_mode=OFF');c.execute('PRAGMA synchronous=OFF');return c,p
c,p=new('en')
c.execute('CREATE TABLE entries(word TEXT PRIMARY KEY, phonetic TEXT, translation TEXT, rank INT)')
c.execute('CREATE TABLE forms(form TEXT, word TEXT, PRIMARY KEY(form,word)) WITHOUT ROWID')
count=0
with (SRC/'ecdict.csv').open(encoding='utf-8',newline='') as f:
    for row in csv.DictReader(f):
        word=row['word'].strip().lower()
        if not word or not row['translation'].strip():continue
        c.execute('INSERT OR IGNORE INTO entries VALUES(?,?,?,?)',(word,row['phonetic'],row['translation'].replace('\\n','\n'),int(row['frq'] or row['bnc'] or 999999)))
        for piece in row['exchange'].split('/'):
            key,_,value=piece.partition(':')
            if key=='0':
                for base in value.split('/'):c.execute('INSERT OR IGNORE INTO forms VALUES(?,?)',(word,base.lower()))
            elif key in ('p','d','i','3','s','r','t') and value:
                c.execute('INSERT OR IGNORE INTO forms VALUES(?,?)',(value.lower(),word))
        count+=1
c.commit();en_count=c.execute('SELECT count(*) FROM entries').fetchone()[0];c.close();p.replace(DEST/'en.sqlite3')
c,p=new('zh');c.execute('CREATE TABLE entries(traditional TEXT,simplified TEXT,pinyin TEXT,translation TEXT)')
headers=[]
with gzip.open(SRC/'cedict.gz','rt',encoding='utf-8') as f:
    for line in f:
        if line.startswith('#'):headers.append(line);continue
        m=re.match(r'^(\S+) (\S+) \[(.*?)\] /(.*)/\s*$',line)
        if m:c.execute('INSERT INTO entries VALUES(?,?,?,?)',(*m.groups()[:3],m.group(4).replace('/','; ')))
c.execute('CREATE INDEX simplified ON entries(simplified)');c.execute('CREATE INDEX traditional ON entries(traditional)');c.commit();zh_count=c.execute('SELECT count(*) FROM entries').fetchone()[0];c.close();p.replace(DEST/'zh.sqlite3')
(ROOT/'licenses'/'CC-CEDICT-NOTICE.txt').write_text('CC-CEDICT, by the CC-CEDICT contributors.\nSource: https://www.mdbg.net/chinese/dictionary?page=cedict\nLicense: https://creativecommons.org/licenses/by-sa/4.0/\nSQLite adaptation: format conversion and lookup indexes only; meanings unchanged.\nThe derived zh.sqlite3 dictionary is distributed under CC BY-SA 4.0.\n\n'+''.join(h.rstrip()+'\n' for h in headers),encoding='utf-8')
meta={'enEntries':en_count,'zhEntries':zh_count,'sources':{'en':'https://github.com/skywind3000/ECDICT','zh':'https://www.mdbg.net/chinese/dictionary?page=cedict'},'sha256':{n:hashlib.sha256((SRC/n).read_bytes()).hexdigest() for n in ['ecdict.csv','cedict.gz']}}
(DEST/'sources.json').write_text(json.dumps(meta,ensure_ascii=False,indent=2),encoding='utf-8');print(json.dumps(meta),flush=True)
