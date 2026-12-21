  /* ---------- 地点和天气: where the page was written, and that day's weather ----------
     "获取" asks the browser where it is, names the place (BigDataCloud) and looks up the page's date at those
     coordinates (Open-Meteo: forecast for the last three months and the next two weeks, the archive before
     that). Both are free and need no key; they're called from this page only. Coordinates are kept to two
     decimals (about a kilometre): the book is public. All three can be typed or cleared by hand. */
  const WMO={0:'晴',1:'晴间多云',2:'多云',3:'阴',45:'雾',48:'雾凇',51:'毛毛雨',53:'毛毛雨',55:'毛毛雨',56:'冻毛毛雨',57:'冻毛毛雨',
    61:'小雨',63:'中雨',65:'大雨',66:'冻雨',67:'冻雨',71:'小雪',73:'中雪',75:'大雪',77:'雪粒',80:'阵雨',81:'阵雨',82:'强阵雨',
    85:'阵雪',86:'阵雪',95:'雷阵雨',96:'雷阵雨伴冰雹',99:'雷阵雨伴冰雹'};
  /* Open-Meteo's code for a day is the worst hour of it: an hour of drizzle at 3 a.m. makes a sunny day "毛毛雨".
     So the day is read the way a Chinese forecast says it, from its hours: the morning (6–13) and the afternoon
     and evening (14–21) each by what most of it was — rain or snow only when it came down for two hours or more
     (how much, by the national 12-hour amounts: 小雨 under 5 mm, 中雨 under 15, 大雨 under 30, then 暴雨),
     otherwise by the clouds (under 35% 晴, under 75% 多云, else 阴), fog when it lay three hours — and "X转Y"
     when the two differ. */
  function halfDay(hs){
    const wet=hs.filter(h=>h.code>=51&&(h.mm>=.1||h.code>=95)),n=hs.length||1;
    if(wet.length>=2){
      const mm=wet.reduce((a,h)=>a+h.mm,0),snow=wet.filter(h=>h.code>=71&&h.code<=77||h.code>=85&&h.code<=86).length*2>wet.length;
      if(wet.some(h=>h.code>=95))return '雷阵雨';
      if(snow)return mm<2.5?'小雪':mm<5?'中雪':mm<10?'大雪':'暴雪';
      if(wet.every(h=>h.code<=57)&&mm<1)return '毛毛雨';
      const shower=wet.filter(h=>h.code>=80).length*2>wet.length;
      return mm<5?(shower?'阵雨':'小雨'):mm<15?'中雨':mm<30?'大雨':'暴雨';
    }
    if(hs.filter(h=>h.code===45||h.code===48).length>=3)return '雾';
    const cc=hs.reduce((a,h)=>a+h.cloud,0)/n;
    return cc<35?'晴':cc<75?'多云':'阴';
  }
  /* a day's weather: 和风天气 through the Worker when it has a key (today, the week ahead, the last ten days);
     else, or when it can't say, Open-Meteo — the China Meteorological Administration's model (CMA GRAPES) for
     the days it has, its usual models for the rest, the archive (ERA5) for long ago */
  let qwSaid='';   // why 和风天气 didn't answer the last time (shown with Open-Meteo's answer)
  const wxNote=()=>qwSaid?'（和风天气：'+qwSaid+'，这次用的 Open-Meteo）':'';
  async function weatherOn(date,lat,lon){
    qwSaid='';
    try{
      const r=await fetch('/api/admin/weather?date='+date+'&lat='+lat+'&lon='+lon,{credentials:'same-origin'});
      const j=await r.json().catch(()=>({}));
      if(r.ok&&j.weather)return j.weather;
      if(!j.off)qwSaid=j.error||('和风天气 '+r.status);
    }catch(e){qwSaid='和风天气连不上';}
    return openMeteo(date,lat,lon);
  }
  async function openMeteo(date,lat,lon){
    const days=(Date.parse(date+'T00:00:00Z')-Date.parse(T.todayStr()+'T00:00:00Z'))/864e5;
    if(days>15)throw new Error('太远的日子还查不到天气');
    const host=days<-85?'https://archive-api.open-meteo.com/v1/archive':'https://api.open-meteo.com/v1/forecast';
    const ask=async model=>{
      const u=host+'?latitude='+lat+'&longitude='+lon+'&hourly=weather_code,precipitation,cloud_cover&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&start_date='+date+'&end_date='+date+(model?'&models='+model:'');
      const r=await fetch(u);if(!r.ok)throw new Error('天气没查到（'+r.status+'）');
      const j=await r.json(),d=j.daily||{};
      if(!d.weather_code||d.weather_code[0]==null||d.temperature_2m_max[0]==null)throw new Error('那一天的天气还没有');
      return j;
    };
    const j=days<-85?await ask(''):await ask('cma_grapes_global').catch(()=>ask(''));
    const d=j.daily,code=d.weather_code[0];
    const lo=Math.round(d.temperature_2m_min[0]),hi=Math.round(d.temperature_2m_max[0]);
    let say=WMO[code]||'—';
    const h=j.hourly||{},hours=(h.time||[]).map((t,i)=>({at:+t.slice(11,13),code:h.weather_code[i],mm:h.precipitation&&h.precipitation[i]||0,cloud:h.cloud_cover&&h.cloud_cover[i]||0})).filter(x=>x.code!=null);
    if(hours.length>=20){
      const am=halfDay(hours.filter(x=>x.at>=6&&x.at<=13)),pm=halfDay(hours.filter(x=>x.at>=14&&x.at<=21));
      say=am===pm?am:am+'转'+pm;
    }
    return say+' '+(lo===hi?hi:lo+'~'+hi)+'°';
  }
  // a place's name, "城市 · 附近": from Mapbox when there's a token (streets and landmarks, in Chinese), else
  // from BigDataCloud (free, no key)
  async function placeAt(lat,lon){
    if(settings.mapboxToken){
      try{
        const r=await fetch('https://api.mapbox.com/search/geocode/v6/reverse?longitude='+lon+'&latitude='+lat+'&language=zh&limit=1&access_token='+encodeURIComponent(settings.mapboxToken));
        const f=r.ok&&((await r.json()).features||[])[0];
        const c=f&&f.properties&&f.properties.context||{},nm=x=>(x&&x.name||'').trim();
        const city=(nm(c.place)||nm(c.region)||nm(c.country)).replace(/市$/,'');
        const near=(nm(c.locality)||nm(c.neighborhood)||nm(c.street)).replace(/(街道|镇|乡)$/,'');
        const name=city&&near&&near!==city?city+' · '+near:city||near;
        if(name)return [...name].slice(0,30).join('');
      }catch(e){/* fall back */}
    }
    const r=await fetch('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude='+lat+'&longitude='+lon+'&localityLanguage=zh');
    if(!r.ok)return '';
    const j=await r.json();
    const city=(j.city||j.principalSubdivision||j.countryName||'').replace(/市$/,''),near=(j.locality||'').replace(/(街道|镇|乡)$/,'');
    return [...(city&&near&&near!==city?city+' · '+near:city||near)].slice(0,30).join('');
  }
  const here=()=>new Promise((res,rej)=>{
    if(!navigator.geolocation)return rej(new Error('这个浏览器拿不到位置'));
    navigator.geolocation.getCurrentPosition(p=>res([+p.coords.latitude.toFixed(2),+p.coords.longitude.toFixed(2)]),
      e=>rej(new Error(e.code===1?'没有允许获取位置（浏览器地址栏里可以打开）':'位置没拿到，稍后再试')),{enableHighAccuracy:false,timeout:12000,maximumAge:6e5});
  });
  function placeField(){
    const wrap=el('div','placefield');
    const h=el('div','hintx');h.style.cssText='font:500 12px/1.2 var(--print);margin-bottom:5px';h.textContent='写在页眉右上角。';
    const row=el('div','row');row.append(field('地点','place','text',{ph:'上海 · 徐汇',max:30}),field('天气','weather','text',{ph:'多云 18~25°',max:20}));
    const r2=el('div','row place-row');
    r2.appendChild(field('坐标（纬度,经度）','geo','text',{ph:'31.23,121.47',max:24}));
    const acts=el('div','photo-actions');
    const go=el('button','b small','📍 获取位置和天气');go.type='button';
    const wx=el('button','b small','按坐标查天气');wx.type='button';
    acts.append(go,wx);r2.appendChild(acts);
    // 在地图上选: a Mapbox map under the coordinates; a click or dragging the pin sets them, the place and that
    // day's weather
    const pickBox=el('div','mappick');pickBox.hidden=true;
    if(settings.mapboxToken){
      const mp=el('button','b small','🗺 在地图上选');mp.type='button';acts.appendChild(mp);
      let map=null,pin=null;
      mp.onclick=async()=>{
        pickBox.hidden=!pickBox.hidden;mp.setAttribute('aria-pressed',String(!pickBox.hidden));
        if(pickBox.hidden||map)return;
        try{
          const gl=await T.mapbox(settings.mapboxToken),c=coords();
          map=new gl.Map({container:pickBox,style:'mapbox://styles/mapbox/streets-v12',center:c?[c[1],c[0]]:[116.4,35],zoom:c?11:3.2,language:'zh-Hans'});
          map.addControl(new gl.NavigationControl({showCompass:false}),'top-right');
          pin=new gl.Marker({color:'#d9573b',draggable:true});
          if(c)pin.setLngLat([c[1],c[0]]).addTo(map);
          const pick=ll=>run(mp,async()=>{
            pin.setLngLat(ll).addTo(map);
            const la=+ll.lat.toFixed(2),lo=+ll.lng.toFixed(2);set('geo',la+','+lo);
            const [name,w]=await Promise.all([placeAt(ll.lat,ll.lng).catch(()=>''),weatherOn(draft.date,la,lo).catch(()=>'')]);
            if(name)set('place',name);if(w)set('weather',w);
            status('已按地图上的位置填好'+(name?'地点':'坐标')+(w?'和天气':'')+'，记得保存。'+wxNote(),'ok');
          });
          map.on('click',e=>pick(e.lngLat));
          pin.on('dragend',()=>pick(pin.getLngLat()));
        }catch(e){pickBox.hidden=true;status(e.message,'err');}
      };
    }
    const set=(k,v)=>{draft[k]=v;const i=$('f-'+k);if(i)i.value=v;};
    const coords=()=>{const m=/^\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*$/.exec(draft.geo||'');return m?[+m[1],+m[2]]:null;};
    async function run(btn,fn){
      const t=btn.textContent;btn.disabled=true;btn.textContent='查询中……';
      try{await fn();changed();}catch(e){status(e.message||'没查到','err');}
      finally{btn.disabled=false;btn.textContent=t;}
    }
    go.onclick=()=>run(go,async()=>{
      status('正在获取位置……');
      const [la,lo]=await here();set('geo',la+','+lo);
      const [name,w]=await Promise.all([placeAt(la,lo).catch(()=>''),weatherOn(draft.date,la,lo).catch(e=>{status(e.message,'err');return '';})]);
      if(name)set('place',name);if(w)set('weather',w);
      if(w)status('已填好地点和天气，记得保存。'+wxNote(),'ok');
    });
    wx.onclick=()=>run(wx,async()=>{
      const c=coords();if(!c)throw new Error('先填坐标，或者点「获取位置和天气」');
      if(!T.parseDate(draft.date))throw new Error('先填日期');
      set('weather',await weatherOn(draft.date,c[0],c[1]));status('已按坐标查到 '+draft.date+' 的天气，记得保存。'+wxNote(),'ok');
    });
    wrap.append(h,row,r2,pickBox,el('span','hintx','坐标只保留两位小数（大约 1 公里），因为手帐是公开的。天气按这一页的日期查。'));
    return wrap;
  }

  /* 账单 / 机票 / 车票 templates for the toolbar, dated today */
  const TICKET_TPL={
    receipt:()=>{const d=T.parseDate(T.todayStr());return '```账单\n# 今日账单\n> 慢慢花，好好记\n日期: '+d.y+'年'+d.mo+'月'+d.d+'日\n---\n= 合计: ¥128.00\n---\n* 早餐: ¥18.00\n- 豆浆油条: ¥8.00\n- 茶叶蛋: ¥10.00\n* 午饭: ¥45.00\n* 电影: ¥65.00\n---\n> 谢谢惠顾\n```';},
    flight:()=>{const d=T.parseDate(T.todayStr());return '```机票\n航空: 中国国际航空\n航班: CA933\n从: PEK 北京首都\n到: CDG 巴黎戴高乐\n日期: '+d.mo+'月'+d.d+'日\n起飞: 13:30\n到达: 18:40\n登机口: E12\n座位: 32K\n舱位: 经济舱\n乘客: XIAO/KA\n```';},
    book:()=>'```书籍\n书名: 百年孤独\n作者: 加西亚·马尔克斯\n出版社: 南海出版公司\n进度: 132/360\n评分: 4.5\n书摘: 划线的那一句，抄在这里\n```',
    film:()=>'```影视\n片名: 千与千寻\n年份: 2001\n导演: 宫崎骏\n类型: 动画 / 奇幻\n评分: 9.4\n简介: 一两句写这部片讲了什么\n短评: 看完想说的一句话\n```',
    cinema:()=>{const d=T.parseDate(T.todayStr());return '```电影票\n片名: 千与千寻\n类型: 电影\n日期: '+d.mo+'月'+d.d+'日\n场次: 19:30\n影院: 万达影城\n影厅: 6号厅\n座位: 7排8座\n评分: 5\n短评: 看完想说的一句话\n```';},
    music:()=>'```音乐\n歌名: 晴天\n歌手: 周杰伦\n专辑: 叶惠美\n时长: 4:29\n听到: 1:48\n评分: 5\n歌词: 循环了一晚上的那一句\n```',
    train:()=>{const d=T.parseDate(T.todayStr());return '```车票\n车次: G1\n从: 北京南 Beijingnan\n到: 上海虹桥 Shanghaihongqiao\n日期: '+d.y+'年'+String(d.mo).padStart(2,'0')+'月'+String(d.d).padStart(2,'0')+'日\n发车: 09:00\n车厢: 05\n座位: 12A\n席别: 二等座\n票价: ¥553.0\n乘客: 小咖\n检票: A12\n```';},
  };

  /* ---------- 正文: a Markdown editor ----------
     A toolbar for the marks the page understands (render.js bodyBlocks), ⌘/Ctrl+B / I / K, and Enter carrying
     a list, checklist or quote on to the next line (Enter on an empty item ends it). Edits go through
     insertText, so ⌘/Ctrl+Z undoes them. The page beside the form is the preview. */
  /* a NetEase song → its id: a link or an id here; the app's short links (163cn.tv) through the Worker */
  async function songId(v){
    const id=T.neteaseId(v)||T.neteaseId((/https?:\/\/(?:y\.)?music\.163\.com\/\S+/.exec(v)||[''])[0]);
    if(id)return id;
    return (await sendJson('POST','/api/admin/netease',{q:v})).id;
  }
  function mdField(){
    const wrap=el('div','mdfield');
    const lab=el('label','sr',null);lab.textContent='正文';lab.htmlFor='f-body';
    const ta=el('textarea');ta.id='f-body';ta.rows=12;ta.maxLength=8000;ta.value=draft.body||'';ta.spellcheck=false;
    const on=()=>{draft.body=ta.value;changed();};
    ta.addEventListener('input',on);
    // replace [a, b) with text, then select [sa, sb) (offsets from a)
    function put(a,b,text,sa,sb){
      ta.focus();ta.setSelectionRange(a,b);
      if(!document.execCommand||!document.execCommand('insertText',false,text)){ta.setRangeText(text,a,b,'end');on();}
      ta.setSelectionRange(a+(sa==null?text.length:sa),a+(sb==null?(sa==null?text.length:sa):sb));
    }
    const sel=()=>[ta.selectionStart,ta.selectionEnd,ta.value];
    function wrapWith(pre,post,ph){
      const [a,b,v]=sel(),t=v.slice(a,b)||ph;
      put(a,b,pre+t+post,pre.length,pre.length+t.length);
    }
    // every line the selection touches gets the mark (or loses it, if they all have it)
    function lines(mark){
      const [a,b,v]=sel(),s0=v.lastIndexOf('\n',a-1)+1;let e0=v.indexOf('\n',b);if(e0<0)e0=v.length;
      const ls=v.slice(s0,e0).split('\n');
      const pre=i=>typeof mark==='function'?mark(i):mark;
      const has=ls.every((l,i)=>l.startsWith(pre(i)));
      const out=ls.map((l,i)=>has?l.slice(pre(i).length):pre(i)+l.replace(/^(\s*([-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?|#{1,3}\s+))/,'')).join('\n');
      put(s0,e0,out,out.length,out.length);
    }
    // a piece on lines of its own
    function block(text,sa,sb){
      const [a,b,v]=sel(),before=a>0&&v[a-1]!=='\n'?'\n':'',after=v[b]&&v[b]!=='\n'?'\n':'';
      put(a,b,before+text+after,before.length+(sa==null?text.length:sa),before.length+(sb==null?text.length:sb));
    }
    function heading(){
      const [a,,v]=sel(),s0=v.lastIndexOf('\n',a-1)+1,m=/^(#{1,3})\s+/.exec(v.slice(s0));
      const n=m?m[1].length%3+1:1,cut=m?m[0].length:0;
      put(s0,s0+cut,(m&&m[1].length===3)?'':'#'.repeat(n)+' ');
    }
    const TOOLS=[
      ['B','粗体（⌘/Ctrl+B）',()=>wrapWith('**','**','粗体'),'b'],
      ['I','强调（⌘/Ctrl+I）',()=>wrapWith('*','*','强调'),'i'],
      ['S','删除线',()=>wrapWith('~~','~~','划掉'),'s'],
      ['H','标题（再点换大小）',heading,'h'],
      ['▰','荧光笔重点',()=>wrapWith('==','==','重点'),'hl'],
      ['•','列表',()=>lines('- ')],
      ['1.','编号',()=>lines(i=>(i+1)+'. ')],
      ['☐','清单',()=>lines('- [ ] ')],
      ['❝','便签 / 引用',()=>lines('> ')],
      ['</>','代码',()=>{const [a,b,v]=sel();if(v.slice(a,b).includes('\n')||a===b)block('```\n'+(v.slice(a,b)||'代码')+'\n```',4,4+(v.slice(a,b)||'代码').length);else wrapWith('`','`','代码');}],
      ['🔗','链接（⌘/Ctrl+K）',()=>{const [a,b,v]=sel(),t=v.slice(a,b)||'文字';put(a,b,'['+t+'](https://)',t.length+3,t.length+11);}],
      ['—','分隔线',()=>block('---')],
      ['▦','漫画格',()=>block('@09:00 做什么：说的话 #laptop',7,14)],
      ['⤓','换页：后面的字从下一页写起',()=>block('+++\n')],   // the caret on the line after, ready to write on
    ];
    const bar=el('div','mdbar');bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','正文格式');
    // in groups: the words, the lines, what goes between, and (below) what's stuck on
    const GROUP=new Set([5,10]),sep=()=>{const x=el('span','mdsep');x.setAttribute('aria-hidden','true');bar.appendChild(x);};
    TOOLS.forEach(([t,title,fn,cls],i)=>{
      if(GROUP.has(i))sep();
      const b=el('button','mdb'+(cls?' mdb-'+cls:''),t);b.type='button';b.title=title;b.setAttribute('aria-label',title);
      b.addEventListener('mousedown',e=>e.preventDefault());   // keep the selection in the text
      b.onclick=fn;bar.appendChild(b);
    });
    sep();
    // 📎 贴一张: 账单 / 机票 / 车票 / 书籍 / 影视 / 音乐, each a filled-in example to write over (render.js TICKETS)
    {
      const wrap=el('span','mdstick'),b=el('button','mdb','📎 贴一张');b.type='button';b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded','false');
      b.title='贴一张：账单、机票、车票、书籍、影视、音乐';
      const menu=el('div','mdpop');menu.setAttribute('role','menu');menu.hidden=true;
      const close=()=>{menu.hidden=true;b.setAttribute('aria-expanded','false');};
      [['🧾','账单','receipt'],['✈️','机票','flight'],['🚄','车票','train'],['🎟️','电影票','cinema'],['📖','书籍','book'],['🎬','影视','film'],['🎵','音乐','music']].forEach(([i,n,k])=>{
        const o=el('button',null,i+' '+n);o.type='button';o.setAttribute('role','menuitem');
        o.addEventListener('mousedown',e=>e.preventDefault());
        o.onclick=()=>{close();block(TICKET_TPL[k]());};
        menu.appendChild(o);
      });
      // 贴页: the cards written after it on a page of their own
      {const o=el('button',null,'📌 贴页');o.type='button';o.setAttribute('role','menuitem');o.title='下面的卡片单独贴一页';
        o.addEventListener('mousedown',e=>e.preventDefault());o.onclick=()=>{close();block('+++ 贴页\n');};menu.appendChild(o);}
      b.addEventListener('mousedown',e=>e.preventDefault());
      b.onclick=()=>{menu.hidden=!menu.hidden;b.setAttribute('aria-expanded',String(!menu.hidden));};
      document.addEventListener('click',e=>{if(!wrap.contains(e.target))close();});
      wrap.addEventListener('keydown',e=>{if(e.key==='Escape'){close();b.focus();}});
      wrap.append(b,menu);bar.appendChild(wrap);
    }
    // 🎵 网易云: a song's link (or the app's 分享 text, or its id) → its link on a line of its own, which the page
    // shows as a player (render.js neteaseLine). The song is looked up (Meting) to show which it is first
    {
      const wrap=el('span','mdstick'),b=el('button','mdb','🎵 网易云');b.type='button';b.title='贴一首网易云的歌：页上是一个能播的播放器';
      const pane=el('div','mdpop mdlook');pane.hidden=true;
      const q=el('input');q.type='text';q.placeholder='网易云歌曲链接、分享的文字，或歌曲 ID';q.setAttribute('aria-label','网易云歌曲');
      const go=el('button','b small pri','贴上');go.type='button';
      const card=el('label','check1'),cb=el('input');cb.type='checkbox';card.append(cb,el('span',null,'做成音乐卡片（可以再写评分、听到哪、一句歌词）'));
      const say=el('div','hintx');
      const row=el('div','mdlook-row');row.append(q,go);pane.append(row,card,say);
      const close=()=>{pane.hidden=true;};
      async function add(){
        const v=q.value.trim();if(!v){q.focus();return;}
        go.disabled=true;say.textContent='正在认……';
        try{
          const id=await songId(v);
          const link='https://music.163.com/song?id='+id;
          const x=await T.meting(id).catch(()=>null);
          close();q.value='';
          block(cb.checked?['```音乐','网易云: '+link,'评分:','听到:','歌词:','```'].join('\n'):link+'\n');
          status(x?'已贴上「'+x.title+'」'+(x.artist?' — '+x.artist:'')+(x.url?'。':'，不过'+(x.why||'这首歌放不了')+'。'):'已贴上。现在取不到这首歌的信息（Meting 接口或这首歌放不了），页上会显示成灰的，先到「手帐设置 → 接入服务 → 网易云音乐」看看 Meting 接口填了没有、通不通。',x?'ok':'err');
        }catch(e){say.textContent=e.message||'没认出来';}
        finally{go.disabled=false;}
      }
      go.onclick=add;q.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();add();}if(e.key==='Escape')close();});
      b.addEventListener('mousedown',e=>e.preventDefault());
      b.onclick=()=>{pane.hidden=!pane.hidden;if(!pane.hidden){say.textContent='在网易云 App 里点「分享 → 复制链接」，贴到这里。直接把链接粘进正文也行。';setTimeout(()=>q.focus(),0);}};
      document.addEventListener('click',e=>{if(!wrap.contains(e.target))close();});
      wrap.append(b,pane);bar.appendChild(wrap);
    }
    // a NetEase song pasted into the words (the link, or the app's whole 分享 text): its link on a line of its own
    ta.addEventListener('paste',e=>{
      const v=(e.clipboardData&&e.clipboardData.getData('text/plain')||'').trim();
      if(!v||v.includes('\n')||!/163cn\.(tv|link)\/|music\.163\.com\/\S*song/.test(v)||/^\[.*\]\(/.test(v))return;
      e.preventDefault();
      songId(v).then(id=>{block('https://music.163.com/song?id='+id+'\n');status('贴成了网易云播放器（页上能播）。','ok');},
        ()=>{const [a,b2]=sel();put(a,b2,v);});
    });
    // 🔍 NeoDB: a name, an ISBN or a link (NeoDB's, or a page NeoDB knows: Goodreads, IMDb, Spotify, …) → NeoDB
    // (the Worker asks) → pick one → its card, the cover kept in R2
    {
      const wrap=el('span','mdstick'),b=el('button','mdb','🔍 NeoDB');b.type='button';b.title='从 NeoDB 填：搜书名 / 片名 / 专辑，或贴链接';
      const pane=el('div','mdpop mdlook');pane.hidden=true;
      const kind=el('select');[['book','书籍'],['film','影视'],['music','音乐']].forEach(([v,n])=>{const o=el('option',null,n);o.value=v;kind.appendChild(o);});
      const q=el('input');q.type='text';q.placeholder='书名 / 片名 / 专辑名 / ISBN，或 NeoDB 链接';
      const go=el('button','b small pri','查找');go.type='button';
      const say=el('div','hintx'),list=el('div','mdlook-list');
      const row=el('div','mdlook-row');row.append(kind,q,go);pane.append(row,say,list);
      const close=()=>{pane.hidden=true;};
      const line=(k,v)=>v?k+': '+String(v).replace(/\s*\n\s*/g,' '):'';
      const blockFor=(it,cover)=>{
        const r=it.rating!=null?it.rating:'';
        const L=it.kind==='book'?['```书籍',line('书名',it.title),line('作者',it.author),line('出版社',it.publisher),line('ISBN',it.isbn),line('封面',cover),line('评分',r&&r+'/10'),'进度:','书摘:']
          :it.kind==='film'?['```影视',line('片名',it.title),line('年份',it.year),line('导演',it.director),line('主演',it.cast),line('类型',[it.series&&'剧集',it.genre].filter(Boolean).join(' / ')),line('评分',r),line('简介',it.brief),line('海报',cover),'短评:']
          :['```音乐',line('歌名',it.title),line('歌手',it.artist),line('专辑',it.title),line('封面',cover),line('评分',r&&r+'/10'),'歌词:'];
        return L.filter(Boolean).concat('```').join('\n');
      };
      async function pick(it){
        say.textContent='正在把封面存下来……';
        let cover='';
        if(it.cover){try{cover=(await api('/api/admin/cover',{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({url:it.cover})})).key;}catch(e){cover=it.cover;}}
        close();block(blockFor(it,cover));status('已填好「'+it.title+'」，其余的自己写。','ok');
      }
      async function find(){
        const v=q.value.trim();if(!v){q.focus();return;}
        go.disabled=true;say.textContent='查找中……';list.textContent='';
        try{
          const r=await api('/api/admin/lookup',{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({q:v,kind:kind.value})});
          if(r.pending){say.textContent=r.message;return;}
          say.textContent=r.items.length?'选一个：':'没找到，换个名字，或贴 NeoDB 上的链接试试。';
          r.items.forEach(it=>{
            const o=el('button','mdlook-item');o.type='button';
            if(it.cover){const i=el('img');i.src=it.cover;i.alt='';i.referrerPolicy='no-referrer';i.loading='lazy';o.appendChild(i);}else o.appendChild(el('span','mdlook-noimg'));
            const t=el('span');t.append(el('b',null,it.title+(it.year?'（'+it.year+'）':'')),el('small',null,[it.author||it.director||it.artist,it.rating!=null&&'★ '+it.rating].filter(Boolean).join(' · ')));
            o.appendChild(t);o.onclick=()=>pick(it);list.appendChild(o);
          });
        }catch(e){say.textContent=e.message||'没查到';}
        finally{go.disabled=false;}
      }
      go.onclick=find;q.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();find();}if(e.key==='Escape')close();});
      b.addEventListener('mousedown',e=>e.preventDefault());
      b.onclick=()=>{pane.hidden=!pane.hidden;if(!pane.hidden){say.textContent='搜名字，或贴 NeoDB 上这一条的链接（最准）。数据来自 neodb.social，书还会查 Open Library。';setTimeout(()=>q.focus(),0);}};
      document.addEventListener('click',e=>{if(!wrap.contains(e.target))close();});
      wrap.append(b,pane);bar.appendChild(wrap);
    }
    ta.addEventListener('keydown',e=>{
      const mod=e.metaKey||e.ctrlKey;
      if(mod&&!e.shiftKey&&!e.altKey){
        const k=e.key.toLowerCase(),t=k==='b'?TOOLS[0]:k==='i'?TOOLS[1]:k==='k'?TOOLS[10]:null;
        if(t){e.preventDefault();t[2]();}
        return;
      }
      if(e.key!=='Enter'||e.shiftKey||e.isComposing||e.keyCode===229||ta.selectionStart!==ta.selectionEnd)return;
      const v=ta.value,a=ta.selectionStart,s0=v.lastIndexOf('\n',a-1)+1;
      const m=/^(\s*)([-*+] \[[ xX]\] |[-*+] |(\d+)([.)]) |> )(.*)$/.exec(v.slice(s0,a));
      if(!m)return;
      e.preventDefault();
      if(!m[5].trim()){put(s0,a,'');return;}          // an empty item: the list ends here
      const next=m[3]?(+m[3]+1)+m[4]+' ':m[2].replace(/\[[xX]\]/,'[ ]');
      put(a,a,'\n'+m[1]+next);
    });
    const help=el('details','mdhelp');
    help.appendChild(el('summary',null,'能写的格式'));
    const rows=[['**粗体**  *强调*  ~~划掉~~  ==重点==  `代码`','[文字](https://…) 是链接'],
      ['# 大标题  ## 中标题  ### 小标题','--- 一条虚线'],
      ['- 列表 / 1. 编号','- [ ] 没做完 / - [x] 做完了（红叉）'],
      ['> 一句话','贴一张胶带便签'],
      ['```↵ 代码 ↵```','一块深色代码'],
      ['@09:10 站会：今天修什么？ #laptop','漫画格：时间 · 在做什么、对话气泡、小插画（相邻几行排成一条）'],
      ['空一行','分段；段落里换行就是换行'],
      ['+++','换页：后面的从下一页写起（一页写不下时也会自动接到下一页）'],
      ['+++ 贴页','后面的卡片（到下一个 +++ 为止）单独贴一页：原样大小，歪一点、压一个角；多了一起缩小，还放不下就平分到几页。「📎 贴一张」菜单里的「📌 贴页」会插入它'],
      ['```账单 … ```','一张小票：# 标题、> 小字、--- 虚线、= 合计: ¥、* 分组: ¥、- 明细: ¥'],
      ['```机票 … ```','登机牌：航空、航班、从、到、日期、起飞、到达、登机口、座位、舱位、乘客'],
      ['```车票 … ```','火车票：车次、从、到、日期、发车、车厢、座位、席别、票价、乘客、检票'],
      ['```书籍 … ```','一本书：封面、书名、作者、出版社、进度（132/360 或 65% 或 读完）、评分（4.5）、书摘、状态'],
      ['```电影票 … ```','电影票（剧集也行）：片名、类型、日期、场次、影院 / 平台、影厅、座位、集数、导演、主演、评分、短评'],
      ['```影视 … ```','一部片：海报、片名、年份、导演、主演、类型、集数、评分（9.4）、简介、短评、状态（看过 / 在追）'],
      ['```音乐 … ```','一张唱片：封面、歌名、歌手、专辑、时长、听到（1:48）、评分、歌词；写「网易云: 歌曲链接」就能播放'],
      ['https://music.163.com/song?id=…','单独一行的网易云歌曲链接：一个能播的播放器（直接粘贴链接或 App 分享的文字就行，「🎵 网易云」也可以）'],
      ['连着写几张','叠成一沓，每张露出上面一条；点露出的那条，它就翻到最上面（右上角 1/3 是第几张）'],
      ['封面: / 海报:','图片地址（https://…），或「🔍 NeoDB」存下来的图']];
    const tb=el('table');rows.forEach(([a,b])=>{const tr=el('tr');tr.append(el('td',null,a),el('td',null,b));tb.appendChild(tr);});
    help.appendChild(tb);
    help.appendChild(el('div','hintx','漫画格里 # 后面写小插画的名字：'+T.stickerList.map(x=>x.key+' '+x.label).join(' · ')));
    wrap.append(lab,bar,ta,el('span','hintx','没有照片时大约 250 字写满一页；写不下会接到下一页（续页），单独一行 +++ 可以自己换页。'),help);
    return wrap;
  }

