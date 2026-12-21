  /* The journal's settings the pages are drawn with (loadBook sets them; the admin's preview too). */
  let site={};
  function useSite(s){site=s||{};registerFonts(site.customFonts);}
  /* Mapbox (手帐设置 → 地图): the GL library, loaded once when a map is wanted, and the little map on a
     page (a Static Images API picture, pinned where the page was written). Nothing without a token. */
  const MAPBOX_GL='https://api.mapbox.com/mapbox-gl-js/v3.31.0/';
  let glReady=null;
  function mapbox(token){
    if(!token)return Promise.reject(new Error('还没有配置 Mapbox token'));
    if(!glReady)glReady=new Promise((res,rej)=>{
      const css=document.createElement('link');css.rel='stylesheet';css.href=MAPBOX_GL+'mapbox-gl.css';document.head.appendChild(css);
      const s=document.createElement('script');s.src=MAPBOX_GL+'mapbox-gl.js';
      s.onload=()=>window.mapboxgl?res(window.mapboxgl):rej(new Error('Mapbox 没加载上'));
      s.onerror=()=>{glReady=null;rej(new Error('Mapbox 没加载上（网络？）'));};
      document.head.appendChild(s);
    });
    return glReady.then(gl=>{gl.accessToken=token;return gl;});
  }
  const night=()=>document.documentElement.getAttribute('data-theme')==='dark';
  /* 夜间书页: data-theme="dark" darkens the paper (paper.css). It follows the system's dark mode, unless the
     reader has chosen day or night with the nav's ☾/☀ (kept in this browser, 'techo-theme'; choosing what
     the system says goes back to following it), or the journal says off (then the paper stays as by day and
     there's no switch). data-theme="light" keeps even the desk light when the system is dark. A change while
     reading: the pages follow; the 'techo-theme' event tells a book to redraw. */
  const THEME_KEY='techo-theme';
  const themePref=()=>{try{const v=localStorage.getItem(THEME_KEY);return v==='dark'||v==='light'?v:null;}catch(e){return null;}};
  const sysDark=()=>!!(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches);
  let themeWatch=null,themeSite={};
  function applyTheme(){
    const root=document.documentElement,off=themeSite.nightPaper==='off',p=off?null:themePref(),sys=sysDark();
    const dark=p?p==='dark':!off&&sys,was=night();
    const attr=dark?'dark':p==='light'&&sys?'light':null;
    if(attr)root.setAttribute('data-theme',attr);else root.removeAttribute('data-theme');
    if(dark!==was){
      // the little maps on the pages: the map of the other hour
      document.querySelectorAll('.jmap img').forEach(i=>{i.src=i.src.replace(/\/(light|dark)-v11\//,'/'+mapStyle()+'/');});
      document.dispatchEvent(new Event('techo-theme'));
    }
    return dark!==was;
  }
  function nightTheme(S){
    themeSite=S||{};applyTheme();
    const mq=window.matchMedia&&matchMedia('(prefers-color-scheme: dark)');
    if(mq&&mq.addEventListener&&!themeWatch){themeWatch=()=>applyTheme();mq.addEventListener('change',themeWatch);}
  }
  const SUN=svg16('<circle cx="8" cy="8" r="3.1" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 1.2v1.7M8 13.1v1.7M1.2 8h1.7M13.1 8h1.7M3.2 3.2l1.2 1.2M11.6 11.6l1.2 1.2M3.2 12.8l1.2-1.2M11.6 4.4l1.2-1.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',16);
  const MOON=svg16('<path d="M13.4 10.2A5.9 5.9 0 0 1 5.8 2.6a5.9 5.9 0 1 0 7.6 7.6Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',16);
  // ☾ / ☀: night or day for this reader (none when the journal has 夜间书页 off)
  function themeButton(cls){
    if(themeSite.nightPaper==='off')return null;
    const b=el('button',cls||'arrow theme');b.type='button';
    const paint=()=>{const d=night();b.innerHTML=d?SUN:MOON;const t=d?'换成白天的纸':'换成夜间的纸';b.setAttribute('aria-label',t);b.title=t;};
    b.onclick=()=>{
      const want=night()?'light':'dark';
      try{if((want==='dark')===sysDark())localStorage.removeItem(THEME_KEY);else localStorage.setItem(THEME_KEY,want);}catch(e){}
      themeSwitch(b,()=>{applyTheme();paint();const i=b.querySelector('svg');if(i)i.classList.add('th-in');});
    };
    document.addEventListener('techo-theme',paint);
    paint();return b;
  }
  /* The switch, animated: the other hour spreads out from the button in a widening circle, like a lamp
     switched on or off (a view transition, the new page itself in the circle); where there are none, or the
     page is WebGL, the colours ease across; with reduced motion, it's simply done. The icon turns as it
     changes. */
  const THEME_CSS='::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}'+
    '::view-transition-new(root){z-index:2}::view-transition-old(root){z-index:1}'+
    '.th-in{animation:th-in .55s cubic-bezier(.3,1.4,.5,1) both}@keyframes th-in{from{transform:rotate(-100deg) scale(.3);opacity:0}}'+
    'html.th-fade,html.th-fade *{transition:background-color .45s ease,color .45s ease,border-color .45s ease,fill .45s ease,stroke .45s ease!important}'+
    '@media (prefers-reduced-motion:reduce){.th-in{animation:none}}';
  function themeSwitch(from,change){
    if(!document.getElementById('th-css')){const st=document.createElement('style');st.id='th-css';st.textContent=THEME_CSS;document.head.appendChild(st);}
    const root=document.documentElement;
    if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches){change();return;}
    const r=from.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    const R=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
    // The 3D book can't be pictured by a view transition (its live pages are 3D-transformed over a WebGL
    // canvas, which the snapshot misses), nor can a Mapbox map (/map/, WebGL too): there the colours ease
    // across where they are, nothing laid over the book or the map meanwhile.
    const live=document.body.classList.contains('is-3d')||document.querySelector('.mapboxgl-canvas');
    if(live||!document.startViewTransition){
      root.classList.add('th-fade');change();
      clearTimeout(themeSwitch.t);themeSwitch.t=setTimeout(()=>root.classList.remove('th-fade'),500);
      return;
    }
    const vt=document.startViewTransition(change);
    vt.ready.then(()=>{
      root.animate({clipPath:['circle(0px at '+x+'px '+y+'px)','circle('+R+'px at '+x+'px '+y+'px)']},
        {duration:650,easing:'cubic-bezier(.45,0,.2,1)',pseudoElement:'::view-transition-new(root)'});
    }).catch(()=>{});
  }
  const mapStyle=()=>night()?'dark-v11':'light-v11';
  function geoOf(en){const m=/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec((en&&en.geo)||'');return m?[+m[1],+m[2]]:null;}
  function staticMap(la,lo,w,h,zoom){
    return 'https://api.mapbox.com/styles/v1/mapbox/'+mapStyle()+'/static/pin-s+d9573b('+lo+','+la+')/'+lo+','+la+','+(zoom||12)+',0/'+w+'x'+h+'@2x?logo=false&attribution=false&access_token='+encodeURIComponent(site.mapboxToken);
  }
  // the little map on a page: a snapshot taped on like a photo, the place under it (and whose map it is)
  function pageMap(en){
    const g=geoOf(en);
    if(!g||!site.mapboxToken||site.mapOnPage==='hide')return null;
    const f=el('figure','jph jmap'),img=el('img');
    img.alt=en.place?'地图：'+en.place:'地图';img.decoding='async';img.loading='lazy';img.src=staticMap(g[0],g[1],180,135);
    f.append(el('div','tape'),img,el('figcaption','cap',en.place||''),el('small','jmap-by','© Mapbox © OSM'));
    f.style.setProperty('--tilt','2.5deg');
    return f;
  }

  /* the cover styles (手帐设置 → 封面款式): a cv-<key> class on the covers and endpapers, their colours in
     book-extra.css. slate is the built-in one (no class). */
  const COVERS={slate:'石板青布面',kraft:'牛皮纸',leather:'黑皮烫金',linen:'米白亚麻',wine:'酒红绒面',starry:'星夜',monet:'睡莲',ukiyoe:'浮世绘',news:'旧报纸'};
  function coverStyle(node,key){
    Object.keys(COVERS).forEach(k=>node.classList.remove('cv-'+k));
    if(COVERS[key]&&key!=='slate')node.classList.add('cv-'+key);
  }
  /* the paper (手帐设置 → 纸张): its pattern (pp-<key>) and colour (pt-<key>), in book-extra.css. 方格 and
     米白 are the built-in ones (no class). */
  const PAPERS={grid:'方格',lined:'横线',dots:'点阵',plain:'空白',strokes:'笔触',dabs:'涟漪',waves:'青海波',columns:'分栏'};
  const TONES={cream:'米白',white:'雪白',aged:'旧黄',mint:'薄荷',sunflower:'向日葵',lily:'睡莲',washi:'和纸',newsprint:'新闻纸'};
  /* ---------- fonts ----------
     A font is a pair: the face of the big title (--title) and of the handwriting (--hand). The book has one
     (settings.bookFont) and a page may have its own (entry.font); FONT_IDS in src/entries.ts is this list's ids
     (a test keeps them in step). 'default' is what the book has always worn, set in :root by techo.css, so it
     needs no override. Google's faces are loaded when first wanted (useFont), not all up front; an uploaded font
     (u-<uuid>, settings.customFonts) is a @font-face on /font/…. */
  const FONT_TAIL='"Kaiti SC","STKaiti","KaiTi",cursive',SERIF_TAIL='"Songti SC","STSong","SimSun",serif';
  const FONTS=[
    {id:'default',name:'龙藏体 · 马善政',hand:'Long Cang',title:'Ma Shan Zheng'},
    {id:'mashan',name:'马善政',hand:'Ma Shan Zheng',title:'Ma Shan Zheng'},
    {id:'zhimang',name:'志莽行书',hand:'Zhi Mang Xing',title:'Zhi Mang Xing',g:'Zhi+Mang+Xing'},
    {id:'liujian',name:'流江毛草',hand:'Liu Jian Mao Cao',title:'Liu Jian Mao Cao',g:'Liu+Jian+Mao+Cao'},
    {id:'kuaile',name:'站酷快乐体',hand:'ZCOOL KuaiLe',title:'ZCOOL KuaiLe',g:'ZCOOL+KuaiLe'},
    {id:'xiaowei',name:'站酷小薇',hand:'ZCOOL XiaoWei',title:'ZCOOL XiaoWei',g:'ZCOOL+XiaoWei'},
    {id:'huangyou',name:'黄油体 · 龙藏体',hand:'Long Cang',title:'ZCOOL QingKe HuangYou',g:'ZCOOL+QingKe+HuangYou'},
    {id:'vangogh',name:'梵高 · 流江毛草',hand:'Long Cang',title:'Liu Jian Mao Cao',g:'Liu+Jian+Mao+Cao'},
    {id:'songti',name:'思源宋体',hand:'Noto Serif SC',title:'Noto Serif SC',g:'Noto+Serif+SC:wght@500;700',serif:true}
  ];
  const customFonts=new Map();   // u-<uuid> → {id,name,family,url}: the uploaded ones (registerFonts)
  const fontOf=id=>FONTS.find(f=>f.id===id)||customFonts.get(id)||null;
  const faceStack=(fam,serif)=>'"'+fam+'",'+(serif?SERIF_TAIL:'"Long Cang","Ma Shan Zheng",'+FONT_TAIL);
  /** {hand,title}: the two CSS font-family lists for a font id, or null for an id nobody knows */
  function fontVars(id){
    const f=fontOf(id);if(!f)return null;
    if(f.url){const s=faceStack(f.family);return{hand:s,title:s};}
    return{hand:faceStack(f.hand,f.serif),title:faceStack(f.title,f.serif)};
  }
  const fontLoads=new Map();
  /** load a font's faces (once); resolves when they are there, or after a moment if the network isn't */
  function useFont(id){
    const f=fontOf(id);if(!f||(!f.g&&!f.url))return Promise.resolve();
    if(!fontLoads.has(id))fontLoads.set(id,new Promise(res=>{
      setTimeout(res,2500);
      if(f.url){
        const st=document.createElement('style');
        st.textContent='@font-face{font-family:"'+f.family+'";src:url("'+f.url+'");font-display:swap}';
        document.head.appendChild(st);
        if(document.fonts&&document.fonts.load)document.fonts.load('16px "'+f.family+'"').then(()=>res(),()=>res());else res();
        return;
      }
      const l=document.createElement('link');l.rel='stylesheet';l.href='https://fonts.googleapis.com/css2?family='+f.g+'&display=swap';
      l.onload=l.onerror=()=>res();
      document.head.appendChild(l);
    }));
    return fontLoads.get(id);
  }
  /** the node writes in font `id` ('' = as its surroundings do) */
  function fontStyle(node,id){
    const v=id&&fontVars(id);
    if(v){node.style.setProperty('--hand',v.hand);node.style.setProperty('--title',v.title);}
    else{node.style.removeProperty('--hand');node.style.removeProperty('--title');}
  }
  /** the book's own font (手帐设置 → 字体) for everything on the page that isn't a diary page: the cover, the
      contents, the timeline… Called next to nightTheme by every page a reader sees. */
  function applyBookFont(S){
    registerFonts(S&&S.customFonts);
    const id=(S&&S.bookFont)||'default';
    fontStyle(document.documentElement,id==='default'?'':id);
    return useFont(id);
  }
  /** the uploaded fonts, as {id,name,family,url} */
  const customFontList=()=>[...customFonts.values()];
  /** upload list → the registry (settings.customFonts is JSON: [{id,name,key}]) */
  function registerFonts(json){
    let list=[];try{list=JSON.parse(json||'[]');}catch(e){}
    customFonts.clear();
    (Array.isArray(list)?list:[]).forEach(u=>{
      if(u&&/^u-[0-9a-f-]{36}$/.test(u.id)&&/^fonts\/[0-9a-f-]{36}\.(woff2|woff|ttf|otf)$/.test(u.key||''))
        customFonts.set(u.id,{id:u.id,name:String(u.name||'字体'),family:'techo-'+u.id,url:'/font/'+u.key.slice(6)});
    });
  }

  function paperStyle(node,pattern,tone){
    Object.keys(PAPERS).forEach(k=>node.classList.remove('pp-'+k));
    Object.keys(TONES).forEach(k=>node.classList.remove('pt-'+k));
    if(PAPERS[pattern]&&pattern!=='grid')node.classList.add('pp-'+pattern);
    if(TONES[tone]&&tone!=='cream')node.classList.add('pt-'+tone);
  }
  /* 分享 a diary page: its link for sharing (/p/<id>: chat apps show its card, title and first words), by the
     phone's share sheet, else copied. say(text) shows how it went, say() puts the button back. */
  const sharable=nodes=>nodes.find(n=>n&&n.dataset&&n.dataset.id&&n.classList.contains('jp')&&!n.classList.contains('locked'))||null;
  async function sharePage(node,say){
    const url=location.origin+'/p/'+node.dataset.id,h=node.querySelector('h2,.jcont'),title=h?h.textContent:document.title;
    if(navigator.share){try{await navigator.share({title,url});}catch(e){}return;}
    try{await navigator.clipboard.writeText(url);say('已复制链接');}catch(e){say(url);}
    setTimeout(()=>say(),1800);
  }
  // the nav's 分享: the diary page in view (on the cover, the timeline, a sample page … there's none: greyed)
  function shareButton(pages){
    const b=el('button','arrow share');b.type='button';
    const icon=SHARE_ICON;b.innerHTML=icon;
    b.setAttribute('aria-label','分享这一页');b.title='分享这一页（发到微信、Telegram 会带预览卡片）';
    b.sync=()=>{b.disabled=!sharable(pages());};
    b.onclick=()=>{const n=sharable(pages());if(n)sharePage(n,t=>{if(t){b.textContent=t;b.classList.add('said');}else{b.innerHTML=icon;b.classList.remove('said');}});};
    return b;
  }
  function readerButton(pages){
    const b=el('button','arrow zoomin');b.type='button';
    b.innerHTML='<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.8" cy="6.8" r="4.9" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.4 10.4 14.5 14.5M4.6 6.8h4.4M6.8 4.6v4.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
    b.setAttribute('aria-label','放大看这一页');b.title='放大看这一页';b.setAttribute('aria-haspopup','dialog');
    b.onclick=()=>reader(pages());
    return b;
  }

