"""Aggregate locally recorded active reading milliseconds, without book contents."""
from datetime import date,timedelta
import math

def summarize(rows,today=None):
    today=today or date.today();start=today-timedelta(days=today.weekday())
    days={};books=[]
    for ident,title,state in rows:
        raw=state.get('reading',{});raw=raw.get('days',{}) if isinstance(raw,dict) else {}
        valid={}
        if isinstance(raw,dict):
            for key,value in raw.items():
                try:day=date.fromisoformat(key)
                except (ValueError,TypeError):continue
                if day>today or not isinstance(value,(int,float)) or isinstance(value,bool) or not math.isfinite(value) or value<=0:continue
                valid[key]=min(round(value),86400000)
                days[key]=days.get(key,0)+valid[key]
        total=sum(valid.values())
        if total:books.append({'id':ident,'title':title,'totalMs':total,'todayMs':valid.get(today.isoformat(),0)})
    streak=0;cursor=today if days.get(today.isoformat(),0)>0 else today-timedelta(days=1)
    while days.get(cursor.isoformat(),0)>0:streak+=1;cursor-=timedelta(days=1)
    recent=[]
    for offset in range(6,-1,-1):
        day=today-timedelta(days=offset);recent.append({'date':day.isoformat(),'ms':days.get(day.isoformat(),0)})
    return {'todayMs':days.get(today.isoformat(),0),'weekMs':sum(v for k,v in days.items() if start.isoformat()<=k<=today.isoformat()),'totalMs':sum(days.values()),'streak':streak,'readingDays':len(days),'recent':recent,'books':sorted(books,key=lambda b:b['totalMs'],reverse=True)}
