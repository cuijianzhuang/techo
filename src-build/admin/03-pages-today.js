  /* ---------- 文章管理: every page, to find one, and to publish, unpublish or delete several at once ----------
     Searched (title, words, place, date), filtered (status, lock, month), sorted (by the day written about,
     or by when last changed), a month at a heading; the first PAGE_STEP, then more on asking. */
  const pv={q:'',st:'all',mo:'',sort:'new',n:0},chosen=new Set();
  const PAGE_STEP=60;
  const STATES=[['all','全部'],['published','已发布'],['scheduled','定时'],['draft','草稿'],['locked','上锁']];
  const SORTS=[['new','日期：新→旧'],['old','日期：旧→新'],['edited','最近改过']];
  const isLocked=en=>!!(en.locked||dayLocks.has(en.date));
  function drawPages(){
    pv.n=pv.n||PAGE_STEP;
    const f=el('div','form pages');
    const nd=entries.filter(e=>e.status==='draft').length,nl=entries.filter(isLocked).length,ns=entries.filter(isScheduled).length;
    f.append(head('文章管理'),el('div','hintx','共 '+entries.length+' 页 · 已发布 '+(entries.length-nd-ns)+(ns?' · 定时 '+ns:'')+' · 草稿 '+nd+(nl?' · 上锁 '+nl:'')));
    // what to show
    const tools=el('div','ptools');
    const q=el('input');q.type='search';q.placeholder='搜标题、正文、地点、日期';q.value=pv.q;q.setAttribute('aria-label','搜索文章');q.autocomplete='off';
    const months=[...new Set(entries.map(e=>e.date.slice(0,7)))].sort().reverse();
    const mo=el('select');mo.setAttribute('aria-label','按月份');
    [['','全部月份'],...months.map(m=>[m,m.replace('-',' 年 ').replace(/ 0?(\d+)$/,' $1')+' 月'])].forEach(([v,t])=>{const o=el('option',null,t);o.value=v;mo.appendChild(o);});
    mo.value=months.includes(pv.mo)?pv.mo:'';
    const so=el('select');so.setAttribute('aria-label','排序');
    SORTS.forEach(([v,t])=>{const o=el('option',null,t);o.value=v;so.appendChild(o);});so.value=pv.sort;
    const sts=el('div','lfilter');sts.setAttribute('role','group');sts.setAttribute('aria-label','按状态');
    const r1=el('div','prow');r1.append(q,mo,so);
    // the bar of what's picked stays in reach with the search as the list scrolls
    const bulk=el('div','pbulk'),rows=el('div','plist'),more=el('div','bar');
    tools.append(r1,sts,bulk);
    f.append(tools,rows,more,statusEl);
    main.appendChild(f);
    const shown=()=>{
      const k=pv.q.trim().toLowerCase();
      const a=entries.filter(en=>(pv.st==='all'||(pv.st==='locked'?isLocked(en):pv.st==='draft'?en.status==='draft':pv.st==='scheduled'?isScheduled(en):en.status==='published'&&!isScheduled(en)))
        &&(!pv.mo||en.date.slice(0,7)===pv.mo)&&(!k||plain(en).includes(k)));
      return pv.sort==='edited'?a.sort((x,y)=>(y.updatedAt||0)-(x.updatedAt||0)):pv.sort==='old'?T.sortEntries(a):T.sortEntries(a).reverse();
    };
    function paint(){
      [...chosen].forEach(id=>{if(!entries.some(e=>e.id===id))chosen.delete(id);});
      const all=shown(),list=all.slice(0,pv.n);
      sts.textContent='';
      STATES.forEach(([k,label])=>{
        const n=k==='all'?entries.length:k==='locked'?nl:k==='draft'?nd:k==='scheduled'?ns:entries.length-nd-ns;
        if((k==='locked'||k==='scheduled')&&!n&&pv.st!==k)return;
        const b=el('button',null,label+' '+n);b.type='button';b.setAttribute('aria-pressed',String(pv.st===k));
        b.onclick=()=>{pv.st=k;pv.n=PAGE_STEP;paint();};sts.appendChild(b);
      });
      // what's picked, and what to do with it
      bulk.textContent='';
      const allBox=el('input');allBox.type='checkbox';allBox.setAttribute('aria-label','全选筛出来的');
      const picked=list.filter(e=>chosen.has(e.id)).length;
      allBox.checked=!!list.length&&picked===list.length;allBox.indeterminate=picked>0&&picked<list.length;
      allBox.onchange=()=>{list.forEach(e=>allBox.checked?chosen.add(e.id):chosen.delete(e.id));paint();};
      const lab=el('label','pall');lab.append(allBox,el('span',null,chosen.size?'已选 '+chosen.size+' 页':(all.length===entries.length?'全部 ':'筛出 ')+all.length+' 页'));
      bulk.appendChild(lab);
      if(chosen.size){
        const ids=[...chosen];
        const act=(t,cls,fn)=>{const b=el('button','b small'+(cls?' '+cls:''),t);b.type='button';b.onclick=fn;bulk.appendChild(b);return b;};
        act('发布',null,()=>setStatus(ids,'published'));
        act('改回草稿',null,()=>setStatus(ids,'draft'));
        const del=act('移到回收站','warn',()=>{
          const c=el('span','confirm','把 '+ids.length+' 页移到回收站？之后还能恢复。');
          const yes=el('button','b warn small','移到回收站');yes.type='button';yes.onclick=()=>removeAll(ids);
          const no=el('button','b small','取消');no.type='button';no.onclick=()=>c.replaceWith(del);
          c.append(yes,no);del.replaceWith(c);
        });
        act('不选了','quiet',()=>{chosen.clear();paint();});
      }
      // the pages, a month at a heading
      rows.textContent='';
      if(!list.length)rows.appendChild(el('div','lempty',entries.length?'没有找到。换个词，或者看看「全部」。':'还没有写过。点左边「新写一页」开始。'));
      let month='';
      list.forEach(en=>{
        const d=T.parseDate(en.date),m=pv.sort==='edited'?'':(d?d.y+' 年 '+d.mo+' 月':'');
        if(m&&m!==month){month=m;rows.appendChild(el('div','lmonth',m+' · '+all.filter(e=>e.date.slice(0,7)===en.date.slice(0,7)).length+' 页'));}
        const r=el('div','prowi'+(en.status==='draft'?' draft':'')+(chosen.has(en.id)?' on':''));
        const cb=el('input');cb.type='checkbox';cb.checked=chosen.has(en.id);cb.setAttribute('aria-label','选中「'+(en.title||'（无题）')+'」');
        cb.onchange=()=>{cb.checked?chosen.add(en.id):chosen.delete(en.id);paint();};
        const day=el('span','pday');
        day.append(el('b',null,d?String(d.d):''),el('small',null,d?d.mo+' 月 · 周'+WDN[d.wd]:en.date));
        if(pv.sort==='edited'||!m)day.lastChild.textContent=d?d.y+'.'+d.mo+'.'+d.d:en.date;
        const open=el('button','popen');open.type='button';
        const t=el('b',null,en.title||'（无题）');
        const gist=T.plainText(en.body);
        const meta=[(en.photos&&en.photos.length)||en.photoKey?'📷 '+((en.photos&&en.photos.length)||1):'',en.place?'📍 '+en.place:'',lockNote(en),
          pv.sort==='edited'&&en.updatedAt?'改于 '+new Date(en.updatedAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):''].filter(Boolean).join(' · ');
        open.append(t,el('i','gist',gist.length>60?gist.slice(0,60)+'…':gist||'（还没写正文）'));
        if(meta)open.appendChild(el('span','pmeta',meta));
        open.onclick=()=>select(en.id);
        const st=el('span','pst '+(en.status==='draft'?'draft':isScheduled(en)?'sched':'pub'),en.status==='draft'?'草稿':isScheduled(en)?schedTag(en):'已发布');
        r.append(cb,day,open,st);rows.appendChild(r);
      });
      more.textContent='';
      if(all.length>list.length){
        const b=el('button','b small','再显示 '+Math.min(PAGE_STEP,all.length-list.length)+' 页（还有 '+(all.length-list.length)+'）');b.type='button';
        b.onclick=()=>{pv.n+=PAGE_STEP;paint();};more.appendChild(b);
      }
    }
    let qt=0;
    q.addEventListener('input',()=>{clearTimeout(qt);qt=setTimeout(()=>{pv.q=q.value;pv.n=PAGE_STEP;paint();},120);});
    mo.onchange=()=>{pv.mo=mo.value;pv.n=PAGE_STEP;paint();};
    so.onchange=()=>{pv.sort=so.value;paint();};
    paint();
  }
  // several at once, one after another; what didn't go is said
  async function setStatus(ids,to){
    if(busy)return;busy=true;
    let done=0;const failed=[];
    for(const id of ids){
      const en=entries.find(e=>e.id===id);if(!en)continue;
      if(en.status===to){done++;continue;}
      status('正在'+(to==='draft'?'改回草稿':'发布')+'……（'+(done+failed.length+1)+' / '+ids.length+'）');
      try{
        const r=await sendJson('PUT','/api/admin/entries/'+encodeURIComponent(id),stripLocal(Object.assign({},en,{status:to})));
        r.entry.locked=en.locked;entries[entries.findIndex(e=>e.id===id)]=r.entry;done++;
        if(to==='published')refreshCard(r.entry);
      }catch(e){failed.push((en.title||'（无题）')+'：'+(e.message||'没成功'));}
    }
    busy=false;chosen.clear();drawList();drawForm();
    status(failed.length?done+' 页'+(to==='draft'?'改回了草稿':'已发布')+'，'+failed.length+' 页没成功：'+failed.join('；'):done+' 页'+(to==='draft'?'改回了草稿，主页上看不到了。':'已发布，主页刷新就能看到。'),failed.length?'err':'ok');
  }
  async function removeAll(ids){
    if(busy)return;busy=true;
    let done=0;const failed=[];
    for(const id of ids){
      const en=entries.find(e=>e.id===id);if(!en)continue;
      status('正在移到回收站……（'+(done+failed.length+1)+' / '+ids.length+'）');
      try{await api('/api/admin/entries/'+encodeURIComponent(id),{method:'DELETE'});entries=entries.filter(e=>e.id!==id);done++;}
      catch(e){failed.push((en.title||'（无题）')+'：'+(e.message||'没成功'));}
    }
    busy=false;chosen.clear();drawList();drawForm();
    status(failed.length?'移了 '+done+' 页，'+failed.length+' 页没移成：'+failed.join('；'):'已把 '+done+' 页移到回收站，在「手帐设置 → 站点 → 数据」里能恢复。',failed.length?'err':'ok');
  }

  /* ---------- 今天: what's there to do ----------
     Today's page (or a way to start it), a line for 随手记, the drafts waiting to be published (one tap each),
     and how much has been written. */
  const WDN='日一二三四五六';
  function drawHome(){
    const f=el('div','form today'),today=T.todayStr(),t=T.parseDate(today);
    const month=today.slice(0,7),pub=entries.filter(e=>e.status==='published'&&!isScheduled(e)),sched=entries.filter(isScheduled);
    const drafts=T.sortEntries(entries.filter(e=>e.status==='draft')).reverse();
    f.append(el('h2',null,'今天'),
      el('div','hintx',t.y+' 年 '+t.mo+' 月 '+t.d+' 日 · 周'+WDN[t.wd]+'　·　已发布 '+pub.length+' 页，这个月 '+pub.filter(e=>e.date.slice(0,7)===month).length+' 页'+(sched.length?'，定时 '+sched.length+' 页':'')+(drafts.length?'，草稿 '+drafts.length+' 页':'')));
    // today's page
    const mine=entries.filter(e=>e.date===today);
    const pageNodes=mine.map(en=>{
      const b=el('button','item'+(en.status==='draft'?' draft':''));b.type='button';
      b.append(el('b',null,en.title||'（无题）'),el('span',null,en.status==='draft'?'草稿，还没发布':isScheduled(en)?schedTag(en):'已发布'));
      b.onclick=()=>select(en.id);return b;
    });
    const nb=el('button','b '+(mine.length?'':'pri'),mine.length?'再写一页':'新写一页');nb.type='button';nb.onclick=()=>select('new');
    const bar1=el('div','bar');bar1.appendChild(nb);
    f.appendChild(card('今天这一页',[mine.length?null:el('div','hand','今天还没写。'),...pageNodes,bar1]));
    // 随手记
    const ta=el('textarea');ta.rows=2;ta.maxLength=1000;ta.placeholder='想到什么就记一句，今晚会写成一页草稿';ta.id='f-jot-home';ta.setAttribute('aria-label','记一句');
    const add=el('button','b pri small','记下');add.type='button';
    const more=el('button','b small','全部随手记');more.type='button';more.onclick=()=>select('jots');
    const said=el('span','hintx');
    const bar2=el('div','bar');bar2.append(add,more,said);
    const count=el('span');
    add.onclick=async()=>{
      const text=ta.value.trim();if(!text){ta.focus();return;}
      if(busy)return;busy=true;add.disabled=true;
      try{const r=await sendJson('POST','/api/admin/jots',{text});jots.unshift(r.jot);ta.value='';said.textContent='记下了。';paintCount();}
      catch(e){said.textContent=e.message||'没记上，稍后再试。';}
      finally{busy=false;add.disabled=false;}
    };
    const paintCount=()=>{const n=jots.filter(j=>!j.usedIn&&new Date(j.createdAt).toDateString()===new Date().toDateString()).length;count.textContent=n?'今天记了 '+n+' 句':'';};
    const jc=card('随手记',[ta,bar2]);jc.querySelector('.ctitle').appendChild(el('span','csum',''));jc.querySelector('.csum').appendChild(count);
    f.appendChild(jc);
    api('/api/admin/jots').then(r=>{jots=r.jots||[];paintCount();}).catch(()=>{});
    // 写作日历: the last year, a square a day (drafts too: they are writing); a day with pages opens its first
    {
      const perDay=new Map();entries.forEach(e=>perDay.set(e.date,(perDay.get(e.date)||0)+1));
      const from=new Date(Date.parse(today+'T00:00:00Z')-364*864e5).toISOString().slice(0,10);
      const inYear=[...perDay.keys()].filter(d=>d>=from&&d<=today);
      const runs=T.dayRuns([...perDay.keys()].filter(d=>d<=today),today);
      const grid=T.dayGrid(perDay,from,today,{endFirst:true,note:'点一天打开那天的页',pick:d=>{const f=T.sortEntries(entries.filter(e=>e.date===d))[0];if(f)select(f.id);}});
      const sum=el('div','hintx','过去一年写了 '+inYear.length+' 天，'+inYear.reduce((n,d)=>n+perDay.get(d),0)+' 页　·　'+(runs.current?'已经连续写了 '+runs.current+' 天':'今天写一页，就开始新的连续')+'　·　最长连续 '+runs.longest.len+' 天');
      f.appendChild(card('写作日历',[sum,grid]));
    }
    // 那年今日: this day in the years before (drafts too: they are yours)
    const past=T.onThisDay(entries,today);
    if(past.length){
      const rows=past.map(r=>{
        const en=entries.find(e=>e.id===r.id)||{};
        const b=el('button','item'+(en.status==='draft'?' draft':''));b.type='button';
        b.append(el('b',null,en.title||'（无题）'),el('span',null,r.years+' 年前 · '+r.date.replace(/-/g,'.')+(en.status==='draft'?' · 草稿':'')));
        b.onclick=()=>select(r.id);return b;
      });
      f.appendChild(card('那年今日',rows,{hint:'往年的今天写过的页，点开看看。'}));
    }
    // drafts waiting
    if(drafts.length){
      const rows=drafts.map(en=>{
        const r=el('div','drow'),d=T.parseDate(en.date);
        const open=el('button','item');open.type='button';open.append(el('b',null,en.title||'（无题）'),el('span',null,d?d.mo+'/'+d.d:en.date));open.onclick=()=>select(en.id);
        const go=el('button','b small','发布');go.type='button';go.onclick=()=>publish(en,go);
        r.append(open,go);return r;
      });
      f.appendChild(card('等着发布的草稿',rows,{hint:'看过没问题就发布；想改就点标题打开。'}));
    }
    f.appendChild(statusEl);
    main.appendChild(f);
  }
  /* The page's share card (/p/<id>): drawn here, as the book draws the page, and uploaded. Only for a page
     that's out and not locked (a locked one shares nothing); quietly, as the page is already saved. */
  let cardLib=null;
  async function refreshCard(en){
    if(!en||en.status!=='published'||isScheduled(en)||en.locked||bookLocked||dayLocks.has(en.date))return false;
    try{
      if(!cardLib)cardLib=new Promise((res,rej)=>{const s=document.createElement('script');s.src='/assets/card.js?v=865a2d1e3b';s.onload=()=>res(window.TechoCard);s.onerror=()=>{cardLib=null;rej(new Error('card.js'));};document.head.appendChild(s);});
      const lib=await cardLib,page=T.entryPages(en,'r')[0];
      const blob=await lib.make(page,en,settings);page.remove();
      await api('/api/admin/entries/'+encodeURIComponent(en.id)+'/card',{method:'PUT',headers:{'content-type':'image/jpeg',accept:'application/json'},body:blob});
      en.hasCard=true;return true;
    }catch(e){console.warn('techo: share card',e);return false;}
  }
  /* pages published without the admin (MCP) have no share card yet: on opening the admin, draw the missing
     ones quietly in the background, one at a time; a failure is skipped and retried next time */
  async function fillMissingCards(){
    const missing=entries.filter(en=>en.status==='published'&&!isScheduled(en)&&!en.hasCard&&!en.locked&&!bookLocked&&!dayLocks.has(en.date));
    let done=0;
    for(const en of missing)if(await refreshCard(en))done++;
    if(done)status('补齐了 '+done+' 张分享卡。','ok');
  }
  /* publish a draft from the list of them, as it is */
  async function publish(en,btn){
    if(busy)return;busy=true;btn.disabled=true;status('正在发布……');
    try{
      const r=await sendJson('PUT','/api/admin/entries/'+encodeURIComponent(en.id),stripLocal(Object.assign({},en,{status:'published'})));
      const i=entries.findIndex(e=>e.id===en.id);r.entry.locked=en.locked;if(i>=0)entries[i]=r.entry;
      busy=false;drawList();drawForm();status('「'+(r.entry.title||'（无题）')+'」已发布，主页刷新就能看到。','ok');
      refreshCard(r.entry);
    }catch(e){btn.disabled=false;status(e.message||'没发布成功','err');}
    finally{busy=false;}
  }

