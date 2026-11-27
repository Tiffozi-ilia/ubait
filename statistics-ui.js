(()=>{
 'use strict';
 const M=globalThis.UbaitAdministrativeModel,labels={management:'Управление',department:'Отделы',employee:'Сотрудники',stream:'Стримы',stakeholder:'Заказчики'};
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=(v,d=1)=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:d}).format(v),date=d=>d.slice(8)+'.'+d.slice(5,7)+'.'+d.slice(0,4);
 let data=null,pending=null,error='',view='',department='',employee='',root=null,options=null,revision=0;
 const functional=()=>data?.access.views.includes(view)&&['stream','stakeholder'].includes(view);
 function validate(body){
  if(body?.schema_version!==1||body.dataset!=='administrative_statistics'||!body.access||!['L-0','L-1','L-2'].includes(body.access.level)||!Array.isArray(body.access.views)||!['people','tasks','initiatives','departments'].every(k=>Array.isArray(body[k])))throw new Error('Для статистики нужен полный комплект обновления портала.');
  const permitted={'L-0':['management','department','employee','stream','stakeholder'],'L-1':['department','employee'],'L-2':['employee']}[body.access.level];
  if(body.access.views.some(v=>!permitted.includes(v))||!body.people.some(p=>p.id===body.access.employee_id))throw new Error('Не удалось подтвердить права на статистику.');
  if(body.access.level==='L-2'&&(body.people.length!==1||body.tasks.some(t=>t.person_id!==body.access.employee_id)))throw new Error('Не удалось подтвердить состав личной статистики.');
  return body;
 }
 function emit(){document.dispatchEvent(new CustomEvent('ubait-statistics-ready'));}
 function preload(force=false){
  if(pending)return pending;if(data&&!force)return Promise.resolve(data);
  const generation=++revision;data=null;error='';
  const request=(async()=>{try{
   const response=await fetch('/api/statistics',{cache:'no-store',signal:AbortSignal.timeout(70000)});
   if(globalThis.UbaitAuth)await globalThis.UbaitAuth.checked(response);
   const body=await response.json();if(!response.ok)throw new Error(body.error||'Статистика временно недоступна.');
   const next=validate(body);if(generation!==revision)return null;data=next;
   if(!data.access.views.includes(view))view=data.access.views[0];
   if(!data.departments.includes(department))department=data.access.department||data.departments[0]||'';
   if(!data.people.some(p=>p.id===employee))employee=data.access.employee_id;
   return data;
  }catch(e){if(generation===revision){data=null;error=e.name==='TimeoutError'?'Статистика не успела загрузиться. Повторите обновление.':e.message;}return null;
  }finally{if(generation===revision){pending=null;emit();}}})();pending=request;return request;
 }
 function navigation(){return `<nav class="admin-tabs" aria-label="Разрез статистики">${data.access.views.map(k=>`<button type="button" data-admin-view="${k}" aria-pressed="${view===k}">${data.access.level==='L-2'?'Моя статистика':labels[k]}</button>`).join('')}</nav>`;}
 function amount(v,unit='',missing='Нет истории'){return v===null?`<strong class="admin-unavailable">${missing}</strong>`:`<strong>${fmt(v)}${unit?`<small> ${unit}</small>`:''}</strong>`;}
 function change(v,old,{inverse=false,partial=false,unit=''}={}){
  if(partial)return '<span class="admin-delta muted">Сравнение после закрытия месяца</span>';
  const d=M.delta(v,old);if(!d)return '<span class="admin-delta muted">Нет сопоставимых данных за прошлый год</span>';
  const good=inverse?d.difference<0:d.difference>0;
  return `<span class="admin-delta ${d.difference===0?'muted':good?'positive':'negative'}">${d.percent===null?`${d.difference>0?'+':''}${fmt(d.difference)} ${unit} · было 0`:`${d.percent>0?'+':''}${fmt(d.percent)}% к прошлому году`}</span>`;
 }
 function render(r){
  const {current:c,previous:p,point,previousPoint:pp,period,initiative:i}=r,personal=view==='employee';
  const person=data.people.find(p=>p.id===employee),title=view==='management'?'Управление':view==='department'?department:person?.name||'Моя статистика';
  const range=period.empty?'Нет прошедших дат в выбранном периоде':period.slices.length===1?date(period.slices[0].start)+' — '+date(period.cutoff):date(period.slices[0].start)+' — '+date(period.cutoff)+(period.slices.length===period.months.length?'':' · по дату среза');
  const cards=[['Производительность',c.sp,p.sp,'SP',false,'Фактическая утилизация за период'],['Себестоимость 1 SP',c.cost,p.cost,'₽',true,'Оклады за период / производительность'],['Средняя производительность 1 ШЕ',c.rate,p.rate,'SP / мес.',false,'Производительность / человеко-месяцы']];
  const pairs=[['ФОТ за период','ФОТ на дату',c.payroll,p.payroll,point.payroll,pp.payroll,'₽','Месячный ФОТ на '+date(period.cutoff)],...(!personal?[['Средняя численность за период','Численность на дату',c.headcount,p.headcount,point.headcount,pp.headcount,'чел.','Работающие на '+date(period.cutoff)]]:[]),['Средний месячный оклад за период','Средний оклад на дату',c.averageSalary,p.averageSalary,point.averageSalary,pp.averageSalary,'₽','На '+date(period.cutoff)]];
  const unknown=c.unknownSalaryDays||c.unknownEmploymentDays||!data.coverage.salary_history;
  return `${navigation()}<div class="admin-content"><header class="admin-heading"><div><h1>${esc(title)}</h1><p>${esc(range)} · только выбранный период${data.access.level==='L-0'?' · доступный состав':''}</p></div><div class="admin-selectors">${view==='department'&&data.departments.length>1?`<label>Отдел<select data-admin-department aria-label="Выбрать отдел">${data.departments.map(d=>`<option value="${esc(d)}" ${d===department?'selected':''}>${esc(d)}</option>`).join('')}</select></label>`:''}${personal&&data.people.length>1?`<label>Сотрудник<select data-admin-employee aria-label="Выбрать сотрудника">${[...data.people].sort((a,b)=>a.name.localeCompare(b.name,'ru')).map(p=>`<option value="${esc(p.id)}" ${p.id===employee?'selected':''}>${esc(p.name)} · ${esc(p.team)}</option>`).join('')}</select></label>`:''}</div></header>
   <div class="admin-kpis">${cards.map(([label,value,old,unit,inverse,hint],j)=>`<section class="admin-card ${j===0?'admin-primary':''}"><h2>${label}</h2>${amount(value,unit,j===1&&c.payroll!==null&&c.sp===0?'Нет SP':j===2?'Нет дат приёма':'Нет истории')}${change(value,old,{inverse,partial:period.partial,unit})}<p>${hint}</p></section>`).join('')}</div>
   <div class="admin-kpis ${personal?'two':''}">${pairs.map(([label,pointLabel,value,old,at,oldAt,unit,hint])=>`<section class="admin-card admin-pair"><h2>${label}</h2>${amount(value,unit,label.includes('численность')?'Нет дат приёма':'Нет истории')}${change(value,old,{partial:period.partial,unit})}<div class="admin-point"><div><h3>${pointLabel}</h3><span>${hint}</span></div>${amount(at,unit,pointLabel.includes('Численность')?'Нет дат':'Нет истории')}</div>${change(at,oldAt,{unit})}</section>`).join('')}</div>
   ${personal?`<div class="admin-averages"><span>Avr. SP / месяц</span><div><strong>${fmt(r.averages.rolling)}</strong> последние 12 месяцев</div><div><strong>${fmt(r.averages.year)}</strong> с начала ${period.today.slice(0,4)} года</div><small>По текущий месяц включительно; не зависят от периода выше</small></div>`:''}
   ${unknown?`<p class="admin-note">${!data.coverage.history_endpoint?'Источник истории ещё не подключён. ':''}${c.unknownEmploymentDays?'Для части сотрудников не хватает дат приёма или увольнения. ':''}${c.unknownSalaryDays||!data.coverage.salary_history?'История окладов покрывает не весь период. Прошлый ФОТ появится только за даты с сохранёнными окладами; текущие суммы не подставляются в прошлое.':''}</p>`:''}
   <section class="admin-section"><header><div><h2>Последние 4 квартала</h2><p>До ${date(period.cutoff)} · независимо от границы года</p></div><span class="admin-muted">Δ к тому же кварталу годом ранее</span></header><div class="admin-table-wrap"><table><thead><tr><th>Квартал</th><th>Производительность</th><th>Δ SP</th><th>SP / ШЕ / мес.</th><th>Себестоимость 1 SP</th><th>ФОТ</th></tr></thead><tbody>${r.quarters.map(q=>`<tr><th>${q.label}${q.partial?'<small>По '+date(q.end)+'</small>':''}</th><td>${fmt(q.current.sp)} SP</td><td>${q.partial?'<span class="admin-muted">Период не закрыт</span>':q.delta?.percent===null?'Было 0 SP':(q.delta?.percent>0?'+':'')+fmt(q.delta?.percent??0)+'%'}</td><td>${q.current.rate===null?'Нет дат':fmt(q.current.rate)}</td><td>${q.current.cost===null?q.current.payroll!==null&&q.current.sp===0?'Нет SP':'Нет истории':fmt(q.current.cost)+' ₽'}</td><td>${q.current.payroll===null?'Нет истории':fmt(q.current.payroll)+' ₽'}</td></tr>`).join('')}</tbody></table></div></section>
   <div class="admin-lower"><section class="admin-section"><header><div><h2>Монетизируемые работы</h2><p>Инициативы с денежным эффектом и работой в периоде</p></div></header><div class="admin-money"><div>${amount(i.monetizedSP,'SP')}<span>${fmt(i.share)}% производительности</span></div><div>${amount(i.effect,'₽')}<span>Совокупный плановый эффект инициатив${i.unknown?` · нет суммы у ${i.unknown}`:''}</span></div></div><p class="admin-note">Текущий плановый эффект, а не доход за период. Каждая инициатива учтена один раз. Эффект общих инициатив разных отделов не складывается.</p></section>
   <section class="admin-section"><header><div><h2>Тип инициативы</h2><p>Распределение производительности</p></div></header><div class="admin-table-wrap"><table><thead><tr><th>Тип</th><th>SP</th><th>Доля</th><th>Плановый эффект</th></tr></thead><tbody>${i.types.map(t=>`<tr><th>${t.name}</th><td>${fmt(t.sp)}</td><td>${fmt(t.share)}%</td><td>${fmt(t.effect)} ₽${t.unknown?'<small>Не все суммы доступны</small>':''}</td></tr>`).join('')}</tbody></table></div></section></div>
   <section class="admin-section"><header><div><h2>Рост компетенций</h2><p>Один состав сотрудников на начало и конец периода</p></div></header><div class="admin-skills">${r.competencies.map(k=>`<div><h3>${k.kind==='employee'?'Бизнес-аналитики':'Руководители'}</h3>${k.count?`<strong>${fmt(k.before)} → ${fmt(k.after)} <small>баллов в среднем</small></strong><p>${k.delta.difference>0?'+':''}${fmt(k.delta.difference)} балла · выросли ${k.improved} из ${k.count}</p>`:'<p>Пока нет полного состава оценок на обе даты</p>'}<small>Сопоставимые профили: ${k.count} из ${k.eligible}</small></div>`).join('')||'<p>Выберите прошедший период.</p>'}</div></section>
   <details class="admin-method"><summary>Как считаем</summary><p>Производительность — сумма месячной утилизации SP. Пустое значение = 0. STOP сохраняет факт работы; Trash исключён. Сворачивание строк не меняет расчёты.</p><p>Человеко-месяцы — календарные дни работы каждого сотрудника / число дней соответствующего месяца. В составе есть руководители и сотрудники с 0 SP. Средняя численность = человеко-месяцы / длительность периода в месяцах. Средний оклад = ФОТ / человеко-месяцы.</p><p>ФОТ — только оклады, с пропорцией календарных дней. Изменение оклада действует с даты, когда оно зафиксировано в истории. До первой записи оклад неизвестен. ФОТ на дату — сумма месячных окладов работающих на эту дату, без пропорции дней.</p><p>Сравнение — тот же период прошлого года. Для незакрытого месяца дельта периода пока не показывается: источник содержит месячный факт, без ежедневной разбивки. Значения на дату сравниваются с такой же датой прошлого года.</p><p>Разрез отдела использует текущую принадлежность сотрудников к отделу; это не история переводов. Показывается только разрешённый вам состав. ${data.coverage.unmatched_tasks?`В общей производительности есть ${data.coverage.unmatched_tasks} задач без однозначного сопоставления сотруднику; они не увеличивают численность.`:''}</p><p>Рост компетенций — изменение среднего балла по людям с полностью заполненными оценками на обе даты. Для выбора нескольких несмежных месяцев сравниваются начало первого и конец последнего.</p></details>
   </div>`;
 }
 function mount(target,opts){root=target;options=opts;
  if(!target.dataset.adminBound){target.dataset.adminBound='true';target.addEventListener('click',e=>{
   const button=e.target.closest('[data-admin-view],[data-admin-retry]');if(!button)return;
   if(button.dataset.adminRetry!==undefined){preload(true);target.innerHTML='<p class="admin-loading" role="status">Обновляем статистику…</p>';return;}
   const next=button.dataset.adminView;if(!data?.access.views.includes(next))return;view=next;options?.onChange();
  });target.addEventListener('change',e=>{if(e.target.matches('[data-admin-department]')&&data?.departments.includes(e.target.value))department=e.target.value;
   else if(e.target.matches('[data-admin-employee]')&&data?.people.some(p=>p.id===e.target.value))employee=e.target.value;else return;options?.onChange();});}
  target.classList.toggle('admin-functional',!!functional());
  if(!data){target.innerHTML=error?`<div class="admin-loading" role="alert"><h2>Статистика недоступна</h2><p>${esc(error)}</p><button data-admin-retry>Повторить</button></div>`:'<p class="admin-loading" role="status">Загружаем доступную вам статистику…</p>';if(!pending&&!error)preload();return;}
  if(functional()){target.innerHTML=navigation()+opts.legacy(view);return;}
  try{const r=M.report(data,opts.filters,view,view==='department'?department:employee);target.innerHTML=render(r);}catch{target.innerHTML='<p class="admin-loading" role="alert">Не удалось рассчитать статистику. Обновите данные.</p>';}
 }
 function filterOptions(key){
  const today=M.moscow(data?.generated_at||Date.now()),known=(data?.tasks||[]).flatMap(t=>t.months.map(m=>m.month)),years=[...new Set([today.slice(0,4),String(Number(today.slice(0,4))-1),...known.map(m=>m.slice(0,4))])].sort().reverse();
  return key==='projectYear'?years:years.flatMap(y=>Array.from({length:12},(_,i)=>y+'.'+String(i+1).padStart(2,'0')).concat(Array.from({length:4},(_,i)=>y+'.Q'+(i+1)))).sort().reverse();
 }
 globalThis.UbaitAdministrativeStatistics={preload,mount,functional,filterOptions,allowedKanban:()=>data?.access.level==='L-0'&&data.access.can_kanban===true,currentView:()=>view,ready:()=>!!data};
})();
