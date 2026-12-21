  /* ---------- photos: up to three, each with its caption ---------- */
  const MAX_PHOTOS=3;
  function photoList(){
    if(!Array.isArray(draft.photos))draft.photos=draft.photoKey?[{key:draft.photoKey,cap:draft.photoCap||'',url:draft.photoUrl}]:[];
    return draft.photos;
  }
  // the first photo is also photoKey / photoCap (what older readers of a page look at)
  function syncFirst(){const f=draft.photos[0];draft.photoKey=f?f.key:'';draft.photoCap=f?f.cap:'';delete draft.photoUrl;}
  function photoField(){
    const wrap=el('div'),list=photoList();
    const l=el('div','hintx');l.style.cssText='font:500 12px/1.2 var(--print);margin-bottom:5px';
    l.textContent='可空，最多 '+MAX_PHOTOS+' 张，像拍立得一样贴在页上：一张放在字旁边，两三张在标题下面排一排。';
    wrap.appendChild(l);
    list.forEach((ph,i)=>{
      const row=el('div','photo-field');
      const th=el('div','thumb');th.style.backgroundImage='url("'+(ph.url||'/img/'+ph.key)+'")';
      const acts=el('div','photo-actions');
      if(i>0){const up=el('button','b small','往前放');up.type='button';up.onclick=()=>{list.splice(i-1,0,list.splice(i,1)[0]);syncFirst();drawForm();changed();};acts.appendChild(up);}
      const rm=el('button','b small','拿掉');rm.type='button';rm.onclick=()=>{list.splice(i,1);syncFirst();drawForm();changed();};acts.appendChild(rm);
      const cap=el('input');cap.type='text';cap.maxLength=30;cap.placeholder='照片下面的小字，比如：2023 · 海边';cap.value=ph.cap||'';
      cap.id='f-photoCap'+i;cap.setAttribute('aria-label','第 '+(i+1)+' 张照片的说明');
      cap.addEventListener('input',()=>{ph.cap=cap.value;syncFirst();changed();});
      const right=el('div');right.style.cssText='display:grid;gap:8px';right.append(cap,acts);
      row.append(th,right);wrap.appendChild(row);
    });
    if(list.length<MAX_PHOTOS){
      const acts=el('div','photo-actions');acts.style.marginTop=list.length?'8px':'0';
      const fb=el('span','b small filebtn',list.length?'再加一张':'选择照片');
      const inp=el('input');inp.type='file';inp.multiple=true;inp.accept='image/jpeg,image/png,image/webp,image/gif,image/heic';inp.id='f-photo';inp.setAttribute('aria-label','选择照片');
      fb.appendChild(inp);acts.appendChild(fb);wrap.appendChild(acts);
      inp.addEventListener('change',async()=>{
        const files=[...(inp.files||[])].slice(0,MAX_PHOTOS-list.length);if(!files.length)return;
        fb.firstChild.textContent='上传中……';status('正在压缩并上传照片……');
        try{
          let info=null,day=null;
          for(const file of files){
            info=info||await exifOf(file).catch(()=>null);
            day=day||photoDay(info);
            const blob=await shrink(file);
            const r=await api('/api/admin/photos?date='+day,{method:'POST',headers:{'content-type':blob.type,accept:'application/json'},body:blob});
            list.push({key:r.key,cap:'',url:URL.createObjectURL(blob)});
          }
          const said=await fromPhoto(info);
          syncFirst();drawForm();changed();
          status(said.length?'照片已上传，按照片的拍摄信息填好了'+said.join('、')+'，记得保存这一页。':'照片已上传，记得保存这一页。','ok');
        }catch(e){syncFirst();drawForm();changed();status(e.message||'照片上传失败','err');}
      });
    }
    return wrap;
  }
  /* how a photo is shrunk before it goes up: the long side capped, never enlarged; a GIF is left alone
     (it may move). Pure, so the tests can hold it to account (tests/photos.test.mjs). */
  function shrinkPlan(w,h,max){
    const k=Math.min(1,max/Math.max(w,h));
    return {width:Math.max(1,Math.round(w*k)),height:Math.max(1,Math.round(h*k)),scaled:k<1};
  }
  const shrinkSkip=type=>type==='image/gif';
  /* photos go up redrawn (big NAS originals shrunk to 1600px): never as they came, since a camera's EXIF
     (where it was taken, to the metre) would be public with them. What the admin wants from it is read before
     (exifOf, in photoField). WebP at 0.85 where the browser can encode it, JPEG 0.85 where it can't. */
  async function shrink(file,max=1600,keepAlpha=false){
    if(shrinkSkip(file.type))return file;
    let bmp;
    // from-image: the EXIF orientation is applied to the pixels, so a portrait photo doesn't land sideways
    try{bmp=await createImageBitmap(file,{imageOrientation:'from-image'});}
    catch(e){try{bmp=await createImageBitmap(file);}catch(e2){throw new Error('这个格式浏览器打不开，请换成 JPG 或 PNG');}}
    const plan=shrinkPlan(bmp.width,bmp.height,max);
    const c=document.createElement('canvas');c.width=plan.width;c.height=plan.height;
    c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
    const encode=(type,q)=>new Promise(res=>c.toBlob(b=>res(b),type,q));
    // cover stickers keep a transparent background: re-encode PNG / WebP as PNG, not JPEG
    if(keepAlpha&&/^image\/(png|webp)$/.test(file.type)){
      const png=await encode('image/png');
      if(!png)throw new Error('压缩失败');
      return png;
    }
    let blob=await encode('image/webp',0.85);
    if(!blob||blob.type!=='image/webp')blob=await encode('image/jpeg',0.85);   // no WebP encoder here
    if(!blob)throw new Error('压缩失败');
    // already small and the redraw only made it bigger: keep the original — except a JPEG, whose EXIF
    // (precise GPS included) must never go public, so a JPEG is always the redrawn one
    if(!plan.scaled&&blob.size>=file.size&&file.type!=='image/jpeg')return file;
    return blob;
  }

  /* When and where a JPEG was taken, from its EXIF: {date:'YYYY-MM-DD', lat, lon} (either may be missing), or
     null. Only the start of the file is read; anything unexpected is simply no answer. */
  async function exifOf(file){
    if(!/jpe?g/i.test(file.type||file.name))return null;
    const v=new DataView(await file.slice(0,262144).arrayBuffer());
    if(v.byteLength<4||v.getUint16(0)!==0xFFD8)return null;
    let o=2;
    while(o+4<=v.byteLength){
      const mk=v.getUint16(o),len=v.getUint16(o+2);
      if((mk&0xFF00)!==0xFF00||mk===0xFFDA)return null;
      if(mk===0xFFE1&&o+10<=v.byteLength&&v.getUint32(o+4)===0x45786966)return tiff(v,o+10);   // "Exif"
      o+=2+len;
    }
    return null;
  }
  function tiff(v,t){
    const le=v.getUint16(t)===0x4949,u16=p=>v.getUint16(p,le),u32=p=>v.getUint32(p,le);
    // an IFD's entries: tag → [type, count, where its value is]
    const ifd=at=>{
      const m=new Map();if(!at||t+at+2>v.byteLength)return m;
      const n=u16(t+at);
      for(let i=0;i<n;i++){
        const e=t+at+2+i*12;if(e+12>v.byteLength)break;
        const type=u16(e+2),count=u32(e+4),size=({1:1,2:1,3:2,4:4,5:8,7:1,9:4,10:8})[type]||1;
        m.set(u16(e),[type,count,count*size>4?t+u32(e+8):e+8]);
      }
      return m;
    };
    const ascii=x=>{if(!x)return '';let s='';for(let i=0;i<x[1]&&x[2]+i<v.byteLength;i++){const c=v.getUint8(x[2]+i);if(!c)break;s+=String.fromCharCode(c);}return s;};
    const num=x=>(x[0]===3?u16(x[2]):u32(x[2]));
    const rats=x=>{const r=[];for(let i=0;i<x[1]&&x[2]+i*8+8<=v.byteLength;i++){const d=u32(x[2]+i*8+4);r.push(d?u32(x[2]+i*8)/d:0);}return r;};
    const ifd0=ifd(u32(t+4));
    const ex=ifd0.has(0x8769)?ifd(num(ifd0.get(0x8769))):new Map();
    const gps=ifd0.has(0x8825)?ifd(num(ifd0.get(0x8825))):new Map();
    const out={};
    const dm=/^(\d{4}):(\d{2}):(\d{2})/.exec(ascii(ex.get(0x9003))||ascii(ex.get(0x9004))||ascii(ifd0.get(0x0132)));
    if(dm&&dm[1]!=='0000')out.date=dm[1]+'-'+dm[2]+'-'+dm[3];
    const deg=(ref,val)=>{if(!gps.has(val))return null;const [d,m,s]=rats(gps.get(val));const x=(d||0)+(m||0)/60+(s||0)/3600;return /[SW]/.test(ascii(gps.get(ref)))?-x:x;};
    const la=deg(1,2),lo=deg(3,4);
    if(la!=null&&lo!=null&&(la||lo)&&Math.abs(la)<=90&&Math.abs(lo)<=180){out.lat=la;out.lon=lo;}
    return out.date||out.lat!=null?out:null;
  }
  /* what a photo knows, onto the page: its day (a new page still on today's date takes it), and where it was
     taken with that day's weather, for a page without a place yet. Only what's still empty; nothing saved. */
  /* the folder a photo goes to in R2 is the day of its page (p/YYYY/MM/DD/…): the page's date, or, when this photo is
     about to make a new page the day it was taken (fromPhoto below), that day — worked out before the upload */
  const photoDay=info=>info&&info.date&&sel==='new'&&draft.date===T.todayStr()&&info.date<draft.date?info.date:draft.date;
  async function fromPhoto(info){
    const said=[];
    if(!info)return said;
    if(info.date&&sel==='new'&&draft.date===T.todayStr()&&info.date<draft.date){draft.date=info.date;said.push('日期');}
    if(info.lat!=null&&!draft.place&&!draft.geo){
      const la=+info.lat.toFixed(2),lo=+info.lon.toFixed(2);
      draft.geo=la+','+lo;said.push('坐标');
      const [name,w]=await Promise.all([placeAt(info.lat,info.lon).catch(()=>''),draft.weather?'':weatherOn(draft.date,la,lo).catch(()=>'')]);
      if(name){draft.place=name;said.push('地点');}
      if(w){draft.weather=w;said.push('天气');}
    }
    return said;
  }

  /* ---------- save / delete ---------- */
  async function save(){
    if(busy||!draft)return false;
    if(sel==='new'&&newLock){
      if([...newLock.p1].length<4){status('口令至少 4 个字符（不想上锁就清空）。','err');const i=$('nl1');if(i)i.focus();return false;}
      if(newLock.p1!==newLock.p2){status('两次输入的口令不一样。','err');const i=$('nl2');if(i)i.focus();return false;}
    }
    if(!isSet(sel)){
      if(!T.parseDate(draft.date)){status('请填日期。','err');return false;}
      if(!String(draft.title||'').trim()){status('标题不能为空。','err');const t=$('f-title');if(t)t.focus();return false;}
    }
    busy=true;status('正在保存……');
    try{
      if(isSet(sel)){
        const r=await sendJson('PUT','/api/admin/settings',stripLocal(draft));
        settings=r.settings;aiKey=r.ai||{};metingSecret=!!(r.meting&&r.meting.secretSet);draft=Object.assign({},settings);base=JSON.stringify(draft);T.useSite(settings);
        drawForm();status('已保存，刷新主页就能看到。','ok');
      }else{
        const body=stripLocal(draft);
        const r=sel==='new'?await sendJson('POST','/api/admin/entries',body):await sendJson('PUT','/api/admin/entries/'+encodeURIComponent(sel),body);
        const en=r.entry;const i=entries.findIndex(e=>e.id===en.id);
        let lockNote='';
        if(sel==='new'&&newLock){
          try{await sendJson('PUT','/api/admin/locks/'+encodeURIComponent(en.id),{password:newLock.p1});en.locked=true;lockNote='，并已上锁';}
          catch(e){lockNote='，但上锁没成功：'+(e.message||'稍后在下面「单独上锁」里再设');}
          newLock=null;
        }
        if(i>=0)en.locked=entries[i].locked;          // the lock is kept apart from the page's fields
        if(i>=0)entries[i]=en;else entries.push(en);
        // photos just uploaded keep showing from this browser's copy
        const urls=new Map((draft.photos||[]).filter(p=>p.url).map(p=>[p.key,p.url]));
        sel=en.id;draft=Object.assign({},en);
        draft.photos=(en.photos||[]).map(p=>Object.assign({},p,urls.has(p.key)?{url:urls.get(p.key)}:{}));
        base=JSON.stringify(stripLocal(draft));
        drawList();drawForm();status((en.status==='draft'?'已存为草稿，主页上还看不到':isScheduled(en)?'已定时，'+en.date.replace(/-/g,'.')+' 读者才能看到':'已发布，主页刷新就能看到')+lockNote+'。',lockNote.includes('没成功')?'err':'ok');
        refreshCard(en);
      }
      return true;
    }catch(e){
      // a failed publish/unpublish shouldn't leave the button label lying about the state
      if(!isSet(sel)&&sel!=='new'){const en=entries.find(x=>x.id===sel);if(en)draft.status=en.status;}
      status(e.message||'保存失败，稍后再试。','err');return false;
    }
    finally{busy=false;}
  }
  async function remove(){
    if(busy)return;busy=true;status('正在移到回收站……');
    try{
      await api('/api/admin/entries/'+encodeURIComponent(sel),{method:'DELETE'});
      entries=entries.filter(e=>e.id!==sel);sel=backTo;backTo=null;draft=null;base='';
      drawList();drawForm();
    }catch(e){status(e.message||'没移成','err');}
    finally{busy=false;}
  }
  document.addEventListener('keydown',e=>{if((e.metaKey||e.ctrlKey)&&e.key==='s'){e.preventDefault();save();}});
  window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue='';}});

  /* ---------- boot ---------- */
  (async()=>{
    try{
      const me=await api('/api/admin/me');
      $('who').textContent='已登录'+(me.login?' @'+me.login:'');$('logout').hidden=false;
      // all the settings, the AI's too (the public /api/settings leaves those out)
      const [e,s]=await Promise.all([api('/api/admin/entries'),api('/api/admin/settings')]);
      entries=e.entries||[];settings=s.settings||{};aiKey=s.ai||{};metingSecret=!!(s.meting&&s.meting.secretSet);bookLocked=!!e.bookLocked;
      T.useSite(settings);   // the preview draws pages as the book does (the little map needs the Mapbox token)
      entries.forEach(en=>{if(en.dayLocked)dayLocks.add(en.date);});
      drawList();drawForm();fillMissingCards();
    }catch(err){
      // not signed in, or the Worker can't do sign-in yet (e.g. GitHub app not configured): either way, the login sheet says why
      if(!$('gate').hidden)return;
      gate();$('gateMsg').textContent=err.message||'加载失败，刷新再试。';
    }
  })();
})();
