(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.UbaitAFCT=api;})(globalThis,function(){
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLocaleLowerCase('ru');
 const values=v=>[...new Set((Array.isArray(v)?v:String(v??'').split(';')).map(v=>String(v).trim()).filter(v=>v&&norm(v)!=='не выбрано'))];
 const blocks=[
  {id:'a',letter:'А',title:'Анализ',fields:[['afct_a','Анализ']]},
  {id:'f',letter:'Ф',title:'Формализация',fields:[['afct_f','Формализация'],['afct_ur','ПТ — пользовательские требования'],['afct_fr','ФТ — функциональные требования']]},
  {id:'c',letter:'К',title:'Консультация',fields:[['afct_c','Консультация']]},
  {id:'t',letter:'Т',title:'Тестирование',fields:[['afct_t','Тестирование']]}
 ];
 const childKey=(field,value)=>JSON.stringify([field,value]);
 const choiceNames=new Map(blocks.map((b,i)=>[String(i+1),b.title]));
 function read(row){
  const available=Object.hasOwn(row,'afct'),chosen=values(row.afct).filter(v=>v!=='0').map(v=>choiceNames.get(v)||v),selected=blocks.filter(b=>chosen.some(v=>norm(v)===norm(b.title)));
  const fields=Object.fromEntries(blocks.flatMap(b=>b.fields).map(([key])=>[key,values(row[key])]));
  const facets=selected.flatMap(b=>[b.id,...b.fields.flatMap(([key])=>fields[key].map(v=>childKey(key,v)))]);
  if(available&&!chosen.length)facets.push('none');
  return {available,chosen,selected:selected.map(b=>b.id),fields,facets,code:selected.map(b=>b.letter).join('')};
 }
 function title(a){return blocks.filter(b=>a.selected.includes(b.id)).map(b=>b.title+b.fields.flatMap(([key])=>a.fields[key]).map(v=>'\n  '+v).join('')).join('\n')||'АФКТ не указан';}
 function badge(task){const a=task?.afctData;if(!a?.available)return '';return '<span class="afct-badge'+(a.code?'':' afct-empty')+'" title="'+esc(title(a))+'" aria-label="АФКТ: '+esc(a.chosen.join(', ')||'не указан')+'">'+esc(a.code||'АФКТ —')+'</span>';}
 function detail(task){
  const a=task.afctData;if(!a?.available)return '';
  return '<section class="afct-detail"><h3>Состав работ · АФКТ</h3>'+(!a.selected.length?'<p class="help">'+esc(a.chosen.join('; ')||'Не указан')+'</p>':blocks.filter(b=>a.selected.includes(b.id)).map(b=>'<section class="afct-work-block"><h4>'+esc(b.title)+'</h4>'+b.fields.map(([key,label])=>a.fields[key].length?'<div class="afct-work-items">'+(b.fields.length>1?'<strong>'+esc(label)+'</strong>':'')+'<ul>'+a.fields[key].map(v=>'<li>'+esc(v)+'</li>').join('')+'</ul></div>':'').join('')+(!b.fields.some(([key])=>a.fields[key].length)?'<p class="help">Подпункты не указаны</p>':'')+'</section>').join(''))+'</section>';
 }
 function options(model,chosen=[]){
  const rows=[...model.stories.values()].map(s=>s.afctData).filter(Boolean),out=[];
  for(const b of blocks){out.push({value:b.id,label:b.title,block:b.id,depth:0});
   for(const [key,label] of b.fields){
    const entries=new Set(rows.filter(a=>a.selected.includes(b.id)).flatMap(a=>a.fields[key]));
    // A saved selected subcategory remains removable if it disappears in new data.
    for(const value of chosen)try{const parsed=JSON.parse(value);if(Array.isArray(parsed)&&parsed[0]===key&&typeof parsed[1]==='string')entries.add(parsed[1]);}catch{}
    for(const v of [...entries].sort((a,b)=>a.localeCompare(b,'ru')))out.push({value:childKey(key,v),label:v,block:b.id,field:key,section:label,depth:1});
   }
  }
  out.push({value:'none',label:'Не указан',depth:0});return out;
 }
 function filterHTML(model,selected,query){
  if(![...model.stories.values()].some(s=>s.afctData?.available)&&model.meta?.afct_revision!==1)return '<p class="help">АФКТ ещё не поступает с сервера. Обновите выдающий флоу Story Map.</p>';
  const all=options(model,selected),needle=norm(query),check=o=>'<label class="option afct-option depth-'+o.depth+'"><input type="checkbox" name="facet" value="'+esc(o.value)+'" data-option="true" '+(selected.includes(o.value)?'checked':'')+'><span>'+esc(o.label)+'</span></label>';
  return blocks.map(b=>{
   const parent=all.find(o=>o.value===b.id),parentHit=!needle||norm(b.title).includes(needle),children=all.filter(o=>o.block===b.id&&o.depth&& (parentHit||norm(o.section+' '+o.label).includes(needle)));
   if(!parentHit&&!children.length)return '';
   let field='';return '<section class="afct-filter-block">'+check({...parent,label:b.letter+' · '+b.title})+(children.length?'<details class="afct-children" '+(needle?'open':'')+'><summary>Подпункты · '+children.length+'</summary>'+children.map(o=>{const heading=b.fields.length>1&&field!==o.field?'<div class="afct-filter-section">'+esc(o.section)+'</div>':'';field=o.field;return heading+check(o);}).join('')+'</details>':'')+'</section>';
  }).join('')+(!needle||norm('Не указан').includes(needle)?check(all.at(-1)):'')||'<p class="help">Нет подходящих значений.</p>';
 }
 return {blocks,read,badge,detail,options,filterHTML,childKey};
});
