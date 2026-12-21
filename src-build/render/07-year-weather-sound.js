  /* ---------- a square a day (the year in review, the admin's writing calendar) ----------
     perDay: Map 'YYYY-MM-DD' → pages. A column a week, Monday on top, from the week of `from` to `to`; darker for
     more pages (one hue, light to dark: four steps and empty). opts.href(day) makes a day with pages a link,
     opts.pick(day) a button; hovering or focusing one says how many pages and when. Its styles come with it. */
  let dayGridStyled=false;
  function dayGridStyle(){
    if(dayGridStyled)return;dayGridStyled=true;
    const st=document.createElement('style');
    st.textContent=[
      '.dg{--dg0:rgba(90,84,76,.09);--dg1:#d2d996;--dg2:#bcc66f;--dg3:#93a136;--dg4:#66741c;--dg-ink:#6d6a63;--dg-tip:#2a2724;--dg-tipink:#f4f1e8;position:relative}',
      '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .dg{--dg0:rgba(235,230,218,.07);--dg1:#3a4120;--dg2:#5b6826;--dg3:#8a9a33;--dg4:#c0cf62;--dg-ink:#9c988f;--dg-tip:#ebe6da;--dg-tipink:#1e1f22}}',
      ':root[data-theme="dark"] .dg{--dg0:rgba(235,230,218,.07);--dg1:#3a4120;--dg2:#5b6826;--dg3:#8a9a33;--dg4:#c0cf62;--dg-ink:#9c988f;--dg-tip:#ebe6da;--dg-tipink:#1e1f22}',
      /* the admin stays on its light desk whatever the system's mode */
      ':root body.admin .dg{--dg0:rgba(90,84,76,.09);--dg1:#d2d996;--dg2:#bcc66f;--dg3:#93a136;--dg4:#66741c;--dg-ink:#6d6a63;--dg-tip:#2a2724;--dg-tipink:#f4f1e8}',
      '.dg-scroll{overflow-x:auto;padding:2px 0 4px}',
      '.dg-weeks{display:grid;grid-auto-flow:column;grid-template-rows:14px repeat(7,12px);gap:3px;width:max-content}',
      '.dg-wd{grid-column:1;color:var(--dg-ink);font:400 10px/12px "Noto Sans SC",system-ui,sans-serif;text-align:right;padding-right:4px}',
      '.dg-mo{grid-row:1;color:var(--dg-ink);font:400 10px/12px "Noto Sans SC",system-ui,sans-serif;white-space:nowrap}',
      '.dg-day{appearance:none;border:0;padding:0;margin:0;display:block;width:12px;height:12px;border-radius:3px;background:var(--dg0)}',
      '.dg-day.l1{background:var(--dg1)}.dg-day.l2{background:var(--dg2)}.dg-day.l3{background:var(--dg3)}.dg-day.l4{background:var(--dg4)}',
      '.dg-day.now{box-shadow:inset 0 0 0 1.5px var(--dg-ink)}',
      'a.dg-day,button.dg-day{cursor:pointer}',
      'a.dg-day:hover,a.dg-day:focus-visible,button.dg-day:hover,button.dg-day:focus-visible{outline:2px solid var(--dg-ink);outline-offset:1px}',
      '.dg-legend{display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-top:8px;color:var(--dg-ink);font:400 11px/1.3 "Noto Sans SC",system-ui,sans-serif}',
      '.dg-legend i{display:inline-block;width:11px;height:11px;border-radius:3px}',
      '.dg-tip{position:absolute;z-index:5;padding:5px 9px;border-radius:6px;pointer-events:none;white-space:nowrap;background:var(--dg-tip);color:var(--dg-tipink);font:400 12px/1.4 "Noto Sans SC",system-ui,sans-serif}',
      '.dg-tip b{font-weight:600}',
    ].join('\n');
    document.head.appendChild(st);
  }
  function dayGrid(perDay,from,to,opts){
    opts=opts||{};dayGridStyle();
    const pad=n=>String(n).padStart(2,'0'),day=t=>t.getUTCFullYear()+'-'+pad(t.getUTCMonth()+1)+'-'+pad(t.getUTCDate());
    const a=Date.parse(from+'T00:00:00Z'),b=Date.parse(to+'T00:00:00Z');
    const lead=(new Date(a).getUTCDay()+6)%7,count=Math.round((b-a)/864e5)+1,weeks=Math.ceil((lead+count)/7);
    const box=el('div','dg'),scroll=el('div','dg-scroll'),grid=el('div','dg-weeks');
    grid.style.gridTemplateColumns='auto repeat('+weeks+',12px)';
    grid.appendChild(el('span'));
    ['一','','三','','五','',''].forEach((w,i)=>{const s=el('span','dg-wd',w);s.style.gridRow=String(i+2);grid.appendChild(s);});
    const tip=el('div','dg-tip');tip.hidden=true;tip.setAttribute('role','status');
    const show=(c,parts)=>{
      tip.textContent='';tip.append(el('b',null,parts[0]),' · '+parts[1]);tip.hidden=false;
      const r=c.getBoundingClientRect(),br=box.getBoundingClientRect();
      tip.style.left=Math.max(0,Math.min(br.width-tip.offsetWidth,r.left-br.left+r.width/2-tip.offsetWidth/2))+'px';
      tip.style.top=(r.top-br.top-tip.offsetHeight-6)+'px';
    };
    const hide=()=>{tip.hidden=true;};
    const today=todayStr();
    for(let i=0;i<count;i++){
      const t=new Date(a+i*864e5),d=day(t),col=Math.floor((lead+i)/7)+2,row=(lead+i)%7+2,n=perDay.get(d)||0;
      // a month's name over the week its first day is in (and over the first week, when it starts mid-month)
      if(t.getUTCDate()===1||(i===0&&t.getUTCDate()<=21)){const m=el('span','dg-mo',(t.getUTCMonth()+1)+'月');m.style.gridColumn=col+' / span 3';grid.appendChild(m);}
      const lvl=Math.min(n,4),when=(t.getUTCMonth()+1)+'月'+t.getUTCDate()+'日 周'+WD[t.getUTCDay()];
      const c=el(n&&opts.href?'a':n&&opts.pick?'button':'span','dg-day'+(lvl?' l'+lvl:'')+(d===today?' now':''));
      c.style.gridColumn=String(col);c.style.gridRow=String(row);
      c.setAttribute('aria-label',when+(n?'，写了 '+n+' 页':'，没写'));
      if(n&&opts.href)c.href=opts.href(d);
      if(n&&opts.pick){c.type='button';c.onclick=()=>opts.pick(d);}
      if(!n)c.setAttribute('aria-hidden','true');
      const parts=[n?n+' 页':'没写',when];
      c.addEventListener('pointerenter',()=>show(c,parts));c.addEventListener('focus',()=>show(c,parts));
      c.addEventListener('pointerleave',hide);c.addEventListener('blur',hide);
      grid.appendChild(c);
    }
    scroll.appendChild(grid);
    const lg=el('div','dg-legend');lg.append('少');
    [0,1,2,3,4].forEach(i=>{const s=el('i');s.style.background='var(--dg'+i+')';s.title=['没写','1 页','2 页','3 页','4 页及以上'][i];lg.appendChild(s);});
    lg.append('多'+(opts.note?'　·　'+opts.note:''));
    box.append(scroll,lg,tip);
    // a long stretch opens at its end (today), not its start
    if(opts.endFirst)requestAnimationFrame(()=>{scroll.scrollLeft=scroll.scrollWidth;});
    return box;
  }
  /** runs of days written on, one after another: {longest:{len,from,to}, current: the run that ends today or
      yesterday (0 when neither was written on)} */
  function dayRuns(days,today){
    const no=d=>Math.round(Date.parse(d+'T00:00:00Z')/864e5),sorted=[...new Set(days)].sort();
    let best={len:0,from:'',to:''},run=null;
    sorted.forEach(d=>{if(run&&no(d)===no(run.to)+1){run.to=d;run.len++;}else run={len:1,from:d,to:d};if(run.len>best.len)best={...run};});
    const t=no(today),cur=run&&(no(run.to)===t||no(run.to)===t-1)?run.len:0;
    return {longest:best,current:cur};
  }

  /* ---------- the desk's weather (手帐设置 → 阅读 → 桌面天气) ----------
     The desk around the book takes the weather of the diary page open on it, as written on that page (多云转小雨
     15~25°): rain falls, snow drifts, a warm light for sun, cloud shadows passing, a haze of fog; a storm flashes
     now and then. Faint, behind the book; still when the system asks for less motion. */
  /** what a page's weather is, as one of storm / snow / rain / fog / cloud / sun (the worst of a day that changes:
      多云转小雨 is rain), or '' */
  function weatherKind(text){
    const s=String(text||'');
    if(!s.trim())return '';
    if(/雪|冰雹|霰|snow|sleet/i.test(s))return 'snow';
    if(/雷|暴雨|大暴雨|台风|storm|thunder/i.test(s))return 'storm';
    if(/雨|drizzle|rain|shower/i.test(s))return 'rain';
    if(/雾|霾|沙|尘|fog|haze|mist|dust/i.test(s))return 'fog';
    if(/多云|阴|云|overcast|cloud/i.test(s))return 'cloud';
    if(/晴|sun|clear/i.test(s))return 'sun';
    return '';
  }
  /** the layer behind the book; .set(text) changes it (crossfading), .set('') clears it. Off: does nothing. */
  function deskWeather(S){
    const on=!S||S.deskWeather!=='off';
    let layer=null,now='';
    const make=()=>{
      layer=el('div','wx');layer.setAttribute('aria-hidden','true');
      ['storm','snow','rain','fog','cloud','sun'].forEach(k=>layer.appendChild(el('div','wx-'+k)));
      document.body.appendChild(layer);
    };
    return {
      set(text){
        if(!on)return;
        const k=weatherKind(text);
        if(k===now)return;
        now=k;if(!layer)make();
        layer.dataset.wx=k;
      },
      kind:()=>now,
    };
  }
  /* ---------- page sounds, for both books ----------
     Synthesised with WebAudio (no files to load): a paper rustle as a sheet turns and a soft flap as it lands;
     a heavier swing and a low thump for a cover. Silent until the reader first touches the page (browsers
     only allow audio after a gesture). Muted or not is remembered in localStorage, the same for both books. */
  const sound=(()=>{
    const KEY='techo-sound';
    let ctx=null,noise=null,master=null,on=true;
    try{on=localStorage.getItem(KEY)!=='off';}catch(e){}
    function audio(){
      if(ctx)return ctx;
      const AC=window.AudioContext||window.webkitAudioContext;
      if(!AC)return null;
      ctx=new AC();
      master=ctx.createGain();master.gain.value=.9;master.connect(ctx.destination);
      // two seconds of soft (pinkish) noise, reused by every sound
      const len=ctx.sampleRate*2;noise=ctx.createBuffer(1,len,ctx.sampleRate);
      const d=noise.getChannelData(0);let b0=0,b1=0,b2=0;
      for(let i=0;i<len;i++){
        const w=Math.random()*2-1;
        b0=.997*b0+w*.029;b1=.985*b1+w*.032;b2=.95*b2+w*.048;
        d[i]=(b0+b1+b2+w*.05)*.9;
      }
      return ctx;
    }
    // call from a user gesture: creates / resumes the audio context
    function unlock(){if(!on)return;const c=audio();if(c&&c.state==='suspended')c.resume().catch(()=>{});}
    const soundOn=()=>on;
    function setSound(v){on=v;try{localStorage.setItem(KEY,v?'on':'off');}catch(e){}if(v)unlock();}
    function burst(t0,dur,o){
      const src=ctx.createBufferSource();src.buffer=noise;
      src.playbackRate.value=.9+Math.random()*.2;
      const f=ctx.createBiquadFilter();f.type=o.type||'bandpass';f.Q.value=o.q==null?.9:o.q;
      f.frequency.setValueAtTime(o.f0,t0);f.frequency.exponentialRampToValueAtTime(o.f1,t0+dur);
      const g=ctx.createGain(),at=o.at==null?.2:o.at;
      g.gain.setValueAtTime(.0001,t0);
      g.gain.exponentialRampToValueAtTime(o.peak,t0+dur*at);
      g.gain.exponentialRampToValueAtTime(.0001,t0+dur);
      src.connect(f);f.connect(g);g.connect(master);
      src.start(t0,Math.random()*1.2,dur+.05);
    }
    const ready=()=>on&&ctx&&ctx.state==='running';
    // a paper sheet turning for `ms` (soft: finishing a drag, the rustle already happened under the hand)
    function paperTurn(ms,soft){
      if(!ready())return;
      const t=ctx.currentTime+.01,d=ms/1000;
      if(!soft)burst(t,d*.55,{f0:1400,f1:3800,q:.7,peak:.16,at:.35});                  // lifting off
      burst(t+d*.3,d*.55,{f0:3200,f1:1100,q:.6,peak:soft?.1:.13,at:.3});                // air through it
      burst(t+d*.86,.14,{f0:900,f1:500,q:.8,peak:.22,at:.12,type:'lowpass'});           // lands
    }
    // a cover swinging over and landing
    function boardTurn(ms){
      if(!ready())return;
      const t=ctx.currentTime+.01,d=ms/1000;
      burst(t,d*.8,{f0:500,f1:1400,q:.6,peak:.07,at:.5});
      const land=t+d*.93;
      const o=ctx.createOscillator(),g=ctx.createGain();
      o.type='sine';o.frequency.setValueAtTime(120,land);o.frequency.exponentialRampToValueAtTime(48,land+.16);
      g.gain.setValueAtTime(.0001,land);g.gain.exponentialRampToValueAtTime(.5,land+.008);
      g.gain.exponentialRampToValueAtTime(.0001,land+.22);
      o.connect(g);g.connect(master);o.start(land);o.stop(land+.25);
      burst(land,.09,{f0:700,f1:300,q:.7,peak:.3,at:.08,type:'lowpass'});
    }
    // a dragged sheet let go and falling back
    function fallBack(ms){
      if(!ready())return;
      const t=ctx.currentTime+.01,d=ms/1000;
      burst(t+d*.75,.12,{f0:800,f1:450,q:.8,peak:.12,at:.15,type:'lowpass'});
    }
    // the first touch, key or wheel lets the sounds play (on the book's page: the admin has no use for them)
    if(document.getElementById('stage'))['pointerdown','keydown','wheel','touchend'].forEach(t=>addEventListener(t,unlock,{passive:true}));
    return {unlock,soundOn,setSound,paperTurn,boardTurn,fallBack};
  })();
  /* ♪ in the nav: turn the page sounds on and off */
  function soundButton(){
    const b=el('button','arrow sound');b.type='button';
    const show=()=>{const v=sound.soundOn();b.textContent='♪';b.setAttribute('aria-pressed',String(v));b.setAttribute('aria-label',v?'关闭翻页声':'打开翻页声');b.title=b.getAttribute('aria-label');};
    b.onclick=()=>{sound.setSound(!sound.soundOn());show();};
    show();return b;
  }

  /* the nav's button for it; pages(): the page nodes open now */
  // the nav's 封面 and 时间线: a closed book and a line of days, named for screen readers and on hover
  const CHIP_ICONS={
    cover:'<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.2 1.8h8.1a1.4 1.4 0 0 1 1.4 1.4v9.6a1.4 1.4 0 0 1-1.4 1.4H4.2a1.9 1.9 0 0 1-1.9-1.9V3.7a1.9 1.9 0 0 1 1.9-1.9Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M5.3 2v12.2M7.6 5.4h3.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
    map:'<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14.6s-4.8-4.3-4.8-8A4.8 4.8 0 0 1 12.8 6.6c0 3.7-4.8 8-4.8 8Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><circle cx="8" cy="6.5" r="1.8" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
    timeline:'<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.6 2v12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-dasharray="1.6 2"/><circle cx="3.6" cy="3.6" r="1.7" fill="currentColor"/><circle cx="3.6" cy="8" r="1.7" fill="currentColor"/><circle cx="3.6" cy="12.4" r="1.7" fill="currentColor"/><path d="M7.4 3.6h6.2M7.4 8h4.6M7.4 12.4h5.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  };
  // 足迹地图 in the nav, beside 时间线: a way out to /map/, once the journal has a Mapbox token (null without)
  function mapChip(){
    if(!site.mapboxToken)return null;
    const b=el('button','chip mapchip');b.type='button';b.innerHTML=CHIP_ICONS.map;
    b.setAttribute('aria-label','足迹地图');b.title='足迹地图';b.onclick=()=>{location.href='/map/';};
    return b;
  }
  function chipButton(label,icon,page){
    const b=el('button','chip');b.type='button';b.dataset.page=page;
    b.innerHTML=CHIP_ICONS[icon]||'';if(!CHIP_ICONS[icon])b.textContent=label;
    b.setAttribute('aria-label',label);b.title=label;
    return b;
  }
