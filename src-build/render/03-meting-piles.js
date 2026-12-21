  /* ---------- 网易云 through Meting (手帐设置 → 接入服务 → 网易云音乐): a song's name, singer, cover, words and sound ----------
     "网易云: 186016" or a music.163.com link. The Meting API is any of the public ones (or one's own); its
     answers differ a little (title / name, author / artist), both are taken. */
  const neteaseId=v=>{const s=String(v||'').trim();if(!s)return '';if(/^\d{3,12}$/.test(s))return s;const m=/music\.163\.com\/.*?(?:song\?id=|song\/)(\d+)/.exec(s)||/[?&]id=(\d+)/.exec(/163\.com/.test(s)?s:'');return m?m[1]:'';};
  const metingCache=new Map();
  // A song, asked of the Worker (/api/meting, which carries the API's token when it wants one, and says what is
  // wrong in its own words: a token wanted, a song that can't play, an answer not understood). api (and token):
  // another Meting API than the journal's, as typed in 手帐设置 for its 试一下. Not asked of the API from the
  // browser: that would need its token here, and the Worker's word is the one worth showing.
  function meting(id,api,token){
    const ck=(api||'')+'|'+id+(token?'|'+token:'');
    if(!metingCache.has(ck)){
      metingCache.set(ck,fetch(api?'/api/admin/meting?id='+encodeURIComponent(id)+'&api='+encodeURIComponent(api):'/api/meting?id='+encodeURIComponent(id),{headers:Object.assign({accept:'application/json'},api&&token?{'x-meting-token':token}:{}),credentials:'same-origin'})
        .then(r=>r.json().catch(()=>({})).then(j=>{if(!r.ok||!(j.url||j.title))throw new Error(j.error||'meting '+r.status);return j;})));
      metingCache.get(ck).catch(()=>metingCache.delete(ck));
    }
    return metingCache.get(ck);
  }
  // "[01:23.45]words" lines → [[seconds, words], …]
  function lrcLines(text){
    const out=[];
    String(text||'').split(/\r?\n/).forEach(l=>{
      const ts=[...l.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)],w=l.replace(/\[[^\]]*\]/g,'').trim();
      if(w)ts.forEach(t=>out.push([+t[1]*60+ +t[2],w]));
    });
    return out.sort((a,b)=>a[0]-b[0]);
  }
  const PLAY_ICON='<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3.5 1.8v10.4L12 7z" fill="currentColor"/></svg>';
  const PAUSE_ICON='<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 2h3v10H3zM8 2h3v10H8z" fill="currentColor"/></svg>';
  let playing=null;   // the one card playing: another's play stops it
  const clock=t=>{t=Math.max(0,Math.floor(t||0));return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};
  /* a song's one player (its sound, its words, what went wrong), whichever card shows it: a page drawn again
     (the admin's preview turning or being typed into, the book redrawing) finds it as it is, playing or not,
     and every card of that song on the screen follows it */
  const players=new Map();
  const playerOf=id=>{if(!players.has(id))players.set(id,{id,audio:null,lines:null,said:'',failed:false});return players.get(id);};
  function showPlayer(card,st){
    const q=s=>card.querySelector(s),a=st.audio,on=!!a&&!a.paused,btn=q('.jmu-play');
    card.classList.toggle('playing',on);btn.innerHTML=on?PAUSE_ICON:PLAY_ICON;btn.setAttribute('aria-label',on?'暂停':'播放');
    if(st.failed)card.classList.add('failed');
    if(a){const d=a.duration||0,t=a.currentTime||0;q('.jmu-progress i').style.width=(d?t/d*100:0)+'%';q('.jmu-at').textContent=clock(t);if(d)q('.jmu-len').textContent=clock(d);}
    if(st.said)q('.jmu-lyric').textContent=st.said;
    else if(a&&st.lines&&st.lines.length){let w='';const t=a.currentTime||0;for(const [s,x] of st.lines){if(s<=t+.2)w=x;else break;}if(w)q('.jmu-lyric').textContent='♫ '+w;}
  }
  const refresh=st=>document.querySelectorAll('.jmusic.netease').forEach(c=>{if(c.dataset.ne===st.id)showPlayer(c,st);});
  function wirePlayer(card,f){
    const id=neteaseId(f.netease||f.link),st=playerOf(id);
    card.dataset.ne=id;
    const q=s=>card.querySelector(s);
    const stop=e=>e.stopPropagation();
    // the page-flip book listens to the mouse and to touch to turn the page: these belong to the player
    ['pointerdown','mousedown','mouseup','touchstart','touchend'].forEach(k=>{q('.jmu-play').addEventListener(k,stop);q('.jmu-progress .jbar').addEventListener(k,stop);});
    q('.jmu-play').addEventListener('click',async e=>{
      e.stopPropagation();
      if(st.audio&&!st.audio.paused){st.audio.pause();return;}
      if(!st.audio){
        st.said='';st.failed=false;
        const song=card.__song||await meting(id).catch(()=>null);
        if(!song||!song.url){st.failed=true;st.said=song&&song.why||'这首歌放不了（换个 Meting 接口试试）';refresh(st);showPlayer(card,st);return;}
        if(!st.audio){   // (not made meanwhile by another press)
          const a=new Audio(song.url);a.preload='auto';a.volume=volume.muted?0:volume.level;st.audio=a;
          ['timeupdate','loadedmetadata','play','pause','ended'].forEach(k=>a.addEventListener(k,()=>refresh(st)));
          a.addEventListener('error',()=>{st.failed=true;st.said='这首歌放不了（可能要会员，或接口失效）';st.audio=null;if(playing===a)playing=null;refresh(st);});
          if(song.lrc)(/^https?:/.test(song.lrc)?fetch(song.lrc).then(r=>r.text()):Promise.resolve(song.lrc)).then(t=>{st.lines=lrcLines(t);}).catch(()=>{});
        }
      }
      if(playing&&playing!==st.audio)playing.pause();
      playing=st.audio;
      st.audio.play().catch(()=>{q('.jmu-lyric').textContent='浏览器没让它出声，再点一下试试';});
    });
    q('.jmu-progress .jbar').addEventListener('click',e=>{
      e.stopPropagation();
      const a=st.audio;if(!a||!a.duration)return;
      const r=e.currentTarget.getBoundingClientRect();a.currentTime=Math.max(0,Math.min(1,(e.clientX-r.left)/r.width))*a.duration;refresh(st);
    });
    // how loud: a speaker (a press mutes it and back) and a slider, the same for every song and kept for next time
    const vol=q('.jmu-vol'),mute=q('.jmu-mute'),range=q('.jmu-vol input');
    vol.__paint=()=>{const v=volume.muted?0:volume.level;range.value=String(Math.round(v*100));range.style.setProperty('--v',Math.round(v*100)+'%');
      mute.innerHTML=v===0?MUTE_ICON:v<.5?VOL_LOW_ICON:VOL_ICON;mute.setAttribute('aria-label',volume.muted?'取消静音':'静音');mute.setAttribute('aria-pressed',String(volume.muted));};
    vol.__paint();
    ['pointerdown','mousedown','mouseup','touchstart','touchend','touchmove','pointermove','wheel'].forEach(k=>vol.addEventListener(k,stop,{passive:true}));
    range.addEventListener('input',()=>{const v=+range.value/100;setVolume(v,v===0);});
    mute.addEventListener('click',e=>{e.stopPropagation();setVolume(volume.muted&&volume.level===0?.6:volume.level,!volume.muted);});
    vol.addEventListener('click',stop);
    vol.addEventListener('keydown',e=>{if(/^Arrow|^Page|^Home$|^End$/.test(e.key))e.stopPropagation();});
    // as the song is now (it may be playing already)
    showPlayer(card,st);
  }
  // one loudness for all the players (the one playing follows at once), remembered in this browser
  const volume={level:.8,muted:false};
  try{const v=JSON.parse(localStorage.getItem('techo.volume')||'null');if(v&&typeof v.level==='number')volume.level=Math.max(0,Math.min(1,v.level)),volume.muted=!!v.muted;}catch(e){}
  function setVolume(level,muted){
    volume.level=Math.max(0,Math.min(1,level));volume.muted=muted;
    if(playing)playing.volume=muted?0:volume.level;
    document.querySelectorAll('.jmu-vol').forEach(v=>v.__paint&&v.__paint());
    try{localStorage.setItem('techo.volume',JSON.stringify({level:volume.level,muted}));}catch(e){}
  }
  const VOL_ICON='<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1.5 5h2.2L7 2.2v9.6L3.7 9H1.5z" fill="currentColor"/><path d="M9.2 4.6a3.2 3.2 0 0 1 0 4.8M10.8 3a5.4 5.4 0 0 1 0 8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
  const VOL_LOW_ICON='<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1.5 5h2.2L7 2.2v9.6L3.7 9H1.5z" fill="currentColor"/><path d="M9.2 4.6a3.2 3.2 0 0 1 0 4.8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
  const MUTE_ICON='<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1.5 5h2.2L7 2.2v9.6L3.7 9H1.5z" fill="currentColor"/><path d="M9 5l3.5 4M12.5 5L9 9" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
  const PLANE='<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15.5v-1.8l-8-5V3.5a1.5 1.5 0 0 0-3 0v5.2l-8 5v1.8l8-2.5v5.3l-2 1.5V21l3.5-1 3.5 1v-1.2l-2-1.5V13z" fill="currentColor"/></svg>';
  const TICKETS={
    book(lines){
      const f=ticketFields(lines),title=f.title||'书名',h=hueOf(title);
      const card=el('div','jticket jbook');
      const cover=el('div','jb-cover');cover.style.setProperty('--h',h);
      const src=imgSrc(f.cover);
      // its own cover, if there is one; else a cloth one with a Chinese title running down it a character to a
      // line (any other goes across)
      if(src){cover.classList.add('pic');cover.appendChild(picture(src,title));}
      else cover.append(el('b',/[\u3400-\u9fff]/.test(title)?'v':null,title),el('small',null,f.author||''));
      const info=el('div','jb-info');
      // 进度: "132/360" pages, "65%", or 读完
      let k=null,said='';
      const p=String(f.progress||'').trim(),pm=/^(\d+)\s*\/\s*(\d+)/.exec(p),pc=/^(\d+(?:\.\d+)?)\s*%$/.exec(p);
      if(pm){k=+pm[1]/Math.max(1,+pm[2]);said=pm[1]+' / '+pm[2]+' 页';}else if(pc){k=+pc[1]/100;said=pc[1]+'%';}else if(/读完|完/.test(p)){k=1;said='读完了';}else if(p)said=p;
      info.append(el('div','jb-state',f.state||(k===1?'读完 FINISHED':'在读 READING')),el('div','jb-title',title));
      const by=[f.author,f.publisher].filter(Boolean).join(' · ');if(by)info.appendChild(el('div','jb-by',by));
      const st=stars(f.rating);if(st)info.appendChild(st);
      if(k!=null||said){const pr=el('div','jb-progress');if(k!=null)pr.appendChild(bar(k));pr.appendChild(el('span',null,said));info.appendChild(pr);}
      if(f.quote)info.appendChild(el('blockquote','jb-quote',f.quote));
      card.append(cover,info);
      return card;
    },
    // 影视: the film or series itself — its poster in a white border, what it is, its rating, a line about it
    film(lines){
      const f=ticketFields(lines),title=f.title||'片名',tv=SERIES.test(f.type||'')||!!f.episode;
      const card=el('div','jticket jfilm'),poster=el('div','jfi-poster');poster.style.setProperty('--h',hueOf(title));
      const src=imgSrc(f.cover);
      if(src)poster.appendChild(picture(src,title));else poster.appendChild(el('b',null,title));
      const info=el('div','jfi-info');
      info.appendChild(el('div','jfi-state',f.state||(tv?'在追 WATCHING':'看过 WATCHED')));
      const t=el('div','jfi-title',title);if(f.year)t.appendChild(el('small',null,f.year));info.appendChild(t);
      const who=[f.director&&'导演 '+f.director,f.cast&&'主演 '+f.cast].filter(Boolean).join(' / ');if(who)info.appendChild(el('div','jfi-who',who));
      const tags=[...String(f.type||'').split(/[\/、,，\s]+/).filter(Boolean).slice(0,3),f.episode&&f.episode].filter(Boolean);
      if(tags.length){const r=el('div','jfi-tags');tags.forEach(x=>r.appendChild(el('span',null,x)));info.appendChild(r);}
      const st=stars(f.rating);
      if(st){const r=el('div','jfi-rating');const n=/^\d+(?:\.\d+)?/.exec(String(f.rating).trim());if(n)r.appendChild(el('b',null,n[0]));r.appendChild(st);info.appendChild(r);}
      if(f.brief)info.appendChild(el('div','jfi-brief',f.brief));
      if(f.quote)info.appendChild(el('div','jfi-quote','“'+f.quote+'”'));
      card.append(poster,info);
      return card;
    },
    // 电影票: a cinema ticket, its red stub torn along the perforation
    cinema(lines){
      const f=ticketFields(lines),tv=SERIES.test(f.type||'')||!!f.episode;
      const card=el('div','jticket jmovie'),stub=el('div','jm-stub'),main=el('div','jm-main');
      stub.append(el('b',null,tv?'追剧':'入场券'),el('small',null,tv?'NOW WATCHING':'ADMIT ONE'));
      const top=el('div','jm-top');top.append(el('span',null,tv?'剧集 · TV':'电影票 · CINEMA'),el('span',null,[f.date,f.show||f.dep].filter(Boolean).join('  ')));
      const t=el('div','jm-title',f.title||'片名');if(f.type)t.appendChild(el('span','jm-type',f.type));
      const rows=el('div','jm-fields');
      [['影院 / 平台',f.where],['影厅',f.hall],['座位',f.seat],['集数',f.episode]].filter(x=>x[1]).slice(0,3)
        .forEach(([k,v])=>{const d=el('div');d.append(el('small',null,k),el('b',null,v));rows.appendChild(d);});
      main.append(top,t);
      if(rows.children.length)main.appendChild(rows);
      const who=[f.director&&'导演 '+f.director,f.cast&&'主演 '+f.cast].filter(Boolean).join('　');if(who)main.appendChild(el('div','jm-who',who));
      const foot=el('div','jm-foot');const st=stars(f.rating);if(st)foot.appendChild(st);if(f.quote)foot.appendChild(el('span','jm-quote','“'+f.quote+'”'));
      if(foot.children.length)main.appendChild(foot);
      card.append(stub,main);
      return card;
    },
    music(lines){
      const f=ticketFields(lines),ne=neteaseId(f.netease||f.link),title=f.title||(ne?'…':'歌名'),h=hueOf((f.album||'')+(f.title||ne||''));
      const card=el('div','jticket jmusic'+(ne?' netease':''));
      const art=el('div','jmu-art');art.style.setProperty('--h',h);
      const disc=el('div','jmu-disc'),sleeve=el('div','jmu-sleeve');
      const src=imgSrc(f.cover);
      if(src)sleeve.appendChild(picture(src,f.album||title));else sleeve.appendChild(el('span',null,f.album||f.title||''));
      art.append(disc,sleeve);
      const info=el('div','jmu-info');
      const tt=el('div','jmu-title',title),by=el('div','jmu-by',[f.artist,f.album&&'《'+f.album+'》'].filter(Boolean).join(' · '));
      info.append(el('div','jmu-now',ne?'♪ 网易云音乐 · NOW PLAYING':'♪ 正在听 NOW PLAYING'),tt,by);
      const a=secs(f.at),L=secs(f.length);
      let pr=null;
      if(L||ne){
        pr=el('div','jmu-progress');
        const sk=el(ne?'button':'div','jbar knob');const fill=el('i');fill.style.width=(L&&a!=null?Math.round(Math.min(1,a/L)*100):0)+'%';sk.appendChild(fill);
        if(ne){sk.type='button';sk.setAttribute('aria-label','播放进度');}
        pr.append(el('span','jmu-at',f.at||'0:00'),sk,el('span','jmu-len',f.length||'--:--'));info.appendChild(pr);
        if(ne){const v=el('span','jmu-vol'),m=el('button','jmu-mute'),r=el('input');m.type='button';r.type='range';r.min='0';r.max='100';r.step='5';r.setAttribute('aria-label','音量');v.append(m,r);pr.appendChild(v);}
      }
      const st=stars(f.rating);if(st)info.appendChild(st);
      const ly=el('div','jmu-lyric',f.quote?'♫ '+f.quote:'');if(f.quote||ne)info.appendChild(ly);
      card.append(art,info);
      if(ne){
        // 网易云: the song itself, through Meting — what's not written comes from there, and it plays right here
        const play=el('button','jmu-play');play.type='button';play.innerHTML=PLAY_ICON;play.setAttribute('aria-label','播放');
        art.appendChild(play);
        meting(ne).then(song=>{
          if(!f.title)tt.textContent=song.title||'（没有歌名）';
          if(!f.artist&&!f.album&&song.artist)by.textContent=song.artist;
          if(!src&&song.pic){sleeve.textContent='';sleeve.appendChild(picture(song.pic,song.title));}
          card.dataset.src=song.url||'';card.__song=song;
          if(!song.url){card.classList.add('failed');if(!f.quote)ly.textContent=song.why||'这首歌放不了';}
        }).catch(e=>{console.warn('techo: meting',e);if(!f.title)tt.textContent='这首歌没加载上';card.classList.add('failed');});
        wirePlayer(card,f);
      }
      return card;
    },
    receipt(lines){
      const r=el('div','jticket jreceipt');
      lines.forEach(raw=>{
        let l=raw.trim();if(!l)return;
        let m;
        if(/^[-=*_]{3,}$/.test(l)){r.appendChild(el('div','jr-hr'));return;}
        if((m=/^#\s+(.+)$/.exec(l))){r.appendChild(el('div','jr-title',m[1]));return;}
        if((m=/^[>＞]\s?(.*)$/.exec(l))){r.appendChild(el('div','jr-note',m[1]));return;}
        if((m=/^=\s*(.+)$/.exec(l))){
          const kv=kvOf(m[1]),t=el('div','jr-total');
          if(kv)t.append(el('small',null,kv[0]),el('strong',null,kv[1]));else t.appendChild(el('strong',null,m[1]));
          r.appendChild(t);return;
        }
        let cls='jr-row';
        if((m=/^\*\s+(.+)$/.exec(l))){cls+=' jr-group';l=m[1];}
        else if((m=/^-\s+(.+)$/.exec(l))){cls+=' jr-sub';l=m[1];}
        const kv=kvOf(l);
        if(!kv){r.appendChild(el('div','jr-text',l));return;}
        const row=el('div',cls);row.append(el('span',null,kv[0]),el('span',null,kv[1]));r.appendChild(row);
      });
      return r;
    },
    flight(lines){
      const f=ticketFields(lines),a=place(f.from),b=place(f.to);
      const card=el('div','jticket jflight'),main=el('div','jf-main'),stub=el('div','jf-stub');
      const band=el('div','jf-band');band.append(el('span',null,f.airline||'航空公司'),el('span',null,'登机牌 BOARDING PASS'));
      const route=el('div','jf-route');
      const port=(p,k)=>{const d=el('div','jf-port '+k);d.append(el('b',null,p.code||'—'),el('span',null,p.name));return d;};
      const mid=el('div','jf-plane');mid.innerHTML=PLANE;   // (the drawing only; nothing written goes in here)
      route.append(port(a,'from'),mid,port(b,'to'));
      const fields=el('div','jf-fields');
      [['日期 DATE',f.date],['起飞 DEP',f.dep],['到达 ARR',f.arr],['登机口 GATE',f.gate],['登机 BOARDING',f.boarding],['舱位 CLASS',f.cls]].filter(x=>x[1]).slice(0,4)
        .forEach(([k,v])=>{const d=el('div');d.append(el('small',null,k),el('b',null,v));fields.appendChild(d);});
      main.append(band,route,fields);
      if(f.name){const n=el('div','jf-name');n.append(el('small',null,'旅客 PASSENGER'),el('b',null,f.name));main.appendChild(n);}
      stub.append(el('small',null,'航班 FLIGHT'),el('b','jf-no',f.flight||'—'),el('small',null,'座位 SEAT'),el('b','jf-seat',f.seat||'—'),el('div','jf-bar'));
      card.append(main,stub);
      return card;
    },
    train(lines){
      const f=ticketFields(lines),a=place(f.from),b=place(f.to);
      const card=el('div','jticket jtrain');
      // the red number in the corner: the same for the same ticket
      let h=7;for(const ch of lines.join('|'))h=(h*31+ch.charCodeAt(0))>>>0;
      const no=f.no||('Z'+String(h%100000000).padStart(8,'0'));
      const top=el('div','jt-top');top.append(el('span','jt-no',no),el('span',null,f.gate?'检票：'+f.gate:''));
      const st=(p)=>{const d=el('div','jt-st');const n=el('b',null,p.code||'—');n.appendChild(el('i',null,'站'));d.append(n,el('span',null,p.name));return d;};
      const mid=el('div','jt-mid');mid.append(el('b',null,f.train||'—'),el('span','jt-arrow','⟶'));
      const route=el('div','jt-route');route.append(st(a),mid,st(b));
      const when=el('div','jt-row');when.append(el('span',null,[f.date,f.dep&&f.dep+'开'].filter(Boolean).join(' ')),el('span',null,[f.car&&f.car+'车',f.seat&&f.seat+'号'].filter(Boolean).join('')));
      const pay=el('div','jt-row');pay.append(el('span',null,f.price?(/[¥￥]/.test(f.price)?f.price:'¥'+f.price)+(/元$/.test(f.price)?'':'元'):''),el('span',null,f.cls||''));
      const who=el('div','jt-row jt-who');who.append(el('span',null,f.name||''),el('span','jt-qr'));
      card.append(top,route,when,pay,who,el('div','jt-foot','买票请到12306　发货请到95306'));
      return card;
    },
  };
  /* a line that is only a NetEase song link (music.163.com/song?id=…, the app's y.music.163.com/m/song?id=…,
     #/song?id=…): its player, as if written as ```音乐 with 网易云: <link> */
  const NETEASE_LINE=/^[ \t]*https?:\/\/(?:y\.)?music\.163\.com\/\S*song\S*[ \t]*$/gm;
  const neteaseLine=l=>/^\s*https?:\/\/(?:y\.)?music\.163\.com\/\S*song\S*\s*$/.test(l)&&neteaseId(l.trim());
  /* the cards in a page's words, for the shelf (/shelf/) and the ticket folder (/tickets/): [{kind, lines}] in
     the order written; and one of them drawn as on the page */
  function cardsOf(body){
    const out=[],ls=String(body||'').replace(/\r\n?/g,'\n').split('\n');
    for(let i=0;i<ls.length;i++){
      const m=/^\s*```\s*(\S*)/.exec(ls[i]);
      if(!m){if(neteaseLine(ls[i]))out.push({kind:'music',lines:['网易云: '+ls[i].trim()]});continue;}
      const code=[];while(++i<ls.length&&!/^\s*```/.test(ls[i]))code.push(ls[i]);
      const k=TICKET_NAMES[m[1].toLowerCase()];if(k)out.push({kind:k,lines:code});
    }
    return out;
  }
  const cardNode=(kind,lines)=>{const c=TICKETS[kind](lines);fasten(c,lines.join('|'));return c;};
  function bodyBlocks(body,into){
    const lines=String(body||'').replace(/\r\n?/g,'\n').split('\n');
    let run=null;                              // the block lines are going into: {kind, node}
    const open=(kind,node)=>{run={kind,node,n:0};into.appendChild(node);return node;};
    // a card taped on; one right after another: a pile, each on the one before and a little lower, the top of
    // each showing (what it is); a tap on one turns the ones over it back and brings it up (pickCard)
    let loose=false;                          // after +++ 贴页: the cards lie each on its own (layCollage)
    const stick=(c,text)=>{
      fasten(c,text);
      const prev=into.lastElementChild,pile=n=>!loose&&n&&n.classList.contains('jticket');
      if(pile(c)&&pile(prev)){const st=el('div','jstack');prev.replaceWith(st);st.append(prev,c);}
      else if(pile(c)&&prev&&prev.classList.contains('jstack'))prev.appendChild(c);
      else open('ticket',c);
      [...(c.parentNode.classList.contains('jstack')?c.parentNode.children:[])].forEach((t,i)=>t.style.setProperty('--i',i));
    };
    for(let i=0;i<lines.length;i++){
      const line=lines[i];
      if(!line.trim()){run=null;continue;}     // an empty line ends whatever block this was
      let kind='p',m=null;
      for(const [k,re] of BLOCKS){m=re.exec(line);if(m){kind=k;break;}}
      if(kind==='p'&&neteaseLine(line)){stick(TICKETS.music(['网易云: '+line.trim()]),line);run=null;continue;}
      if(kind==='fence'){
        const code=[],info=((/^\s*```\s*(\S*)/.exec(line)||[])[1]||'').toLowerCase();
        while(++i<lines.length&&!/^\s*```/.test(lines[i]))code.push(lines[i]);
        // ```receipt / ```flight / ```train (or 账单 / 机票 / 车票): a bill, a boarding pass, a train ticket
        const card=TICKETS[TICKET_NAMES[info]];
        if(card){stick(card(code),code.join('|'));run=null;continue;}
        const pre=open('code',el('pre','jcode'));pre.appendChild(el('code',null,code.join('\n')));run=null;continue;
      }
      if(kind==='h'){open('h',inline(m[2].trim(),el('div','jh jh'+m[1].length)));run=null;continue;}
      if(kind==='hr'){open('hr',el('div','jhr'));run=null;continue;}
      // +++: the words go on over the page (entryPages); +++ 贴页: the cards after it on a page of their own
      if(kind==='brk'){loose=!!m[1];open('brk',el('div','jbrk'+(loose?' collage':'')));run=null;continue;}
      if(!run||run.kind!==kind){
        const node=kind==='check'?el('ul','check'):kind==='ul'?el('ul','jul'):kind==='ol'?el('ol','jol'):
          kind==='quote'?el('div','label jnote'):kind==='panel'?el('div','jcomic'):el('p');
        open(kind,node);
        if(kind==='quote')node.appendChild(el('div','tape'));
        if(kind==='ol'&&m[1]!=='1')node.start=+m[1];
      }
      if(kind==='check'){const li=inline(m[2],el('li'));if(m[1]!==' ')li.className='done';run.node.appendChild(li);}
      else if(kind==='ul'||kind==='ol')run.node.appendChild(inline(kind==='ul'?m[1]:m[2],el('li')));
      else if(kind==='panel')run.node.appendChild(panel(m[1],m[2]));
      else{
        if(run.n)run.node.appendChild(el('br'));
        inline(kind==='quote'?m[1]:line.trim(),run.node);
      }
      run.n++;
    }
    into.querySelectorAll('.jcomic').forEach(c=>c.classList.add('n'+Math.min(c.children.length,4)));
    into.querySelectorAll('.jstack').forEach(pileUp);
    return into;
  }
  // a pile's cards in order (each lower by --i), each a button, and the count in the corner; as first laid, or
  // again after a pile is split over two pages (splitPile)
  function pileUp(st){
    const cards=[...st.querySelectorAll(':scope>.jticket')],n=cards.length;
    cards.forEach((c,i)=>{c.style.setProperty('--i',i);c.classList.remove('up');c.style.zIndex='';
      c.setAttribute('role','button');c.tabIndex=0;c.setAttribute('aria-label','叠着的第 '+(n-i)+' 张（共 '+n+' 张），点一下翻到最上面');});
    const t=st.querySelector(':scope>.jst-n')||st.appendChild(el('i','jst-n'));t.textContent='1/'+n;
  }
  /* A pile: the card on top whole, the others' tops showing. A tap (or Enter) on one: the cards lying over it
     lift and fall back under it, and it is on top; the one that was stays where it lies. The count in the
     corner says which it is from the top. Pressing a card doesn't turn the page (book.js, book3d). */
  function pickCard(c){
    const st=c.parentNode,cards=[...st.querySelectorAll(':scope>.jticket')],n=cards.length;
    const up=st.querySelector(':scope>.jticket.up')||cards[n-1];
    if(c===up)return;
    const k=cards.indexOf(c);
    // over it: what lies later in the pile (drawn over it), and the one brought up before
    const over=cards.filter((x,i)=>i>k||x===up);
    const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
    // it on top, then the nearer the higher: every card keeps some of itself in sight
    const bring=()=>{
      cards.forEach((x,i)=>{x.classList.toggle('up',x===c&&k<n-1);x.style.zIndex=k<n-1?String(n-Math.abs(i-k)):'';});
      over.forEach(x=>x.classList.remove('lift'));
      const t=st.querySelector(':scope>.jst-n');if(t)t.textContent=(n-k)+'/'+n;
    };
    if(still){bring();return;}
    over.forEach(x=>x.classList.add('lift'));
    setTimeout(bring,170);
  }
  // only a card lying under another answers a press (the one on top is paper like the rest of the page: a
  // finger on it still turns the page)
  let pressOnCard=false;
  const onTop=c=>{const st=c.parentNode;return c===(st.querySelector(':scope>.jticket.up')||[...st.querySelectorAll(':scope>.jticket')].pop());};
  const cardOf=e=>{const c=e.target.closest&&e.target.closest('.jstack>.jticket');return c&&!onTop(c)?c:null;};
  ['pointerdown','mousedown','touchstart'].forEach(k=>document.addEventListener(k,e=>{
    pressOnCard=!!cardOf(e)&&!e.target.closest('button,a,input');
    if(pressOnCard)e.stopPropagation();
  },true));
  ['pointerup','mouseup','touchend'].forEach(k=>document.addEventListener(k,e=>{if(pressOnCard)e.stopPropagation();},true));
  document.addEventListener('click',e=>{
    const c=cardOf(e);if(!c||e.target.closest('button,a,input'))return;
    e.stopPropagation();pickCard(c);
  });
  document.addEventListener('keydown',e=>{
    if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('.jstack>.jticket')){e.preventDefault();e.stopPropagation();pickCard(e.target);}
  });

