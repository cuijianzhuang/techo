  /* ---------- doodles ---------- */
  function stickerField(){
    const wrap=el('div');
    const l=el('div','hintx');l.style.cssText='font:500 12px/1.2 var(--print);margin-bottom:5px';
    l.textContent='小插画：最多两个，翻到这页时会一笔一笔画出来';
    const grid=el('div','stkpick');grid.setAttribute('role','group');grid.setAttribute('aria-label','小插画');
    const cur=()=>Array.isArray(draft.stickers)?draft.stickers:[];
    const paint=()=>grid.querySelectorAll('button').forEach(bt=>bt.setAttribute('aria-pressed',cur().includes(bt.dataset.k)?'true':'false'));
    T.stickerList.forEach(({key,label})=>{
      const bt=el('button');bt.type='button';bt.dataset.k=key;bt.title=label;
      bt.append(T.stickerSvg(key,26),el('span',null,label));
      bt.onclick=()=>{
        let a=cur().slice();
        if(a.includes(key))a=a.filter(k=>k!==key);
        else{a.push(key);if(a.length>2)a.shift();}
        draft.stickers=a;paint();changed();
      };
      grid.appendChild(bt);
    });
    paint();wrap.append(l,grid);return wrap;
  }

  /* ---------- jots: loose lines for tonight's page ---------- */
  let jotsToday=null;
  /* 随手记: a line to write, then every line written — searched (the Worker looks, so the old ones too),
     filtered (still waiting / already in a page), a day at a heading, a page of them at a time; one deleted
     after a second tap, or several picked and deleted together */
  const jv={q:'',st:'all'},jPicked=new Set();
  let jMore=false,jStats={total:0,unused:0,matched:0};
  function drawJots(again){
    if(again){main.textContent='';statusEl=el('div','status');}
    const f=el('form','form jotsv');f.noValidate=true;
    const hint=el('div','hintx','白天想到什么就记一句。每晚 22:00 Claude 会把今天记下的这些和当天的聊天一起写成一页草稿；电脑没开的话，23:30 网站会自己用随手记写。');
    const ta=el('textarea');ta.rows=3;ta.maxLength=1000;ta.placeholder='比如：午饭那家面馆换了老板，汤还是一样好喝。';ta.id='f-jot';
    const l=el('label','sr');l.htmlFor='f-jot';l.textContent='新的一句';
    const b=el('div','bar');const s=el('button','b pri','记下');s.type='submit';b.appendChild(s);
    const cw=el('button','b','现在就用今天的随手记写一页');cw.type='button';cw.onclick=compose;b.appendChild(cw);
    b.appendChild(el('span','hintx','⌘/Ctrl+Enter 记下'));
    ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();f.requestSubmit();}});
    const stat=el('div','hintx');
    // finding and picking
    const tools=el('div','ptools');
    const q=el('input');q.type='search';q.placeholder='搜随手记';q.value=jv.q;q.setAttribute('aria-label','搜随手记');q.autocomplete='off';
    const sts=el('div','lfilter');sts.setAttribute('role','group');sts.setAttribute('aria-label','按状态');
    const r1=el('div','prow');r1.append(q);
    const bulk=el('div','pbulk');
    tools.append(r1,sts,bulk);
    const ul=el('div','jots'),more=el('div','bar');
    const WD='日一二三四五六',hm=d=>String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
    // the words, the searched-for bit marked (text nodes only)
    function marked(text){
      const p=el('p'),k=jv.q.trim();
      if(!k){p.textContent=text;return p;}
      const lo=text.toLowerCase(),kl=k.toLowerCase();let at=0,i;
      while((i=lo.indexOf(kl,at))>=0){p.append(text.slice(at,i),el('mark',null,text.slice(i,i+k.length)));at=i+k.length;}
      p.append(text.slice(at));return p;
    }
    function paint(){
      stat.textContent='共 '+jStats.total+' 条'+(jStats.unused?' · 还没写进手帐 '+jStats.unused+' 条':'');
      sts.textContent='';
      [['all','全部',jStats.total],['unused','还没写进手帐',jStats.unused],['used','已写进手帐',jStats.total-jStats.unused]].forEach(([k,label,n])=>{
        const x=el('button',null,label+' '+n);x.type='button';x.setAttribute('aria-pressed',String(jv.st===k));
        x.onclick=()=>{jv.st=k;load();};sts.appendChild(x);
      });
      [...jPicked].forEach(id=>{if(!jots.some(j=>j.id===id))jPicked.delete(id);});
      bulk.textContent='';
      const all=el('input');all.type='checkbox';all.setAttribute('aria-label','全选');
      const n=jots.filter(j=>jPicked.has(j.id)).length;
      all.checked=!!jots.length&&n===jots.length;all.indeterminate=n>0&&n<jots.length;
      all.onchange=()=>{jots.forEach(j=>all.checked?jPicked.add(j.id):jPicked.delete(j.id));paint();};
      const filtered=jv.q.trim()||jv.st!=='all';
      const lab=el('label','pall');lab.append(all,el('span',null,jPicked.size?'已选 '+jPicked.size+' 条':(filtered?'找到 '+jStats.matched+' 条':'全部 '+jStats.total+' 条')+(jMore?'，显示了 '+jots.length+' 条':'')));
      bulk.appendChild(lab);
      if(jPicked.size){
        const del=el('button','b small warn','删除');del.type='button';
        del.onclick=()=>{
          const c=el('span','confirm','删除 '+jPicked.size+' 条，不能恢复。确定？');
          const yes=el('button','b warn small','删除');yes.type='button';yes.onclick=removeJots;
          const no=el('button','b small','取消');no.type='button';no.onclick=()=>c.replaceWith(del);
          c.append(yes,no);del.replaceWith(c);
        };
        const none=el('button','b small quiet','不选了');none.type='button';none.onclick=()=>{jPicked.clear();paint();};
        bulk.append(del,none);
      }
      ul.textContent='';
      if(!jots.length)ul.appendChild(el('div','lempty',filtered?'没有找到。换个词，或者看看「全部」。':'还没有记过。'));
      let day='';
      jots.forEach(j=>{
        const d=new Date(j.createdAt),k=d.toDateString();
        if(k!==day){day=k;ul.appendChild(el('div','lmonth',(d.getFullYear()!==new Date().getFullYear()?d.getFullYear()+' 年 ':'')+(d.getMonth()+1)+' 月 '+d.getDate()+' 日 · 周'+WD[d.getDay()]+(k===new Date().toDateString()?' · 今天':'')));}
        const row=el('div','jot'+(j.usedIn?' used':'')+(jPicked.has(j.id)?' on':''));
        const cb=el('input');cb.type='checkbox';cb.checked=jPicked.has(j.id);cb.setAttribute('aria-label','选中这一条');
        cb.onchange=()=>{cb.checked?jPicked.add(j.id):jPicked.delete(j.id);paint();};
        const meta=el('span','when',hm(d));
        if(j.usedIn){
          const en=entries.find(e=>e.id===j.usedIn);
          if(en){const a=el('button','jused','写进了《'+(en.title||'（无题）')+'》');a.type='button';a.onclick=()=>select(en.id);meta.append(' · ',a);}
          else meta.append(' · 已写进手帐');
        }
        // deleting: a second tap, within a few seconds
        const x=el('button','b small','删掉');x.type='button';let armed=0;
        x.onclick=async()=>{
          if(!armed){armed=setTimeout(()=>{armed=0;x.textContent='删掉';x.classList.remove('warn');},3000);x.textContent='确定删掉？';x.classList.add('warn');return;}
          clearTimeout(armed);x.disabled=true;
          try{await api('/api/admin/jots/'+encodeURIComponent(j.id),{method:'DELETE'});
            jots=jots.filter(k=>k.id!==j.id);jPicked.delete(j.id);jStats.total--;jStats.matched--;if(!j.usedIn)jStats.unused--;paint();status('删掉了一条。','ok');}
          catch(e){x.disabled=false;status(e.message||'删除失败','err');}
        };
        row.append(cb,marked(j.text),meta,x);ul.appendChild(row);
      });
      more.textContent='';
      if(jMore){const m=el('button','b small','再往前看 100 条');m.type='button';m.onclick=()=>load(true);more.appendChild(m);}
    }
    // from the Worker: the first page, or (more) the page after the last one here
    let seq=0;
    async function load(next){
      const my=++seq,p=new URLSearchParams({limit:'100'});
      if(jv.q.trim())p.set('q',jv.q.trim());
      if(jv.st!=='all')p.set('state',jv.st);
      const last=jots[jots.length-1];
      if(next&&last)p.set('before',last.createdAt+'.'+last.id);
      try{
        const r=await api('/api/admin/jots?'+p);
        if(my!==seq)return;
        jots=next?jots.concat(r.jots||[]):(r.jots||[]);jMore=!!r.more;
        jStats={total:r.total||0,unused:r.unused||0,matched:r.matched||0};
        if(!next)jPicked.clear();
        if(r.today){jotsToday=r.today;if(r.todayLocked)dayLocks.add(r.today);else dayLocks.delete(r.today);}
        paint();paintLock();
      }catch(e){status(e.message||'加载失败','err');}
    }
    async function removeJots(){
      if(busy)return;busy=true;
      const ids=[...jPicked];let done=0;
      try{
        for(let i=0;i<ids.length;i+=100){
          status('正在删除……（'+Math.min(ids.length,i+100)+' / '+ids.length+'）');
          done+=(await sendJson('POST','/api/admin/jots/delete',{ids:ids.slice(i,i+100)})).deleted;
        }
        status('删了 '+done+' 条。','ok');
      }catch(e){status((done?'删了 '+done+' 条，其余的':'')+(e.message||'没删成功'),'err');}
      finally{busy=false;jPicked.clear();load();}
    }
    let qt=0;
    q.addEventListener('input',()=>{clearTimeout(qt);qt=setTimeout(()=>{jv.q=q.value;load();},250);});
    q.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();});
    f.addEventListener('submit',async e=>{
      e.preventDefault();
      const text=ta.value.trim();if(!text){ta.focus();return;}
      if(busy)return;busy=true;status('正在记……');
      try{
        await sendJson('POST','/api/admin/jots',{text});ta.value='';status('记下了。','ok');
        // it's the newest: shown at the top unless a search or a filter leaves it out
        busy=false;await load();
      }
      catch(err){status(err.message||'没记上，稍后再试。','err');}
      finally{busy=false;}
    });
    async function compose(){
      if(busy)return;busy=true;cw.disabled=true;status('Claude 正在写，大约要半分钟……');
      try{
        const r=await api('/api/admin/compose',{method:'POST'});
        entries.push(r.entry);
        busy=false;select(r.entry.id,true);status('写好了，这是草稿。看过没问题就点「发布这一页」。','ok');
      }catch(e){status(e.message||'没写成，稍后再试。','err');}
      finally{busy=false;cw.disabled=false;}
    }
    // today's page, written from these, can be locked before it's written
    const lk=el('div');
    const paintLock=()=>{lk.textContent='';if(!jotsToday)return;
      const on=dayLocks.has(jotsToday);
      lk.appendChild(card('今天这一页上锁',[lockField('d-'+jotsToday)],{fold:true,open:on,sum:on?'🔒 已上锁':'不上锁'}));};
    f.append(head('随手记'),stat,card('记一句',[hint,l,ta,b,statusEl]),lk,tools,ul,more);main.appendChild(f);
    paint();paintLock();load();
    setTimeout(()=>ta.focus(),0);
  }


  /* ---------- 一键补全: the AI fills in the parts of the page still empty, from its words ----------
     Title, English note, header note, stamp, footer quote and doodles; what's filled in stays as it is, and
     nothing is saved until 保存. */
  const SUGGEST=[['title','标题'],['latin','英文小注'],['aside','页眉小字'],['stamp','印章'],['quote','页脚引文'],['quoteSrc','引文出处']];
  function suggestField(){
    const acts=el('div','photo-actions suggest');
    const b=el('button','b small','✨ AI 补全空着的项');b.type='button';
    const note=el('span','hintx','根据正文补上标题、英文小注、页眉小字、印章、页脚引文和插画；已经写了的不动');
    acts.append(b,note);
    b.onclick=async()=>{
      if(!String(draft.body||'').trim()){status('先写几句正文，再让 AI 补全。','err');const t=$('f-body');if(t)t.focus();return;}
      b.disabled=true;b.textContent='正在想……';status('');
      try{
        const r=await sendJson('POST','/api/admin/ai/suggest',stripLocal(draft)),g=r.suggestion||{};
        const done=[];
        SUGGEST.forEach(([k,label])=>{if(!String(draft[k]||'').trim()&&g[k]){draft[k]=g[k];done.push(label);}});
        if(!(draft.stickers||[]).length&&(g.stickers||[]).length){draft.stickers=g.stickers.slice();done.push('插画');}
        drawForm();changed();
        status(done.length?'已补全：'+done.join('、')+'。看看合不合适，可以改，记得保存。':'空着的项都有了，没有要补的。',done.length?'ok':'');
      }catch(e){b.disabled=false;b.textContent='✨ AI 补全空着的项';status(e.message||'没补全成','err');}
    };
    return acts;
  }

