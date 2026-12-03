import {authorizeHr,nameKey,managementLevel} from './hr-access.mjs';
import HRModel from './hr-model.js';
const txt=v=>v==null?'':String(v).trim();
const numeric=v=>v==null||txt(v)===''?null:Number.isFinite(Number(v))?Number(v):null;
const day=v=>/^\d{4}-\d\d-\d\d$/.test(txt(v))?txt(v):null;
const identity=u=>u.staff_id!=null?'staff:'+String(u.staff_id):'task:'+String(u.task_id);
const reference=u=>u.is_reference===true||nameKey(u.status)==='эталон';
const occupied=u=>!reference(u)&&!!txt(u.staff)&&!nameKey(u.status).startsWith('вакансия');
const protectedHead=u=>nameKey(u.position)==='начальник'&&nameKey(u.team)==='управление';
const eventTime=r=>Number.isFinite(Date.parse(r.observed_at))?Date.parse(r.observed_at):0;
const latest=rows=>[...rows].sort((a,b)=>eventTime(a)-eventTime(b)||(BigInt(a.id||0)<BigInt(b.id||0)?-1:1)).at(-1);
const unit=u=>({task_id:txt(u.task_id),staff_id:u.staff_id==null?null:txt(u.staff_id),name:txt(u.staff),team:txt(u.team),level:managementLevel(u.level),status:txt(u.status),
 cost:numeric(u.cost),date_in:day(u.date_in),date_out:day(u.date_out),date_transfer:day(u.date_transfer),source_present:u.source_present!==false});

