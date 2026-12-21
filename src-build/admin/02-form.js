  /* ---------- form ---------- */
  let pvbox=null,pvcap=null,pvAt=0,pvN=1,pvT=0,statusEl=null;
  function status(msg,kind){if(statusEl){statusEl.textContent=msg||'';statusEl.className='status'+(kind?' '+kind:'');}}
  function field(label,key,type,opts){
    opts=opts||{};
    const l=el('label');l.append(label);
    let inp;
    if(type==='textarea'){inp=el('textarea');inp.rows=opts.rows||9;}
    else if(type==='select'){inp=el('select');opts.options.forEach(([v,t])=>{const o=el('option',null,t);o.value=v;inp.appendChild(o);});}
    else{inp=el('input');inp.type=type||'text';}
    inp.id='f-'+key;inp.value=draft[key]||'';
    if(opts.max)inp.maxLength=opts.max;
    if(opts.ph)inp.placeholder=opts.ph;
    const on=()=>{draft[key]=inp.value;changed();};
    inp.addEventListener('input',on);inp.addEventListener('change',on);
    l.appendChild(inp);
    if(opts.hint)l.appendChild(el('span','hintx',opts.hint));
    return l;
  }
  function paintSched(){
    const h=document.getElementById('schedHint');if(!h||!draft)return;
    const future=draft.date&&draft.date>T.todayStr();
    h.hidden=!future;
    if(future)h.textContent=draft.status==='draft'
      ?'日期在未来：存为草稿的话，到了那天也要手动发布；点「发布这一页」就是定时发布，到那天读者才看得到。'
      :'日期在未来：保存后是定时发布，'+draft.date.replace(/-/g,'.')+' 之前读者看不到（主页、分享链接、RSS 都没有），到了那天自己出现。';
  }
  function changed(){
    paintSched();
    // laying a long page out over several takes a moment: not on every keystroke
    clearTimeout(pvT);pvT=setTimeout(drawPreview,150);
    const d=dirty();
    status(d?'有改动还没保存（⌘/Ctrl+S 保存）':'');
    const a=main.querySelector('.actbar');if(a)a.classList.toggle('dirty',!!d);
  }
  const pvFonts=new Set();
  function drawPreview(){
    if(!pvbox||!draft||isSet(sel))return;
    // the page's font (else the book's) is fetched the first time it is wanted, and the preview drawn again once it is there
    const fid=draft.font||settings.bookFont||'';
    if(fid&&!pvFonts.has(fid)){pvFonts.add(fid);const d0=draft;T.useFont(fid).then(()=>{if(draft===d0)drawPreview();});}
    pvbox.textContent='';
    // as it will be in the book: as many pages as it takes, one at a time with ‹ › when there are more
    const ps=T.entryPages(draft,'r');
    pvAt=Math.min(pvAt,ps.length-1);pvN=ps.length;
    pvbox.classList.toggle('turns',pvN>1);pvbox.title=pvN>1?'点左半边上一页，右半边下一页':'';
    ps.forEach((p,i)=>{if(i===pvAt)pvbox.appendChild(p);else p.remove();});
    if(!pvcap)return;
    pvcap.textContent='';
    if(ps.length<2){pvcap.append('预览 · 保存后会按日期排进手帐');return;}
    const chev=d=>'<svg width="8" height="12" viewBox="0 0 8 12" aria-hidden="true"><path d="'+(d<0?'M6 1L1.5 6 6 11':'M2 1l4.5 5L2 11')+'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const go=d=>{const b=el('button','pvgo');b.type='button';b.disabled=pvAt+d<0||pvAt+d>=ps.length;
      b.innerHTML=d<0?chev(d)+'上一页':'下一页'+chev(d);b.onclick=()=>{pvAt+=d;drawPreview();};return b;};
    const at=el('div');at.style.cssText='display:flex;align-items:center;justify-content:center;gap:2px';
    at.append(go(-1),el('span',null,'第 '+(pvAt+1)+' / '+ps.length+' 页'),go(1));
    pvcap.append(at,el('div',null,'一页写不下，接着往后排 · 点页面左右两边也能翻'));
  }
  /* a group of fields: a card with a title. fold: folded away until opened, its title saying what's in it */
  function card(title,nodes,opt){
    opt=opt||{};
    const c=el(opt.fold?'details':'section','card');
    if(opt.fold&&opt.open)c.open=true;
    const h=el(opt.fold?'summary':'h3','ctitle');h.append(title);
    if(opt.sum)h.appendChild(el('span','csum',opt.sum));
    c.appendChild(h);
    if(opt.hint)c.appendChild(el('div','hintx',opt.hint));
    nodes.forEach(n=>{if(n)c.appendChild(n);});
    return c;
  }
  /* the bar at the foot of a form, always in reach: what happened, and what to do (buttons) */
  function actBar(buttons){
    const a=el('div','actbar');a.appendChild(statusEl);buttons.forEach(x=>a.appendChild(x));
    return a;
  }
  /* on a phone the list and a page take turns: this goes back to the list */
  function backBtn(){
    if(backTo){const to=backTo,b=el('button','b small back show','← '+(to==='pages'?'文章管理':'随手记'));b.type='button';b.onclick=()=>select(to);return b;}
    const b=el('button','b small back','← 菜单');b.type='button';b.onclick=()=>select(null);return b;
  }
  function head(title,extra){
    const h=el('div','fhead');h.append(backBtn(),el('h2',null,title));
    if(extra)h.appendChild(extra);
    return h;
  }
  function drawForm(){
    main.textContent='';pvbox=null;pvcap=null;pvAt=0;statusEl=el('div','status');
    document.body.classList.toggle('detail',!!sel);
    if(sel==='jots'){drawJots();return;}
    if(sel==='pages'){drawPages();return;}
    if(!sel||!draft){drawHome();return;}
    const f=el('form','form');f.noValidate=true;
    f.addEventListener('submit',e=>{e.preventDefault();save();});
    if(isSet(sel)){
      f.classList.add('setform');   // settings have no preview beside them: admin.css lays their cards out wide
      const pg=SET_PAGES.find(p=>'set:'+p.key===sel)||SET_PAGES[0];
      // each section a card; the chips at the top go straight to one
      const nav=el('nav','secnav');nav.setAttribute('aria-label','这一部分的设置');
      const SECTS={
        site:()=>['网站','浏览器标签上的标题，和搜索、分享链接里显示的一句介绍。',[
          field('网站标题','siteTitle','text',{max:40}),
          field('一句介绍','siteDesc','text',{max:120})]],
        cover:()=>['封面',null,[
          coverStyleField(),
          field('封面大字','coverTitle','text',{max:16,hint:'第一个「.」会变成绿色的小圆点，比如 cui.log'}),
          field('大字下面的一行','coverSub','text',{max:40}),
          coverStickerField(),
          coverPhotoField()]],
        theme:()=>['主题',null,[themeField()]],
        font:()=>['字体','标题和手写的字用哪一种艺术字体。',[fontField()]],
        paper:()=>['纸张','手帐里每一页纸的纹路和颜色（封面、封底和环衬不变）。',[paperField()]],
        readme:()=>['扉页','翻开封面后第一页的 README。',[
          field('whoami（名字）','readmeName','text',{max:30}),
          field('cat role（在做什么）','readmeRole','text',{max:40}),
          field('ls ~/life（生活里有什么）','readmeLife','text',{max:60}),
          field('从哪天开始记','readmeSince','text',{max:20,ph:'2026-09'}),
          field('小咖旁边那句话','readmeSign','text',{max:30})]],
        back:()=>['封底',null,[
          field('封底大字','backTitle','text',{max:12}),
          field('封底下方小字','backImprint','textarea',{rows:2,max:80,hint:'可以换行'})]],
        lock:()=>['加密','给整本手帐设一个口令（马上生效，不用点保存）。',[lockField('book')]],
        mode:()=>['翻页方式','首页的书怎么翻。',[bookModeField()]],
        weatherdesk:()=>['桌面天气','翻到一页时，书下面的桌面跟着那一页写的天气变。',[deskWeatherField()]],
        samples:()=>['示例页',null,[samplesField()]],
        music:()=>['网易云音乐','日记里的网易云歌曲：正文里单独一行贴歌曲链接，或 ```音乐 卡片里写「网易云: 链接」，就是一个能播的播放器。歌名、封面、歌词和声音从 Meting API 取。',[musicField()]],
        photos:()=>['照片文件夹','新上传的照片放在 R2 的 p/年/月/日/ 里（日期是这一页的日期）。以前传的在 p/ 根下，可以在这里搬进日期文件夹：先预览，再复制，最后清理旧文件。三步都要你点了才会动，复制不会删旧文件，页面在新文件到位之后才改用新地址。',[photoFolderField()]],
        weather:()=>['天气','编辑页「地点和天气」查天气用的。填了和风天气就用和风（和手机天气 App 的说法一样）；没填、或者和风查不到的日子，用 Open-Meteo（中国气象局的模型，免费不用 key）。',[weatherField()]],
        map:()=>['地图','Mapbox：足迹地图页（/map/）、日记页上的小地图、编辑页的选点地图和地名查询。',[mapField()]],
        ai:()=>['AI','写草稿和补全用的模型：「随手记」里的「现在就写一页」、每晚的自动草稿、编辑页的「AI 补全」。只给后台看，不会出现在主页上。',[aiField()]],
        mcp:()=>['MCP','让 AI 客户端（Claude Code、Codex 或任何 MCP 客户端）直接写手帐：一句话让它写一页并发布，还能按主题生成插画带图一起发，也可以列出、修改、发布、删除已有的页。凭一个令牌进门，令牌只在这里生成。',[mcpField()]],
        data:()=>['数据','整本手帐的备份、删掉的页（回收站），和图库里没人用的照片。',[dataField()]],
        contact:()=>['联系方式','显示在「写信给我」那一页。',[
          field('邮箱','email','email',{ph:'you@example.com',max:120}),
          field('GitHub 地址','github','url',{ph:'https://github.com/你的用户名',hint:'要以 https:// 开头',max:200}),
          field('链接上显示的文字（可空）','githubText','text',{ph:'github.com/你的用户名',max:60})]]};
      const cards=pg.parts.map((k,i)=>{
        const [t,hint,nodes]=SECTS[k]();
        const c=card(t,nodes,{hint});c.id='set-'+k;
        const b=el('button','chip on',t);b.type='button';b.onclick=()=>c.scrollIntoView({behavior:'smooth',block:'start'});nav.appendChild(b);
        return c;
      });
      f.append(head('手帐设置 · '+pg.title),el('div','hintx',pg.sum));
      if(cards.length>2)f.appendChild(nav);
      f.append(...cards);
      const s=el('button','b pri','保存设置');s.type='submit';
      f.append(actBar([s]));main.appendChild(f);return;
    }
    const isDraft=draft.status==='draft';
    f.appendChild(head(sel==='new'?'新的一页':isDraft?'草稿':'编辑这一页',
      isDraft?el('span','tagd','草稿 · 主页上看不到'):isScheduled(draft)?el('span','tagd sched',schedTag(draft)+' · 还看不到'):null));
    const r1=el('div','row');r1.append(dateField(),field('页眉小字','aside','text',{ph:'比如：下了一整天雨',max:30}));
    const r2=el('div','row');r2.append(field('标题（手写大字）','title','text',{ph:'今天的标题',max:30,hint:'8 个字以内最好看'}),field('英文小注','latin','text',{ph:'a small note in English',max:60}));
    const r3=el('div','row');r3.append(field('印章（一个字）','stamp','text',{ph:'记',max:2}),
      field('小咖','mood','select',{options:[['mug','醒着'],['sleep','睡着'],['none','不出场']]}));
    const r4=el('div','row');r4.append(field('页脚引文','quote','text',{ph:'一句喜欢的话',max:120}),field('引文出处','quoteSrc','text',{ph:'作者《书名》',max:60}));
    // 上锁: the day's lock (from 随手记), this page's own, or one for a new page
    const locks=[];let locked=false;
    if(sel!=='new'){
      if(dayLocks.has(draft.date)){
        locked=true;
        const n=el('div','lockf');n.appendChild(el('div','hintx','🔒 这一天在随手记里上了锁：这一天的页都要用那个口令打开（这一页若再单独上锁，就用它自己的口令）。'));
        const bar=el('div','bar'),off=el('button','b small warn','取消这一天的锁');off.type='button';
        off.onclick=async()=>{if(busy)return;busy=true;try{await sendJson('PUT','/api/admin/locks/'+encodeURIComponent('d-'+draft.date),{password:null});dayLocks.delete(draft.date);drawList();drawForm();status('这一天不上锁了。','ok');}catch(e){status(e.message||'没有保存成功','err');}finally{busy=false;}};
        bar.appendChild(off);n.appendChild(bar);locks.push(n);
      }
      const en=entries.find(e=>e.id===sel);if(en&&en.locked)locked=true;
      locks.push(lockField(sel));
    }else{locks.push(newLockField());locked=!!newLock;}
    const pw=[draft.place,draft.weather].filter(Boolean).join(' · ');
    const schedHint=el('div','hintx');schedHint.id='schedHint';schedHint.hidden=true;
    f.append(
      card('这一页',[r1,schedHint,r2,suggestField()]),
      card('正文',[mdField()]),
      card('照片',[photoField()]),
      card('插画和小物',[stickerField(),r3,fontRow(),field('贴一张便签（可空）','note','text',{ph:'一句话，像纸条一样贴在正文下面',max:60})]),
      card('页脚引文',[r4],{fold:true,open:!!draft.quote,sum:draft.quote?'「'+([...draft.quote].length>12?[...draft.quote].slice(0,12).join('')+'…':draft.quote)+'」':'可空'}),
      card('地点和天气',[placeField()],{fold:true,open:!!pw,sum:pw||'可空，写在页眉右上角'}),
      card('上锁',locks,{fold:true,open:locked,sum:locked?'🔒 已上锁':'不上锁'}));
    const s=el('button','b pri',isDraft?'发布这一页':sel==='new'?'保存这一页':'保存修改');s.type='button';
    s.onclick=()=>{draft.status='published';save();};
    const s2=el('button','b',isDraft||sel==='new'?'存为草稿':'改回草稿');s2.type='button';s2.prepend(icon('draft'));
    s2.onclick=()=>{draft.status='draft';save();};
    // on a narrow screen the page isn't beside the form: open it big (Techo.reader)
    const see=el('button','b pvbtn','预览');see.type='button';see.prepend(icon('eye'));
    see.onclick=()=>{const ps=T.entryPages(draft,'r');T.reader(ps);ps.forEach(p=>p.remove());};
    // deleting is rare: at the foot of the page, not in the bar
    const danger=el('div','bar danger');
    // a published page's link for sharing: chat apps show its card, title and first words
    const saved=sel!=='new'&&entries.find(e=>e.id===sel);
    if(saved&&saved.status==='published'){
      const url=location.origin+'/p/'+saved.id,sh=el('span','sharelink');
      const cpl=el('span',null,'复制分享链接'),cp=el('button','b small');cp.type='button';cp.append(icon('link'),cpl);
      cp.onclick=()=>{navigator.clipboard.writeText(url).then(()=>{cpl.textContent='已复制';setTimeout(()=>{cpl.textContent='复制分享链接';},1500);},()=>status(url));};
      sh.append(cp,el('span','hintx',isScheduled(saved)?'定时页：'+saved.date.replace(/-/g,'.')+' 之前分享链接是 404，到了那天才能打开':saved.locked||dayLocks.has(saved.date)||bookLocked?'上了锁：分享出去只看得到「上了锁的一页」':url));
      danger.appendChild(sh);
    }
    if(sel!=='new'){
      const del=el('button','b warn small','移到回收站');del.type='button';
      del.onclick=()=>{
        const c=el('span','confirm','移到回收站？之后还能恢复。');
        const yes=el('button','b warn small','移到回收站');yes.type='button';
        const no=el('button','b small','取消');no.type='button';
        c.append(yes,no);del.replaceWith(c);
        no.onclick=()=>c.replaceWith(del);
        yes.onclick=remove;
      };
      danger.appendChild(del);
    }
    f.append(danger,actBar([s,s2,see]));
    const pv=el('div','pv');pvbox=el('div','pvbox');
    // a page that runs on: a press on its left half goes back, on its right half on (not on what's pressed for
    // itself: a button, a link, a card)
    pvbox.addEventListener('click',e=>{
      if(pvN<2||e.target.closest('a,button,input,textarea,select,label,summary,.jticket,.jstack,[role=button]'))return;
      const r=pvbox.getBoundingClientRect(),d=e.clientX<r.left+r.width/2?-1:1;
      if(pvAt+d<0||pvAt+d>=pvN)return;
      pvAt+=d;drawPreview();
    });
    pvcap=el('div','pvcap');
    pv.append(pvbox,pvcap);
    main.append(f,pv);paintSched();drawPreview();fitPreview(pv);
    if(sel==='new')setTimeout(()=>{const t=$('f-title');if(t)t.focus();},0);
  }

  /* The preview is as big as its column and the screen allow: the whole page in view beside the form (it
     stays put as the form scrolls), from half its size up to a little over its own. The column is never
     narrower than 300px: the form gives way first. */
  let pvWatch=null;
  function fitPreview(pv){
    if(pvWatch)pvWatch.disconnect();
    const fit=()=>{
      if(!pv.isConnected)return;
      // all of it on screen before the page is scrolled too: below the header, with its caption under it
      const top=pv.getBoundingClientRect().top+scrollY,w=pv.clientWidth,h=innerHeight-Math.min(top,100)-44;
      const k=Math.max(.5,Math.min(1.25,w/530,h/740));
      pv.style.setProperty('--pvk',k.toFixed(3));
    };
    pvWatch=new ResizeObserver(fit);pvWatch.observe(pv);
    fit();
  }
  addEventListener('resize',()=>{const pv=main.querySelector('.pv');if(pv)fitPreview(pv);});

