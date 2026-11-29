/* AMEER OS — Idea & Commitment Inbox
   Local-first: inbox records live inside the existing app data object and are included in JSON backups.
*/
(function () {
  'use strict';
  if (typeof data !== 'object' || typeof save !== 'function') return;
  const clean = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const validDate = value => !value || /^\\d{4}-\\d{2}-\\d{2}$/.test(value);
  data.inbox = Array.isArray(data.inbox) ? data.inbox.filter(x =>
    x && typeof x.id === 'string' && typeof x.title === 'string' &&
    ['idea','commitment','note'].includes(x.type) &&
    typeof x.note === 'string' && validDate(x.due)
  ) : [];

  const style = document.createElement('style');
  style.textContent = `
    #ameerInboxFab{position:fixed;right:14px;bottom:calc(82px + env(safe-area-inset-bottom));z-index:8;border:1px solid #477fc2;background:#24568e;color:white;border-radius:999px;padding:12px 16px;font-weight:750;box-shadow:0 5px 18px #0007}
    #ameerInboxPanel{position:fixed;inset:0;background:#000b;z-index:30;display:none;align-items:flex-end;justify-content:center;padding:12px}
    #ameerInboxPanel.open{display:flex}
    #ameerInboxSheet{width:100%;max-width:650px;max-height:88vh;overflow:auto;background:#111d2e;border:1px solid #293950;border-radius:22px;padding:17px 15px calc(20px + env(safe-area-inset-bottom));color:#eef4ff}
    #ameerInboxSheet input,#ameerInboxSheet select,#ameerInboxSheet textarea{width:100%;background:#0d1726;border:1px solid #293950;border-radius:11px;color:#eef4ff;padding:11px;margin-top:5px;min-height:44px;font:inherit}
    #ameerInboxSheet textarea{min-height:76px}
    #ameerInboxSheet .ib-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:9px}
    #ameerInboxSheet .ib-item{padding:12px 0;border-bottom:1px solid #293950}
    #ameerInboxSheet .ib-muted{color:#9aabc2;font-size:12px}
    #ameerInboxSheet .ib-btn{border:1px solid #354b67;background:#1a2940;color:#eef4ff;border-radius:10px;padding:9px 11px;min-height:40px;font:inherit}
    #ameerInboxSheet .ib-primary{background:#24568e;border-color:#477fc2}
    #ameerInboxSheet .ib-danger{background:#522c38;border-color:#81404e}
    #ameerInboxSheet .ib-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    @media(max-width:420px){#ameerInboxFab{right:10px;padding:10px 13px;font-size:13px}}
  `;
  document.head.appendChild(style);

  const fab = document.createElement('button');
  fab.id = 'ameerInboxFab';
  fab.type = 'button';
  fab.textContent = '＋ صندوق الوارد';
  fab.addEventListener('click', openInbox);
  document.body.appendChild(fab);

  const panel = document.createElement('div');
  panel.id = 'ameerInboxPanel';
  panel.innerHTML = `
    <div id="ameerInboxSheet" role="dialog" aria-modal="true" aria-label="صندوق الوارد">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
        <div><b style="font-size:18px">صندوق الوارد</b><div class="ib-muted">التقط الفكرة أو الالتزام الآن، ورتّبه لاحقاً</div></div>
        <button class="ib-btn" type="button" data-close>إغلاق</button>
      </div>
      <form id="ameerInboxForm" style="margin-top:15px">
        <label>العنوان<input name="title" maxlength="120" required placeholder="اكتب ما لا تريد نسيانه"></label>
        <div class="ib-grid" style="margin-top:9px">
          <label>النوع<select name="type"><option value="idea">فكرة</option><option value="commitment">التزام</option><option value="note">ملاحظة</option></select></label>
          <label>الموعد (اختياري)<input name="due" type="date"></label>
        </div>
        <label style="display:block;margin-top:9px">تفاصيل<textarea name="note" maxlength="1000" placeholder="تفاصيل إضافية أو سياق الفكرة"></textarea></label>
        <div class="ib-row"><button class="ib-btn ib-primary" type="submit">حفظ في الوارد</button><span class="ib-muted">لا يتحول إلى مهمة أو مصروف تلقائياً</span></div>
      </form>
      <div style="height:1px;background:#293950;margin:16px 0"></div>
      <div style="display:flex;justify-content:space-between;align-items:center"><b>غير المعالج</b><span id="ameerInboxCount" class="ib-muted"></span></div>
      <div id="ameerInboxList"></div>
      <div style="height:1px;background:#293950;margin:14px 0"></div>
      <details><summary style="cursor:pointer;padding:8px 0">العناصر المعالجة</summary><div id="ameerInboxDone"></div></details>
    </div>`;
  document.body.appendChild(panel);

  function openInbox(){ renderInbox(); panel.classList.add('open'); }
  function closeInbox(){ panel.classList.remove('open'); }
  function persist(message){
    if (!save()) return false;
    if (typeof render === 'function') render();
    renderInbox();
    if (message && typeof notify === 'function') notify(message);
    return true;
  }
  function projectOptions(){
    const projects = Array.isArray(data.projects) ? data.projects.filter(p => p && ['نشط','معلّق'].includes(p.status)) : [];
    return projects.map(p => '<option value="'+clean(p.id)+'">'+clean(p.name)+'</option>').join('');
  }
  function card(item, done){
    const kind = {idea:'فكرة',commitment:'التزام',note:'ملاحظة'}[item.type];
    return `<div class="ib-item">
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">
        <div style="min-width:0"><b>${clean(item.title)}</b><div class="ib-muted">${kind} · أُضيف ${clean((item.createdAt||'').slice(0,10))}${item.due?' · الموعد '+clean(item.due):''}</div></div>
        <span class="ib-muted">${done?'مُعالج':'جديد'}</span>
      </div>
      ${item.note?'<div style="font-size:13px;white-space:pre-wrap;margin-top:7px">'+clean(item.note)+'</div>':''}
      ${!done?`<div class="ib-row">
        <button class="ib-btn ib-primary" type="button" data-action="task" data-id="${clean(item.id)}">تحويل لمهمة</button>
        <button class="ib-btn" type="button" data-action="project" data-id="${clean(item.id)}">مشروع جديد</button>
        <button class="ib-btn" type="button" data-action="milestone" data-id="${clean(item.id)}">مرحلة بمشروع</button>
        <button class="ib-btn" type="button" data-action="done" data-id="${clean(item.id)}">تمت المراجعة</button>
        <button class="ib-btn ib-danger" type="button" data-action="delete" data-id="${clean(item.id)}">حذف</button>
      </div>`:''}
    </div>`;
  }
  function renderInbox(){
    data.inbox = Array.isArray(data.inbox) ? data.inbox : [];
    const open = data.inbox.filter(x=>!x.processedAt).sort((a,b)=>(b.createdAt||'').localeCompare(a.createdAt||''));
    const done = data.inbox.filter(x=>!!x.processedAt).sort((a,b)=>(b.processedAt||'').localeCompare(a.processedAt||''));
    panel.querySelector('#ameerInboxCount').textContent = open.length+' عناصر';
    panel.querySelector('#ameerInboxList').innerHTML = open.length ? open.map(x=>card(x,false)).join('') : '<div class="ib-muted" style="padding:18px;text-align:center">الوارد فارغ. أضف فكرة أو التزاماً عندما يظهر.</div>';
    panel.querySelector('#ameerInboxDone').innerHTML = done.length ? done.map(x=>card(x,true)).join('') : '<div class="ib-muted" style="padding:12px">لا توجد عناصر معالجة.</div>';
  }
  function findItem(id){ return data.inbox.find(x=>x.id===id && !x.processedAt); }
  function markProcessed(item, action){
    item.processedAt = new Date().toISOString();
    item.convertedTo = action || 'reviewed';
  }
  panel.addEventListener('click', event=>{
    if(event.target===panel || event.target.closest('[data-close]')){ closeInbox(); return; }
    const button=event.target.closest('[data-action]');
    if(!button)return;
    const item=findItem(button.dataset.id);
    if(!item)return;
    const action=button.dataset.action;
    if(action==='delete'){
      if(!confirm('حذف هذا العنصر نهائياً؟'))return;
      data.inbox=data.inbox.filter(x=>x.id!==item.id);
      persist('تم حذف العنصر'); return;
    }
    if(action==='done'){ markProcessed(item,'reviewed'); persist('تم نقل العنصر إلى المعالج'); return; }
    if(action==='task'){
      const task={id:id(),title:item.title,due:item.due||'',time:'',category:item.type==='commitment'?'التزامات':'من صندوق الوارد',priority:'عادية',note:[item.note,'المصدر: صندوق الوارد'].filter(Boolean).join('\n'),done:false};
      data.tasks.push(task); markProcessed(item,'task:'+task.id); persist('تم تحويل العنصر إلى مهمة'); return;
    }
    if(action==='project'){
      const project={id:id(),name:item.title.slice(0,100),description:item.note||'تم إنشاؤه من صندوق الوارد',startDate:todayISO(),deadline:item.due||'',budget:0,priority:'متوسطة',status:'نشط',milestones:[]};
      data.projects=Array.isArray(data.projects)?data.projects:[];
      data.projects.push(project); markProcessed(item,'project:'+project.id); persist('تم إنشاء المشروع من العنصر'); return;
    }
    if(action==='milestone'){
      const projects=Array.isArray(data.projects)?data.projects.filter(p=>p&&['نشط','معلّق'].includes(p.status)):[];
      if(!projects.length){ if(typeof notify==='function')notify('أنشئ مشروعاً أولاً لتحويل العنصر إلى مرحلة.'); return; }
      const choice=prompt('اكتب رقم المشروع:\n'+projects.map((p,i)=>(i+1)+'. '+p.name).join('\n'));
      if(choice===null)return;
      const index=Number(choice)-1, project=projects[index];
      if(!Number.isInteger(index)||!project){ if(typeof notify==='function')notify('رقم المشروع غير صحيح.'); return; }
      project.milestones=Array.isArray(project.milestones)?project.milestones:[];
      project.milestones.push({id:id(),title:item.title.slice(0,120),due:item.due||'',done:false});
      if(project.status==='مكتمل')project.status='نشط';
      markProcessed(item,'milestone:'+project.id); persist('تمت إضافة المرحلة إلى المشروع'); return;
    }
  });
  panel.querySelector('#ameerInboxForm').addEventListener('submit',event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const title=String(form.get('title')||'').trim(), type=String(form.get('type')||'idea'), due=String(form.get('due')||''), note=String(form.get('note')||'').trim();
    if(!title||title.length>120||note.length>1000||!['idea','commitment','note'].includes(type)||!validDate(due)){ if(typeof notify==='function')notify('تحقق من العنوان والنوع والتاريخ.'); return; }
    data.inbox.push({id:id(),type,title,note,due,createdAt:new Date().toISOString()});
    if(!persist('تم الحفظ في صندوق الوارد'))return;
    event.currentTarget.reset();
  });
  panel.querySelector('[data-close]').addEventListener('click',closeInbox);
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&panel.classList.contains('open'))closeInbox();});
  window.addEventListener('ameer-os-data-imported',()=>{
    data.inbox=Array.isArray(data.inbox)?data.inbox.filter(x=>x&&typeof x.id==='string'&&typeof x.title==='string'&&['idea','commitment','note'].includes(x.type)&&typeof x.note==='string'&&validDate(x.due)):[];
    renderInbox();
  });
  renderInbox();
})();