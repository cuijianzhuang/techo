  /* ---------- 跳到某一天: a little paper calendar in the nav, for both books ----------
     Like the one in a page's corner: the days with a page are marked and can be picked, the day open now is
     circled red; ‹ › go through the months that have pages. dates: the days there are pages for; now(): the
     day open now (or null); go(day): open the book there. */
  function dayPicker(dates,now,go){
    const have=new Set(dates.filter(Boolean));
    const months=[...new Set([...have].map(d=>d.slice(0,7)))].sort();
    if(!months.length)return null;
    const cal=el('button','arrow daypick');cal.type='button';
    cal.innerHTML='<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="3" width="13" height="11.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M1.5 6.5h13M5 1.5v3M11 1.5v3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
    cal.setAttribute('aria-label','跳到某一天');cal.title='跳到某一天';
    cal.setAttribute('aria-haspopup','dialog');cal.setAttribute('aria-expanded','false');
    const pop=el('div','daypop');pop.hidden=true;pop.setAttribute('role','dialog');pop.setAttribute('aria-label','跳到某一天');
    const box=el('span','calbox');box.append(cal,pop);
    const pad=n=>String(n).padStart(2,'0');
    let shown=months[months.length-1];
    function paint(){
      const [y,mo]=shown.split('-').map(Number),mi=months.indexOf(shown),today=now();
      pop.textContent='';
      const head=el('div','dp-head');
      const pv=el('button','dp-nav','‹'),nx=el('button','dp-nav','›');
      pv.type=nx.type='button';pv.setAttribute('aria-label','上个月');nx.setAttribute('aria-label','下个月');
      pv.disabled=mi<=0;nx.disabled=mi>=months.length-1;
      pv.onclick=()=>{shown=months[mi-1];paint();};
      nx.onclick=()=>{shown=months[mi+1];paint();};
      const title=el('div','dp-title');
      title.append(el('b',null,String(mo)),el('span',null,'月'),el('i',null,y+' · '+MOE[mo-1]));
      head.append(pv,title,nx);
      const grid=el('div','dp-grid');
      '一二三四五六日'.split('').forEach(c=>grid.appendChild(el('span','dp-wd',c)));
      const off=(new Date(Date.UTC(y,mo-1,1)).getUTCDay()+6)%7,n=new Date(Date.UTC(y,mo,0)).getUTCDate();
      for(let i=0;i<off;i++)grid.appendChild(el('span'));
      for(let d=1;d<=n;d++){
        const day=y+'-'+pad(mo)+'-'+pad(d);
        if(!have.has(day)){grid.appendChild(el('span','dp-off',String(d)));continue;}
        const b=el('button','dp-day'+(day===today?' dp-now':''),String(d));b.type='button';
        b.setAttribute('aria-label',mo+'月'+d+'日');
        if(day===today)b.setAttribute('aria-current','date');
        b.onclick=()=>{close();go(day);};
        grid.appendChild(b);
      }
      pop.append(head,grid,el('div','dp-foot','点有小圆点的日子翻过去'));
    }
    const onDoc=e=>{if(!box.contains(e.target))close();};
    const onKey=e=>{if(e.key==='Escape'){close();cal.focus();}};
    function open(){
      const today=now();
      shown=today&&months.includes(today.slice(0,7))?today.slice(0,7):months[months.length-1];
      paint();pop.hidden=false;cal.setAttribute('aria-expanded','true');
      document.addEventListener('pointerdown',onDoc,true);document.addEventListener('keydown',onKey);
      const f=pop.querySelector('.dp-now')||pop.querySelector('.dp-day');if(f)f.focus({preventScroll:true});
    }
    function close(){
      pop.hidden=true;cal.setAttribute('aria-expanded','false');
      document.removeEventListener('pointerdown',onDoc,true);document.removeEventListener('keydown',onKey);
    }
    cal.onclick=()=>(pop.hidden?open():close());
    return box;
  }

  /* ---------- 那年今日 and 找 (both books' nav) ----------
     Over the diary pages the reader has (the book's own data: a locked page they haven't opened is only its date). */
  /** the pages of this day in the years before, newest first: [{id,date,title,locked,years}] */
  function onThisDay(entries,today){
    const md=today.slice(5),y=+today.slice(0,4);
    return sortEntries((entries||[]).filter(en=>en.date&&en.date.slice(5)===md&&+en.date.slice(0,4)<y)).reverse()
      .map(en=>({id:en.id,date:en.date,title:en.locked?'上了锁的一页':(en.title||'（无题）'),locked:!!en.locked,years:y-+en.date.slice(0,4)}));
  }
  /** what a page says, as one line of plain words (what is searched) */
  const searchText=en=>[en.title,en.latin,en.aside,plainText(en.body),en.note,en.quote,en.quoteSrc,en.place,en.weather].filter(Boolean).join(' · ');
  /** pages with every word of `q` in them (any case), those with it in the title first, then the newest:
      [{id,date,title,snip:[before,match,after]}]. Locked pages aren't searched (their words aren't here). */
  function searchEntries(entries,q,most){
    const terms=String(q||'').toLowerCase().split(/\s+/).filter(Boolean);
    if(!terms.length)return [];
    const out=[];
    for(const en of entries||[]){
      if(en.locked||!en.id)continue;
      const text=searchText(en),low=text.toLowerCase();
      if(!terms.every(t=>low.includes(t)))continue;
      // the words shown around the match: the page's words without its title (shown above them), when the match is there
      const rest=searchText(Object.assign({},en,{title:''})),view=rest.toLowerCase().includes(terms[0])?rest:text;
      const title=String(en.title||'').toLowerCase(),inTitle=terms.some(t=>title.includes(t));
      // a few words either side of the first place the first word is (by characters: Chinese has no spaces)
      const chars=[...view],lowc=[...view.toLowerCase()],tc=[...terms[0]];
      let at=0;for(;at<=lowc.length-tc.length;at++){if(lowc.slice(at,at+tc.length).join('')===terms[0])break;}
      const from=Math.max(0,at-14),to=Math.min(chars.length,at+tc.length+26);
      out.push({id:en.id,date:en.date,title:en.title||'（无题）',inTitle,
        snip:[(from>0?'…':'')+chars.slice(from,at).join(''),chars.slice(at,at+tc.length).join(''),chars.slice(at+tc.length,to).join('')+(to<chars.length?'…':'')]});
    }
    out.sort((a,b)=>(b.inTitle-a.inTitle)||String(b.date).localeCompare(String(a.date)));
    return out.slice(0,most||40);
  }
  const FIND_SVG='<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.8" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 10.5 14.5 14.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const fmtDay=d=>d.replace(/-/g,'.');
  /* 找: a scrap of paper above the nav (as the day picker), with a search box; empty, it shows 那年今日.
     go(id) opens that page. The returned node has .openToday() (for the 那年今日 chip). */
  function findButton(entries,go){
    const b=el('button','arrow findbtn');b.type='button';b.innerHTML=FIND_SVG;
    b.setAttribute('aria-label','找一页');b.title='找一页（搜标题、正文、地点）';
    b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-expanded','false');
    const pop=el('div','daypop findpop');pop.hidden=true;pop.setAttribute('role','dialog');pop.setAttribute('aria-label','找一页');
    const box=el('span','calbox');box.append(b,pop);
    const inp=el('input','find-q');inp.type='search';inp.placeholder='搜标题、正文、地点…';inp.setAttribute('aria-label','搜什么');inp.enterKeyHint='search';
    const list=el('div','find-list');list.setAttribute('role','list');
    const foot=el('div','dp-foot');
    pop.append(inp,list,foot);
    const row=(r,meta)=>{
      const a=el('button','find-row');a.type='button';a.setAttribute('role','listitem');
      const top=el('span','find-top');top.append(el('b',null,r.title),el('i',null,meta));
      a.appendChild(top);
      if(r.snip){const sn=el('span','find-snip');sn.append(r.snip[0],el('mark',null,r.snip[1]),r.snip[2]);a.appendChild(sn);}
      a.onclick=()=>{close();go(r.id);};
      return a;
    };
    function paint(){
      const q=inp.value.trim();list.textContent='';
      if(!q){
        const past=onThisDay(entries,todayStr());
        if(past.length){
          list.appendChild(el('div','find-h','那年今日'));
          past.forEach(r=>list.appendChild(row(r,r.years+' 年前 · '+fmtDay(r.date))));
          foot.textContent='往年的今天写过的页 · 也可以在上面搜';
        }else foot.textContent='往年的今天还没写过 · 在上面搜标题、正文或地点';
        return;
      }
      const hits=searchEntries(entries,q,40);
      hits.forEach(r=>list.appendChild(row(r,fmtDay(r.date))));
      foot.textContent=hits.length?(hits.length>=40?'只列出前 40 页，多写几个字能找得更准':'找到 '+hits.length+' 页'):'没有找到。上了锁的页不在搜索里。';
    }
    let t=null;inp.addEventListener('input',()=>{clearTimeout(t);t=setTimeout(paint,120);});
    inp.addEventListener('keydown',e=>{if(e.key==='Enter'){const f=list.querySelector('.find-row');if(f)f.click();}});
    const onDoc=e=>{if(!box.contains(e.target))close();};
    const onKey=e=>{if(e.key==='Escape'){close();b.focus();}};
    function open(clear){
      if(clear)inp.value='';
      paint();pop.hidden=false;b.setAttribute('aria-expanded','true');
      document.addEventListener('pointerdown',onDoc,true);document.addEventListener('keydown',onKey);
      inp.focus({preventScroll:true});
    }
    function close(){
      pop.hidden=true;b.setAttribute('aria-expanded','false');
      document.removeEventListener('pointerdown',onDoc,true);document.removeEventListener('keydown',onKey);
    }
    b.onclick=()=>(pop.hidden?open(false):close());
    box.openToday=()=>open(true);
    return box;
  }
  /* 那年今日 in the nav: a chip, only on a day that has pages in the years before. One page: straight there;
     more: the list (find.openToday). */
  function todayChip(entries,go,find){
    const past=onThisDay(entries,todayStr());
    if(!past.length)return null;
    const c=el('button','chip todaychip');c.type='button';
    c.innerHTML='<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2a5.8 5.8 0 1 0 5.6 4.3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M13.9 2.6v3.8h-3.8M8 5v3.2l2.2 1.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const label='那年今日：'+past.map(r=>r.years+' 年前').join('、');
    c.setAttribute('aria-label',label);c.title=label;
    c.onclick=()=>{if(past.length===1)go(past[0].id);else if(find&&find.openToday)find.openToday();};
    return c;
  }

