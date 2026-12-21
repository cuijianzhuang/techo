  /* ---------- the words of a page: Markdown, set in the journal's hand ----------
     Blocks: # / ## / ### headings, - lists, 1. lists, - [ ] / - [x] checklists (ticked in red), > quotes (a
     slip of paper taped on), ``` code ```, --- a dashed rule, and paragraphs (a line break stays a line
     break, as in a diary). Inline: **bold**, *italic*, ~~struck~~, `code`, [text](https://…) and ==marked==.
     One addition from the sample pages: @09:10 站会：今天修什么？ #laptop lines make a comic strip (the time and
     what, a speech bubble, up to two doodles). Built from text nodes only: nothing written is read as HTML,
     and links go to http(s) addresses only. Each block is written in by the pen on its own (prepDraw). */
  const INLINE=[
    ['code',/`([^`\n]+)`/],
    ['link',/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/],
    ['strong',/\*\*([^*\n]+?)\*\*|__([^_\n]+?)__/],
    ['del',/~~([^~\n]+?)~~/],
    ['hl',/==([^=\n]+?)==/],
    ['em',/\*([^*\n]+?)\*/],
  ];
  function inline(text,into){
    text=String(text);
    while(text){
      let best=null;
      for(const [kind,re] of INLINE){const m=re.exec(text);if(m&&(!best||m.index<best.m.index))best={kind,m};}
      if(!best){into.append(text);break;}
      const {kind,m}=best;
      if(m.index)into.append(text.slice(0,m.index));
      const inner=m[1]!=null?m[1]:m[2];
      if(kind==='code')into.appendChild(el('code','jc',inner));
      else if(kind==='link'){const a=el('a','ln');a.href=m[2];a.target='_blank';a.rel='noopener noreferrer';into.appendChild(inline(inner,a));}
      else into.appendChild(inline(inner,el(kind==='hl'?'span':kind,kind==='hl'?'hl':null)));
      text=text.slice(m.index+m[0].length);
    }
    return into;
  }
  /* the words without their marks, for a line of them somewhere else (the timeline page) */
  function plainText(md){
    return String(md||'').replace(/```[\s\S]*?```/g,' ').replace(/^\s*\+{3,}\s*(?:贴页|拼贴|collage)?\s*$/gim,' ').replace(NETEASE_LINE,' ').replace(/^\s*(#{1,3}\s+|[-*+]\s+(\[[ xX]\]\s+)?|\d+[.)]\s+|>\s?|[@＠]\d{1,2}[:：]\d{2}\s*)/gm,'')
      .replace(/\[([^\]]+)\]\([^)]*\)/g,'$1').replace(/(\*\*|__|~~|==|`|\*)/g,'').replace(/[#＃][a-z]+/g,'').replace(/\s+/g,' ').trim();
  }
  function panel(time,rest){
    // "站会：今天修什么？ #laptop" → what "站会", said "今天修什么？", doodle laptop
    const doodles=[];
    rest=rest.replace(/[#＃]([a-z]+)/g,(m,k)=>{if(STICKERS[k]&&doodles.length<2){doodles.push(k);return '';}return m;}).trim();
    const m=/^([^：:]{1,12})[：:]\s*(.*)$/.exec(rest);
    const what=m?m[1].trim():'',said=m?m[2].trim():rest;
    const box=el('div','panel'+(doodles.length?' drawn':''));
    box.appendChild(el('span','time',time.replace('：',':')+(what?' · '+what:'')));
    doodles.forEach(k=>box.appendChild(stickerSvg(k,doodles.length>1?40:50)));
    if(said)box.appendChild(inline(said,el('div','bub')));
    return box;
  }
  const BLOCKS=[
    ['fence',/^\s*```/],
    ['h',/^\s*(#{1,3})\s+(.+)$/],
    ['brk',/^\s*\+{3,}\s*(贴页|拼贴|collage)?\s*$/i],
    ['hr',/^\s*([-*_])(\s*\1){2,}\s*$/],
    ['check',/^\s*(?:[-*+]\s+)?\[( |x|X|✓|√)\]\s+(.*)$/],
    ['ul',/^\s*[-*+•]\s+(.*)$/],
    ['ol',/^\s*(\d{1,3})[.)、]\s+(.*)$/],
    ['quote',/^\s*[>＞]\s?(.*)$/],
    ['panel',/^\s*[@＠](\d{1,2}[:：]\d{2})\s*(.*)$/],
  ];
  /* ---------- 账单 / 机票 / 车票: the paper a day leaves behind, stuck on the page ----------
     Written as a fenced block, a line per item, "名称: 内容" (a colon and a space, or a full-width colon).
     账单 (```receipt), a till receipt: "# 标题", "> 居中的小字", "---" a dashed rule, "= 总计: ¥128" the big
     total, "* 分组: ¥" a bold line, "- 明细: ¥" an indented one, "名称: 内容" a line; anything else, centred.
     机票 (```flight) and 车票 (```train) take the items they know (航班、从、到、日期、座位 … see TICKET_KEYS),
     whatever else is written is left off. All made of text nodes: nothing written is taken as HTML. */
  const TICKET_NAMES={receipt:'receipt',bill:'receipt','账单':'receipt','小票':'receipt',flight:'flight','机票':'flight','登机牌':'flight',train:'train','车票':'train','火车票':'train',
    book:'book','书':'book','书籍':'book','读书':'book',
    // 影视: the film (its poster, its rating); 电影票: the ticket to it
    movie:'film',film:'film',tv:'film','电影':'film','影视':'film','剧':'film','追剧':'film','剧集':'film',
    cinema:'cinema',ticket:'cinema','电影票':'cinema','影票':'cinema','观影':'cinema',
    music:'music',song:'music','音乐':'music','歌':'music','听歌':'music'};
  const TICKET_KEYS={
    airline:['航空','航空公司','airline'],flight:['航班','航班号','flight'],from:['从','出发','起点','from'],to:['到','目的地','终点','to'],
    date:['日期','date'],dep:['起飞','发车','出发时间','开车','dep','time'],arr:['到达','到达时间','arr'],gate:['登机口','检票','检票口','gate'],
    seat:['座位','座','seat'],cls:['舱位','席别','等级','class'],name:['乘客','旅客','姓名','name'],boarding:['登机','登机时间','boarding'],
    train:['车次','train'],car:['车厢','car'],price:['票价','价格','price'],no:['票号','no'],
    // 书籍 / 影视 / 音乐
    title:['书名','片名','剧名','歌名','标题','title'],author:['作者','author'],publisher:['出版社','出版','publisher'],
    progress:['进度','读到','progress'],rating:['评分','打分','rating'],quote:['书摘','摘录','短评','一句话','歌词','quote','lyric'],
    director:['导演','director'],cast:['主演','演员','cast'],where:['影院','平台','在哪看','cinema','where'],hall:['影厅','厅','hall'],
    episode:['集数','季','episode'],type:['类型','type'],artist:['歌手','艺人','乐队','artist'],album:['专辑','album'],
    length:['时长','length'],at:['听到','at'],show:['场次','放映'],
    cover:['封面','海报','poster','cover'],year:['年份','上映','year'],brief:['简介','brief'],state:['状态','state'],isbn:['isbn'],
    netease:['网易云','网易云音乐','netease'],link:['链接','link','url'],
  };
  const KEY_OF={};Object.entries(TICKET_KEYS).forEach(([k,names])=>names.forEach(n=>{KEY_OF[n.toLowerCase()]=k;}));
  const kvOf=line=>{const m=/^\s*(.+?)\s*(?:：|:\s)\s*(.*?)\s*$/.exec(line);return m?[m[1],m[2]]:null;};
  function ticketFields(lines){
    const f={};
    lines.forEach(l=>{const kv=kvOf(l);if(!kv)return;const k=KEY_OF[kv[0].toLowerCase()];if(k&&!f[k])f[k]=kv[1];});
    return f;
  }
  // "PEK 北京首都" → code PEK, name 北京首都; "北京南 Beijingnan" → 北京南, Beijingnan
  const place=v=>{const s=String(v||'').trim(),m=/^([A-Z]{3})\s+(.+)$/.exec(s);if(m)return{code:m[1],name:m[2]};const n=/^(\S+)\s+(.+)$/.exec(s);return n?{code:n[1],name:n[2]}:{code:s,name:''};};
  // 封面 / 海报: a picture of the journal's own (p/<uuid>.jpg, from 🔍 NeoDB or an upload) or a web address
  const imgSrc=v=>{const s=String(v||'').trim();return /^p\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/.test(s)?'/img/'+s:/^https:\/\/\S+$/.test(s)?s:'';};
  const picture=(src,alt)=>{const i=el('img');i.src=src;i.alt=alt||'';i.loading='lazy';i.decoding='async';i.referrerPolicy='no-referrer';return i;};
  // a series rather than a film (剧情 is a genre, not a series)
  const SERIES=/剧集|电视剧|连续剧|网剧|美剧|日剧|韩剧|英剧|综艺|番剧|\btv\b|series/i;
  // a colour of its own for a title (the book's cover, the record's sleeve): the same title, the same colour
  const hueOf=s=>{let h=5;for(const ch of String(s||''))h=(h*33+ch.charCodeAt(0))>>>0;return h%360;};
  // 评分: "4.5", "9/10", "★★★★" → five stars filled that far
  function stars(v){
    const s=String(v||'').trim();if(!s)return null;
    let r=(s.match(/★/g)||[]).length;
    if(!r){const m=/^(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?/.exec(s);if(!m)return null;r=+m[1]*(m[2]?5/+m[2]:(+m[1]>5?.5:1));}
    r=Math.max(0,Math.min(5,r));
    const w=el('span','jstars');w.setAttribute('role','img');w.setAttribute('aria-label','评分 '+(Math.round(r*10)/10)+' / 5');
    const on=el('span','on','★★★★★');on.style.width=(r/5*100)+'%';w.append(el('span','off','★★★★★'),on);
    return w;
  }
  // a bar filled to a fraction (0–1)
  const bar=(k,cls)=>{const b=el('div','jbar'+(cls?' '+cls:''));const f=el('i');f.style.width=Math.round(Math.max(0,Math.min(1,k))*100)+'%';b.appendChild(f);return b;};
  const secs=t=>{const m=/^(\d+):(\d{1,2})$/.exec(String(t||'').trim());return m?+m[1]*60+ +m[2]:null;};
  /* What holds a card on the page: a receipt's paper clip, otherwise a strip or two of washi tape across a
     corner. Its colour, and which corners, from what's written: the same card is always held the same way. */
  const TAPES=['rgba(236,214,150,.82)','rgba(169,208,196,.8)','rgba(240,178,170,.78)','rgba(196,190,228,.78)'];
  function fasten(card,text){
    let h=11;for(const ch of text)h=(h*37+ch.charCodeAt(0))>>>0;
    if(card.classList.contains('jreceipt')){card.appendChild(el('i','jclip'));return;}
    const t=el('i','jtape '+(h%2?'tl':'tr'));t.style.setProperty('--tape',TAPES[h%TAPES.length]);card.appendChild(t);
    if(h%3===0){const b=el('i','jtape '+(h%2?'br':'bl'));b.style.setProperty('--tape',TAPES[(h>>3)%TAPES.length]);card.appendChild(b);}
  }
