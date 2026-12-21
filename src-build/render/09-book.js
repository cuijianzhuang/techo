  /* ---------- 时间线: the book's own table of contents, the pages after the flyleaf ----------
     Every diary page in the book (not the hand-made samples), newest first, a month at a time; a line
     per day that opens the book there (#YYYY-MM-DD, which both books follow). As many pages as it takes,
     always a spread's worth (a left page, then a right one), so the days after it keep their sides. The
     diary pages as cards, with their words and photos, are on the timeline page (/timeline/, timeline.js). */
  const TL_TOP=78,TL_BOTTOM=648,TL_MONTH=40,TL_ROW=34;
  function timelinePages(items){
    items=items.slice().sort((a,b)=>b.date.localeCompare(a.date)||(b.order-a.order));
    // lay the lines out on pages by height: a month heading, then its days; a month carried over says so
    const sheets=[];let cur=null,y=0,month=null;
    for(const it of items){
      const key=it.date.slice(0,7),head=key!==month||!cur;
      if(!cur||y+(head?TL_MONTH:0)+TL_ROW>TL_BOTTOM){cur=[];sheets.push(cur);y=TL_TOP;month=null;}
      if(key!==month){cur.push({month:key,more:sheets.length>1&&sheets[sheets.length-2].some(r=>r.date&&r.date.slice(0,7)===key)});y+=TL_MONTH;month=key;}
      cur.push(it);y+=TL_ROW;
    }
    const today=todayStr(),n=sheets.length;
    return sheets.map((rows,k)=>{
      const side=k%2===0?'l':'r',p=el('div','page '+side+' tlp');
      const h=el('header','head');
      const note=el('span','note');note.append('共 '+items.length+' 页',el('br'),'最新的在前');
      h.append(el('span','tl-t','时间线'),el('span','tl-l','timeline'),note);
      const list=el('div','tlp-list');
      rows.forEach(r=>{
        if(r.month){
          const [y,mo]=r.month.split('-').map(Number);
          const m=el('div','tlp-m');m.append(el('b',null,String(mo)),el('span',null,'月'),el('i',null,MOE[mo-1]+' '+y+(r.more?' · 续':'')));
          list.appendChild(m);return;
        }
        const d=parseDate(r.date),we=d.wd===0||d.wd===6;
        const a=el('a','tlp-row'+(we?' we':'')+(r.date===today?' today':'')+(r.locked?' locked':''));
        a.href=r.id?'#e-'+r.id:'#'+r.date;      // that very page, even on a day with several
        a.append(el('span','tlp-d',String(d.mo).padStart(2,'0')+'.'+String(d.d).padStart(2,'0')),el('span','tlp-w',WD[d.wd]),el('span','tlp-t',r.title),el('span','tlp-go','›'));
        a.setAttribute('aria-label',d.mo+'月'+d.d+'日 '+r.title+'，翻到这一天');
        list.appendChild(a);
      });
      const f=el('footer','foot');
      // the same days as cards, with their words, doodles and photos: the timeline page (/timeline/)
      const all=el('a','tlp-all','整页看 →');all.href='/timeline/';
      const left=el('span');left.append('点一行翻过去 · ',all);
      // where they were written: the map page (/map/), when there's a Mapbox token
      if(site.mapboxToken){const mp=el('a','tlp-all','地图 →');mp.href='/map/';left.append(' · ',mp);}
      // what was stuck in it, kept together: the shelf, the ticket folder and the bills (/shelf/, /tickets/, /bills/)
      [['/shelf/','书架'],['/tickets/','票夹'],['/bills/','账本'],['/year/','回顾']].forEach(([h,t])=>{const x=el('a','tlp-all',t);x.href=h;left.append(' · ',x);});
      f.append(left,el('span','tlp-n',n>1?(k+1)+' / '+n:''));
      p.append(h,list,f);
      return p;
    });
  }

  /* The book's content, shared by the page-flip book (book.js) and the 3D book (book3d.js): data (inlined by the
     Worker as TECHO_DATA, or fetched), the owner's 手帐设置 applied to the built-in pages in `src`, fonts ready,
     and the page list in reading order. */
  async function loadBook(src){
    /* ---------- data: inlined by the Worker, or fetched ---------- */
    let entries=[],settings={},lock={book:false,open:[]};
    const held=keys(),inline=window.TECHO_DATA;
    if(inline){entries=inline.entries||[];settings=inline.settings||{};lock=inline.lock||lock;}
    // the tab holds keys to locked pages: ask for them opened (the inlined copy has them sealed)
    if(!inline||Object.keys(held).length){
      try{
        const [e,s]=await Promise.all([
          fetch('/api/entries',{headers:{accept:'application/json','x-techo-keys':Object.values(held).join(' ')}}).then(r=>r.ok?r.json():null),
          inline?null:fetch('/api/settings',{headers:{accept:'application/json'}}).then(r=>r.ok?r.json():{settings:{}})
        ]);
        if(e){entries=e.entries||[];lock=e.lock||lock;
          // keys that no longer open anything (password changed, expired) are dropped
          const k={};(lock.open||[]).forEach(sc=>{if(held[sc])k[sc]=held[sc];});setKeys(k);}
        if(s)settings=s.settings||{};
      }catch(err){console.warn('techo: API unavailable, showing built-in pages only',err);}
    }
    const bookShut=lock.book&&!(lock.open||[]).includes('book');
    const mail=src.querySelector('#mail');if(mail&&settings.email)mail.textContent=settings.email;
    // 复制 on 写信给我: the address to the clipboard, in either book (放大看's copy presses this one); where the
    // clipboard is refused, the address is selected for Ctrl+C
    const copyBtn=src.querySelector('#copyBtn');
    if(copyBtn&&mail)copyBtn.addEventListener('click',ev=>{
      ev.stopPropagation();
      const done=()=>{copyBtn.textContent='已复制';setTimeout(()=>{copyBtn.textContent='复制';},1600);};
      const sel=()=>{const r=document.createRange();r.selectNodeContents(mail);const s=getSelection();s.removeAllRanges();s.addRange(r);copyBtn.textContent='已选中，按 Ctrl+C';};
      try{navigator.clipboard.writeText(mail.textContent.trim()).then(done,sel);}catch(err){sel();}
    });
    const gh=src.querySelector('#gh');
    if(gh){const ok=/^https:\/\//i.test(settings.github||'');gh.href=ok?settings.github:'https://github.com/';
      gh.textContent=settings.githubText||(ok?settings.github.replace(/^https:\/\//i,''):'github.com/你的用户名');}
    useSite(settings);
    nightTheme(settings);
    applySettings(settings);
    // the fonts the book and its pages are written in (only those are fetched)
    const wanted=new Set([(settings.bookFont||'default')]);
    entries.forEach(en=>{if(en.font)wanted.add(en.font);});
    applyBookFont(settings);
    await Promise.all([...wanted].map(useFont));
    // wait for the handwriting fonts so text fitting measures the real glyphs
    if(document.fonts&&document.fonts.ready)await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,2500))]);

    /* the book's own words and pictures, from the admin's 手帐设置. Missing keys keep the built-in page. */
    function applySettings(S){
      const has=k=>typeof S[k]==='string',one=s=>src.querySelector(s),list=v=>v.split(',').filter(Boolean);
      if(has('siteTitle')&&S.siteTitle)document.title=S.siteTitle;
      // 封面款式: the covers and the endpapers wear it (book-extra.css), the 3D boards follow them
      if(has('coverStyle')&&COVERS[S.coverStyle])src.querySelectorAll('.page.cover,.page.backcover,.page.inside').forEach(n=>coverStyle(n,S.coverStyle));
      const deb=one('.cover .deboss');
      if(deb&&has('coverTitle')){
        // the first "." is the lime dot of cui.log
        const t=S.coverTitle,i=t.indexOf('.');deb.textContent='';
        if(i<0)deb.textContent=t;else deb.append(t.slice(0,i),el('span',null,'.'),t.slice(i+1));
      }
      const sub=one('.cover .sub');
      if(sub&&has('coverSub')){sub.textContent=S.coverSub;sub.appendChild(el('span','cursor'));}
      if(has('coverHide'))list(S.coverHide).forEach(k=>{const n=one('.cover .s-'+k);if(n)n.remove();});
      if(has('coverPhotos')){
        const cover=one('.page.cover');
        list(S.coverPhotos).slice(0,4).forEach((key,i)=>{
          const st=el('div','sticker s-photo s-photo'+i),img=el('img');
          img.src='/img/'+key;img.alt='';img.decoding='async';
          st.appendChild(img);cover.appendChild(st);
        });
      }
      const pre=one('.flyleaf pre');
      if(pre&&has('readmeName')){
        const $p=()=>el('span','p','$'),line=(...xs)=>{pre.append(...xs,'\n');};
        pre.textContent='';
        line($p(),' whoami');line(el('span','h',S.readmeName));
        line($p(),' cat role');line(S.readmeRole);
        line($p(),' ls ~/life');line(S.readmeLife);
        pre.append($p(),' git log --since='+S.readmeSince+' ',el('span','c','# 从这里开始记'));
      }
      const sig=one('.flyleaf .sig');
      if(sig&&has('readmeSign')){[...sig.childNodes].forEach(n=>{if(n.nodeType===3)n.remove();});sig.append(S.readmeSign);}
      const eof=one('.backcover .eof');if(eof&&has('backTitle'))eof.textContent=S.backTitle;
      const imp=one('.backcover .imprint');
      if(imp&&has('backImprint')){imp.textContent='';S.backImprint.split('\n').forEach((l,i)=>{if(i)imp.appendChild(el('br'));imp.append(l);});}
    }

    /* ---------- pages ---------------------------------------------------------------------------
       0 cover (hard, alone on the right) | 1 inside front (hard) + 2 flyleaf | days | entries | … |
       inside back (hard) | back cover (hard, alone on the left). With showCover, odd indexes are left-hand pages. */
    const q=s=>src.querySelector(s);
    const pages=[];            // {node, hard, label, date: 'YYYY-MM-DD' for a diary page}
    const push=(node,opt)=>pages.push(Object.assign({node},opt||{}));
    const leftNext=()=>pages.length%2===1;
    push(q('.page.cover'),{hard:true});
    push(q('.page.inside.l'),{hard:true});
    push(q('.page.flyleaf'));
    const tlAt=pages.length;             // the timeline goes here, once the dated pages are known
    // the hand-made sample pages can be hidden. Their last page (写信给我, the contact details) is always the
    // book's last page: every newly published diary page goes in before it
    // a locked book keeps its sample pages shut away too
    const days=[...src.querySelectorAll('.day')],showSamples=settings.samples!=='hide'&&!bookShut;
    const contact=days.find(p=>p.querySelector('#mail'));
    // 写信给我 is the book's last page, written today: its date, month tab and little calendar are today's
    if(contact){
      const t=parseDate(todayStr()),h=contact.querySelector('.head');
      if(h){
        h.textContent='';
        const m=el('span','m');m.append(t.mo+'月',el('br'),MOE[t.mo-1]);
        const wd=el('span','wd'+(t.wd===0||t.wd===6?' we':''));wd.append(el('b',null,WD[t.wd]),el('i',null,WDE[t.wd]));
        const note=el('span','note');note.append('今天',el('br'),String(t.y));
        h.append(m,el('span','d',String(t.d)),wd,note);
      }
      const tab=contact.querySelector('.tab');if(tab)tab.textContent=String(t.mo);
      const oc=contact.querySelector('.cal');if(oc)oc.replaceWith(makeCal(t.y,t.mo,t.d));
    }
    // the samples are dated by their spread's label (9/25 …) in the year the journal began
    // (a spread holds two days: the label's on the left, the next on the right)
    const sampleDate=(l,plus)=>{const m=/^(\d+)\/(\d+)$/.exec(l||'');if(!m)return null;
      const t=new Date(Date.UTC(2026,+m[1]-1,+m[2]+plus));return t.toISOString().slice(0,10);};
    // sample: the hand-made pages. They keep dates (the calendar shows them) but aren't on the 时间线, and a
    // day that also has a diary page opens the diary page
    if(showSamples)days.forEach((p,i)=>p!==contact&&push(p,{label:i%2===0?p.dataset.label:null,date:p===contact?null:sampleDate(days[i-i%2].dataset.label,i%2),sample:true}));
    sortEntries(entries).forEach(en=>{
      const d=parseDate(en.date);
      // id: the diary page's own link (#e-<id>), for a day with more than one page. A page written on over
      // several (cont: the ones after its first) links, and is on the 时间线, by its first.
      entryPages(en,leftNext()?'l':'r').forEach((node,k)=>{
        push(node,{label:k===0&&leftNext()&&d?(d.mo+'/'+d.d):null,date:d?en.date:null,id:en.id,cont:k>0,weather:en.locked?'':(en.weather||'')});
      });
    });
    // the timeline, after the flyleaf: its pages come in pairs, so every page after it keeps its side
    const dated=pages.slice(tlAt).map((p,i)=>p.date&&!p.sample&&!p.cont&&{date:p.date,id:p.id,order:i,locked:p.node.classList.contains('locked'),
      title:p.node.classList.contains('locked')?'上了锁的一页':((p.node.querySelector('h2')||{}).textContent||'（无题）').replace(/\s+/g,'')}).filter(Boolean);
    if(dated.length){
      const tl=timelinePages(dated).map((node,k)=>({node,label:k===0?'时间线':null}));
      if(tl.length%2)tl.push({node:blankPage('r',null)});
      pages.splice(tlAt,0,...tl);
    }
    if(contact){
      if(leftNext())push(blankPage('l',null));                // contact is a right-hand page
      push(contact);
    }
    // the last page before the inside back cover is always the next one, still empty (a left-hand page)
    if(!leftNext())push(blankPage('r',null));
    push(blankPage('l','下一页，还空着。'));
    push(q('.page.inside.r'),{hard:true});
    push(q('.page.backcover'),{hard:true});
    // a locked book says so on its cover; a tab holding keys can lock it again (a link under the nav)
    if(bookShut){
      const cue=el('button','lockbtn lockcue');cue.type='button';cue.dataset.scope='book';
      cue.innerHTML='<svg width="13" height="14" viewBox="0 0 13 14" aria-hidden="true"><rect x="1.5" y="6" width="10" height="7" rx="1.5" fill="currentColor"/><path d="M3.8 6V4.2a2.7 2.7 0 0 1 5.4 0V6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
      cue.append('上了锁 · 输入口令');
      const cover=q('.page.cover');if(cover)cover.appendChild(cue);
    }
    if((lock.open||[]).length){
      const hint=document.querySelector('.hint');
      if(hint&&!document.getElementById('relock')){const r=el('button','relock','重新上锁');r.type='button';r.id='relock';r.onclick=relock;hint.appendChild(r);}
    }
    // 纸张: every paper page wears the paper's pattern and colour; the page itself (the slips, the flip book's
    // backing) takes the colour too
    pages.forEach(p=>{if(!p.hard)paperStyle(p.node,settings.paperStyle,settings.paperTone);});
    paperStyle(document.documentElement,null,settings.paperTone);
    return {pages,settings,lock,entries};
  }
  const stickerList=Object.keys(STICKERS).map(k=>({key:k,label:STICKERS[k][0]}));
  /* the "drag the corner" note beside the cover: fades and drifts away when the book opens (or a corner is
     taken), and once the reader has opened the book it has done its job: it doesn't come back on the cover */
  function dragNote(el,show){
    if(!el)return;
    clearTimeout(el.__t);
    if(show){el.hidden=false;el.dataset.shown='1';requestAnimationFrame(()=>el.classList.remove('gone'));}
    else if(!el.hidden){el.classList.add('gone');el.__t=setTimeout(()=>{el.hidden=true;},600);}
  }
  window.Techo={askUnlock,relock,keys,dragNote,loadBook,stickerList,stickerSvg,el,parseDate,todayStr,sortEntries,makeCal,mugSvg,entryPage,entryPages,blankPage,fitText,measure,prepDraw,prepOnce,playDraw,reader,readerButton,shareButton,mapChip,themeButton,chipButton,useSite,nightTheme,mapbox,geoOf,COVERS,coverStyle,PAPERS,TONES,paperStyle,FONTS,fontVars,useFont,fontStyle,applyBookFont,registerFonts,customFontList,dayPicker,onThisDay,searchEntries,findButton,todayChip,weatherKind,deskWeather,dayGrid,dayRuns,sound,soundButton,bodyBlocks,plainText,meting,neteaseId,cardsOf,cardNode,ticketFields,kvOf,hueOf,imgSrc};
})();
