/* Shared page renderer — used by the book (/) and the admin preview (/admin/). */
(function(){
  "use strict";
  const WD=['日','一','二','三','四','五','六'],WDE=['SUN','MON','TUE','WED','THU','FRI','SAT'];
  const MOE=['Jan.','Feb.','Mar.','Apr.','May','Jun.','Jul.','Aug.','Sept.','Oct.','Nov.','Dec.'];

  function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;}
  function parseDate(s){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s||'');if(!m)return null;const y=+m[1],mo=+m[2],d=+m[3];return{y,mo,d,wd:new Date(Date.UTC(y,mo-1,d)).getUTCDay()};}
  function todayStr(){const t=new Date();return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0');}
  function sortEntries(a){return a.slice().sort((x,y)=>(x.date||'').localeCompare(y.date||'')||(x.createdAt||0)-(y.createdAt||0));}

  function makeCal(y,mo,today){
    const cal=el('div','cal');cal.setAttribute('aria-hidden','true');
    '一二三四五六日'.split('').forEach(c=>cal.appendChild(el('span','h',c)));
    const first=new Date(Date.UTC(y,mo-1,1)).getUTCDay(),off=(first+6)%7,n=new Date(Date.UTC(y,mo,0)).getUTCDate();
    for(let i=0;i<off;i++)cal.appendChild(el('span'));
    for(let d=1;d<=n;d++)cal.appendChild(el('span',d===today?'t':'',String(d)));
    return cal;
  }
  function mugSvg(kind,size){
    const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg'),u=document.createElementNS(ns,'use');
    s.setAttribute('width',size);s.setAttribute('height',size);s.setAttribute('aria-hidden','true');u.setAttribute('href','#'+kind);s.appendChild(u);return s;
  }

  /* hand-drawn doodles a page can carry (max 2). Inline, not <use>, so the reveal draws them stroke by stroke.
     Keep the names in sync with STICKERS in src/index.ts. */
  const INK='#2a2724',RED='#d9573b',TEAL='#6a98a3',TEALD='#3f6f7c',CREAM='#f2e3b0',KRAFT='#e4d2a3',OLIVE='#8a9a2b',LIME='#b3c01c',PINK='#f3a08a',GREY='#9aa7aa';
  const STICKERS={
    sun:['晴天',`<circle cx="32" cy="32" r="12" fill="${CREAM}"/><path d="M32 8v8M32 48v8M8 32h8M48 32h8M15 15l6 6M43 43l6 6M15 49l6-6M43 21l6-6" stroke="${RED}"/><circle cx="28" cy="31" r="1.6" fill="${INK}" stroke="none"/><circle cx="36" cy="31" r="1.6" fill="${INK}" stroke="none"/><path d="M28.5 36q3.5 3 7 0"/>`],
    cloud:['多云',`<path d="M16 46h31a10 10 0 0 0 0-20a14 14 0 0 0-27-3a12 12 0 0 0-4 23z" fill="#fff"/><path d="M26 38q3 2 6 0" stroke="${GREY}"/>`],
    rain:['下雨',`<path d="M16 38h31a10 10 0 0 0 0-20a14 14 0 0 0-27-3a12 12 0 0 0-4 23z" fill="#dbe8ea"/><path d="M22 45l-3 7M33 45l-3 7M44 45l-3 7" stroke="${TEALD}"/><path d="M27.5 55l-2 4M38.5 55l-2 4" stroke="${TEAL}"/>`],
    moon:['月亮',`<path d="M38 8a22 22 0 1 0 14 37A18 18 0 0 1 38 8z" fill="${CREAM}"/><path d="M27 34q3 2.4 6 0"/><path d="M50 12v8M46 16h8M55 30v5M52.5 32.5h5" stroke="${OLIVE}"/>`],
    cat:['猫',`<path d="M14 28l2-15 11 8h10l11-8 2 15c3 5 3 11 0 15-4 7-11 10-18 10s-14-3-18-10c-3-4-3-10 0-15z" fill="${KRAFT}"/><circle cx="25" cy="35" r="2.2" fill="${INK}" stroke="none"/><circle cx="39" cy="35" r="2.2" fill="${INK}" stroke="none"/><path d="M30 40h4l-2 2.4z" fill="${PINK}" stroke="none"/><path d="M32 42.5q-2 3-5 1.5M32 42.5q2 3 5 1.5"/><path d="M6 38l10 2M7 45l9-2M58 38l-10 2M57 45l-9-2" stroke="${GREY}" stroke-width="1.6"/>`],
    book:['书',`<path d="M32 18c-6-4-14-5-22-4v34c8-1 16 0 22 4c6-4 14-5 22-4V14c-8-1-16 0-22 4z" fill="#fff"/><path d="M32 18v34"/><path d="M15 23c5 0 9 1 12 2M15 30c5 0 9 1 12 2M15 37c5 0 9 1 12 2M37 30c3-1 7-2 12-2M37 37c3-1 7-2 12-2" stroke="${GREY}" stroke-width="1.8"/><path d="M40 16v10l3-2.4 3 2.4V15" fill="${RED}"/>`],
    laptop:['电脑',`<rect x="13" y="14" width="38" height="26" rx="2.5" fill="#1f292d"/><path d="M7 44h50l-4 7H11z" fill="${KRAFT}"/><path d="M19 22h9M19 28h16M23 34h8" stroke="#c9d77a" stroke-width="2"/><path d="M36 34h4" stroke="${PINK}" stroke-width="2"/>`],
    bug:['bug',`<path d="M29 13l-4-6M35 13l4-6M21 29l-9-4M20 37h-10M21 45l-8 5M43 29l9-4M44 37h10M43 45l8 5"/><circle cx="32" cy="18" r="6" fill="${INK}"/><ellipse cx="32" cy="37" rx="12" ry="15" fill="${RED}"/><path d="M32 23v29"/><circle cx="26" cy="33" r="2" fill="${INK}" stroke="none"/><circle cx="38" cy="41" r="2" fill="${INK}" stroke="none"/><circle cx="37" cy="30" r="1.6" fill="${INK}" stroke="none"/>`],
    plant:['植物',`<path d="M32 38V20" stroke="${OLIVE}"/><path d="M32 29c-10 0-14-7-14-14c8 0 14 4 14 14z" fill="${OLIVE}"/><path d="M32 23c1-9 8-14 16-13c0 8-6 13-16 13z" fill="${LIME}"/><path d="M17 37h30v6H17z" fill="${KRAFT}"/><path d="M20 43h24l-3 14H23z" fill="${RED}"/>`],
    noodles:['吃面',`<path d="M36 6l16 24M43 5l12 23" stroke="#b98a4a" stroke-width="3"/><path d="M21 34c0-6 4-7 4-13M29 34c0-6 4-7 4-13M37 34c0-6 4-7 4-13" stroke="#e2b75a" stroke-width="2.6"/><path d="M9 34h46c0 12-10 20-23 20S9 46 9 34z" fill="#fff"/><path d="M15 42h34" stroke="${RED}" stroke-dasharray="0.1 5" stroke-width="3"/>`],
    bus:['公交',`<rect x="12" y="10" width="40" height="40" rx="7" fill="${TEAL}"/><rect x="17" y="16" width="30" height="14" rx="2" fill="#fff"/><path d="M12 35h40"/><circle cx="20" cy="42" r="3" fill="${CREAM}"/><circle cx="44" cy="42" r="3" fill="${CREAM}"/><path d="M18 51v4M46 51v4" stroke-width="5"/>`],
    bike:['骑车',`<circle cx="17" cy="42" r="10" fill="#fff"/><circle cx="47" cy="42" r="10" fill="#fff"/><path d="M17 42l9-16h15l6 16M26 26l7 16h14M22 20h9M41 26l-2-7h6" stroke="${RED}"/><circle cx="33" cy="42" r="2" fill="${INK}" stroke="none"/>`],
    music:['音乐',`<path d="M24 46V17l24-6v30"/><path d="M24 24l24-6" stroke-width="3"/><ellipse cx="19" cy="46" rx="6" ry="4.5" fill="${INK}" transform="rotate(-18 19 46)"/><ellipse cx="43" cy="41" rx="6" ry="4.5" fill="${INK}" transform="rotate(-18 43 41)"/><path d="M8 20q3-3 6 0M52 52q3-3 6 0" stroke="${TEAL}"/>`],
    heart:['心',`<path d="M32 53C14 41 9 31 11 23c2-9 13-11 21-3c8-8 19-6 21 3c2 8-3 18-21 30z" fill="${PINK}"/><path d="M19 24q2-5 7-5" stroke="#fff" stroke-width="2.4"/>`],
    star:['星星',`<path d="M30 7c2 12 6 16 18 18c-12 2-16 6-18 18c-2-12-6-16-18-18c12-2 16-6 18-18z" fill="${CREAM}"/><path d="M50 40c1 5 2 6 6 7c-4 1-5 2-6 7c-1-5-2-6-6-7c4-1 5-2 6-7z" fill="${LIME}"/><path d="M13 49v5M10.5 51.5h5" stroke="${OLIVE}"/>`],
    letter:['来信',`<rect x="9" y="17" width="46" height="32" rx="2.5" fill="#fff"/><path d="M10 19l22 17 22-17"/><path d="M10 48l16-13M54 48L38 35" stroke="${GREY}" stroke-width="1.6"/><rect x="42" y="21" width="8" height="9" fill="${RED}" stroke="none"/>`],
    camera:['拍照',`<path d="M22 19l4-6h12l4 6"/><rect x="9" y="19" width="46" height="31" rx="4" fill="${KRAFT}"/><circle cx="32" cy="35" r="10" fill="#fff"/><circle cx="32" cy="35" r="4.5" fill="${TEAL}"/><rect x="45" y="23" width="6" height="3.5" fill="${RED}" stroke="none"/>`],
  };
  function stickerSvg(name,size){
    const s=STICKERS[name];if(!s)return null;
    const w=document.createElement('div');
    w.innerHTML=`<svg class="stk" data-stk="${name}" viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" stroke="${INK}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${s[1]}</svg>`;
    return w.firstChild;
  }

  /* one journal page written from the admin */
  /* ---------- locks: the keys this tab holds (scope → token from /api/unlock), kept until it closes ---------- */
  const KEYS='techo-keys';
  function keys(){try{return JSON.parse(sessionStorage.getItem(KEYS)||'{}')||{};}catch(e){return {};}}
  function setKeys(k){try{if(Object.keys(k).length)sessionStorage.setItem(KEYS,JSON.stringify(k));else sessionStorage.removeItem(KEYS);}catch(e){}}
  // the note in the head's corner: the page's aside, where it was written and the weather, the year
  function dateHead(dt,aside,en){
    const h=el('header','head');
    const m=el('span','m');m.append(dt.mo+'月',el('br'),MOE[dt.mo-1]);
    const wd=el('span','wd'+(dt.wd===0||dt.wd===6?' we':''));wd.append(el('b',null,WD[dt.wd]),el('i',null,WDE[dt.wd]));
    const note=el('span','note');
    const pw=en?[en.place,en.weather].filter(Boolean).join(' · '):'';
    [aside,pw].filter(Boolean).forEach(t=>note.append(t,el('br')));
    if(!aside&&!pw)note.appendChild(el('br'));
    note.append(String(dt.y));
    if(en&&en.geo){const [la,lo]=en.geo.split(',').map(Number);note.title=Math.abs(la)+'°'+(la<0?'S':'N')+' '+Math.abs(lo)+'°'+(lo<0?'W':'E');}
    h.append(m,el('span','d',String(dt.d)),wd,note);
    return h;
  }
  /* a page behind a lock: only its date, and a sealed envelope asking for the password */
  const SEAL='<svg width="150" height="104" viewBox="0 0 150 104" aria-hidden="true"><rect x="3" y="3" width="144" height="98" rx="4" fill="#fffdf6" stroke="#2a2724" stroke-width="2.4"/><path d="M4 5 75 58 146 5" fill="none" stroke="#b9b3a3" stroke-width="1.6"/><path d="M4 100 60 50M146 100 90 50" fill="none" stroke="#d8d2c2" stroke-width="1.2"/><circle cx="75" cy="58" r="17" fill="#d9573b"/><circle cx="75" cy="58" r="12.5" fill="none" stroke="#fbe3dc" stroke-width="1.2" stroke-dasharray="2 2.4"/><rect x="69" y="56" width="12" height="9" rx="1.6" fill="#fbe3dc"/><path d="M71.5 56v-3a3.5 3.5 0 0 1 7 0v3" fill="none" stroke="#fbe3dc" stroke-width="1.8"/></svg>';
  function lockedPage(en,side){
    const dt=parseDate(en.date)||parseDate(todayStr());
    const book=en.locked==='book';
    const p=el('div','page '+side+' jp locked');
    const b=el('div','body');
    const box=el('div','seal');
    const art=el('div','seal-art');art.innerHTML=SEAL;
    box.append(art,el('div','seal-t',book?'这本手帐上了锁':'这一页上了锁'),
      el('div','seal-s',book?'在封面输入口令，整本都能看':'只给知道口令的人看'));
    const btn=el('button','lockbtn','输入口令');btn.type='button';
    btn.dataset.scope=book?'book':(en.scope||en.id);btn.dataset.date=en.date;
    box.appendChild(btn);b.appendChild(box);
    p.append(dateHead(dt,''),b,el('footer','foot'));
    if(side==='r'){p.appendChild(el('div','tab',String(dt.mo)));p.appendChild(makeCal(dt.y,dt.mo,dt.d));}
    return p;
  }
  /* the password slip: a scrap of paper in the middle of the screen; right → keep the key, reopen the book
     there (the reloaded book asks the Worker for the opened pages) */
  let asking=null;
  function askUnlock(scope,date){
    if(asking)return;
    const back=el('div','lockask-back'),card=el('form','lockask');card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');
    const d=parseDate(date);
    card.append(el('div','la-t','输入口令'),el('div','la-s',scope==='book'?'打开整本手帐':d?('打开 '+d.mo+' 月 '+d.d+' 日 这一页'):'打开这一页'));
    const inp=el('input');inp.type='password';inp.autocomplete='current-password';inp.maxLength=128;inp.setAttribute('aria-label','口令');
    const err=el('div','la-err');err.setAttribute('role','alert');
    const row=el('div','la-row'),ok=el('button','la-ok','打开'),no=el('button','la-no','算了');ok.type='submit';no.type='button';
    row.append(no,ok);card.append(inp,err,row,el('div','la-forget','忘了口令？翻到最后一页写信给我'));back.appendChild(card);document.body.appendChild(back);
    asking=back;
    const close=()=>{back.remove();asking=null;document.removeEventListener('keydown',esc);};
    const esc=e=>{if(e.key==='Escape')close();};
    document.addEventListener('keydown',esc);
    back.addEventListener('pointerdown',e=>{if(e.target===back)close();});
    no.onclick=close;
    card.onsubmit=async e=>{
      e.preventDefault();if(!inp.value)return;
      ok.disabled=true;err.textContent='';
      try{
        const r=await fetch('/api/unlock',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({scope,password:inp.value})});
        const j=await r.json().catch(()=>({}));
        if(!r.ok||!j.token){err.textContent=j.error||'没打开，稍后再试';card.classList.remove('shake');void card.offsetWidth;card.classList.add('shake');inp.select();return;}
        const k=keys();k[scope]=j.token;setKeys(k);
        // reopen at this day (the whole book: where the reader is)
        if(date&&scope!=='book')history.replaceState(null,'',location.pathname+location.search+'#'+date);
        location.reload();
      }catch(x){err.textContent='网络不通，稍后再试';}
      finally{ok.disabled=false;}
    };
    setTimeout(()=>inp.focus(),30);
  }
  document.addEventListener('click',e=>{
    const b=e.target.closest&&e.target.closest('.lockbtn');
    if(b){e.preventDefault();e.stopPropagation();askUnlock(b.dataset.scope,b.dataset.date);}
  },true);
  /* lock again: forget this tab's keys */
  function relock(){setKeys({});history.replaceState(null,'',location.pathname+location.search);location.reload();}

  /* a page's photos: [{key, cap, url}] (url: a photo still being uploaded in the admin); older pages have
     just photoKey / photoCap */
  function photosOf(en){
    if(Array.isArray(en.photos)&&en.photos.length)return en.photos.filter(ph=>ph&&(ph.key||ph.url)).slice(0,3);
    return en.photoKey||en.photoUrl?[{key:en.photoKey,cap:en.photoCap,url:en.photoUrl}]:[];
  }

