  /* ---------- "written on the page" reveal, like the video ---------- */
  const STROKED='path,line,rect,circle,ellipse,polyline,polygon';
  function prepDraw(page){
    // page must be laid out (in the measuring box or visible)
    const items=[];
    page.querySelectorAll('.body svg').forEach(svg=>{
      if(svg.querySelector(':scope>use')&&svg.children.length===1){items.push({el:svg,kind:'pop'});return;}
      svg.querySelectorAll(STROKED).forEach(sh=>{
        const cs=getComputedStyle(sh);
        const hasStroke=cs.stroke&&cs.stroke!=='none'&&parseFloat(cs.strokeWidth)>0;
        const hasFill=cs.fill&&cs.fill!=='none'&&cs.fill!=='transparent'&&cs.fillOpacity!=='0';
        let len=0;if(hasStroke){try{len=sh.getTotalLength();}catch(e){len=0;}}
        if(hasStroke&&len>0&&!cs.strokeDasharray.match(/\d/)){items.push({el:sh,kind:'stroke',len,fill:hasFill});}
        else if(hasStroke||hasFill){items.push({el:sh,kind:'fade'});}
      });
      svg.querySelectorAll('text').forEach(t=>items.push({el:t,kind:'fade'}));
    });
    page.querySelectorAll('.body h2,.body .latin,.body .hand,.body .jtext>:not(.jcomic):not(.jph),.body .label,.body .bub,.body .stamp,.body .photo,.body .jph,.body .tape,.body .check,.body .wash,.body .comic .time,.body .jcomic .time,.body [data-draw]').forEach(n=>{
      if(n.closest('svg'))return;
      items.push({el:n,kind:n.classList.contains('stamp')?'stamp':'text'});
    });
    // de-dup nested text nodes: keep outermost
    const set=new Set(items.map(i=>i.el));
    const final=items.filter(i=>{if(i.kind!=='text')return true;let p=i.el.parentElement;while(p&&p!==page){if(set.has(p)&&items.find(x=>x.el===p&&x.kind==='text'))return false;p=p.parentElement;}return true;});
    final.forEach(i=>{
      if(i.kind==='stroke'){i.el.style.strokeDasharray=i.len+' '+i.len;i.el.style.strokeDashoffset=String(i.len);if(i.fill)i.el.style.fillOpacity='0';}
      else if(i.kind==='fade'){i.el.style.fillOpacity='0';i.el.style.opacity='0';}
      else i.el.style.opacity='0';
    });
    page.__draw=final;page.dataset.draw='pending';
  }
  /* prepDraw when the page is first come near, not for every page of the book at the start: it costs a computed
     style for every stroke and shape on the page. A page never prepared has no data-draw yet. */
  function prepOnce(page){
    if(page&&page.dataset.draw===undefined&&(page.classList.contains('day')||page.classList.contains('jp')))prepDraw(page);
  }
  function playDraw(page){
    if(!page||page.dataset.draw!=='pending')return;
    page.dataset.draw='done';
    const items=page.__draw||[];page.__draw=null;
    const strokes=items.filter(i=>i.kind==='stroke'||i.kind==='fade'||i.kind==='pop');
    const texts=items.filter(i=>i.kind==='text'||i.kind==='stamp');
    let t=0;
    // texts in reading order, then drawing — pen goes title first like the video's captions
    const order=texts.slice(0,2).concat(strokes).concat(texts.slice(2));
    const drawDur=Math.min(1600,300+strokes.length*18);
    // doodles give a little hop once the pen has finished with them
    if(page.querySelector('.jstk'))setTimeout(()=>page.classList.add('inked'),drawDur+900);
    order.forEach((i,idx)=>{
      const el=i.el;
      if(i.kind==='stroke'){
        const d=Math.min(900,180+i.len*1.4);
        el.animate([{strokeDashoffset:i.len},{strokeDashoffset:0}],{duration:d,delay:t,easing:'ease-in-out',fill:'forwards'}).finished.then(()=>{el.style.strokeDasharray='';el.style.strokeDashoffset='';}).catch(()=>{});
        if(i.fill)el.animate([{fillOpacity:0},{fillOpacity:1}],{duration:380,delay:t+d*0.7,easing:'ease-out',fill:'forwards'}).finished.then(()=>{el.style.fillOpacity='';}).catch(()=>{});
        t+=drawDur/Math.max(strokes.length,1);
      }else if(i.kind==='fade'){
        el.animate([{opacity:0,fillOpacity:0},{opacity:1,fillOpacity:1}],{duration:420,delay:t+260,easing:'ease-out',fill:'forwards'}).finished.then(()=>{el.style.opacity='';el.style.fillOpacity='';}).catch(()=>{});
        t+=drawDur/Math.max(strokes.length,1);
      }else if(i.kind==='pop'){
        el.animate([{opacity:0},{opacity:1}],{duration:420,delay:t+120,easing:'ease-out',fill:'forwards'}).finished.then(()=>{el.style.opacity='';}).catch(()=>{});
      }else if(i.kind==='stamp'){
        el.animate([{opacity:0},{opacity:.85}],{duration:220,delay:t,easing:'ease-out',fill:'forwards'}).finished.then(()=>{el.style.opacity='';}).catch(()=>{});
        t+=120;
      }else{
        // written left-to-right: a clip wipe, no movement
        el.animate([{opacity:1,clipPath:'inset(-8px 100% -8px -8px)'},{opacity:1,clipPath:'inset(-8px -8px -8px -8px)'}],{duration:520,delay:t,easing:'linear',fill:'both'}).finished.then(a=>{el.style.opacity='';a.cancel();}).catch(()=>{});
        t+=idx<2?260:150;
      }
    });
  }


  /* ---------- a closer look: the page(s) open now, big, over the desk ----------
     On a phone a 530px page is shown at about two thirds of its size, too small for its small print (the
     footer, the corner calendar). This lays a copy of the open page(s) over the desk as wide as the screen,
     zoomable (＋/－, a double tap, or the browser's own pinch) and scrolled like any page. A copy of the live
     page, so it's exactly what the book shows, as it looks once written. ×, Esc and the back button close it. */
  const ZOOMS=[1,1.6,2.4];
  const svg16=(p,w)=>'<svg width="'+(w||18)+'" height="'+(w||18)+'" viewBox="0 0 16 16" aria-hidden="true">'+p+'</svg>';
  const SHARE_ICON='<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.2 6.2H4a1.6 1.6 0 0 0-1.6 1.6v5.4A1.6 1.6 0 0 0 4 14.8h8a1.6 1.6 0 0 0 1.6-1.6V7.8A1.6 1.6 0 0 0 12 6.2h-1.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 10V1.6M5.2 4.2 8 1.4l2.8 2.8" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const RD_ICONS={
    out:svg16('<circle cx="6.8" cy="6.8" r="4.9" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.4 10.4 14.5 14.5M4.6 6.8h4.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'),
    in:svg16('<circle cx="6.8" cy="6.8" r="4.9" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.4 10.4 14.5 14.5M4.6 6.8h4.4M6.8 4.6v4.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'),
    x:svg16('<path d="M3.6 3.6l8.8 8.8M12.4 3.6l-8.8 8.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>'),
  };
  function reader(nodes){
    nodes=nodes.filter(Boolean);
    if(!nodes.length||document.querySelector('.reader'))return;
    const back=document.activeElement;
    const box=el('div','reader');box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-label','放大看这一页');
    const sc=el('div','rd-scroll'),list=el('div','rd-pages');sc.tabIndex=0;sc.appendChild(list);
    // the bar: zoom out, how big (a tap: back to fitting the screen), zoom in | 分享 | close
    const btn=(cls,html,label)=>{const b=el('button','rd-btn'+(cls?' '+cls:''));b.type='button';b.innerHTML=html;b.setAttribute('aria-label',label);b.title=label;return b;};
    const bar=el('div','rd-bar'),out=btn('',RD_ICONS.out,'缩小'),lvl=btn('rd-lvl','1×','适合屏幕'),inn=btn('',RD_ICONS.in,'放大'),x=btn('rd-x',RD_ICONS.x,'关闭（Esc）');
    bar.append(out,lvl,inn,x);box.append(sc,bar);
    // 分享: a diary page's link for sharing (/p/<id>: chat apps show its card), by the phone's share sheet or copied
    const shared=sharable(nodes);
    if(shared&&!/^\/admin/.test(location.pathname)){
      const sb=btn('rd-share',SHARE_ICON,'分享这一页'),sl=el('span',null,'分享');sb.appendChild(sl);
      sb.onclick=()=>sharePage(shared,t=>{sl.textContent=t||'分享';});
      bar.insertBefore(el('span','rd-sep'),x);bar.insertBefore(sb,x);
    }
    // on a touch screen "fit" is barely bigger than the book: say how to get closer (fades by itself)
    const tip=window.matchMedia&&matchMedia('(pointer: coarse)').matches?el('div','rd-tip','双击页面放大，双指也可以'):null;
    if(tip)box.appendChild(tip);
    const sheets=nodes.map(n=>{
      const c=n.cloneNode(true);
      // as it looks once written: take away what the draw-in hides until the pen gets there
      for(const e of c.querySelectorAll('[style]')){
        const st=e.style;
        if(st.opacity==='0')st.opacity='';
        if(st.fillOpacity==='0')st.fillOpacity='';
        if(st.strokeDashoffset){st.strokeDasharray='';st.strokeDashoffset='';}
      }
      // ids stay with the book's own page; a button in the copy presses the book's (复制 on 写信给我)
      c.querySelectorAll('[id]').forEach(e=>{e.dataset.rid=e.id;e.removeAttribute('id');});
      c.style.transform=c.style.position=c.style.left=c.style.top='';
      const sh=el('div','rd-sheet');sh.appendChild(c);list.appendChild(sh);
      return{sh,c};
    });
    list.addEventListener('click',e=>{
      const b=e.target.closest('button[data-rid]'),o=b&&document.getElementById(b.dataset.rid);
      if(!o)return;
      o.click();
      const echo=()=>{b.textContent=o.textContent;};
      setTimeout(echo,60);setTimeout(echo,1700);
    });
    let z=0;
    function size(){
      // "fit" is as wide as the screen allows (on a big screen no bigger than 1.4×)
      const k=Math.min((sc.clientWidth-24)/530,1.4)*ZOOMS[z];
      sheets.forEach(({sh,c})=>{sh.style.width=530*k+'px';sh.style.height=740*k+'px';c.style.transform='scale('+k+')';});
      out.disabled=z===0;inn.disabled=z===ZOOMS.length-1;
      lvl.textContent=ZOOMS[z]+'×';lvl.disabled=z===0;
    }
    // zoom about a point on the screen (the middle by default): what's under it stays under it
    function zoom(to,cx,cy){
      to=Math.max(0,Math.min(ZOOMS.length-1,to));
      if(to===z)return;
      const r=sc.getBoundingClientRect();
      const px=(cx==null?r.width/2:cx-r.left),py=(cy==null?r.height/2:cy-r.top);
      const fx=(sc.scrollLeft+px)/sc.scrollWidth,fy=(sc.scrollTop+py)/sc.scrollHeight;
      z=to;size();if(tip)tip.remove();
      sc.scrollLeft=fx*sc.scrollWidth-px;sc.scrollTop=fy*sc.scrollHeight-py;
    }
    // a double tap zooms in on that spot (and back out); the page's own double-tap zoom is off (touch-action)
    let tap=0,tx=0,ty=0,tapped=0;
    sc.addEventListener('pointerup',e=>{
      if(e.pointerType==='mouse'||e.target.closest('a,button'))return;
      if(e.timeStamp-tap<320&&Math.hypot(e.clientX-tx,e.clientY-ty)<30){tap=0;tapped=e.timeStamp;zoom(z?0:1,e.clientX,e.clientY);}
      else{tap=e.timeStamp;tx=e.clientX;ty=e.clientY;}
    });
    sc.addEventListener('dblclick',e=>{
      if(e.timeStamp-tapped<600||e.target.closest('a,button'))return;
      zoom(z?0:1,e.clientX,e.clientY);
    });
    sc.addEventListener('mousedown',e=>{if(e.detail>1)e.preventDefault();});   // no word selected by the double click
    inn.onclick=()=>zoom(z+1);out.onclick=()=>zoom(z-1);lvl.onclick=()=>zoom(0);
    // one step in the history, so the back button (or swipe) closes it rather than leaving the site
    history.pushState({techoReader:1},'');
    const done=()=>{if(history.state&&history.state.techoReader)history.back();else close();};
    x.onclick=done;
    const onKey=e=>{
      if(e.key==='Escape'){e.preventDefault();done();return;}
      if(e.target.closest&&e.target.closest('input,textarea,select,[contenteditable]'))return;
      // arrows scroll the copy, they don't turn the book behind it
      if(e.key==='ArrowLeft'||e.key==='ArrowRight')e.stopPropagation();
      if(e.key==='+'||e.key==='='){e.preventDefault();zoom(z+1);}
      if(e.key==='-'){e.preventDefault();zoom(z-1);}
    };
    function close(){
      if(!box.isConnected)return;
      box.remove();document.documentElement.classList.remove('reading');
      window.removeEventListener('keydown',onKey,true);window.removeEventListener('popstate',close);window.removeEventListener('resize',size);
      if(back&&back.focus)back.focus({preventScroll:true});
    }
    window.addEventListener('keydown',onKey,true);window.addEventListener('popstate',close);window.addEventListener('resize',size);
    document.documentElement.classList.add('reading');
    document.body.appendChild(box);
    size();
    sc.focus({preventScroll:true});
  }
