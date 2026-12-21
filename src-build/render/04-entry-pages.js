  /* A diary page. entryShell: the paper, its date and (the first page) the title, the stamp and the photos,
     with an empty .jtext for the words; a page carrying on from the one before says so at its top instead.
     entryEnd: how the page ends, the note's stickers, the mug and the quote at its foot (the last page), or
     接下页 (any other). entryPage is the whole of it on one page; entryPages as many pages as it takes. */
  function entryShell(en,side,first){
    const dt=parseDate(en.date)||parseDate(todayStr());
    const p=el('div','page '+side+' jp'+(first?'':' cont'));
    if(en.id)p.dataset.id=en.id;          // for 放大看's 分享 (/p/<id>)
    const h=dateHead(dt,first?en.aside:null,en);
    const b=el('div','body');
    const tx=el('div','jtext');
    if(!first){b.append(el('div','jcont hand',(en.title||'（无题）')+' · 续'),tx);return finish();}
    if(en.stamp){const st=el('div','stamp',[...en.stamp][0]);st.style.cssText='top:0;right:4px';b.appendChild(st);}
    const jt=el('div','jt');jt.appendChild(el('h2',null,en.title||'（无题）'));
    if(en.latin)jt.appendChild(el('div','latin',en.latin));
    b.appendChild(jt);
    // photos, like the sample pages' snapshots: one sits beside the words (they run round it), two or three
    // are taped down in a loose row under the title
    const k=en.lock&&keys()[en.lock];        // an opened locked page's photos need its key too
    const shots=photosOf(en).map((ph,i,all)=>{
      const f=el('figure','jph'),img=el('img');img.alt=ph.cap||'';img.decoding='async';img.loading='lazy';
      img.src=ph.url||('/img/'+ph.key+(k?'?k='+encodeURIComponent(k):''));
      f.append(el('div','tape'),img);
      if(ph.cap)f.appendChild(el('figcaption','cap',ph.cap));
      if(all.length>1)f.style.setProperty('--tilt',[-3,2.5,-1.5][i]+'deg');
      return f;
    });
    if(shots.length>1){const row=el('div','jphs n'+shots.length);shots.forEach(f=>row.appendChild(f));b.appendChild(row);}
    if(shots.length===1)tx.appendChild(shots[0]);
    const map=pageMap(en);if(map)tx.appendChild(map);
    b.appendChild(tx);
    return finish();
    function finish(){
      p.append(h,b);
      const f=el('footer','foot');
      if(side==='r')f.style.right='130px';
      p.appendChild(f);
      if(side==='r'){p.appendChild(el('div','tab',String(dt.mo)));p.appendChild(makeCal(dt.y,dt.mo,dt.d));}
      return {p,b,tx,f};
    }
  }
  function entryEnd(s,en,last){
    s.b.querySelectorAll(':scope>.jstk,:scope>.jmug').forEach(n=>n.remove());
    s.f.textContent='';s.f.classList.toggle('more',!last);
    if(!last){s.f.append('接下页 →');return;}
    const stk=(Array.isArray(en.stickers)?en.stickers:String(en.stickers||'').split(',')).filter(k=>STICKERS[k]).slice(0,2);
    if(stk.length){
      const row=el('div','jstk'+(en.mood&&en.mood!=='none'?' by-mug':''));
      stk.forEach(k=>row.appendChild(stickerSvg(k,62)));
      s.b.appendChild(row);
    }
    if(en.mood&&en.mood!=='none'){const g=mugSvg(en.mood==='sleep'?'mug-sleep':'mug',64);g.setAttribute('class','jmug');s.b.appendChild(g);}
    if(en.quote){s.f.append(en.quote);if(en.quoteSrc)s.f.appendChild(el('small',null,'—— '+en.quoteSrc));}
  }
  // the words of a page, block by block (the note, taped on, last)
  function entryWords(en,into){
    bodyBlocks(en.body,into);
    if(en.note){const n=el('div','label jnote',en.note);n.appendChild(el('div','tape'));into.appendChild(n);}
    return into;
  }
  function entryPage(en,side){
    if(en.locked)return lockedPage(en,side);
    const s=entryShell(en,side,true);
    entryWords(en,s.tx);entryEnd(s,en,true);
    return s.p;
  }

  /* A diary page as many pages as it takes. On one page when the words fit at FIT_MIN or bigger (as big as
     they fit), otherwise they run on at RUN_FS a block at a time (a paragraph, a list, a quote, a comic strip,
     a code block …): a paragraph that doesn't fit what's left of a page is split after a sentence, a list or
     a comic strip after an item, and a heading never ends a page. A +++ line starts a new page. A block too
     big even for a page of its own is cut off at its foot, as a page always was. A card that doesn't fit what's
     left goes to the top of the next page, and the words after it fill the room first. +++ 贴页 lays the cards
     after it out on a page of their own (layCollage). */
  const FIT_MAX=19,FIT_MIN=16,RUN_FS=17,FILL_MIN=90,Z_MIN=.6;
  const over=t=>t.scrollHeight>t.clientHeight+1;
  const SENTENCE=/[^。！？!?；;…]*[。！？!?；;…]+[”’」』）)\]]*\s*|[^。！？!?；;…]+/g;
  /* the biggest size from lo to hi at which `fits`, or null when not even lo does. The bigger the type the taller the
     words, so the ends are looked at first and what is between is halved: a page that will run on is known after two
     looks, not one for every size (each look is a layout). */
  function biggestFit(fits,lo,hi){
    if(fits(hi))return hi;
    if(!fits(lo))return null;
    while(hi-lo>1){const mid=(lo+hi)>>1;if(fits(mid))lo=mid;else hi=mid;}
    return lo;
  }
  function entryPages(en,side){
    // the page's font, else the book's; measured in it, and left on the pages (the admin's preview gets it the same way)
    const id=en.font||(site&&site.bookFont)||'',explicit=id&&(id!=='default'||en.font);
    const m=measure();fontStyle(m,explicit?id:'');
    try{
      const out=entryPagesIn(en,side);
      out.forEach(n=>fontStyle(n,explicit?id:''));
      return out;
    }finally{fontStyle(m,'');}
  }
  function entryPagesIn(en,side){
    if(en.locked)return [lockedPage(en,side)];
    const m=measure();
    m.textContent='';   // (the pages laid out before this one are done with: a growing box makes every measure dearer)
    const one=entryPage(en,side);m.appendChild(one);
    const t1=one.querySelector('.jtext');
    if(!t1.querySelector('.jbrk')){
      const fs=biggestFit(f=>{one.style.setProperty('--jfs',f+'px');return !over(t1);},FIT_MIN,FIT_MAX);
      if(fs!==null){one.style.setProperty('--jfs',fs+'px');return [one];}
    }
    one.remove();
    const queue=[...entryWords(en,el('div')).children];
    const out=[];let s=null;
    const next=()=>{
      s=entryShell(en,(out.length%2===0)===(side==='l')?'l':'r',!out.length);
      s.p.style.setProperty('--jfs',RUN_FS+'px');m.appendChild(s.p);entryEnd(s,en,false);out.push(s);
    };
    const words=()=>[...s.tx.children].filter(c=>!c.classList.contains('jph'));
    // a heading never ends a page: it goes over with what follows it
    const keepHeading=()=>{const w=words(),l=w[w.length-1];if(w.length>1&&l.classList.contains('jh')){s.tx.removeChild(l);queue.unshift(l);}};
    // a card (or a pile) that doesn't fit what's left of a page waits for the next one, and what comes after it
    // fills the room it leaves, as far as it goes (not past a +++); the next page starts with the card. Only
    // when that room is worth it (FILL_MIN): a sliver isn't
    let later=[];
    const room=()=>{const w=words(),l=w[w.length-1];return l?s.tx.getBoundingClientRect().bottom-l.getBoundingClientRect().bottom:s.tx.clientHeight;};
    const turn=(...first)=>{keepHeading();queue.unshift(...later,...first);later=[];next();};
    /* 贴页 (+++ 贴页 up to the next +++): the cards on a page of their own, each as it is, a little askew, one
       over the corner of the one before, down the page left and right; smaller together (--z) if that's what
       it takes to have them all there, and what still doesn't fit on another such page. Words in the section
       follow the cards. */
    const layCollage=()=>{
      const sec=[];while(queue.length&&!queue[0].classList.contains('jbrk'))sec.push(queue.shift());
      const cards=sec.filter(x=>x.matches('.jticket')),rest=sec.filter(x=>!x.matches('.jticket'));
      if(!cards.length){queue.unshift(...rest);return;}
      if(words().length){keepHeading();next();}
      s.p.classList.add('collage');
      const box=el('div','jcollage');s.tx.appendChild(box);box.append(...cards);
      if(!queue.length&&!rest.length)entryEnd(s,en,true);     // the last page: its foot takes room too
      const shrink=()=>{let z=1;box.style.setProperty('--z',z);
        while(over(s.tx)&&z>Z_MIN){z=Math.max(Z_MIN,Math.round((z-.05)*100)/100);box.style.setProperty('--z',z);}};
      shrink();
      const more=[];while(over(s.tx)&&box.children.length>1)more.unshift(box.removeChild(box.lastElementChild));
      if(more.length){
        // as many pages as it takes, the cards shared out evenly among them (not a crowded page and a lone card)
        const fit=box.children.length,all=fit+more.length,per=Math.ceil(all/Math.ceil(all/fit));
        while(box.children.length>per)more.unshift(box.removeChild(box.lastElementChild));
        entryEnd(s,en,false);shrink();
      }
      queue.unshift(...(more.length?[el('div','jbrk collage'),...more]:[]),...rest);
    };
    const run=()=>{
      while(queue.length||later.length){
        if(!queue.length){turn();continue;}
        const b=queue.shift();
        if(b.classList.contains('jbrk')){
          if(later.length)turn(b);
          else if(b.classList.contains('collage'))layCollage();
          else if(words().length)next();
          continue;
        }
        s.tx.appendChild(b);
        if(!over(s.tx))continue;
        s.tx.removeChild(b);
        const [rest,some]=splitBlock(b,s.tx);
        if(!rest)continue;
        if(!some&&!words().length){s.tx.appendChild(rest);continue;}   // too big for any page: cut off
        if(!some&&rest.matches('.jticket,.jstack')&&room()>=FILL_MIN){later.push(rest);continue;}
        queue.unshift(rest);turn();
      }
    };
    next();
    // the ending (stickers, mug) takes room at the foot of the last page: what it pushes out goes over
    for(;;){
      run();
      entryEnd(s,en,true);
      if(!over(s.tx))break;
      while(over(s.tx)&&words().length>1){const w=words();const l=w[w.length-1];s.tx.removeChild(l);queue.unshift(l);}
      if(over(s.tx)&&words().length===1){
        const l=words()[0];s.tx.removeChild(l);
        const [rest,some]=splitBlock(l,s.tx);
        if(!some){s.tx.appendChild(rest||l);if(!queue.length)break;}
        else if(rest)queue.unshift(rest);
      }else if(queue.length){
        // the page has room again: as much of the first block pushed out as fits
        const l=queue.shift(),[rest]=splitBlock(l,s.tx);if(rest)queue.unshift(rest);
      }
      if(!queue.length)break;
      keepHeading();
      entryEnd(s,en,false);next();
    }
    out.forEach((x,k)=>{if(k)x.p.querySelector('.jcont').textContent=(en.title||'（无题）')+' · 续 '+(k+1)+'/'+out.length;});
    return out.map(x=>x.p);
  }
  // as much of block b as fits at the end of tx: a paragraph up to a sentence (a sentence longer than the
  // page, up to a character), a list or a comic strip up to an item. [what's left for the next page (null:
  // nothing), whether any of it went on this page]
  function splitBlock(b,tx){
    if(b.matches('.jstack'))return splitPile(b,tx);
    const items=b.matches('ul,ol,.jcomic');
    if(!items&&b.tagName!=='P')return [b,false];
    const parts=[];
    if(items)parts.push(...b.children);
    else b.childNodes.forEach(n=>{if(n.nodeType===3)(n.data.match(SENTENCE)||[n.data]).forEach(t=>parts.push(document.createTextNode(t)));else parts.push(n);});
    const head=b.cloneNode(false);tx.appendChild(head);
    let i=0;
    for(;i<parts.length;i++){head.appendChild(parts[i]);if(over(tx)){head.removeChild(parts[i]);break;}}
    if(!items&&i===0&&parts.length&&parts[0].nodeType===3){
      const t=parts[0].data,tn=document.createTextNode('');head.appendChild(tn);
      let lo=0,hi=t.length;
      while(lo<hi){const mid=(lo+hi+1)>>1;tn.data=t.slice(0,mid);if(over(tx))hi=mid-1;else lo=mid;}
      if(lo){tn.data=t.slice(0,lo);parts[0]=document.createTextNode(t.slice(lo));}else head.removeChild(tn);
    }
    const some=head.childNodes.length>0;
    if(!some)tx.removeChild(head);
    const left=parts.slice(i);
    if(!items)while(left.length&&(left[0].nodeName==='BR'||(left[0].nodeType===3&&!left[0].data.trim())))left.shift();
    if(!left.length)return [null,true];
    const rest=b.cloneNode(false);left.forEach(n=>rest.appendChild(n));
    if(b.tagName==='OL'&&some)rest.start=head.start+head.children.length;
    if(b.matches('.jcomic'))[head,rest].forEach(c=>{c.className=c.className.replace(/\bn\d\b/,'n'+Math.min(c.children.length,4));});
    return [rest,some];
  }
  /* A pile too tall for what's left: its cards closer together, down to GAP_MIN apart (each still showing what
     it is). Still too tall on a page with other things on it: the whole pile to the next page. Too tall for a
     page of its own: as many as fit there (two at least), the rest a pile of their own (a card, if one) after. */
  const GAP_MIN=44;
  function splitPile(b,tx){
    tx.appendChild(b);
    for(let g=68;over(tx)&&g>=GAP_MIN;g-=4)b.style.setProperty('--gap',g+'px');
    if(!over(tx))return [null,true];
    const alone=![...tx.children].some(c=>c!==b&&!c.classList.contains('jph'));
    const cards=[...b.querySelectorAll(':scope>.jticket')],rest=[];
    if(alone)while(over(tx)&&cards.length>2)rest.unshift(b.removeChild(cards.pop()));
    if(rest.length&&!over(tx)){b.style.removeProperty('--gap');for(let g=68;over(tx)&&g>=GAP_MIN;g-=4)b.style.setProperty('--gap',g+'px');}   // fewer: as far apart as they now can be
    if(over(tx)||!rest.length){
      tx.removeChild(b);b.style.removeProperty('--gap');
      rest.forEach(c=>b.insertBefore(c,b.querySelector(':scope>.jst-n')));
      return [b,false];
    }
    pileUp(b);
    if(rest.length===1){['role','tabindex','aria-label'].forEach(k=>rest[0].removeAttribute(k));rest[0].style.removeProperty('--i');return [rest[0],true];}
    const more=el('div','jstack');more.append(...rest);pileUp(more);
    return [more,true];
  }
  function blankPage(side,text){
    const p=el('div','page '+side+' jp empty');
    const b=el('div','body');
    // text null: just paper (a page left over to keep left and right pages in step)
    if(text!==null){b.appendChild(mugSvg('mug-sleep',64));b.appendChild(el('div','hand',text||'下一页，还空着。'));}
    p.appendChild(b);
    return p;
  }

  /* measuring box: pages are laid out at their natural 530×740 here */
  let meas=null;
  function measure(){
    if(!meas){meas=el('div');meas.style.cssText='position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none';document.body.appendChild(meas);}
    return meas;
  }
  function fitText(p){
    const t=p.querySelector('.jtext');if(!t)return p;
    const wasIn=p.parentNode;
    if(!wasIn||!document.body.contains(p))measure().appendChild(p);
    let fs=19;p.style.setProperty('--jfs',fs+'px');
    while(fs>13&&t.scrollHeight>t.clientHeight+1){fs--;p.style.setProperty('--jfs',fs+'px');}
    return p;
  }

