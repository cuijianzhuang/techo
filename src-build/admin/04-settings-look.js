  /* ---------- date: a paper calendar instead of the browser's picker ---------- */
  const WD='日一二三四五六',MOE=['Jan.','Feb.','Mar.','Apr.','May','Jun.','Jul.','Aug.','Sept.','Oct.','Nov.','Dec.'];
  const iso=d=>d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0');
  const utc=s=>{const d=T.parseDate(s);return d?new Date(Date.UTC(d.y,d.mo-1,d.d)):null;};
  function dateField(){
    const wrap=el('div','datef');
    const lab=el('label');lab.append('日期');
    const btn=el('button','dbtn');btn.type='button';btn.id='f-date';
    btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-expanded','false');
    lab.appendChild(btn);wrap.appendChild(lab);
    const show=()=>{
      const d=T.parseDate(draft.date);btn.textContent='';
      if(!d){btn.appendChild(el('b',null,'选一天'));}
      else btn.append(el('b',null,draft.date.replace(/-/g,'.')),el('span','dwd'+(d.wd===0||d.wd===6?' we':''),'周'+WD[d.wd]));
      btn.appendChild(el('i','dico'));
    };
    show();
    let pop=null,focus=null;   // focus: the UTC date the keyboard is on
    const outside=e=>{if(!wrap.contains(e.target))close();};
    function close(back){
      if(!pop)return;pop.remove();pop=null;btn.setAttribute('aria-expanded','false');
      document.removeEventListener('pointerdown',outside,true);
      if(back)btn.focus();
    }
    function pick(d){draft.date=iso(d);show();changed();close(true);}
    function render(){
      pop.textContent='';
      const y=focus.getUTCFullYear(),mo=focus.getUTCMonth();
      const head=el('div','dhead');
      const t=el('div','dtitle');t.append(el('b',null,String(mo+1)),el('span',null,'月'),el('i',null,MOE[mo]+' '+y));
      t.id='dtitle';
      const nav=(txt,label,dm)=>{const b=el('button','dnav',txt);b.type='button';b.setAttribute('aria-label',label);b.onclick=()=>{focus=new Date(Date.UTC(y,mo+dm,1));render();};return b;};
      head.append(nav('‹','上个月',-1),t,nav('›','下个月',1));
      const grid=el('div','dgrid');grid.setAttribute('role','grid');grid.setAttribute('aria-labelledby','dtitle');
      '一二三四五六日'.split('').forEach((c,i)=>grid.appendChild(el('span','h'+(i>4?' we':''),c)));
      const first=new Date(Date.UTC(y,mo,1)),start=new Date(first-((first.getUTCDay()+6)%7)*864e5);
      const sel=draft.date,today=T.todayStr(),fk=iso(focus);
      for(let i=0;i<42;i++){
        const d=new Date(+start+i*864e5),k=iso(d),wd=d.getUTCDay();
        const b=el('button','dday'+(d.getUTCMonth()!==mo?' out':'')+(wd===0||wd===6?' we':'')+(k===today?' today':''),String(d.getUTCDate()));
        b.type='button';b.tabIndex=k===fk?0:-1;b.dataset.k=k;
        b.setAttribute('aria-label',d.getUTCFullYear()+'年'+(d.getUTCMonth()+1)+'月'+d.getUTCDate()+'日 周'+WD[wd]+(k===today?'（今天）':''));
        b.setAttribute('aria-pressed',k===sel?'true':'false');
        b.onclick=()=>pick(d);
        grid.appendChild(b);
      }
      grid.addEventListener('keydown',e=>{
        const step={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
        if(step){e.preventDefault();focus=new Date(+focus+step*864e5);}
        else if(e.key==='PageUp'||e.key==='PageDown'){e.preventDefault();focus=new Date(Date.UTC(focus.getUTCFullYear(),focus.getUTCMonth()+(e.key==='PageUp'?-1:1),Math.min(focus.getUTCDate(),28)));}
        else if(e.key==='Home'||e.key==='End'){e.preventDefault();focus=new Date(+focus+((e.key==='Home'?0:6)-(focus.getUTCDay()+6)%7)*864e5);}
        else return;
        if(focus.getUTCMonth()!==mo||focus.getUTCFullYear()!==y)render();
        else grid.querySelectorAll('.dday').forEach(b=>b.tabIndex=b.dataset.k===iso(focus)?0:-1);
        const f=pop.querySelector('.dday[tabindex="0"]');if(f)f.focus();
      });
      const foot=el('div','dfoot');
      const tb=el('button','dlink','回到今天');tb.type='button';tb.onclick=()=>pick(utc(today));
      const cb=el('button','dlink quiet','关闭');cb.type='button';cb.onclick=()=>close(true);
      foot.append(tb,cb);
      pop.append(head,grid,foot);
    }
    function open(){
      focus=utc(draft.date)||utc(T.todayStr());
      pop=el('div','dpop');pop.setAttribute('role','dialog');pop.setAttribute('aria-label','选择日期');
      pop.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close(true);}});
      wrap.appendChild(pop);render();btn.setAttribute('aria-expanded','true');
      document.addEventListener('pointerdown',outside,true);
      const f=pop.querySelector('.dday[tabindex="0"]');if(f)f.focus();
    }
    btn.onclick=()=>pop?close():open();
    return wrap;
  }

  /* ---------- 手帐设置: cover stickers, cover pictures, sample pages ---------- */
  const COVER_STICKERS=[['mug','小咖'],['nas','NAS'],['cloud','云'],['film','胶卷'],['ticket','机票']];
  const csv=v=>String(v||'').split(',').filter(Boolean);
  /* 封面款式: each style as a little cover with this journal's title on it; the covers, endpapers and the 3D
     book's boards all change with it */
  /* 主题: a set of looks in one click (the cover, the paper and the font, each of which can also be picked on its own below) */
  const THEMES=[
    {id:'default',name:'默认 · 石板青布面',cover:'slate',paperStyle:'grid',paperTone:'cream',bookFont:'default'},
    {id:'vangogh',name:'梵高 · 星夜',cover:'starry',paperStyle:'strokes',paperTone:'sunflower',bookFont:'vangogh'},
    {id:'monet',name:'莫奈 · 睡莲',cover:'monet',paperStyle:'dabs',paperTone:'lily',bookFont:'xiaowei'},
    {id:'ukiyoe',name:'浮世绘 · 神奈川',cover:'ukiyoe',paperStyle:'waves',paperTone:'washi',bookFont:'zhimang'},
    {id:'news',name:'复古报纸',cover:'news',paperStyle:'columns',paperTone:'newsprint',bookFont:'songti'}
  ];
  const themeIs=t=>(draft.coverStyle||'slate')===t.cover&&(draft.paperStyle||'grid')===t.paperStyle&&(draft.paperTone||'cream')===t.paperTone&&(draft.bookFont||'default')===t.bookFont;
  function themeField(){
    const wrap=el('div');wrap.style.cssText='display:grid;gap:10px';
    const row=el('div','chips');row.setAttribute('role','group');row.setAttribute('aria-label','主题');
    THEMES.forEach(t=>{
      const b=el('button','chip pre',t.name);b.type='button';
      b.setAttribute('aria-pressed',themeIs(t)?'true':'false');
      b.onclick=()=>{draft.coverStyle=t.cover;draft.paperStyle=t.paperStyle;draft.paperTone=t.paperTone;draft.bookFont=t.bookFont;changed();drawForm();};
      row.appendChild(b);
    });
    wrap.append(row,el('div','hintx','一下子换上一整套：封面（含封底和环衬）、纸张的纹路和颜色、字体；夜间书页也有配套的深色版。换上之后每一项还可以在下面单独改。'));
    return wrap;
  }
  function coverStyleField(){
    const wrap=el('div');
    const l=el('div','hintx');l.style.cssText='font:500 12px/1.2 var(--print);margin-bottom:6px';l.textContent='封面款式（封面、封底和环衬一起换）';
    const w=el('div','cvpick');w.setAttribute('role','radiogroup');w.setAttribute('aria-label','封面款式');
    const title=draft.coverTitle||'cui.log',dot=title.indexOf('.');
    Object.entries(T.COVERS).forEach(([k,name])=>{
      const o=el('label','cvopt');
      const r=el('input');r.type='radio';r.name='f-cover';r.value=k;r.checked=(draft.coverStyle||'slate')===k;
      r.onchange=()=>{if(r.checked){draft.coverStyle=k;changed();}};
      const mini=el('div','cvmini'),pg=el('div','page cover');pg.setAttribute('aria-hidden','true');T.coverStyle(pg,k);
      const deb=el('div','deboss');
      if(dot<0)deb.textContent=title;else deb.append(title.slice(0,dot),el('span',null,'.'),title.slice(dot+1));
      pg.append(el('div','spine'),deb,el('div','sub',draft.coverSub||''));
      mini.appendChild(pg);
      o.append(r,mini,el('span',null,name));w.appendChild(o);
    });
    wrap.append(l,w);return wrap;
  }
  /* 纸张: the pattern and the colour, each shown as a little page in the other's current choice */
  /* the fonts one can pick: the built-in ones (render.js FONTS) and the uploaded */
  const fontChoices=()=>T.FONTS.map(f=>[f.id,f.name]).concat((T.customFontList?T.customFontList():[]).map(f=>[f.id,f.name+'（上传）']));
  const fontName=id=>(fontChoices().find(([k])=>k===id)||[0,'龙藏体 · 马善政'])[1];
  /* in the entry editor: this page's font, or the book's */
  function fontRow(){
    const l=field('这一页的字体','font','select',{options:[['','跟整本（'+fontName(settings.bookFont||'default')+'）']].concat(fontChoices()),hint:'标题和手写的字一起换。整本的字体在「手帐设置 → 外观 → 字体」。'});
    const sel=l.querySelector('select');
    if(sel&&!draft.font)sel.value='';
    return l;
  }
  /* 手帐设置 → 外观 → 字体: the book's font, each shown in its own hand (the samples fetch only the few characters they show) */
  const FONT_SAMPLE_TITLE='今天也要好好记录',FONT_SAMPLE_HAND='慢慢来，比较快。';
  let fontSamples=false;
  function loadFontSamples(){
    if(fontSamples)return;fontSamples=true;
    const fam=T.FONTS.filter(f=>f.g).map(f=>'family='+f.g).join('&');
    const l=document.createElement('link');l.rel='stylesheet';
    l.href='https://fonts.googleapis.com/css2?'+fam+'&text='+encodeURIComponent(FONT_SAMPLE_TITLE+FONT_SAMPLE_HAND)+'&display=swap';
    document.head.appendChild(l);
  }
  function fontField(){
    loadFontSamples();
    const wrap=el('div');wrap.style.cssText='display:grid;gap:12px';
    const w=el('div','cvpick fontpick');w.setAttribute('role','radiogroup');w.setAttribute('aria-label','整本的字体');
    const cur=draft.bookFont||'default';
    fontChoices().forEach(([k,name])=>{
      const v=T.fontVars(k)||T.fontVars('default');
      const o=el('label','cvopt fontopt');
      const r=el('input');r.type='radio';r.name='f-bookFont';r.value=k;r.checked=cur===k;
      r.onchange=()=>{if(r.checked){draft.bookFont=k;changed();}};
      const tile=el('div','fonttile');tile.setAttribute('aria-hidden','true');
      const t=el('div','ft-title',FONT_SAMPLE_TITLE),h=el('div','ft-hand',FONT_SAMPLE_HAND);
      t.style.fontFamily=v.title;h.style.fontFamily=v.hand;
      tile.append(t,h);
      o.append(r,tile,el('span',null,name));w.appendChild(o);
    });
    T.customFontList().forEach(f=>T.useFont(f.id));
    wrap.append(w,el('div','hintx','标题和手写的字一起换，整本书、时间线、分享卡片都用它；单独一页想用别的字体，在那一页的编辑页里选。字体只在有人用到时才加载。'),fontUploads());
    return wrap;
  }
  /* the uploaded fonts (POST/DELETE /api/admin/fonts): they are saved by their own routes, at once, not with 保存设置 */
  function fontsChanged(json,bookFont){
    settings.customFonts=draft.customFonts=json;
    if(bookFont){settings.bookFont=draft.bookFont=bookFont;}
    // the settings not yet saved stay unsaved: only these two are moved in the baseline
    try{const b=JSON.parse(base);b.customFonts=json;if(bookFont)b.bookFont=bookFont;base=JSON.stringify(b);}catch(e){}
    T.useSite(settings);
    drawForm();
  }
  function fontUploads(){
    const box=el('div');box.style.cssText='display:grid;gap:10px;padding-top:6px';
    const h=el('div');h.style.cssText='font:500 12px/1.2 var(--print)';h.textContent='上传自己的字体';
    const note=el('div','hintx','woff2 / woff / ttf / otf，每个不超过 3MB，最多 8 个。整套中文字库动辄十几 MB，请先只留常用字（子集化，woff2 通常 1–2MB）再传。字体的版权由你自己负责：只上传你有权使用、并且允许放到网页上的字体。');
    const list=T.customFontList();
    const rows=el('div');rows.style.cssText='display:grid;gap:6px';
    list.forEach(f=>{
      const r=el('div');r.style.cssText='display:flex;align-items:center;gap:10px;flex-wrap:wrap';
      const nm=el('span',null,f.name);nm.style.fontFamily='"'+f.family+'"';nm.style.fontSize='18px';
      const del=el('button','b small warn','删除');del.type='button';
      del.onclick=async()=>{
        if(busy)return;
        if(!confirm('删除字体「'+f.name+'」？用到它的页和整本会改回默认字体。'))return;
        busy=true;
        try{
          const res=await api('/api/admin/fonts/'+encodeURIComponent(f.id),{method:'DELETE'});
          fontsChanged(res.customFonts,draft.bookFont===f.id?'default':'');
          status('已删除字体「'+f.name+'」。','ok');
        }catch(e){status('✗ '+(e.message||'没删成'),'err');}
        finally{busy=false;}
      };
      r.append(nm,del);rows.appendChild(r);
    });
    const pick=el('input');pick.type='file';pick.accept='.woff2,.woff,.ttf,.otf,font/woff2,font/woff,font/ttf,font/otf';pick.setAttribute('aria-label','选择字体文件');
    pick.onchange=async()=>{
      const file=pick.files&&pick.files[0];pick.value='';
      if(!file||busy)return;
      if(file.size>3*1024*1024){status('✗ 字体超过 3MB：请先只留常用字（子集化）再传。','err');return;}
      busy=true;status('正在上传字体……');
      try{
        const name=file.name.replace(/\.[^.]+$/,'').slice(0,30)||'字体';
        const res=await api('/api/admin/fonts?name='+encodeURIComponent(name),{method:'POST',headers:{'content-type':'application/octet-stream',accept:'application/json'},body:file});
        fontsChanged(res.customFonts,'');
        status('已上传字体「'+res.font.name+'」，现在可以选它了。','ok');
      }catch(e){status('✗ '+(e.message||'没传成'),'err');}
      finally{busy=false;}
    };
    // (the file input itself is left plain and out of sight: the button is its label)
    pick.style.cssText='position:absolute;opacity:0;width:1px;height:1px;pointer-events:none';
    const lab=el('label','b small','选择字体文件上传…');lab.style.cssText='position:relative;justify-self:start;cursor:pointer';lab.appendChild(pick);
    box.append(h,note);
    if(list.length)box.appendChild(rows);
    box.appendChild(lab);
    return box;
  }
  function paperField(){
    const wrap=el('div');wrap.style.cssText='display:grid;gap:14px';
    const minis=[];
    const repaint=()=>minis.forEach(([pg,pat,tone])=>T.paperStyle(pg,pat||draft.paperStyle||'grid',tone||draft.paperTone||'cream'));
    const group=(label,key,opts,kind)=>{
      const g=el('div');
      const l=el('div','hintx');l.style.cssText='font:500 12px/1.2 var(--print);margin-bottom:6px';l.textContent=label;
      const w=el('div','cvpick pppick');w.setAttribute('role','radiogroup');w.setAttribute('aria-label',label);
      const cur=draft[key]||Object.keys(opts)[0];
      Object.entries(opts).forEach(([k,name])=>{
        const o=el('label','cvopt');
        const r=el('input');r.type='radio';r.name='f-'+key;r.value=k;r.checked=cur===k;
        r.onchange=()=>{if(r.checked){draft[key]=k;repaint();changed();}};
        const mini=el('div','cvmini ppmini page r');mini.setAttribute('aria-hidden','true');
        minis.push([mini,kind==='pattern'?k:null,kind==='tone'?k:null]);
        o.append(r,mini,el('span',null,name));w.appendChild(o);
      });
      g.append(l,w);return g;
    };
    wrap.append(group('纹路','paperStyle',T.PAPERS,'pattern'),group('纸色','paperTone',T.TONES,'tone'));
    // 夜间书页: the paper darkens with the system's dark mode
    const nl=el('label','check1'),nb=el('input');nb.type='checkbox';nb.id='f-nightPaper';nb.checked=draft.nightPaper!=='off';
    nb.onchange=()=>{draft.nightPaper=nb.checked?'auto':'off';changed();};
    nl.append(nb,el('span',null,'夜间书页：系统是深色模式时，纸页也变暗'));
    wrap.append(nl,el('div','hintx','关掉的话，深色模式下只有桌面变暗，纸还是白天的样子。'));
    repaint();return wrap;
  }
  function coverStickerField(){
    const wrap=el('div');
    const l=el('div','hintx');l.style.cssText='font:500 12px/1.2 var(--print);margin-bottom:5px';l.textContent='封面上原来的贴纸（点一下隐藏 / 显示）';
    const row=el('div','chips');row.setAttribute('role','group');row.setAttribute('aria-label','封面上原来的贴纸');
    COVER_STICKERS.forEach(([k,label])=>{
      const b=el('button','chip',label);b.type='button';
      const paint=()=>b.setAttribute('aria-pressed',csv(draft.coverHide).includes(k)?'false':'true');
      b.onclick=()=>{const h=csv(draft.coverHide);draft.coverHide=(h.includes(k)?h.filter(x=>x!==k):h.concat(k)).join(',');paint();changed();};
      paint();row.appendChild(b);
    });
    wrap.append(l,row);return wrap;
  }
  function coverPhotoField(){
    const wrap=el('div');
    const l=el('div','hintx');l.style.cssText='font:500 12px/1.2 var(--print);margin-bottom:5px';
    l.textContent='我的贴纸（最多 4 张，会带白边贴在封面上；透明背景的 PNG 效果最好）';
    const row=el('div','cphotos');
    const paint=()=>{
      row.textContent='';
      const keys=csv(draft.coverPhotos);
      keys.forEach(k=>{
        const t=el('div','cphoto');t.style.backgroundImage='url("/img/'+k+'")';
        const x=el('button','cx','×');x.type='button';x.setAttribute('aria-label','拿掉这张');
        x.onclick=()=>{draft.coverPhotos=csv(draft.coverPhotos).filter(y=>y!==k).join(',');paint();changed();};
        t.appendChild(x);row.appendChild(t);
      });
      if(keys.length<4){
        const fb=el('span','b small filebtn','添加图片');
        const inp=el('input');inp.type='file';inp.accept='image/png,image/webp,image/jpeg,image/gif';inp.setAttribute('aria-label','添加封面贴纸');
        fb.appendChild(inp);row.appendChild(fb);
        inp.addEventListener('change',async()=>{
          const file=inp.files&&inp.files[0];if(!file)return;
          fb.firstChild.textContent='上传中……';status('正在上传……');
          try{
            const blob=await shrink(file,600,true);
            const r=await api('/api/admin/photos',{method:'POST',headers:{'content-type':blob.type,accept:'application/json'},body:blob});
            draft.coverPhotos=csv(draft.coverPhotos).concat(r.key).join(',');paint();changed();
            status('图片已上传，记得保存设置。','ok');
          }catch(e){fb.firstChild.textContent='添加图片';status(e.message||'上传失败','err');}
        });
      }
    };
    paint();wrap.append(l,row);return wrap;
  }
