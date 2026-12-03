(function(root,factory){const c=typeof module==='object'&&module.exports,api=factory(c?require('./hr-model.js'):root.UbaitHRModel,c?require('./afct.js'):root.UbaitAFCT,c?require('./task-timing.js'):root.UbaitTaskTiming);if(c)module.exports=api;else root.UbaitAdministrativeModel=api;})(globalThis,function(H,AF,Timing){
 'use strict';
 const DAY=86400000,finite=v=>v!=null&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
 const date=v=>/^\d{4}-\d\d-\d\d$/.test(v||'')&&Number.isFinite(Date.parse(v+'T00:00:00Z'))?v:null;
 const iso=d=>new Date(d).toISOString().slice(0,10),stamp=d=>Date.parse(d+'T00:00:00Z');
 const moscow=v=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
 const month=d=>d.slice(0,7).replace('-','.'),first=m=>m.replace('.','-')+'-01';
 const end=m=>iso(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5)),0));
 const days=m=>Number(end(m).slice(-2));
 const nextMonth=(m,n=1)=>month(iso(Date.UTC(Number(m.slice(0,4)),Number(m.slice(5))-1+n,1)));
 const previousYear=d=>{const y=Number(d.slice(0,4))-1,m=d.slice(5,7);return y+'-'+m+'-'+String(Math.min(Number(d.slice(-2)),days(y+'.'+m))).padStart(2,'0');};
 const monthRange=(a,b)=>{const result=[];for(let m=a;m<=b&&result.length<1200;m=nextMonth(m))result.push(m);return result;};
 const sum=a=>a.reduce((s,n)=>s+n,0),typeNames={impuls:'Импульс',master:'Мастер-задача',project:'Вне проектного офиса',unknown:'Тип не указан'};
 const selectedMonth=(m,p)=>p===m||p===m.slice(0,4)+'.Q'+Math.ceil(Number(m.slice(5))/3);
 const tokens=v=>[...new Set((Array.isArray(v)?v:String(v??'').split(';')).map(v=>String(v).trim()).filter(Boolean))];
 const norm=v=>String(v??'').trim().toLocaleLowerCase('ru');
 const taskKeys=['stakeholder','direction','stream','project','afct'];
 function effectiveFilters(data,filter={}){
  const f={...filter,exclude:{...filter.exclude}};
  if(data.access.level==='L-1'){f.department=[data.access.department];delete f.exclude.department;}
  if(data.access.level==='L-2'){f.ba=[data.people.find(p=>p.id===data.access.employee_id)?.name||''];f.department=[];delete f.exclude.ba;delete f.exclude.department;}
  return f;
 }
 const hasTaskFilters=f=>!!(String(f.search||'').trim()||f.statuses?.length||taskKeys.some(k=>f[k]?.length)||f.initiativeTypes?.length||(f.monetization&&f.monetization!=='all'));
 function taskMatches(t,f){
  const hits=(k,vs)=>{if(!f[k]?.length)return true;const hit=f[k].some(v=>vs.includes(v));return f.exclude?.[k]?!hit:hit;};
  if(f.statuses?.length){const hit=f.statuses.some(v=>norm(v)===norm(t.status||'Не указан'));if(f.exclude?.statuses?hit:!hit)return false;}
  if(f.monetization==='yes'&&t.monetized!==true||f.monetization==='no'&&t.monetized!==false)return false;
  if(f.initiativeTypes?.length&&!f.initiativeTypes.includes(t.initiative_type))return false;
  if(String(f.search||'').trim()&&!norm([t.id,t.title,t.ba,t.project,t.epic_title,t.initiative_key].join(' ')).includes(norm(f.search)))return false;
  // Statistics always intersects dimensions. A personnel filter cannot be
  // widened by OR with a task attribute, and protected scope is applied first.
  for(const k of taskKeys){const vs=k==='project'?[t.project_key||t.project]:k==='afct'?AF.read(t).facets:k==='direction'?tokens(t.direction).map(v=>v.split('|')[0].trim()):tokens(t[k]);if(!hits(k,vs))return false;}
  return true;
 }
 function period(data,filter={},today=moscow(data.generated_at)){
  const year=/^\d{4}$/.test(filter.projectYear||'')?filter.projectYear:'',selected=(filter.periods||[]).filter(p=>/^\d{4}\.(?:\d\d|Q[1-4])$/.test(p));
  const known=data.tasks.flatMap(t=>t.months.map(m=>m.month)).filter(m=>/^\d{4}\.\d\d$/.test(m));
  const lower=[...known,...selected.map(p=>p.slice(0,4)+'.01'),...(year?[year+'.01']:[])].sort()[0]||today.slice(0,4)+'.01';
  const upper=[month(today),...(year?[year+'.12']:[]),...selected.map(p=>p.slice(0,4)+'.12')].sort().at(-1);
  const months=monthRange(lower,upper).filter(m=>{
   const inYear=!year||m.slice(0,4)===year,inPeriod=!selected.length||selected.some(p=>selectedMonth(m,p));
   return (year&&filter.exclude?.projectYear?!inYear:inYear)&&(selected.length&&filter.exclude?.periods?!inPeriod:inPeriod);
  });
  const slices=months.filter(m=>first(m)<=today).map(m=>({month:m,start:first(m),end:end(m)<today?end(m):today}));
  return {months,slices,today,cutoff:slices.at(-1)?.end||today,partial:slices.some(s=>s.end<end(s.month)),empty:!slices.length};
 }
 const priorSlices=slices=>slices.map(s=>({month:String(Number(s.month.slice(0,4))-1)+s.month.slice(4),start:previousYear(s.start),end:previousYear(s.end)}));
 function choose(data,view,selection,filter={}){
  if(view!=='unified'&&!data.access.views.includes(view))throw new Error('Недоступный разрез статистики');
  filter=effectiveFilters(data,filter);
  let people=data.people;
  if(data.access.level==='L-2')people=people.filter(p=>p.id===data.access.employee_id);
  if(data.access.level==='L-1')people=people.filter(p=>p.team===data.access.department);
  if(view==='department')people=people.filter(p=>p.team===selection);
  if(view==='employee')people=people.filter(p=>p.id===selection);
  for(const [key,field]of [['department','team'],['ba','name']])if(filter[key]?.length)people=people.filter(p=>filter.exclude?.[key]?!filter[key].includes(p[field]):filter[key].includes(p[field]));
  const ids=new Set(people.map(p=>p.id));
  const unassigned=data.access.level==='L-0'&&['management','unified'].includes(view)&&!filter.department?.length&&!filter.ba?.length;
  const tasks=data.tasks.filter(t=>ids.has(t.person_id)||(unassigned&&t.person_id===null)).filter(t=>taskMatches(t,filter));
  const title=data.access.level==='L-2'?'Моя статистика':people.length===1?people[0].name:filter.department?.length&&!filter.exclude.department?filter.department.join(', '):filter.ba?.length?'Выбранные сотрудники':'Управление';
  return {people,tasks,view,selection,title,taskFilter:hasTaskFilters(filter),personal:data.access.level==='L-2'||people.length===1};
 }
 function work(tasks,slices){
  const months=new Set(slices.map(s=>s.month)),values=tasks.map(t=>({task:t,sp:sum(t.months.filter(m=>months.has(m.month)).map(m=>finite(m.sp)??0))}));
  return {sp:sum(values.map(v=>v.sp)),values,taskCount:values.filter(v=>v.sp!==0).length};
 }
 // Employment is bounded by hire/leave dates. Business rule agreed 27.11:
 // before the first recorded salary change, the first known salary applies
 // throughout employment. With no history use the current roster salary.
 // Database observation timestamps remain unchanged: this is a calculation rule.
 function employed(person,d,today){
  if(date(person.date_in)&&d<person.date_in)return false;
  if(date(person.date_out)&&d>person.date_out)return false;
  if(person.date_in&&person.date_out&&person.date_out<person.date_in)return null;
  if(!date(person.date_in)){
   if(d===today&&person.current&&person.source_present&&/работает|испытательн/i.test(person.status))return true;
   return null;
  }
  if(/уволен/i.test(person.status)&&!date(person.date_out))return null;
  if(!person.current&&person.source_present===false&&!date(person.date_out))return null;
  return true;
 }
 const versions=p=>p.salary_history.map((r,i)=>({...r,day:moscow(r.at),order:i})).sort((a,b)=>a.day.localeCompare(b.day)||a.order-b.order);
 function salaryAt(person,rows,index){
  const row=index>=0?rows[index]:rows[0];
  if(row)return !row.outside_scope&&row.source_present!==false?finite(row.cost):null;
  return finite(person.cost);
 }
 function financial(people,slices,today){
  let payroll=0,personMonths=0,unknownSalaryDays=0,unknownEmploymentDays=0,expectedSalaryDays=0;
  for(const p of people){
   const rows=versions(p);let index=-1;
   for(const slice of slices)for(let ts=stamp(slice.start);ts<=stamp(slice.end);ts+=DAY){
    const d=iso(ts),active=employed(p,d,today);while(index+1<rows.length&&rows[index+1].day<=d)index++;
    if(active===false)continue;
    if(active===null){unknownEmploymentDays++;continue;}
    personMonths+=1/days(slice.month);expectedSalaryDays++;
    const cost=salaryAt(p,rows,index);
    if(cost===null||cost<0)unknownSalaryDays++;else payroll+=cost/days(slice.month);
   }
  }
  const monthEquivalents=sum(slices.map(s=>(stamp(s.end)-stamp(s.start)+DAY)/DAY/days(s.month)));
  const complete=!unknownSalaryDays&&!unknownEmploymentDays;
  return {payroll:complete?payroll:null,personMonths:unknownEmploymentDays?null:personMonths,
   headcount:unknownEmploymentDays?null:monthEquivalents?personMonths/monthEquivalents:0,
   averageSalary:complete?(personMonths?payroll/personMonths:0):null,
   unknownSalaryDays,unknownEmploymentDays,expectedSalaryDays,monthEquivalents};
 }
 function snapshot(people,cutoff,today){
  let count=0,payroll=0,missingSalary=0,missingEmployment=0;
  for(const p of people){
   const active=employed(p,cutoff,today);if(active===false)continue;if(active===null){missingEmployment++;continue;}count++;
   const rows=versions(p),index=rows.findLastIndex(v=>v.day<=cutoff);
   const cost=cutoff===today&&p.current&&p.source_present?finite(p.cost):salaryAt(p,rows,index);
   if(cost===null||cost<0)missingSalary++;else payroll+=cost;
  }
  return {headcount:missingEmployment?null:count,payroll:missingEmployment||missingSalary?null:payroll,
   averageSalary:missingEmployment||missingSalary?null:count?payroll/count:0,missingSalary,missingEmployment};
 }
 function metrics(scope,slices,today){
  const w=work(scope.tasks,slices);
  if(scope.taskFilter)return {...w,payroll:null,personMonths:null,headcount:null,averageSalary:null,rate:null,cost:null,unknownSalaryDays:0,unknownEmploymentDays:0,notApplicable:true};
  const f=financial(scope.people,slices,today);
  return {...w,...f,rate:f.personMonths===null?null:f.personMonths?w.sp/f.personMonths:w.sp===0?0:null,
   cost:f.payroll===null?null:w.sp>0?f.payroll/w.sp:w.sp===0&&f.payroll===0?0:null};
 }
 function delta(value,previous){return value===null||previous===null?null:{difference:value-previous,percent:previous===0?value===0?0:null:(value/previous-1)*100,previous};}
 function initiatives(data,workResult){
  const map=new Map(data.initiatives.map(i=>[i.key,i])),used=new Set(),types=Object.fromEntries(Object.keys(typeNames).map(k=>[k,{key:k,name:typeNames[k],sp:0,keys:new Set(),effect:0,unknown:0}]));
  let monetizedSP=0;
  for(const {task:t,sp}of workResult.values){
   const row=types[t.initiative_type]||types.unknown;row.sp+=sp;
   if(t.monetized===true)monetizedSP+=sp;
   if(sp>0&&t.initiative_key){used.add(t.initiative_key);row.keys.add(t.initiative_key);}
  }
  const effect=keys=>{let value=0,unknown=0;for(const key of keys){const i=map.get(key);if(!i?.available||i.effect===null||i.effect===undefined){unknown++;continue;}if(i.effect>0)value+=i.effect;}return {value,unknown};};
  const total=effect(used);
  return {monetizedSP,share:workResult.sp?monetizedSP/workResult.sp*100:0,effect:total.value,unknown:total.unknown,count:used.size,
   types:Object.values(types).filter(r=>r.key!=='unknown'||r.sp!==0||r.keys.size).map(r=>({...r,keys:undefined,count:r.keys.size,effect:effect(r.keys).value,unknown:effect(r.keys).unknown,share:workResult.sp?r.sp/workResult.sp*100:0}))};
 }
 function score(person,kind,d){
  const latest=new Map();
  for(const event of [...person.skills].filter(e=>e.kind===kind&&moscow(e.at)<=d).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||Number(a.id)-Number(b.id)))latest.set(event.code,event.grade);
  const values=H.definitions[kind].flatMap(g=>g.items).map(s=>H.gradePoints(latest.get(s.code)));
  return values.every(v=>v!==null)?sum(values):null;
 }
 function competencies(people,start,cutoff,today){
  const before=iso(stamp(start)-DAY);
  return ['employee','boss'].map(kind=>{
   const candidates=people.filter(p=>kind==='boss'?p.level===0||p.level===-1:p.level===-2),cohort=[];
   for(const p of candidates){if(employed(p,before,today)!==true||employed(p,cutoff,today)!==true)continue;const a=score(p,kind,before),b=score(p,kind,cutoff);if(a!==null&&b!==null)cohort.push({a,b});}
   const a=cohort.length?sum(cohort.map(p=>p.a))/cohort.length:null,b=cohort.length?sum(cohort.map(p=>p.b))/cohort.length:null;
   return {kind,count:cohort.length,eligible:candidates.length,before:a,after:b,delta:delta(b,a),improved:cohort.filter(p=>p.b>p.a).length};
  });
 }
 function averages(tasks,today){
  const avg=(start,divisor)=>work(tasks,monthRange(start,month(today)).map(m=>({month:m}))).sp/divisor;
  return {rolling:avg(nextMonth(month(today),-11),12),year:avg(today.slice(0,4)+'.01',Number(today.slice(5,7)))};
 }
 function comparison(data,filter,view,selection,options={}){
  const p=period(data,filter),scope=choose(data,view,selection,filter);
  const allowed=data.access.level==='L-0'?['department','employee','stream','stakeholder']:['employee'];
  const group=allowed.includes(options.group)?options.group:'employee',functional=['stream','stakeholder'].includes(group);
  const metric=options.metric==='rate'?'rate':'sp',grain=['month','quarter','year'].includes(options.grain)?options.grain:'month';
  const grouped=new Map();
  for(const slice of p.slices){
   const m=slice.month,key=grain==='month'?m:grain==='quarter'?m.slice(0,4)+'.Q'+Math.ceil(Number(m.slice(5))/3):m.slice(0,4);
   if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(slice);
  }
  const focus=grouped.has(options.focus)?options.focus:'',slices=focus?grouped.get(focus):p.slices;
  // Only group the server-authorized page scope, never the shared Story Map.
  const groups=new Map();
  for(const person of functional?[]:scope.people){
   const key=group==='department'?person.team:person.id;
   if(!groups.has(key))groups.set(key,{key,title:group==='department'?(person.team||'Отдел не указан'):person.name,team:person.team,people:[],tasks:[]});
   groups.get(key).people.push(person);
  }
  const membership=new Map();for(const row of groups.values())for(const person of row.people)membership.set(person.id,row);
  for(const task of scope.tasks){
   if(!functional){membership.get(task.person_id)?.tasks.push(task);continue;}
   // Multiple assignments stay one combination: neither duplicate nor split SP.
   const key=tokens(task[group]).sort((a,b)=>a.localeCompare(b,'ru')).join('; ')||'Не указан';
   if(!groups.has(key))groups.set(key,{key,title:key,team:'',people:[],tasks:[]});
   groups.get(key).tasks.push(task);
  }
  const rows=[...groups.values()].map(row=>{row.taskFilter=scope.taskFilter||functional;const value=metrics(row,slices,p.today);return {...row,value,valueNumber:value[metric],averages:group==='employee'?averages(row.tasks,p.today):null};});
  rows.sort((a,b)=>options.sort==='name'?a.title.localeCompare(b.title,'ru'):(b.valueNumber??-Infinity)-(a.valueNumber??-Infinity)||a.title.localeCompare(b.title,'ru'));
  const selected=rows.find(row=>row.key===options.target),target=selected||(functional?{...scope,taskFilter:true}:scope);
  const points=[...grouped].map(([key,part])=>{const value=metrics(target,part,p.today);return {key,start:part[0].start,end:part.at(-1).end,value,valueNumber:value[metric]};});
  return {period:p,group,metric,grain,focus,rows,points,target:selected?.key??null,title:selected?.title||scope.title,overview:metrics(target,slices,p.today),unassigned:work(scope.tasks.filter(t=>t.person_id===null),slices).sp};
 }
 function timings(tasks,slices,today){
  const completed=[];let missingEnd=0;
  for(const task of tasks){
   if(!['done','готово','stop'].includes(norm(task.status)))continue;
   const duration=Timing.taskDuration(task,today);
   if(!duration.end){missingEnd++;continue;}
   if(!slices.some(s=>duration.end>=s.start&&duration.end<=s.end))continue;
   completed.push(Timing.flowTimes(task,today));
  }
  return {completed:completed.length,missingEnd,values:Object.fromEntries(['t2m_days','lead_days','cycle_days'].map(k=>{
   const values=completed.map(t=>t[k]).filter(v=>v!==null&&Number.isFinite(v)&&v>=0);
   return [k,{value:values.length?sum(values)/values.length:null,count:values.length,missing:completed.length-values.length}];
  }))};
 }
 function report(data,filter,view,selection){
  const p=period(data,filter),scope=choose(data,view,selection,filter),current=metrics(scope,p.slices,p.today);
  // Compare the same selected calendar months/quarters/year with last year.
  // Current facts stay as recorded; no fabricated daily SP or waiting gate.
  const comparisonSlices=priorSlices(p.months.map(m=>({month:m,start:first(m),end:end(m)})));
  const previous=metrics(scope,comparisonSlices,p.today);
  const unavailable={headcount:null,payroll:null,averageSalary:null,notApplicable:true};
  const point=scope.taskFilter?unavailable:snapshot(scope.people,p.cutoff,p.today),previousPoint=scope.taskFilter?unavailable:snapshot(scope.people,previousYear(p.cutoff),p.today);
  const qStart=month(iso(Date.UTC(Number(p.cutoff.slice(0,4)),Math.floor((Number(p.cutoff.slice(5,7))-1)/3)*3,1)));
  const quarters=[];for(let back=3;back>=0;back--){const start=nextMonth(qStart,-back*3),last=nextMonth(start,2),finish=end(last)<p.cutoff?end(last):p.cutoff;
   const slices=monthRange(start,last).filter(m=>first(m)<=finish).map(m=>({month:m,start:first(m),end:end(m)<finish?end(m):finish}));
   const value=metrics(scope,slices,p.today),prev=metrics(scope,priorSlices(monthRange(start,last).map(m=>({month:m,start:first(m),end:end(m)}))),p.today),partial=finish<end(last);
   quarters.push({label:Math.ceil(Number(start.slice(5))/3)+' кв. '+start.slice(0,4),start:first(start),end:finish,partial,current:value,previous:prev,delta:delta(value.sp,prev.sp)});
  }
  return {period:p,scope,current,previous,comparison:{start:comparisonSlices[0]?.start,end:comparisonSlices.at(-1)?.end,partial:p.partial||p.months.length!==p.slices.length},point,previousPoint,initiative:initiatives(data,current),quarters,
   competencies:p.empty||scope.taskFilter?[]:competencies(scope.people,p.slices[0].start,p.cutoff,p.today),
   averages:averages(scope.tasks,p.today),timings:timings(scope.tasks,p.slices,p.today),previousTimings:timings(scope.tasks,comparisonSlices,p.today)
  };
 }
 return {period,choose,work,financial,snapshot,metrics,delta,report,comparison,averages,initiatives,competencies,timings,effectiveFilters,hasTaskFilters,taskMatches,tokens,moscow,first,end,monthRange,priorSlices,typeNames};
});
