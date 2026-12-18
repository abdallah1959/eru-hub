/* ERU Hub — Final Exams Countdown */
(() => {
  'use strict';
  const KEY='eru_exam_countdown_v1';
  const base=[
    {id:'ph101',code:'PH101',name:'Physics',date:'2026-12-29'},
    {id:'mth102',code:'MTH102',name:'Linear Algebra',date:'2027-01-02'},
    {id:'mth101',code:'MTH101',name:'Mathematics-1',date:'2027-01-05'},
    {id:'is101',code:'IS101',name:'Information Systems',date:'2027-01-09'},
    {id:'hm001',code:'HM001',name:'English Language 1',date:'2027-01-12'},
    {id:'cs101',code:'CS101',name:'Computer Science',date:'2027-01-16'}
  ];
  const words={
    ar:{kicker:'سنة أولى · الترم النهائي',title:'Final Exams Countdown',subtitle:'كل مواعيد امتحاناتك في مكان واحد. بالتوفيق! 🎓',progress:'مواد تم امتحانها',next:'الامتحان القادم',days:'يوم',hours:'ساعة',minutes:'دقيقة',seconds:'ثانية',done:'تم الامتحان',today:'الامتحان النهارده',upcoming:'قادم',waiting:'في انتظار تأكيد الامتحان',edit:'تعديل الموعد',save:'حفظ',cancel:'إلغاء',date:'التاريخ',time:'الوقت (اختياري)',note:'العدّاد قبل يوم الامتحان يصل إلى بداية اليوم فقط؛ لم يتم تحديد ساعة الامتحان رسميًا. يمكنك تعديل التاريخ أو إضافة الوقت يدويًا، وحالة «تم الامتحان» لا تتغير تلقائيًا.',none:'تم تحديد كل المواد كمنتهية.'},
    en:{kicker:'First Year · Final Term',title:'Final Exams Countdown',subtitle:'All your exam dates in one place. You’ve got this! 🎓',progress:'Exams completed',next:'NEXT EXAM',days:'Days',hours:'Hours',minutes:'Mins',seconds:'Secs',done:'Completed',today:'Exam today',upcoming:'Upcoming',waiting:'Awaiting exam confirmation',edit:'Edit date',save:'Save',cancel:'Cancel',date:'Date',time:'Time (optional)',note:'Before exam day, the countdown targets the start of that day only; no official exam time is available yet. You can edit the date or add a time manually. Exams are never marked complete automatically.',none:'All subjects are marked as completed.'}
  };
  const load=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'{}')||{};}catch(_){return {};}};
  const saveState=o=>{try{localStorage.setItem(KEY,JSON.stringify(o));}catch(_){}};
  const getLang=()=>document.documentElement.lang==='en'?'en':'ar';
  const tr=()=>words[getLang()];
  const state=load();
  const exams=base.map(x=>({...x,...(state[x.id]||{})}));
  const cairoDate=d=>{const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(d);const g=k=>p.find(x=>x.type===k).value;return g('year')+'-'+g('month')+'-'+g('day');};
  const cairoNow=()=>new Date(new Date().toLocaleString('en-US',{timeZone:'Africa/Cairo'}));
  const moment=e=>new Date(e.date+'T'+(e.time||'00:00')+':00+02:00');
  const dateLabel=e=>new Date(e.date+'T12:00:00+02:00').toLocaleDateString(getLang()==='ar'?'ar-EG':'en-GB',{timeZone:'Africa/Cairo',weekday:'short',day:'numeric',month:'short',year:'numeric'});
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function update(id,patch){const all=load();all[id]={...(all[id]||{}),...patch};saveState(all);const e=exams.find(x=>x.id===id);Object.assign(e,patch);render();}
  function clock(target,t){const ms=Math.max(0,target-Date.now()),n=Math.floor(ms/1000),d=Math.floor(n/86400),h=Math.floor(n%86400/3600),m=Math.floor(n%3600/60),s=n%60;return '<div class="exam-clock" aria-label="'+d+' '+t.days+', '+h+' '+t.hours+', '+m+' '+t.minutes+'"><div class="exam-time"><strong>'+d+'</strong><span>'+t.days+'</span></div><div class="exam-time"><strong>'+String(h).padStart(2,'0')+'</strong><span>'+t.hours+'</span></div><div class="exam-time"><strong>'+String(m).padStart(2,'0')+'</strong><span>'+t.minutes+'</span></div><div class="exam-time"><strong>'+String(s).padStart(2,'0')+'</strong><span>'+t.seconds+'</span></div></div>';}
  function getStatus(e,t,now){if(e.completed)return {label:t.done,cls:'done'};const start=moment(e),end=new Date(e.date+'T23:59:59+02:00');if(now>=start&&now<=end)return {label:t.today,cls:'today'};if(now<start)return {label:t.upcoming,cls:''};return {label:t.waiting,cls:''};}
  function render(){
    const host=document.getElementById('out');if(!host)return;
    let section=document.getElementById('exam-countdown');
    if(!section){section=document.createElement('section');section.id='exam-countdown';section.className='exam-countdown';section.setAttribute('aria-labelledby','exam-title');host.appendChild(section);}
    const t=tr(),now=cairoNow(),completed=exams.filter(e=>e.completed).length,pending=exams.filter(e=>!e.completed).sort((a,b)=>moment(a)-moment(b));
    const next=pending.find(e=>moment(e)>=now||cairoDate(now)===e.date);
    const nextHTML=next?'<div class="exam-next"><div><div class="exam-next-label">'+t.next+'</div><div class="exam-next-name">'+esc(next.name)+' <span class="exam-next-code">'+next.code+'</span></div></div>'+(cairoDate(now)===next.date?'<strong>'+t.today+'</strong>':clock(moment(next),t))+'</div>':'<div class="exam-next"><div class="exam-next-name">'+t.none+'</div></div>';
    section.innerHTML='<div class="exam-head"><div><div class="exam-kicker"><i></i>'+t.kicker+'</div><h2 class="exam-title" id="exam-title">'+t.title+'</h2><p class="exam-subtitle">'+t.subtitle+'</p></div><div class="exam-progress"><strong>'+completed+'/'+exams.length+'</strong><span>'+t.progress+'</span></div></div>'+nextHTML+'<div class="exam-grid">'+exams.map(e=>{const st=getStatus(e,t,now);return '<article class="exam-card'+(e.completed?' is-done':'')+'" data-exam="'+e.id+'"><div class="exam-card-top"><span class="exam-code">'+e.code+'</span><span class="exam-status '+st.cls+'">'+st.label+'</span></div><h3 class="exam-name">'+esc(e.name)+'</h3><div class="exam-date">'+dateLabel(e)+(e.time?' · '+e.time:'')+'</div><div class="exam-card-actions"><button type="button" class="exam-action primary" data-toggle-done="'+e.id+'">'+(e.completed?t.undo:t.mark)+'</button><button type="button" class="exam-action" data-edit="'+e.id+'">'+t.edit+'</button></div><div class="exam-editor" data-editor="'+e.id+'" hidden><label>'+t.date+'<input type="date" data-date value="'+esc(e.date)+'"></label><label>'+t.time+'<input type="time" data-time value="'+esc(e.time||'')+'"></label><button type="button" class="exam-action primary" data-save="'+e.id+'">'+t.save+'</button></div></article>';}).join('')+'</div><p class="exam-note">'+t.note+'</p>';
    section.querySelectorAll('[data-toggle-done]').forEach(b=>b.addEventListener('click',()=>update(b.dataset.toggleDone,{completed:!exams.find(e=>e.id===b.dataset.toggleDone).completed})));
    section.querySelectorAll('[data-edit]').forEach(b=>b.addEventListener('click',()=>{const ed=section.querySelector('[data-editor="'+b.dataset.edit+'"]');ed.hidden=!ed.hidden;}));
    section.querySelectorAll('[data-save]').forEach(b=>b.addEventListener('click',()=>{const ed=section.querySelector('[data-editor="'+b.dataset.save+'"]'),date=ed.querySelector('[data-date]').value,time=ed.querySelector('[data-time]').value;if(date)update(b.dataset.save,{date:date,time:time});}));
  }
  window.renderExamCountdown=render;
  render();
  let lastDay=cairoDate(new Date());
  setInterval(()=>{
    if(document.visibilityState!=='visible')return;
    const day=cairoDate(new Date());
    if(day!==lastDay){lastDay=day;render();return;}
    const t=tr(),now=cairoNow(),pending=exams.filter(e=>!e.completed).sort((a,b)=>moment(a)-moment(b));
    const next=pending.find(e=>moment(e)>=now||day===e.date);
    const clockEl=document.querySelector('#exam-countdown .exam-clock');
    if(clockEl&&next&&day!==next.date)clockEl.outerHTML=clock(moment(next),t);
  },1000);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){lastDay=cairoDate(new Date());render();}});
})();