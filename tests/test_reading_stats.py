import sys,pathlib
from datetime import date
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from reading_stats import summarize
rows=[('a','合成示例',{'reading':{'days':{'2026-12-06':30000,'2026-12-07':60000,'2026-12-08':120000,'2026-12-09':90000,'bad':9999,'2026-12-01':-1}}}),('b','另一本',{'reading':{'days':{'2026-12-08':30000}}}),('c','旧书无记录',{})]
r=summarize(rows,date(2026,12,8))
assert r['todayMs']==150000 and r['weekMs']==210000 and r['totalMs']==240000
assert r['streak']==3 and r['readingDays']==3 and len(r['books'])==2
assert len(r['recent'])==7 and r['recent'][-1]['ms']==150000
assert summarize(rows,date(2026,12,10))['streak']==4
assert summarize([],date(2026,12,8))['totalMs']==0
print('PASS: multi-book totals, Monday week boundary, midnight dates, streak, future/invalid data and legacy state')