// The response is a whitelist, never the unrestricted HR or Story Map object.
// Query parameters cannot grant a role, department or another employee.
export function statisticsDataset(map,hr,history,account,now=Date.now()){
 if(map?.schema_version!==1||map.meta?.sp_revision!==2||!Array.isArray(map.stories)||!Array.isArray(map.epics))throw Object.assign(new Error('Неверный ответ Story Map: для статистики нужен расчёт «без оценки = 0 SP».'),{status:502});
 const scoped=authorizeHr(hr,account),own=scoped.cards.find(c=>c.unit.task_id===scoped.access.employee_task_id).unit;
 const level=managementLevel(own.level),ownKey=identity(own),team=nameKey(own.team);
 const roster=cards=>new Map(cards.filter(c=>occupied(c.unit)).sort((a,b)=>(Date.parse(a.unit.last_modified_date||a.unit.loaded_at)||0)-(Date.parse(b.unit.last_modified_date||b.unit.loaded_at)||0)||txt(a.unit.task_id).localeCompare(txt(b.unit.task_id),undefined,{numeric:true})).map(c=>[identity(c.unit),c.unit]));
 const current=roster(hr.cards),allowed=roster(scoped.cards);
 if(current.get(ownKey)?.task_id!==own.task_id)throw Object.assign(new Error('Статистика недоступна: учётная запись сопоставлена с прежней карточкой сотрудника.'),{status:403});
 // An old card in the viewer's department cannot authorize a newer card of
 // the same person in another department (or under a different level).
 for(const [key,u]of allowed)if(current.has(key)&&current.get(key).task_id!==u.task_id)allowed.delete(key);
 const salaryRows=Array.isArray(history?.salaries)?history.salaries:[];
 const skillsRows=Array.isArray(history?.skills)?history.skills:[];
 const grouped=new Map();
 for(const row of salaryRows){
  if(!row||!/^\d+$/.test(txt(row.task_id))||!/^\d+$/.test(txt(row.id))||!eventTime(row)||reference(row)||!occupied(row))continue;
  const key=identity(row);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(row);
 }
 // Salary history retains leavers whose current Pyrus card has disappeared.
 // A present but forbidden card must never be resurrected through history.
 for(const [key,rows]of grouped){
  if(current.has(key)||allowed.has(key))continue;
  const last=latest(rows);
  if(protectedHead(last)&&key!==ownKey)continue;
  if(level===0||(level===-1&&managementLevel(last.level)===-2&&nameKey(last.team)===team)||key===ownKey)allowed.set(key,last);
 }
 // Preserve the existing special protection of the division head's card.
 for(const [key,u]of allowed)if(key!==ownKey&&(protectedHead(u)||grouped.get(key)?.some(protectedHead)))allowed.delete(key);
 const people=[];
 for(const [key,u]of allowed){
  const versions=(grouped.get(key)||[]).filter(r=>txt(r.staff_id)===txt(u.staff_id)).sort((a,b)=>eventTime(a)-eventTime(b)||(BigInt(a.id)<BigInt(b.id)?-1:1));
  const person={id:key,...unit(u),current:current.has(key),salary_history:versions.map(r=>({...unit(r),id:txt(r.id),at:r.observed_at,baseline:r.is_baseline===true})),skills:[]};
  // Strip facts from a former department for a department head. These intervals
  // remain unavailable rather than being backfilled with today's salary.
  if(level===-1)person.salary_history=person.salary_history.map(r=>nameKey(r.team)===team?r:{id:r.id,task_id:r.task_id,staff_id:r.staff_id,at:r.at,outside_scope:true});
  people.push(person);
 }
 const peopleMap=new Map(people.map(p=>[p.id,p]));
 for(const row of skillsRows){
  const p=row&&peopleMap.get(identity(row));
  if(!p||reference(row)||!['employee','boss'].includes(row.kind)||!/^03\.01\.(?:01|02)\.\d{2}\.\d{2}$/.test(txt(row.code))||!Number.isFinite(Date.parse(row.at)))continue;
  if(!/^\d+$/.test(txt(row.id))||!(row.grade===null||HRModel.gradePoints(row.grade)!==null))continue;
  p.skills.push({id:txt(row.id),kind:row.kind,code:row.code,grade:row.grade,at:row.at});
 }
 // Match task assignment against the complete roster before selecting scope:
 // ambiguous names never turn into an authorization match.
 const names=new Map();
 const addName=(name,key)=>{const n=nameKey(name);if(!n)return;if(!names.has(n))names.set(n,new Set());names.get(n).add(key);};
 for(const [key,u]of current)addName(u.staff,key);
 for(const [key,rows]of grouped)for(const r of rows)addName(r.staff,key);
 for(const p of people)addName(p.name,p.id);
 const epicMap=new Map((map?.epics||[]).map(e=>[txt(e.id),e]));
 const initiativeMap=new Map((map?.initiatives||[]).map(i=>[txt(i.key||i.initiative_key),i]));
 const tasks=[],usedInitiatives=new Set();let unmatched=0;
 for(const s of map?.stories||[]){
  if(nameKey(s.status)==='trash')continue;
  const matches=names.get(nameKey(s.ba)),person=matches?.size===1?[...matches][0]:null;
  if(person&&!peopleMap.has(person))continue;
  if(!person&&level!==0)continue;
  if(!person)unmatched++;
  const e=epicMap.get(txt(s.epic_id)),key=txt(s.initiative_key||e?.initiative_key),initiative=initiativeMap.get(key);
  if(key)usedInitiatives.add(key);
  const estimated=typeof s.sp_estimated==='boolean'?s.sp_estimated:numeric(s.sp_true)!==null;
  const zero=!estimated||(numeric(s.sp_true)??0)===0;
  const months=(Array.isArray(s.months)?s.months:[]).filter(m=>/^\d{4}\.(0[1-9]|1[0-2])$/.test(txt(m.month))).map(m=>({month:txt(m.month),sp:zero?0:(numeric(m.sp_utilized)??0)}));
  tasks.push({id:txt(s.id),title:txt(s.title),person_id:person,status:txt(s.status),sp:zero?0:Math.max(0,numeric(s.sp_true)??0),initiative_key:key,
   ba:person?peopleMap.get(person).name:txt(s.ba),department:person?peopleMap.get(person).team:'',
   stakeholder:txt(s.stakeholder),stream:txt(s.stream),direction:txt(s.direction),
   project:txt(e?.project||s.project)||'Без проекта',project_key:txt(s.project_key||e?.project_key||key||e?.project||s.project)||'Без проекта',
   epic_title:txt(e?.title),epic_id:txt(s.epic_id),
   ...Object.fromEntries(['afct','afct_a','afct_f','afct_ur','afct_fr','afct_c','afct_t'].filter(k=>Object.hasOwn(s,k)).map(k=>[k,Array.isArray(s[k])?s[k].map(txt):txt(s[k])])),
   start:day(s.start),end:day(s.end),
   kanban:(Array.isArray(s.kanban)?s.kanban:[]).filter(k=>/^kanban_(later|next|in_progress|backlog_it|change_request|in_progress_it|testing|in_review|consultation|done|stop)$/.test(k.status_code)&&day(k.date)).map(k=>({status_code:k.status_code,date:day(k.date)})),
   initiative_type:['master','impuls','project'].includes(s.initiative_type||e?.initiative_type)?s.initiative_type||e?.initiative_type:'unknown',
   monetized:typeof s.monetized==='boolean'?s.monetized:typeof e?.monetized==='boolean'?e.monetized:initiative?.effect>0,
   months});
 }
 const initiatives=[...usedInitiatives].map(key=>{const i=initiativeMap.get(key);return {key,type:txt(i?.type),effect:numeric(i?.effect),available:i?.available!==false&&!!i};});
 const departmentList=[...new Set(people.map(p=>p.team).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ru'));
 const views=level===0?['management','department','employee','stream','stakeholder']:level===-1?['department','employee']:['employee'];
 return {schema_version:1,dataset:'administrative_statistics',generated_at:new Date(now).toISOString(),source_updated_at:map?.generated_at||null,
  filters_revision:1,kanban_revision:1,meta:{kanban_source:map.meta?.kanban_source,afct_revision:map.meta?.afct_revision,initiatives_revision:map.meta?.initiatives_revision,duration_as_of:map.meta?.duration_as_of},
  access:{level:scoped.access.level,scope:scoped.access.scope,employee_id:ownKey,department:own.team||'',views,can_kanban:level===0},
  coverage:{salary_history:history?.salary_ready===true,skills_history:history?.skills_ready===true,history_endpoint:history?.dataset==='statistics_history',unmatched_tasks:unmatched,department_basis:'current_roster'},
  people,departments:departmentList,tasks,initiatives};
}
