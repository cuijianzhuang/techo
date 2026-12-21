  /* a password for the whole book ('book') or this one day (its id). Saved at once, apart from the form:
     only a hash is kept, so a forgotten password is simply set again here */
  function lockField(scope){
    const book=scope==='book',day=/^d-/.test(scope)?scope.slice(2):null,en=book||day?null:entries.find(e=>e.id===scope);
    const on=book?bookLocked:day?dayLocks.has(day):!!(en&&en.locked);
    const w=el('div','lockf');
    w.appendChild(el('div','hintx',on
      ?(book?'🔒 整本已上锁：主页上的日记只露出日期，读者输入口令才能看（单独上锁的那几天仍要用各自的口令）。'
        :day?'🔒 今天写成的那一页会上锁：不管是你点「现在就写一页」，还是每晚自动写的，都要用这个口令打开。'
            :'🔒 这一页已单独上锁：只露出日期，要用这里的口令打开，整本的口令打不开它。')
      :(book?'上锁后，主页上所有日记只露出日期，读者在封面输入口令才能看；示例页也会收起来。'
        :day?'今天用随手记写成的那一页要不要上锁？设了口令，写好发布后读者只看得到日期。'
            :'单独上锁后，这一页只露出日期，要用这里设的口令打开（和整本的口令分开）。')));
    const row=el('div','row');
    const mk=(ph,id)=>{const i=el('input');i.type='password';i.autocomplete='new-password';i.placeholder=ph;i.id=id;i.maxLength=128;return i;};
    const p1=mk(on?'新口令（至少 4 个字符）':'口令（至少 4 个字符）','lk1-'+scope),p2=mk('再输一遍','lk2-'+scope);
    const l1=el('label','fld');l1.append(el('span',null,on?'改成新口令':'口令'),p1);
    const l2=el('label','fld');l2.append(el('span',null,'确认'),p2);
    row.append(l1,l2);w.appendChild(row);
    const bar=el('div','bar');
    const go=el('button','b small',on?'改口令':(book?'给整本上锁':day?'今天这一页上锁':'给这一页上锁'));go.type='button';
    const send=async(password,done)=>{
      if(busy)return;busy=true;status('正在保存……');
      try{
        await sendJson('PUT','/api/admin/locks/'+encodeURIComponent(scope),{password});
        const now=password!==null;
        if(book)bookLocked=now;else if(day){if(now)dayLocks.add(day);else dayLocks.delete(day);}else if(en)en.locked=now;
        drawList();if(sel==='jots')drawJots(true);else drawForm();status(done,'ok');
      }catch(e){status(e.message||'没有保存成功','err');}
      finally{busy=false;}
    };
    go.onclick=()=>{
      if([...p1.value].length<4){status('口令至少 4 个字符。','err');p1.focus();return;}
      if(p1.value!==p2.value){status('两次输入的口令不一样。','err');p2.focus();return;}
      send(p1.value,on?'口令已改好；读者需要用新口令重新打开。':'已上锁。');
    };
    bar.appendChild(go);
    if(on){
      const off=el('button','b small warn','取消上锁');off.type='button';
      off.onclick=()=>send(null,book?'整本已取消上锁。':day?'今天这一页不上锁了。':'这一页已取消上锁。');
      bar.appendChild(off);
    }
    w.appendChild(bar);
    return w;
  }
  /* a new page can be locked as it's saved: the password waits here until the page exists */
  function newLockField(){
    const w=el('div','lockf');
    w.appendChild(el('div','hintx','想让这一页只给知道口令的人看，就在这里设口令；不填就不上锁。保存时一起生效。'));
    const row=el('div','row');
    const mk=(ph,id)=>{const i=el('input');i.type='password';i.autocomplete='new-password';i.placeholder=ph;i.id=id;i.maxLength=128;return i;};
    const p1=mk('口令（至少 4 个字符，可不填）','nl1'),p2=mk('再输一遍','nl2');
    if(newLock){p1.value=newLock.p1;p2.value=newLock.p2;}
    const upd=()=>{newLock=p1.value||p2.value?{p1:p1.value,p2:p2.value}:null;};
    p1.oninput=p2.oninput=upd;
    const l1=el('label','fld');l1.append(el('span',null,'口令'),p1);
    const l2=el('label','fld');l2.append(el('span',null,'确认'),p2);
    row.append(l1,l2);w.appendChild(row);
    return w;
  }
  function bookModeField(){
    const w=el('div');
    [['auto','自动','手机用平面翻页（翻动时和静止时一模一样，也更省内存），平板和电脑用立体的书（默认）'],['3d','立体的书','有厚度和光影，纸从页角卷起翻过去；手机上也用它'],['flip','平面翻页','轻一些的翻页效果；不支持立体效果的设备也会用它']].forEach(([v,name,hint])=>{
      const l=el('label','check1');
      const r=el('input');r.type='radio';r.name='f-bookmode';r.value=v;r.checked=(draft.bookMode||'auto')===v;
      r.onchange=()=>{if(r.checked){draft.bookMode=v;changed();}};
      l.append(r,el('span',null,name));w.append(l,el('div','hintx',hint));
    });
    return w;
  }
  /* 手帐设置 → AI: the format the endpoint speaks, the endpoint (empty: Anthropic's own / OpenAI's own), a model,
     whether the Worker has its key, and 测试连接 (with what's typed, before saving) */
  // the last 获取模型 answer, kept while the form is drawn again (for the format and address it was for)
  let aiModels=null;
  const AI_FORMATS={
    anthropic:{ph:'https://api.anthropic.com',hint:'留空就是 Claude 官方接口。中转或其他厂商的 Anthropic 兼容地址填到 /v1 之前，比如 https://api.deepseek.com/anthropic',model:'claude-opus-5'},
    openai:{ph:'https://api.openai.com/v1',hint:'填到 /v1（不用加 /chat/completions），比如 https://api.deepseek.com、https://dashscope.aliyuncs.com/compatible-mode/v1；留空是 OpenAI 官方',model:'gpt-5 / deepseek-chat / qwen-plus …'},
  };
  // the key as being pasted (not saved yet): kept while the form is drawn again, and tried by 获取模型 / 测试连接
  let aiKeyTyped='';
  const aiAsk=()=>({aiFormat:draft.aiFormat||'anthropic',aiBaseUrl:draft.aiBaseUrl||'',aiModel:draft.aiModel||'',aiApiKey:aiKeyTyped.trim()});
  /* the key: pasted here and saved on its own (not with 保存设置), never shown again (only its last 4 characters),
     or a Worker secret; one pasted here wins over the secret */
  function aiKeyBox(){
    const w=el('div');w.style.cssText='display:grid;gap:6px';
    const now=el('div','hintx');
    const say=()=>{
      const tail=aiKey.tail?'（…'+aiKey.tail+'）':'';
      now.textContent=aiKey.source==='admin'?'✓ 正在用后台保存的 key'+tail:aiKey.source==='secret'?'✓ 正在用 Worker 密钥 AI_API_KEY'+tail+'；在这里保存一个会优先用它':'✗ 还没有 key：把这个接口的 key 粘贴到下面，点「保存 key」';
      now.style.color=aiKey.keySet?'var(--olive)':'var(--red)';
      del.hidden=aiKey.source!=='admin';
    };
    const l=el('label'),inp=el('input');inp.type='password';inp.id='f-aiApiKey';inp.autocomplete='off';inp.spellcheck=false;
    inp.placeholder=aiKey.keySet?'换一个：粘贴新的 key':'粘贴 key（sk-ant-… / sk-…）';inp.value=aiKeyTyped;inp.maxLength=400;
    inp.oninput=()=>{aiKeyTyped=inp.value;};
    l.append('API key',inp,el('span','hintx','只存在你的数据库里，只有后台用得到，保存后不会再显示出来。填好可以先点「获取模型」或「测试连接」试，再保存。'));
    const acts=el('div','photo-actions'),save=el('button','b small','保存 key'),del=el('button','b small','删除'),out=el('span','hintx');
    save.type=del.type='button';acts.append(save,del,out);
    const send=async(method,body,done)=>{
      save.disabled=del.disabled=true;out.textContent='';out.style.color='';
      try{const r=await sendJson(method,'/api/admin/ai/key',body);aiKey=r.ai||{};aiKeyTyped='';inp.value='';inp.placeholder='换一个：粘贴新的 key';say();out.textContent=done;out.style.color='var(--olive)';}
      catch(e){out.textContent='✗ '+(e.message||'没保存上');out.style.color='var(--red)';}
      finally{save.disabled=del.disabled=false;}
    };
    save.onclick=()=>send('PUT',{key:inp.value},'✓ 已保存');
    del.onclick=()=>{if(confirm('删掉后台保存的 key？'+(aiKey.tail?'（…'+aiKey.tail+'）':'')))send('DELETE',null,'已删除');};
    say();
    w.append(now,l,acts);
    return w;
  }
  function aiField(){
    const w=el('div');w.style.cssText='display:grid;gap:10px';
    const fmt=AI_FORMATS[draft.aiFormat==='openai'?'openai':'anthropic'];
    const pick=field('接口格式','aiFormat','select',{options:[['anthropic','Anthropic（Claude 官方、中转、各家 /anthropic 地址）'],['openai','OpenAI（/chat/completions：OpenAI、DeepSeek、通义、Kimi、中转…）']]});
    pick.querySelector('select').addEventListener('change',()=>drawForm());   // the hints follow the format
    const row=el('div','row');
    const mf=field('模型','aiModel','text',{ph:fmt.model,max:80,hint:(draft.aiFormat==='openai'?'填那边的模型名':'留空是 claude-opus-5')+'；点「获取模型」可以从列表里选'});
    row.append(field('接口地址（可空）','aiBaseUrl','url',{ph:fmt.ph,max:200,hint:fmt.hint}),mf);
    const key=aiKeyBox();
    // 获取模型: what the key can use at the address as typed; the list also drops down under the model box
    const minp=mf.querySelector('input'),dl=el('datalist');dl.id='ai-models';minp.setAttribute('list',dl.id);mf.appendChild(dl);
    const pickWrap=el('div');
    const showModels=list=>{
      dl.textContent='';pickWrap.textContent='';
      list.forEach(m=>{const o=el('option');o.value=m.id;if(m.name)o.label=m.name;dl.appendChild(o);});
      const l=el('label'),sel=el('select');l.append('可用模型（'+list.length+' 个）',sel);
      const o0=el('option',null,'从列表里选一个…');o0.value='';sel.appendChild(o0);
      list.forEach(m=>{const o=el('option',null,m.name&&m.name!==m.id?m.id+'　'+m.name:m.id);o.value=m.id;sel.appendChild(o);});
      sel.value=list.some(m=>m.id===minp.value)?minp.value:'';
      sel.onchange=()=>{if(!sel.value)return;minp.value=sel.value;draft.aiModel=sel.value;changed();};
      pickWrap.appendChild(l);
    };
    const where=()=>(draft.aiFormat||'anthropic')+' '+(draft.aiBaseUrl||'')+' '+aiKeyTyped.slice(-6);
    if(aiModels&&aiModels.where===where())showModels(aiModels.list);
    const acts=el('div','photo-actions'),g=el('button','b small','获取模型'),t=el('button','b small','测试连接'),out=el('span','hintx');
    g.type=t.type='button';acts.append(g,t,out);
    g.onclick=async()=>{
      g.disabled=true;out.textContent='正在取模型列表……';out.style.color='';
      try{
        const at=where(),r=await sendJson('POST','/api/admin/ai/models',aiAsk());
        aiModels={where:at,list:r.models||[]};showModels(aiModels.list);
        out.textContent='✓ 取到 '+aiModels.list.length+' 个模型';out.style.color='var(--olive)';
      }catch(e){out.textContent='✗ '+(e.message||'没取到');out.style.color='var(--red)';}
      finally{g.disabled=false;}
    };
    t.onclick=async()=>{
      t.disabled=true;out.textContent='正在问……';out.style.color='';
      try{
        const r=await sendJson('POST','/api/admin/ai/test',aiAsk());
        out.textContent='✓ 连上了：'+r.model+' 回复「'+(r.reply||'（空）')+'」';out.style.color='var(--olive)';
      }catch(e){out.textContent='✗ '+(e.message||'没连上');out.style.color='var(--red)';}
      finally{t.disabled=false;}
    };
    w.append(pick,row,pickWrap,key,acts);
    return w;
  }
  /* 手帐设置 → 接入服务 → MCP: the token an AI client writes the journal with. Generated here and shown in full
     once (kept only in this page's memory, never stored in the browser); after that the admin is told only
     whether there is one and its last 4 characters, as with the AI key. The client config below carries the
     fresh token while it's on screen, a placeholder otherwise. */
  let mcpFreshToken='';
  function mcpField(){
    const w=el('div');w.style.cssText='display:grid;gap:10px';
    const now=el('div','hintx','正在看令牌……');
    const fresh=el('div');fresh.style.cssText='display:grid;gap:6px';
    const acts=el('div','photo-actions'),gen=el('button','b small','生成令牌'),rev=el('button','b small warn','吊销'),out=el('span','hintx');
    gen.type=rev.type='button';rev.hidden=true;acts.append(gen,rev,out);
    const cfgLabel=el('label'),cfg=el('textarea');cfg.readOnly=true;cfg.rows=11;cfg.spellcheck=false;
    cfg.style.cssText='min-height:0;font:400 13px/1.6 ui-monospace,"SF Mono",Menlo,Consolas,monospace';
    cfgLabel.append('客户端配置（粘贴到 MCP 客户端的配置里，比如 Claude Code 的 .mcp.json）',cfg);
    const cpActs=el('div','photo-actions'),cp=el('button','b small','复制配置'),cpOut=el('span','hintx');
    cp.type='button';cpActs.append(cp,cpOut);
    let st={};
    const config=()=>JSON.stringify({mcpServers:{techo:{type:'http',url:location.origin+'/api/mcp',
      headers:{Authorization:'Bearer '+(mcpFreshToken||'在这里填令牌')}}}},null,2);
    const say=()=>{
      const tail=st.tail?'（…'+st.tail+'）':'';
      now.textContent=st.source==='admin'?'✓ 已生成令牌'+tail+'：AI 客户端凭它写手帐。全文只在生成时显示一次，忘了就重新生成（旧的立即失效）。'
        :st.source==='secret'?'✓ 正在用 Worker 密钥 MCP_TOKEN'+tail+'；在这里生成一个会优先用它。'
        :'✗ 还没有令牌：点「生成令牌」，把下面配置里的占位符换成它，AI 客户端就能一键发文章了。';
      now.style.color=st.tokenSet?'var(--olive)':'var(--red)';
      gen.textContent=st.source==='admin'?'重新生成令牌':'生成令牌';
      rev.hidden=st.source!=='admin';
      fresh.textContent='';
      if(mcpFreshToken){
        const l=el('label'),inp=el('input');inp.readOnly=true;inp.value=mcpFreshToken;inp.spellcheck=false;
        inp.style.cssText='font:400 13px/1.6 ui-monospace,"SF Mono",Menlo,Consolas,monospace';
        inp.onclick=()=>inp.select();
        l.append('新令牌（只显示这一次，现在就复制走；旧令牌已经失效）',inp);
        fresh.appendChild(l);
      }
      cfg.value=config();
    };
    const busy=on=>{gen.disabled=rev.disabled=on;};
    gen.onclick=async()=>{
      if(st.source==='admin'&&!confirm('重新生成？旧令牌立即失效，用它的 AI 客户端要换上新令牌才能再写。'))return;
      busy(true);out.textContent='';out.style.color='';
      try{const r=await sendJson('POST','/api/admin/mcp/token',{});mcpFreshToken=r.token||'';st=r;say();out.textContent='✓ 已生成';out.style.color='var(--olive)';}
      catch(e){out.textContent='✗ '+(e.message||'没生成上');out.style.color='var(--red)';}
      finally{busy(false);}
    };
    rev.onclick=async()=>{
      if(!confirm('吊销这个令牌？用它的 AI 客户端马上就写不了了。'))return;
      busy(true);out.textContent='';out.style.color='';
      try{st=await sendJson('DELETE','/api/admin/mcp/token',null);mcpFreshToken='';say();out.textContent='已吊销';out.style.color='var(--olive)';}
      catch(e){out.textContent='✗ '+(e.message||'没吊销上');out.style.color='var(--red)';}
      finally{busy(false);}
    };
    cp.onclick=()=>{
      const done=()=>{cpOut.textContent='✓ 已复制';cpOut.style.color='var(--olive)';setTimeout(()=>{cpOut.textContent='';},2000);};
      if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(cfg.value).then(done,()=>{cfg.select();});
      else{cfg.select();document.execCommand&&document.execCommand('copy');done();}
    };
    // the token's state is its own answer (not part of the settings), asked for when the card is drawn
    api('/api/admin/mcp/token').then(r=>{st=r||{};say();}).catch(()=>{now.textContent='✗ 没取到令牌状态，刷新一下再看';now.style.color='var(--red)';});
    say();
    w.append(now,fresh,acts,cfgLabel,cpActs);
    return w;
  }
  /* 手帐设置 → 站点 → 数据: a backup of the whole journal (one JSON: every page, the jots, the settings —
     never a secret; photos as their keys, the files stay in R2), and the trash pages wait in */
  function dataField(){
    const w=el('div');w.style.cssText='display:grid;gap:10px';
    const acts=el('div','photo-actions'),dl=el('button','b small','导出全部（JSON）'),out=el('span','hintx');
    dl.type='button';acts.append(dl,out);
    dl.onclick=async()=>{
      dl.disabled=true;out.textContent='正在导出……';out.style.color='';
      try{
        const r=await fetch('/api/admin/export',{credentials:'same-origin'});
        if(!r.ok)throw new Error('导出失败（'+r.status+'）');
        const a=el('a');a.href=URL.createObjectURL(await r.blob());
        a.download='techo-export-'+T.todayStr()+'.json';a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),4000);
        out.textContent='✓ 已导出：全部页、随手记和设置（不带任何密钥令牌；照片只记 key，文件还在 R2 里）';out.style.color='var(--olive)';
      }catch(e){out.textContent='✗ '+e.message;out.style.color='var(--red)';}
      finally{dl.disabled=false;}
    };
    const th=el('div','hintx');th.textContent='回收站：删掉的页先到这里，照片和锁都留着；恢复是原样回来，彻底删除才连照片一起删掉。';
    const list=el('div');list.style.cssText='display:grid;gap:6px';
    const reloadEntries=async()=>{
      const e=await api('/api/admin/entries');
      entries=e.entries||[];bookLocked=!!e.bookLocked;dayLocks.clear();
      entries.forEach(en=>{if(en.dayLocked)dayLocks.add(en.date);});
      drawList();
    };
    const paint=async()=>{
      list.textContent='正在看回收站……';
      let trash=[];
      try{trash=(await api('/api/admin/trash')).trash||[];}
      catch(e){list.textContent='✗ 没取到回收站，刷新一下再看';return;}
      list.textContent='';
      if(!trash.length){list.appendChild(el('div','hintx','回收站是空的。'));return;}
      trash.forEach(t=>{
        const row=el('div','drow');
        const when=new Date(t.deletedAt).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
        const name=el('span',null,(t.title||'（无题）')+' · '+t.date.replace(/-/g,'.')+' · '+when+' 删的');
        const btns=el('span','photo-actions');
        const back=el('button','b small','恢复');back.type='button';
        back.onclick=async()=>{
          back.disabled=true;
          try{await sendJson('POST','/api/admin/trash/'+encodeURIComponent(t.id)+'/restore',null);await reloadEntries();paint();status('「'+(t.title||'（无题）')+'」已恢复。','ok');}
          catch(e){back.disabled=false;status(e.message||'没恢复成','err');}
        };
        const gone=el('button','b small warn','彻底删除');gone.type='button';
        gone.onclick=()=>{
          const c=el('span','confirm','连照片一起删掉，不能恢复。确定？');
          const yes=el('button','b warn small','彻底删除');yes.type='button';
          const no=el('button','b small','取消');no.type='button';
          c.append(yes,no);gone.replaceWith(c);
          no.onclick=()=>c.replaceWith(gone);
          yes.onclick=async()=>{
            yes.disabled=true;
            try{await api('/api/admin/trash/'+encodeURIComponent(t.id),{method:'DELETE'});paint();status('已彻底删除。','ok');}
            catch(e){yes.disabled=false;status(e.message||'没删掉','err');}
          };
        };
        btns.append(back,gone);row.append(name,btns);list.appendChild(row);
      });
    };
    /* orphan photos: in R2, pointed at by nothing — preview first, then delete what was previewed
       (the server checks again, so one attached since is kept) */
    const oh=el('div','hintx');oh.textContent='未引用照片：传进图库却没挂上任何一页的图（被页、回收站或封面引用的不会动）。先预览，确认了再删。';
    const oacts=el('div','photo-actions'),opv=el('button','b small','预览未引用照片'),odel=el('button','b small warn','删除这些照片'),oout=el('span','hintx');
    opv.type='button';odel.type='button';odel.hidden=true;oacts.append(opv,odel,oout);
    const olist=el('div');olist.style.cssText='display:grid;gap:4px;font-size:12px;word-break:break-all';
    let orphanKeys=[];
    const fmtSize=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
    opv.onclick=async()=>{
      opv.disabled=true;oout.textContent='正在找……';oout.style.color='';
      try{
        const r=await api('/api/admin/photos/orphans');
        orphanKeys=(r.orphans||[]).map(o=>o.key);
        olist.textContent='';
        (r.orphans||[]).slice(0,50).forEach(o=>olist.appendChild(el('div','hintx',o.key+' · '+fmtSize(o.size))));
        if(r.count>50)olist.appendChild(el('div','hintx','……还有 '+(r.count-50)+' 张'));
        oout.textContent=r.count?'共 '+r.count+' 张，'+fmtSize(r.totalBytes):'没有未引用的照片，图库很干净。';
        odel.hidden=!r.count;
      }catch(e){oout.textContent='✗ '+e.message;oout.style.color='var(--red)';}
      finally{opv.disabled=false;}
    };
    odel.onclick=()=>{
      const c=el('span','confirm','删掉这 '+orphanKeys.length+' 张？不能恢复。');
      const yes=el('button','b warn small','删除');yes.type='button';
      const no=el('button','b small','取消');no.type='button';
      c.append(yes,no);odel.replaceWith(c);
      no.onclick=()=>c.replaceWith(odel);
      yes.onclick=async()=>{
        yes.disabled=true;
        try{
          const r=await sendJson('POST','/api/admin/photos/orphans/delete',{keys:orphanKeys});
          orphanKeys=[];olist.textContent='';c.replaceWith(odel);odel.hidden=true;
          oout.textContent='✓ 已删 '+r.deleted+' 张'+(r.kept&&r.kept.length?'，留下 '+r.kept.length+' 张（已经有页面在用）':'');
          oout.style.color='var(--olive)';
        }catch(e){yes.disabled=false;oout.textContent='✗ '+e.message;oout.style.color='var(--red)';}
      };
    };
    w.append(acts,th,list,oh,oacts,olist);paint();
    return w;
  }
  /* 手帐设置 → 接入服务 → 网易云音乐: the journal's own Meting API (the public ones have all stopped answering), a token for it if it wants one, and a song to try it on */
  // the song 试一下 plays when none is typed (https://music.163.com/song?id=187745)
  const TRY_SONG='187745';
  function musicField(){
    const w=el('div');w.style.cssText='display:grid;gap:10px';
    const f=field('Meting API 地址','metingApi','text',{ph:'https://你的域名/api',max:200,
      hint:'填你自己的 Meting 接口：公共的都已经失效，自己搭一个（github.com/metowolf/Meting-API），或者用兼容它的服务。可以写成带占位符的 …?server=:server&type=:type&id=:id（:server :type :id :r 会被替换）；没有占位符的，后面会加上 server=netease&type=song&id=…。只填域名、那里是介绍页时，会改问它的 /api。留空就放不了网易云的歌。'});
    const inp=f.querySelector('input');
    // try it: a song through the address (and token) as it is now, saved or not, asked by the Worker as readers' pages are
    const row=el('div','drow'),song=el('input');song.type='text';song.placeholder='试一首：歌曲链接或 ID（空着用 '+TRY_SONG+'）';song.setAttribute('aria-label','试听的歌');
    const t=el('button','b small','试一下');t.type='button';row.append(song,t);
    const out=el('div','mtest');
    t.onclick=async()=>{
      const id=T.neteaseId(song.value)||(!song.value.trim()&&TRY_SONG);
      if(!id){out.textContent='✗ 没认出歌曲 ID：贴 music.163.com 的歌曲链接，或者直接写数字 ID';out.className='mtest err';return;}
      t.disabled=true;out.className='mtest';out.textContent='正在取……';
      try{
        const api=inp.value.trim();
        if(!api&&!settings.metingApi)throw new Error('先填 Meting 接口地址：公共接口都失效了，要用你自己的');
        const x=await T.meting(id,api||settings.metingApi,ti.value.trim());
        out.textContent='';out.className='mtest ok';
        if(x.pic){const i=el('img');i.src=x.pic;i.alt='';i.referrerPolicy='no-referrer';out.appendChild(i);}
        // found, but NetEase won't play it: the API is fine, the song isn't
        const tx=el('span');tx.append(el('b',null,(x.url?'✓ ':'△ ')+(x.title||'（没有歌名）')),el('small',null,(x.artist||'')+(x.url?(x.lrc?' · 有歌词':' · 没有歌词'):' · '+(x.why||'放不了')+'。接口是通的，换一首试试')));
        out.appendChild(tx);
        if(x.url){const au=el('audio');au.controls=true;au.preload='none';au.src=x.url;out.appendChild(au);}
      }catch(e){out.textContent='✗ 没取到：'+(e&&/[\u4e00-\u9fff]/.test(e.message)?e.message:'这个接口现在用不了，或者这首歌放不了（VIP / 下架）。换个接口或换首歌再试。');out.className='mtest err';}
      finally{t.disabled=false;}
    };
    // a Meting API that wants a token ("需要 API Token"): the Worker sends it (Authorization: Bearer); like the AI's
    // settings it stays in the admin, never in the pages
    const tk=field('Meting token（接口要的话才填）','metingToken','password',{max:300,ph:metingSecret?'（空着：用 Worker 密钥 METING_TOKEN）':'接口提示「需要 API Token」时填这里',
      hint:'只存在后台和 Worker 里，读者的网页上看不到；手帐请求 Meting 时由 Worker 带上 Authorization: Bearer。'});
    const ti=tk.querySelector('input');ti.autocomplete='off';ti.spellcheck=false;
    const eye=el('button','b small','显示');eye.type='button';eye.onclick=()=>{const on=ti.type==='password';ti.type=on?'text':'password';eye.textContent=on?'隐藏':'显示';};
    const trow=el('div','drow');trow.style.alignItems='start';eye.style.marginTop='22px';trow.append(tk,eye);
    w.append(f,trow,row,out);
    return w;
  }
  /* 手帐设置 → 接入服务 → 天气: 和风天气's key and API Host (both admin only), and today's weather in Beijing to
     try them (with what's typed, before saving) */
  function weatherField(){
    const w=el('div');w.style.cssText='display:grid;gap:10px';
    const kf=field('和风天气 KEY','qweatherKey','password',{max:100,ph:'控制台 → 项目管理 → 凭据 里的 API KEY',
      hint:'在 console.qweather.com 注册，建一个项目，凭据选 API KEY。只存在后台，由 Worker 带着去查，读者的网页上看不到。留空就用 Open-Meteo。'});
    const ki=kf.querySelector('input');ki.autocomplete='off';ki.spellcheck=false;
    const eye=el('button','b small','显示');eye.type='button';eye.onclick=()=>{const on=ki.type==='password';ki.type=on?'text':'password';eye.textContent=on?'隐藏':'显示';};
    const krow=el('div','drow');krow.style.alignItems='start';eye.style.marginTop='22px';krow.append(kf,eye);
    const hf=field('API Host','qweatherHost','text',{max:120,ph:'abc123xyz.re.qweatherapi.com',
      hint:'控制台 → 设置 里的 API Host，每个账号不一样。留空用旧的公共地址 devapi.qweather.com（新账号可能用不了）。'});
    const hi=hf.querySelector('input');
    const acts=el('div','photo-actions'),t=el('button','b small','试一下'),out=el('span','hintx');
    t.type='button';acts.append(t,out);
    t.onclick=async()=>{
      if(!ki.value.trim()&&!settings.qweatherKey){out.textContent='先填 KEY';out.style.color='var(--red)';return;}
      t.disabled=true;out.textContent='正在查北京今天的天气……';out.style.color='';
      try{
        const r=await fetch('/api/admin/weather?date='+T.todayStr()+'&lat=39.9&lon=116.4&host='+encodeURIComponent(hi.value.trim()),{credentials:'same-origin',headers:ki.value.trim()?{'x-qweather-key':ki.value.trim()}:{}});
        const j=await r.json().catch(()=>({}));
        if(!r.ok||!j.weather)throw new Error(j.error||'没查到（'+r.status+'）');
        out.textContent='✓ 北京今天：'+j.weather;out.style.color='var(--olive)';
      }catch(e){out.textContent='✗ '+e.message;out.style.color='var(--red)';}
      finally{t.disabled=false;}
    };
    w.append(krow,hf,acts);
    return w;
  }
  /* 手帐设置 → 照片文件夹: moving the photos of before the day folders into them (src/photos.ts): 预览 changes nothing,
     复制 copies a few pages at a time and points them at the new address, 清理 deletes the old ones that nothing uses */
  function photoFolderField(){
    const w=el('div');w.style.cssText='display:grid;gap:10px';
    const acts=el('div','photo-actions'),pv=el('button','b small','预览'),cp=el('button','b small','复制到日期文件夹'),cl=el('button','b small','清理旧文件'),st=el('button','b small','停止');
    for(const b of [pv,cp,cl,st])b.type='button';
    st.hidden=true;
    acts.append(pv,cp,cl,st);
    // progress: the bar and the count while 复制 / 清理 go round; 停止 ends the round after the batch in hand (nothing is
    // lost: every batch is whole, and both steps take up where they left off)
    const bar=el('progress');bar.style.cssText='width:100%;height:10px;accent-color:var(--olive)';bar.hidden=true;
    let stopped=false;st.onclick=()=>{stopped=true;st.disabled=true;};
    const out=el('div','hintx');out.style.whiteSpace='pre-wrap';
    const progress=(done,total)=>{bar.hidden=false;if(total>0){bar.max=total;bar.value=Math.min(done,total);}else bar.removeAttribute('value');};
    const call=(step,limit)=>sendJson('POST','/api/admin/photos/migrate',limit?{step,limit}:{step});
    const busy=(on)=>{for(const b of [pv,cp,cl])b.disabled=on;};
    const say=(t,color)=>{out.textContent=t;out.style.color=color||'';};
    const run=async(fn,long)=>{
      busy(true);stopped=false;st.hidden=!long;st.disabled=false;bar.hidden=true;
      try{await fn();}catch(e){say('✗ '+(e.message||'没成'),'var(--red)');}finally{busy(false);st.hidden=true;bar.hidden=true;}
    };
    pv.onclick=()=>run(async()=>{
      say('正在看……');
      const r=await call('preview');
      const lines=['根下的旧照片被页面（或封面）用着的：'+r.toMove+' 张'+(r.toMove?'，可以搬进日期文件夹':'，没有要搬的'),
        'R2 的 p/ 根下一共 '+r.loose+' 个文件'+(r.looseTruncated?'（只数了前 1000 个）':'')+'，其中 '+r.unused+' 个没有页面在用（不会动它们）。'];
      r.plan.slice(0,6).forEach(m=>lines.push('  '+m.from+'  →  '+(m.to||'（还不知道日期）')+'   ['+m.source+']'));
      if(r.plan.length>6||r.toMove>r.plan.length)lines.push('  ……');
      say(lines.join('\n'),'var(--olive)');
    });
    cp.onclick=()=>run(async()=>{
      const first=await call('preview');
      if(!first.toMove){say('没有要复制的。','var(--olive)');return;}
      if(!confirm('把 '+first.toMove+' 张照片复制到各自的日期文件夹，并让页面改用新地址。旧文件先不删。继续吗？'))return;
      let copied=0,skipped=[],left=first.toMove;
      while(left>0&&!stopped){
        say('正在复制……已复制 '+copied+' 张，还剩 '+left+' 张');progress(copied,first.toMove);
        const r=await call('copy');
        copied+=r.copied;left=r.remaining;skipped=r.skipped;
        if(!r.copied)break;
      }
      say((left?(stopped?'已停止':'停下了')+'：已复制 '+copied+' 张，还剩 '+left+' 张（再点一次接着复制）'+(!stopped&&skipped.length?'，没搬的原因：'+skipped.slice(0,5).map(s=>s.why).join('、'):''):'✓ 复制好了：'+copied+' 张，页面已经改用新地址。旧文件还在，确认页面上的图都正常之后再点「清理旧文件」。'),left?'var(--red)':'var(--olive)');
    },true);
    cl.onclick=()=>run(async()=>{
      if(!confirm('删除 R2 里已经复制好、页面不再用的旧文件。这一步不能撤销。继续吗？'))return;
      // about how many there are to go: the loose files, less the ones nothing uses and the ones a page still points at
      // (unknown past the first thousand: the bar then only moves)
      const first=await call('preview'),total=first.looseTruncated?0:Math.max(0,first.loose-first.unused-first.toMove);
      let deleted=0,r;
      do{
        say('正在清理……已删 '+deleted+' 个');progress(deleted,total);
        r=await call('cleanup',25);deleted+=r.deleted;
      }while(r.deleted>0&&!stopped);
      say((stopped&&r.deleted>0?'已停止：':'✓ ')+'清理了 '+deleted+' 个旧文件。根下还有 '+r.loose+' 个'+(r.keptCount?'（'+r.keptCount+' 个没动：页面还在用，或没有页面用它）':'')+(stopped&&r.deleted>0?'（再点一次接着清理）':'')+'。','var(--olive)');
    },true);
    w.append(acts,bar,out);
    return w;
  }
  /* 手帐设置 → 地图: the Mapbox token, and whether pages get a little map */
  function mapField(){
    const w=el('div');w.style.cssText='display:grid;gap:10px';
    w.appendChild(field('Mapbox access token','mapboxToken','text',{ph:'pk.eyJ1Ijoi…',max:300,
      hint:'用公开的 token（pk. 开头）：在 account.mapbox.com 的 Tokens 里新建一个，URL restrictions 填你的域名，别人拿去也用不了。留空就没有地图。'}));
    const l=el('label','check1');
    const cb=el('input');cb.type='checkbox';cb.id='f-mapOnPage';cb.checked=draft.mapOnPage!=='hide';
    cb.onchange=()=>{draft.mapOnPage=cb.checked?'show':'hide';changed();};
    l.append(cb,el('span',null,'有坐标的日记页上贴一张小地图'));
    w.appendChild(l);
    return w;
  }
  function deskWeatherField(){
    const l=el('label','check1');
    const cb=el('input');cb.type='checkbox';cb.id='f-deskWeather';cb.checked=draft.deskWeather!=='off';
    cb.onchange=()=>{draft.deskWeather=cb.checked?'on':'off';changed();};
    l.append(cb,el('span',null,'桌面跟着天气变'));
    const w=el('div');w.append(l,el('div','hintx','翻到写了天气的页时：下雨就有雨丝，下雪有雪花，晴天有一束暖光，多云有云影飘过，雾天一层薄雾，雷雨偶尔一闪；夜间书页里晴天换成星光。都很淡，在书的后面；系统开了「减少动态效果」时只留颜色，不动。没写天气的页和封面是平常的桌面。'));
    return w;
  }
  function samplesField(){
    const l=el('label','check1');
    const cb=el('input');cb.type='checkbox';cb.id='f-samples';cb.checked=draft.samples!=='hide';
    cb.onchange=()=>{draft.samples=cb.checked?'show':'hide';changed();};
    l.append(cb,el('span',null,'显示开头的示例页（9/25–9/29）'));
    const w=el('div');w.append(l,el('div','hintx','隐藏后，「写信给我」那一页会移到最后一篇日记后面，联系方式还在。'));
    return w;
  }

