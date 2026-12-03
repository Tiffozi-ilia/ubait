(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.UbaitTaskTiming=api;})(globalThis,function(){
 const text=v=>String(v??'').trim(),status=v=>text(v).toLocaleLowerCase('ru').replace(/\s+/g,' ');
 const calendarDate=v=>{const s=text(v),n=/^\d{4}-\d{2}-\d{2}$/.test(s)?Date.parse(s+'T00:00:00Z'):NaN;return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?s:null;};
 function durationValues(start,end,until,isCompleted,missingEnd){
  const valid=!!(start&&until&&until>=start);
  return {start,end,isCompleted,maturity_days:valid?(Date.parse(until)-Date.parse(start))/86400000:null,
   duration_issue:!start?'Нет даты начала анализа':!until?missingEnd:!valid?'Дата начала позже окончания расчёта':null};
 }
 function taskDuration(s,today){
  const milestones=Array.isArray(s.kanban)?s.kanban:[];
  const dates=code=>milestones.filter(m=>m.status_code===code).map(m=>calendarDate(m.date)).filter(Boolean).sort();
  const start=dates('kanban_in_progress')[0]||calendarDate(s.start),isCompleted=s.lane==='done'||['done','готово','stop'].includes(status(s.status));
  const end=(s.stopped||status(s.status)==='stop')?dates('kanban_stop').at(-1)||null:isCompleted?dates('kanban_done').at(-1)||calendarDate(s.end):null;
  return durationValues(start,end,isCompleted?end:today,isCompleted,(s.stopped||status(s.status)==='stop')?'У задачи STOP нет даты перехода в STOP':isCompleted?'У завершённой задачи нет даты Done':'Нет даты среза данных');
 }
 function flowTimes(s,today){
  const order=['later','next','in_progress','backlog_it','change_request','in_progress_it','testing','in_review','consultation','done','stop'];
  const aliases={in_progress:['in progress','in progress (в анализе)','в анализе'],backlog_it:['backlog it','backlog it (передано ит)','передано ит'],in_progress_it:['in progress it','в работе ит'],testing:['testing','тестирование'],in_review:['in review','in review (опэ)','опэ'],change_request:['change request'],done:['done','готово'],stop:['stop'],consultation:['consultation','консультация'],later:['later','later (бэклог)','бэклог'],next:['next','next (в очереди)','в очереди']};
  const raw=status(s.status),current=order.find(k=>raw==='kanban_'+k||aliases[k]?.includes(raw))||raw;
  const duration=taskDuration(s,today),until=duration.isCompleted?duration.end:calendarDate(today);
  const result={t2m_days:duration.maturity_days,lead_days:null,cycle_days:null,it_days:null,in_it:['backlog_it','in_progress_it'].includes(current)};
  if(!until)return result;
  const events=(Array.isArray(s.kanban)?s.kanban:[]).map(k=>({code:String(k.status_code||'').replace(/^kanban_/,''),date:calendarDate(k.date)})).filter(k=>order.includes(k.code)&&k.date&&k.date<=until&&(!['done','stop'].includes(k.code)||k.code===current));
  if(duration.start&&!events.some(k=>k.code==='in_progress'))events.push({code:'in_progress',date:duration.start});
  if(duration.end&&!events.some(k=>k.code===current))events.push({code:current,date:duration.end});
  events.sort((a,b)=>a.date.localeCompare(b.date)||order.indexOf(a.code)-order.indexOf(b.code));
  const span=(a,b)=>(Date.parse(b)-Date.parse(a))/86400000;
  const nextDate=i=>events[i+1]?.date||(events[i].code===current?until:null);
  const analysis=events.findIndex(k=>k.code==='in_progress');
  if(analysis>=0){const end=nextDate(analysis);if(end&&end>=events[analysis].date)result.cycle_days=span(events[analysis].date,end);}
  let it=0,known=true,found=false;
  for(let i=0;i<events.length;i++){
   const e=events[i];if(!['backlog_it','in_progress_it'].includes(e.code))continue;found=true;
   const end=nextDate(i),start=duration.start&&e.date<duration.start?duration.start:e.date;
   if(!end){known=false;continue;}if(end>start)it+=span(start,end);
  }
  if(result.in_it&&(!found||events.at(-1)?.code!==current))known=false;
  if(known)result.it_days=it;
  if(result.t2m_days!==null&&known&&it<=result.t2m_days)result.lead_days=result.t2m_days-it;
  return result;
 }
 return {calendarDate,durationValues,taskDuration,flowTimes};
});
