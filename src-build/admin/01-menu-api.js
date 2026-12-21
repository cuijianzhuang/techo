/* Admin for the journal: write pages, upload photos to R2, edit contact info. */
(function(){
  "use strict";
  const T=window.Techo,{el}=T;
  const $=id=>document.getElementById(id);
  const main=$('main'),list=$('list');
  let entries=[],settings={},jots=[],bookLocked=false,newLock=null,aiKey={},metingSecret=false;
  const dayLocks=new Set();      // dates locked as a whole day (from 随手记)
  let sel=null;            // entry id | 'new' | 'set:<part>' (SET_PAGES) | 'jots' | 'pages' (文章管理) | null (今天)
  let backTo=null;         // 'pages' | 'jots': the page open was picked there, its back button goes back
  let draft=null;          // working copy of the selected thing
  let base='';             // JSON of draft when loaded, to detect changes
  let busy=false;

  $('today').textContent=T.todayStr().replace(/-/g,'.');

  /* ---------- the menu ---------- */
  // line icons for the menu (constant markup)
  const ICONS={
    home:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/>',
    new:'<path d="M4.5 19.5l1-4.2L16.3 4.5a2 2 0 012.9 0l.3.3a2 2 0 010 2.9L8.7 18.5z"/><path d="M14.5 6.3l3.2 3.2"/>',
    jots:'<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M8 8.5h8M8 12h8M8 15.5h5"/>',
    pages:'<path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11"/><circle cx="4.8" cy="6.5" r=".9"/><circle cx="4.8" cy="12" r=".9"/><circle cx="4.8" cy="17.5" r=".9"/>',
    look:'<path d="M6 3.5h11.5a1 1 0 011 1v15a1 1 0 01-1 1H6a1.5 1.5 0 01-1.5-1.5v-14A1.5 1.5 0 016 3.5z"/><path d="M8 3.5v17M11 8h5"/>',
    read:'<path d="M3 5.5c3-1.2 6-1 9 1v13c-3-2-6-2.2-9-1z"/><path d="M21 5.5c-3-1.2-6-1-9 1v13c3-2 6-2.2 9-1z"/>',
    site:'<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5s1.2-6.2 3.6-8.5z"/>',
    svc:'<path d="M9 3.5v4.5M15 3.5v4.5M6.5 8h11v3a5.5 5.5 0 01-11 0z"/><path d="M12 16.5v4"/>',
    eye:'<path d="M2.8 12S6 5.8 12 5.8 21.2 12 21.2 12 18 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.7"/>',
    draft:'<path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4M9 12.5h6M9 16h4"/>',
    link:'<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0011 18.7l1-1"/>'};
  function icon(k){
    const s=document.createElementNS('http://www.w3.org/2000/svg','svg');
    s.setAttribute('viewBox','0 0 24 24');s.setAttribute('width','18');s.setAttribute('height','18');s.setAttribute('aria-hidden','true');
    s.setAttribute('class','ico');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.6');
    s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');s.innerHTML=ICONS[k];
    return s;
  }
  document.querySelectorAll('.item[data-ico]').forEach(b=>b.prepend(icon(b.dataset.ico)));
  /* 手帐设置 in four parts, each a page of its own: what the journal looks like, how it's read, the site, and
     the services it's plugged into. The parts are the sections (SECTS, in drawForm) */
  const SET_PAGES=[
    {key:'look',title:'外观',sum:'主题 · 封面 · 纸张 · 字体 · 扉页 · 封底',parts:['theme','cover','paper','font','readme','back']},
    {key:'read',title:'阅读',sum:'翻页方式 · 桌面天气 · 示例页 · 加密',parts:['mode','weatherdesk','samples','lock']},
    {key:'site',title:'站点',sum:'标题和介绍 · 联系方式 · 数据',parts:['site','contact','data']},
    {key:'svc',title:'接入服务',sum:'网易云音乐 · 天气 · 地图 · AI · MCP · 照片文件夹',parts:['music','weather','map','ai','mcp','photos']}];
  const isSet=v=>typeof v==='string'&&v.startsWith('set:');
  SET_PAGES.forEach(pg=>{
    const b=el('button','item mi');b.type='button';b.dataset.set=pg.key;
    b.append(icon(pg.key),el('b',null,pg.title),el('span',null,pg.sum));
    b.onclick=()=>select('set:'+pg.key);$('setnav').appendChild(b);
  });

  /* ---------- API ---------- */
  async function api(path,opt){
    const r=await fetch(path,Object.assign({credentials:'same-origin',headers:{accept:'application/json'}},opt||{}));
    let body=null;try{body=await r.json();}catch(e){}
    if(r.status===401){gate();throw new Error('需要登录');}
    if(!r.ok)throw new Error((body&&body.error)||('请求失败（'+r.status+'）'));
    return body;
  }
  const LOGIN_MSG={denied:'这个 GitHub 账号没有权限。',cancelled:'登录取消了。',expired:'登录超时了，再点一次。',failed:'GitHub 登录没成功，稍后再试。'};
  // read ?login=… (set by the GitHub callback) once, then drop it so a reload doesn't repeat the message
  const loginWhy=new URLSearchParams(location.search).get('login');
  if(location.search)history.replaceState(null,'',location.pathname);
  function gate(){
    $('gate').hidden=false;$('logout').hidden=true;
    if(loginWhy&&LOGIN_MSG[loginWhy])$('gateMsg').textContent=LOGIN_MSG[loginWhy];
    $('gateDate').textContent=T.todayStr().replace(/-/g,'.');
    document.body.classList.add('gated');
    // the journal's own name, as on its cover (settings are public)
    fetch('/api/settings').then(r=>r.ok?r.json():null).then(d=>{
      const t=d&&d.settings&&d.settings.coverTitle;if(!t)return;
      const n=$('gateName'),i=t.indexOf('.');n.textContent='';
      if(i<0)n.textContent=t;else n.append(t.slice(0,i),el('b',null,'.'),t.slice(i+1));
    }).catch(()=>{});
  }
  $('logout').onclick=async()=>{try{await api('/api/admin/logout',{method:'POST'});}catch(e){}location.reload();};
  const sendJson=(method,path,obj)=>api(path,{method,headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify(obj)});

  /* ---------- the menu's list: the few pages written last (all of them: 文章管理) ---------- */
  const RECENT=6;
  const plain=en=>[en.title,en.latin,en.aside,en.body,en.note,en.place,en.weather,en.quote,en.date,en.date.replace(/-0?/g,'/')].join('\n').toLowerCase();
  const lockNote=en=>en.locked?'🔒 单独上锁':dayLocks.has(en.date)?'🔒 这一天上锁':'';
  /* a scheduled page: published, but dated after today — the reader sees it when its day comes */
  const isScheduled=en=>en.status==='published'&&en.date>T.todayStr();
  const schedTag=en=>'定时 · '+en.date.slice(5).replace('-','-')+' 发布';
  function drawList(){
    list.textContent='';
    const nd=entries.filter(e=>e.status==='draft').length;
    $('pagesSum').textContent=entries.length?'共 '+entries.length+' 页'+(nd?' · 草稿 '+nd:''):'搜索 · 筛选 · 批量发布';
    const recent=T.sortEntries(entries).reverse().slice(0,RECENT);
    if(!recent.length)list.appendChild(el('div','lempty','还没有写过。点上面「新写一页」开始。'));
    recent.forEach(en=>{
      const d=T.parseDate(en.date);
      const it=el('button','item'+(en.status==='draft'?' draft':''));it.type='button';it.dataset.id=en.id;
      it.setAttribute('aria-current',sel===en.id?'true':'false');
      const t=el('b',null,en.title||'（无题）');
      if(en.status==='draft')t.appendChild(el('em','tag','草稿'));
      else if(isScheduled(en))t.appendChild(el('em','tag sched',schedTag(en)));
      it.append(t,el('span',null,[d?d.mo+'/'+d.d:en.date,lockNote(en)].filter(Boolean).join(' · ')));
      (en.stickers||[]).slice(0,2).forEach(k=>{const g=T.stickerSvg(k,18);if(g){g.classList.add('lstk');it.appendChild(g);}});
      it.onclick=()=>select(en.id);
      list.appendChild(it);
    });
    // a page further back, open: 文章管理 is where it came from
    const older=sel&&entries.some(e=>e.id===sel)&&!recent.some(e=>e.id===sel);
    $('homeBtn').setAttribute('aria-current',sel===null?'true':'false');
    $('newBtn').setAttribute('aria-current',sel==='new'?'true':'false');
    $('jotsBtn').setAttribute('aria-current',sel==='jots'||(older&&backTo==='jots')?'true':'false');
    $('pagesBtn').setAttribute('aria-current',sel==='pages'||(older&&backTo!=='jots')?'true':'false');
    document.querySelectorAll('#setnav .item').forEach(b=>b.setAttribute('aria-current',sel==='set:'+b.dataset.set?'true':'false'));
  }
  $('homeBtn').onclick=()=>select(null);
  $('newBtn').onclick=()=>select('new');
  $('jotsBtn').onclick=()=>select('jots');
  $('pagesBtn').onclick=()=>select('pages');

  const dirty=()=>draft&&JSON.stringify(stripLocal(draft))!==base;
  function stripLocal(d){
    const c=Object.assign({},d);delete c.photoUrl;
    // photos being uploaded carry a local preview url: not part of the page
    if(Array.isArray(c.photos))c.photos=c.photos.map(p=>({key:p.key,cap:p.cap||''}));
    return c;
  }

  /* switching away from unsaved changes asks first, inline */
  function select(id,force){
    if(busy)return;
    // the settings' parts are one set of settings: going from one to another keeps what's been changed
    const across=isSet(id)&&isSet(sel);
    if(!force&&dirty()&&id!==sel&&!across){
      const box=main.querySelector('.unsaved');if(box)box.remove();
      const u=el('div','unsaved');u.append('这一页有改动还没保存。');
      const sv=el('button','b small pri','保存');sv.type='button';sv.onclick=async()=>{if(await save())select(id,true);};
      const ds=el('button','b small','放弃改动');ds.type='button';ds.onclick=()=>select(id,true);
      const st=el('button','b small','继续编辑');st.type='button';st.onclick=()=>u.remove();
      u.append(sv,ds,st);
      const f=main.querySelector('.form');(f||main).prepend(u);
      return;
    }
    backTo=(sel==='pages'||sel==='jots')&&entries.find(e=>e.id===id)?sel:null;
    sel=id;
    if(across){drawList();drawForm();changed();if(matchMedia('(max-width:700px)').matches)window.scrollTo(0,0);return;}
    if(isSet(id)){draft=Object.assign({},settings);}
    else if(id==='jots'||id==='pages'){draft=null;}
    else if(id==='new'){newLock=null;draft={date:T.todayStr(),title:'',latin:'',stamp:'',aside:'',body:'',note:'',mood:'mug',quote:'',quoteSrc:'',photoKey:'',photoCap:'',photos:[],place:'',geo:'',weather:'',font:'',stickers:[],status:'published'};}
    else{const en=entries.find(e=>e.id===id);draft=en?Object.assign({},en,{photos:(en.photos||[]).map(p=>Object.assign({},p))}):null;}
    base=draft?JSON.stringify(stripLocal(draft)):'';
    drawList();drawForm();
    // a phone shows one thing at a time: start it from the top
    if(matchMedia('(max-width:700px)').matches)window.scrollTo(0,0);
  }

