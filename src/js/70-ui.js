
/* ================= UI wiring ================= */
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const EYE='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>';
const tip=$('#tip');
let drag=null, hoverPending=null, lastExpr='', alignNew=false, ctlUser=false;

function toast(msg,kind='ok',ms=2600){
  const box=$('#toasts'), el=document.createElement('div');
  el.className='toast '+kind; el.setAttribute('role','status');
  const dot=document.createElement('span'); dot.className='dot';
  const txt=document.createElement('span'); txt.textContent=msg;
  el.append(dot,txt); box.appendChild(el);
  while(box.children.length>3) box.firstChild.remove();
  setTimeout(()=>{ el.classList.add('out'); setTimeout(()=>el.remove(),240); },ms);
}
function busy(msg){ const b=$('#busy'); if(msg){ b.textContent=msg; b.hidden=false; } else b.hidden=true; }
function withBusy(msg,fn){ busy(msg); setTimeout(()=>{ try{ fn(); }catch(e){ toast(String(e.message||e),'err'); } busy(''); },30); }
function setRange(el){ const p=(el.value-el.min)/(el.max-el.min)*100; el.style.setProperty('--p',p.toFixed(1)+'%'); }

/* ---------- loading ---------- */
async function fetchText(url){
  const r=await fetch(url,{mode:'cors'});
  if(!r.ok) throw new Error('HTTP '+r.status);
  return await r.text();
}
/* parse a structure file in any supported format and add it to the scene.
   PDB and mmCIF contribute their first model; docking-style files (PDBQT, SDF/MOL, MOL2, MAE) contribute every
   molecule or pose as its own object (up to 50). Returns {o: first object, count, format, total, err}. */
function loadText(text,name,fit){
  const pr=parseAny(text,name);
  if(!pr.models.length) throw new Error('没有解析到原子记录，请确认文件是 PDB / mmCIF / PDBQT / SDF / MOL2 / MAE 之一');
  const base=name||pr.models[0].info.id||'结构';
  const multi=pr.format!=='pdb'&&pr.format!=='cif', max=multi?50:1;
  let first=null, count=0, err='';
  for(let i=0;i<pr.models.length&&count<max;i++){
    const m=pr.models[i];
    let nm=base;
    if(i>0) nm=(pr.format==='sdf'&&m.info.title&&m.info.title.length<=24)?m.info.title:base+'_'+(i+1);
    try{ const o=addStructure(m,nm); count++; if(!first) first=o; }
    catch(e){ if(!first) throw e; err=e.message; break; }
  }
  scene.active=scene.objs.indexOf(first);
  alignNew=true;
  rebuild(); refreshColors();
  if(fit) fitView(false);
  syncAllUI();
  document.title=first.name+' · MolView';
  return {o:first,count,format:pr.format,total:pr.models.length,err};
}
function loadedMsg(r,label){
  const more=r.total>1?'（共 '+r.total+' 个分子/构象'+(r.count<r.total?'，只载入前 '+r.count+' 个':'')+'）':'';
  return '已载入 '+label+' · '+r.o.atoms.length+' 原子'+more;
}
async function loadPDB(id){
  id=(id||'').trim().toUpperCase();
  if(!/^[A-Z0-9]{4}$/.test(id)) return toast('PDB ID 是 4 位字母数字','err');
  busy('正在从 RCSB 下载 '+id+' …');
  try{
    const t=await fetchText('https://files.rcsb.org/download/'+id+'.pdb');
    toast(loadedMsg(loadText(t,id,!scene.objs.length),id),'ok');
  }catch(e){ toast('载入 '+id+' 失败：'+e.message,'err',4200); }
  finally{ busy(''); }
}
async function loadAF(acc){
  acc=(acc||'').trim().toUpperCase();
  if(!/^[A-Z0-9]{6,10}$/.test(acc)) return toast('UniProt 登录号一般是 6–10 位字母数字','err');
  busy('正在从 AlphaFold DB 下载 '+acc+' …');
  try{
    /* the API tells us the current model version and file URL; fall back to the conventional v6 name */
    let url=null;
    try{
      const r=await fetch('https://alphafold.ebi.ac.uk/api/prediction/'+acc,{mode:'cors'});
      if(r.ok){ const j=await r.json(); url=(j&&j[0]&&j[0].pdbUrl)||null; }
    }catch(e){}
    if(!url) url='https://alphafold.ebi.ac.uk/files/AF-'+acc+'-F1-model_v6.pdb';
    const t=await fetchText(url);
    toast(loadedMsg(loadText(t,'AF-'+acc,!scene.objs.length),'AF-'+acc),'ok');
  }catch(e){ toast('载入 '+acc+' 失败：AlphaFold DB 没有这个登录号的预测结构（'+e.message+'）','err',4600); }
  finally{ busy(''); }
}
/* local files: plain text or gzip-compressed (the .gz variants offered by RCSB and others) */
async function readFiles(files){
  for(const f of [...files]){
    try{
      const buf=await f.arrayBuffer(), u8=new Uint8Array(buf);
      let text;
      if(u8.length>2&&u8[0]===0x1f&&u8[1]===0x8b){
        if(typeof DecompressionStream==='undefined') throw new Error('这个浏览器不支持 gzip 解压，请先解压文件');
        text=await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      } else text=new TextDecoder('utf-8').decode(buf);
      toast(loadedMsg(loadText(text,f.name,!scene.objs.length),f.name),'ok',3600);
    }catch(e){ toast(f.name+'：'+e.message,'err',4600); }
  }
}
async function demo2PTN(){
  busy('正在载入 2PTN 并与参考结构叠合 …');
  try{
    let o=scene.objs.find(x=>x.name.toUpperCase()==='2PTN');
    if(!o){ o=loadText(await fetchText('https://files.rcsb.org/download/2PTN.pdb'),'2PTN',false).o; }
    const ref=scene.objs.find(x=>x!==o&&polyChain(x));
    if(!ref) return toast('需要一个带 Cα 的参考对象','err');
    const res=alignObjects(ref,o);
    setAlignUI(scene.objs.indexOf(ref),scene.objs.indexOf(o));
    showAlign(res);
    fitView(false); syncSlabUI(); syncObjUI();
    toast('已叠合 '+o.name+' → '+ref.name+'：'+res.n+' 个残基，RMSD '+res.rmsd.toFixed(2)+' Å','ok',4600);
  }catch(e){ toast('示例失败：'+e.message,'err',4200); }
  finally{ busy(''); }
}

/* ---------- object list ---------- */
function syncObjUI(){
  const box=$('#objList'); box.textContent='';
  if(!scene.objs.length){ box.innerHTML='<div class="empty">没有对象。拖入 PDB / CIF / PDBQT / SDF / MOL2 / MAE 文件，或用上方的 PDB ID / UniProt 载入。</div>'; return; }
  scene.objs.forEach((o,oi)=>{
    const el=document.createElement('div'); el.className='obj'+(oi===scene.active?' active':''); el.dataset.oi=oi;
    const head=document.createElement('div'); head.className='obj-head';
    head.innerHTML='<button class="eye'+(o.visible?'':' off')+'" data-act="vis" aria-label="显示或隐藏对象" title="显示/隐藏">'+EYE+'</button>'+
      '<span class="obj-name" data-act="act" title="'+esc(o.info.title||o.name)+'">'+esc(o.name)+' <span class="obj-sub">'+o.atoms.length+' 原子 · '+o.residues.length+' 残基</span></span>'+
      '<button class="btn sm" data-act="fit" title="聚焦这个对象">聚焦</button><button class="btn sm" data-act="del" title="移除对象" aria-label="移除对象">×</button>';
    el.appendChild(head);
    o.comps.forEach((c,ci)=>{
      const first=c.atoms.find(ai=>!o.hidden[ai]);
      const col=schemeColor(o,first===undefined?c.atoms[0]:first);
      const row=document.createElement('div'); row.className='grp';
      row.innerHTML='<span class="gname" title="'+KIND_NAME[c.kind]+'"><i style="background:'+rgb(col)+'"></i>'+esc(c.name)+'</span>'+
        '<select class="rep" data-ci="'+ci+'" aria-label="'+esc(c.name)+' 的形态">'+KIND_REPS[c.kind].map(r=>'<option value="'+r+'"'+(r===c.rep?' selected':'')+'>'+REP_OPT[r]+'</option>').join('')+'</select>'+
        '<span class="cnt">'+c.res.length+'</span>';
      el.appendChild(row);
    });
    box.appendChild(el);
  });
}
$('#objList').addEventListener('click',e=>{
  const objEl=e.target.closest('.obj'); if(!objEl) return;
  const oi=+objEl.dataset.oi, o=scene.objs[oi]; if(!o) return;
  const act=(e.target.closest('[data-act]')||{}).dataset;
  if(!act) return;
  if(act.act==='vis'){ o.visible=!o.visible; rebuild(); syncObjUI(); }
  else if(act.act==='act'){ scene.active=oi; syncObjUI(); syncSeqUI(); }
  else if(act.act==='fit'){ const s=sphereOf(o.atoms.map(a=>a.gid)); if(s) flyTo(s.c,s.r/Math.sin(FOV/2)*1.1); }
  else if(act.act==='del'){ removeObject(o); syncAllUI(); }
});
$('#objList').addEventListener('change',e=>{
  const selEl=e.target.closest('select.rep'); if(!selEl) return;
  const o=scene.objs[+selEl.closest('.obj').dataset.oi], c=o&&o.comps[+selEl.dataset.ci];
  if(!c) return;
  c.rep=selEl.value;
  if(c.rep==='surface') withBusy('正在计算表面…',rebuild); else rebuild();
  syncSeqUI();
});

/* ---------- named selections ---------- */
function syncNamedUI(){
  const box=$('#selList'); box.textContent='';
  if(!named.length){ box.innerHTML='<div class="empty">在「选择」页点「保存为选择」后出现在这里</div>'; return; }
  named.forEach((n,ni)=>{
    const row=document.createElement('div'); row.className='selrow'; row.dataset.ni=ni;
    row.innerHTML='<input type="color" data-act="color" value="#f472b6" aria-label="给这个选择标色">'+
      '<span class="sname" data-act="sel" title="'+esc(n.expr||'保存时的选区快照')+'">'+esc(n.name)+'</span>'+
      '<span class="cnt">'+namedGids(n).length+'</span><button class="btn sm" data-act="del" aria-label="删除这个选择">×</button>';
    box.appendChild(row);
  });
}
$('#selList').addEventListener('click',e=>{
  const row=e.target.closest('.selrow'); if(!row) return;
  const n=named[+row.dataset.ni]; if(!n) return;
  const act=(e.target.closest('[data-act]')||{}).dataset;
  if(!act) return;
  if(act.act==='sel') setSel(namedGids(n),e.shiftKey);
  else if(act.act==='del'){ named.splice(+row.dataset.ni,1); syncNamedUI(); }
});
$('#selList').addEventListener('input',e=>{
  if(e.target.dataset.act!=='color') return;
  const n=named[+e.target.closest('.selrow').dataset.ni];
  if(n) namedColor(n,e.target.value);
});

/* ---------- selection panel ---------- */
function syncSelUI(){
  const d=describeSel();
  $('#selCnt').textContent='已选 '+d.nAtoms;
  $('#selDesc').textContent=d.nAtoms?d.nAtoms+' 个原子 · '+d.nRes+' 个残基 · '+d.nChains+' 条链 · '+d.objs.join(', '):'未选择';
  const chips=$('#selChips'); chips.textContent='';
  const rs=selResidues();
  for(const {o,ri} of rs.slice(0,60)){
    const r=o.residues[ri], s=document.createElement('span');
    s.textContent=r.resName+' '+r.chain+r.resSeq; chips.appendChild(s);
  }
  if(rs.length>60){ const s=document.createElement('span'); s.textContent='… 共 '+rs.length+' 个残基'; chips.appendChild(s); }
  syncSeqUI();
}
function applyExpr(){
  const expr=$('#selExpr').value.trim();
  if(!expr) return toast('输入选择表达式，例如 resi 57+102','err');
  try{
    const n=selApply(expr,false);
    lastExpr=expr;
    toast('选中 '+n+' 个原子','ok',1800);
  }catch(e){ toast('选择语法错误：'+e.message,'err',4200); }
}
$('#btnSelApply').addEventListener('click',applyExpr);
$('#selExpr').addEventListener('keydown',e=>{ if(e.key==='Enter') applyExpr(); });
$('#btnSelColor').addEventListener('click',()=>selColor($('#selColor').value));
$('#btnSelRainbow').addEventListener('click',selRainbow);
$('#btnSelClearColor').addEventListener('click',selClearColor);
$('#selRep').addEventListener('change',e=>{
  const v=e.target.value;
  if(!sel.size){ toast('先选择原子','err'); e.target.value=''; return; }
  selSetRep(v===''?0:+v);
  syncSeqUI();
});
$('#btnSelHide').addEventListener('click',()=>selHide(true));
$('#btnSelShow').addEventListener('click',()=>selHide(false));
$('#btnSelSave').addEventListener('click',()=>{
  if(!sel.size) return toast('先选择原子','err');
  const name=lastExpr||('sel'+(named.length+1));
  namedAdd(name,lastExpr||null);
  lastExpr='';
  toast('已保存选择「'+name+'」','ok');
});
$('#btnSelAll').addEventListener('click',()=>{ setSel(scene.objs.flatMap(o=>o.atoms.map(a=>a.gid)),false); });

/* ---------- sequence bar ---------- */
function syncSeqUI(){
  const box=$('#seq'); box.textContent='';
  const o=scene.objs[scene.active];
  if(!o) return;
  let last=null;
  o.residues.forEach((r,ri)=>{
    if(r.kind!==0) return;
    if(r.chain!==last){
      if(last!==null){ const lab=document.createElement('span'); lab.className='chainlab'; lab.textContent=r.chain; box.appendChild(lab); }
      last=r.chain;
    }
    const ai=r.ca>=0?r.ca:r.atoms[0];
    const b=document.createElement('button'); b.type='button'; b.className='res'; b.dataset.ri=ri;
    b.style.background=rgb(colorFor(o,ai)); b.textContent=r.one;
    b.title=r.resName+' '+r.chain+' '+r.resSeq+(r.ss!=='C'?' · '+SS_NAME[r.ss]:'');
    if(sel.has(o.gid0+ai)) b.classList.add('sel');
    if(o.hidden[ai]) b.classList.add('hid');
    box.appendChild(b);
  });
}
$('#seq').addEventListener('click',e=>{
  const b=e.target.closest('.res'); if(!b) return;
  const o=scene.objs[scene.active], r=o.residues[+b.dataset.ri];
  const g=o.gid0+(r.ca>=0?r.ca:r.atoms[0]);
  setSel(expandGid(g,'res'),e.shiftKey);
  const s=sphereOf(expandGid(g,'res'));
  if(s) flyTo(s.c,Math.max(s.r/Math.sin(FOV/2)*1.6,12));
});
$('#seq').addEventListener('pointerover',e=>{
  const b=e.target.closest('.res'); if(!b) return;
  const o=scene.objs[scene.active], r=o.residues[+b.dataset.ri];
  $('#seqInfo').textContent=r.resName+' '+r.chain+' '+r.resSeq+' · '+SS_NAME[r.ss]+' · '+o.name;
});
$('#seq').addEventListener('pointerleave',()=>{ $('#seqInfo').textContent='悬停残基查看详情'; });

/* ---------- legend ---------- */
function syncLegend(){
  const li=(c,t)=>'<div class="li"><i style="background:'+rgb(c)+'"></i>'+esc(t)+'</div>';
  const s=opt.scheme;
  let h='';
  if(s==='element') h=li(carbonCol,'碳 C')+li(ELC.N,'氮 N')+li(ELC.O,'氧 O')+li(ELC.S,'硫 S')+li(ELC.P,'磷 P')+li(LIGC,'配体碳');
  else if(s==='ss') h=li(SS_COL.H,'螺旋')+li(SS_COL.E,'折叠')+li(SS_COL.C,'无规卷曲')+li(LIGC,'配体碳');
  else if(s==='chain'){
    const rows=[];
    for(const o of scene.objs){ if(!o.visible) continue; for(const ch in o.chainCol) rows.push(li(CHAIN_COL[o.chainCol[ch]%CHAIN_COL.length],o.name+' · '+ch)); }
    h=rows.slice(0,8).join('')+li(LIGC,'配体碳');
  }
  else if(s==='bfac') h='<div class="li"><span>低</span><span class="grad" style="background:linear-gradient(90deg,rgb(59,130,246),rgb(239,68,68))"></span><span>高</span></div><div class="ends"><span>B 因子</span></div>';
  else if(s==='res') h=li(RES_COL.hydro,'疏水')+li(RES_COL.polar,'极性不带电')+li(RES_COL.pos,'正电')+li(RES_COL.neg,'负电')+li(RES_COL.gly,'Gly');
  else h=li(hsl(240,.78,.56),'N 端')+li(hsl(120,.78,.56),'中段')+li(hsl(0,.78,.56),'C 端');
  $('#legend').innerHTML=h;
}

/* ---------- mode bar ---------- */
function setMode(m){ opt.mode=m; pending.clear(); syncModeUI(); refreshColors(); }
function syncModeUI(){
  $$('#modeSeg button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===opt.mode)));
  $$('#granSeg button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.gran===opt.gran)));
}
$('#modeSeg').addEventListener('click',e=>{ const b=e.target.closest('[data-mode]'); if(b) setMode(b.dataset.mode); });
$('#granSeg').addEventListener('click',e=>{ const b=e.target.closest('[data-gran]'); if(b){ opt.gran=b.dataset.gran; syncModeUI(); } });
$('#btnClearSel').addEventListener('click',()=>{ sel.clear(); pending.clear(); onSelChanged(); });

/* ---------- control panel: tabs, style ---------- */
$('#ctlToggle').addEventListener('click',()=>{
  const c=$('#ctl').classList.toggle('collapsed');
  ctlUser=true;
  $('#ctlToggle').setAttribute('aria-expanded',String(!c));
});
$('.tabs').addEventListener('click',e=>{
  const b=e.target.closest('.tab'); if(!b) return;
  $$('.tab').forEach(t=>t.setAttribute('aria-selected',String(t===b)));
  $$('.panel').forEach(p=>{ p.hidden=p.id!=='p-'+b.dataset.tab; });
});
function setScheme(s){ opt.scheme=s; syncStyleUI(); refreshColors(); syncObjUI(); syncSeqUI(); syncLegend(); }
function syncStyleUI(){
  const set=(id,oid,v,txt)=>{ const el=$(id); el.value=v; setRange(el); $(oid).textContent=txt; };
  set('#sStick','#oStick',opt.stick,opt.stick.toFixed(2)+'×');
  set('#sSph','#oSph',opt.sph,Math.round(opt.sph*100)+'%');
  set('#sFog','#oFog',opt.fog,Math.round(opt.fog*100)+'%');
  set('#sSurf','#oSurf',opt.surfOp,Math.round(opt.surfOp*100)+'%');
  $('#swHB').setAttribute('aria-checked',String(opt.hb));
  $('#swAuto').setAttribute('aria-checked',String(opt.auto));
  $$('#colorSeg button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.color===opt.scheme)));
}
$('#colorSeg').addEventListener('click',e=>{ const b=e.target.closest('[data-color]'); if(b) setScheme(b.dataset.color); });
$('#sStick').addEventListener('input',e=>{ opt.stick=+e.target.value; syncStyleUI(); rebuild(); });
$('#sSph').addEventListener('input',e=>{ opt.sph=+e.target.value; syncStyleUI(); rebuild(); });
$('#sFog').addEventListener('input',e=>{ opt.fog=+e.target.value; syncStyleUI(); dirty=true; });
$('#sSurf').addEventListener('input',e=>{ opt.surfOp=+e.target.value; syncStyleUI(); dirty=true; });
$('#swHB').addEventListener('click',()=>{ opt.hb=!opt.hb; syncStyleUI(); rebuild(); });
$('#swAuto').addEventListener('click',()=>{ opt.auto=!opt.auto; syncStyleUI(); dirty=true; });
$('#btnFit').addEventListener('click',()=>{ fitView(false); syncSlabUI(); });
$('#btnFitSel').addEventListener('click',focusSelection);
$('#btnResetView').addEventListener('click',()=>{ fitView(true); syncSlabUI(); });

/* ---------- control panel: measure ---------- */
function syncMeasUI(){
  const box=$('#mlist'); box.textContent='';
  if(!measures.length){ box.innerHTML='<div class="empty">还没有测量</div>'; return; }
  measures.forEach((m,i)=>{
    const row=document.createElement('div'); row.className='mrow';
    const desc=MEAS_NAME[m.type]+'：'+m.gids.map(atomLabel).join(' ↔ ');
    row.innerHTML='<b>'+measText(m)+'</b><span title="'+esc(desc)+'">'+esc(desc)+'</span><button data-mi="'+i+'" aria-label="删除这条测量">×</button>';
    box.appendChild(row);
  });
}
$('#mlist').addEventListener('click',e=>{ const b=e.target.closest('[data-mi]'); if(b) removeMeasure(+b.dataset.mi); });
$('#btnNearLig').addEventListener('click',nearLigand);
$('#btnContacts').addEventListener('click',()=>ligandContacts(4));
$('#btnClearMeas').addEventListener('click',clearMeasures);
function showContacts(o,rows,cut){
  const box=$('#contactOut'); box.textContent='';
  const head=document.createElement('div'); head.className='hint'; head.style.margin='8px 0 5px';
  head.textContent=o.name+'：配体 '+cut+' Å 内的残基（点击选中并聚焦）';
  const wrap=document.createElement('div'); wrap.className='reschips'; wrap.style.maxHeight='none';
  for(const {ri,d} of rows){
    const r=o.residues[ri], s=document.createElement('span');
    s.textContent=r.resName+' '+r.chain+r.resSeq+' · '+d.toFixed(1)+' Å'; s.style.cursor='pointer'; s.dataset.ri=ri;
    wrap.appendChild(s);
  }
  wrap.addEventListener('click',e=>{
    const s=e.target.closest('[data-ri]'); if(!s) return;
    const ri=+s.dataset.ri, g=o.gid0+o.residues[ri].atoms[0], gs=expandGid(g,'res');
    setSel(gs,false);
    const sp=sphereOf(gs); if(sp) flyTo(sp.c,Math.max(sp.r/Math.sin(FOV/2)*1.6,12));
  });
  box.append(head,wrap);
}

/* ---------- control panel: align ---------- */
function syncAlignUI(){
  const n=scene.objs.length;
  const fill=(id,v)=>{
    const el=$(id); el.textContent='';
    scene.objs.forEach((o,i)=>{ const op=document.createElement('option'); op.value=String(i); op.textContent=o.name; el.appendChild(op); });
    el.value=String(v);
  };
  const cur={ref:$('#alnRef').value,mob:$('#alnMob').value};
  let ref=cur.ref!==''&&+cur.ref<n?+cur.ref:-1, mob=cur.mob!==''&&+cur.mob<n?+cur.mob:-1;
  if((alignNew||mob<0||(n>1&&mob===ref))&&n>1) mob=n-1;
  if(ref<0||ref===mob) ref=n>1?(mob+1)%n:0;
  alignNew=false;
  fill('#alnRef',ref); fill('#alnMob',mob);
}
function setAlignUI(ref,mob){ $('#alnRef').value=String(ref); $('#alnMob').value=String(mob); }
function showAlign(res){
  $('#alnStats').hidden=false;
  $('#alnN').textContent=res.n+' / '+res.total;
  $('#alnRmsd').textContent=res.rmsd.toFixed(2);
  $('#alnId').textContent=Math.round(res.identity*100)+'%';
  const box=$('#alnBox'); box.hidden=false; box.innerHTML=alignHtml(res);
}
function hideAlign(){ $('#alnStats').hidden=true; $('#alnBox').hidden=true; }
$('#btnAlign').addEventListener('click',()=>{
  const ref=scene.objs[+$('#alnRef').value], mob=scene.objs[+$('#alnMob').value];
  if(!ref||!mob) return toast('需要两个对象','err');
  if(ref===mob) return toast('参考对象和移动对象不能相同','err');
  busy('正在叠合 …');
  setTimeout(()=>{
    try{
      const res=alignObjects(ref,mob);
      showAlign(res); syncObjUI();
      toast('已叠合 '+mob.name+' → '+ref.name+'：'+res.n+' 个残基，RMSD '+res.rmsd.toFixed(2)+' Å','ok',4600);
    }catch(e){ toast('叠合失败：'+e.message,'err',4200); }
    busy('');
  },30);
});
$('#btnAlignReset').addEventListener('click',()=>{
  const mob=scene.objs[+$('#alnMob').value];
  if(mob&&resetAlign(mob)){ hideAlign(); toast('已恢复 '+mob.name+' 的原始位置','ok'); }
  else toast('这个对象没有被移动过','err');
});

/* ---------- control panel: slab ---------- */
function syncSlabUI(){
  const a=$('#sNear'), b=$('#sFar');
  for(const el of [a,b]){ el.min=-slab.range; el.max=slab.range; }
  a.value=slab.near; b.value=slab.far; setRange(a); setRange(b);
  $('#oNear').textContent=slab.near.toFixed(1)+' Å';
  $('#oFar').textContent=slab.far.toFixed(1)+' Å';
  $('#swFreeze').setAttribute('aria-checked',String(slab.freeze));
}
$('#sNear').addEventListener('input',e=>{ slabSet(+e.target.value,slab.far); syncSlabUI(); });
$('#sFar').addEventListener('input',e=>{ slabSet(slab.near,+e.target.value); syncSlabUI(); });
$('#swFreeze').addEventListener('click',()=>{ slabFreeze(!slab.freeze); syncSlabUI(); });
$('#btnSlabReset').addEventListener('click',()=>{ slab.near=-slab.range; slab.far=slab.range; slab.on=false; slab.freeze=false; syncSlabUI(); dirty=true; });
$('#btnSlabShot').addEventListener('click',screenshot);

/* ---------- screenshot (GL view + measurement labels + caption) ---------- */
function roundRect(g,x,y,w,h,r){
  g.beginPath(); g.moveTo(x+r,y); g.arcTo(x+w,y,x+w,y+h,r); g.arcTo(x+w,y+h,x,y+h,r); g.arcTo(x,y+h,x,y,r); g.arcTo(x,y,x+w,y,r); g.closePath();
}
function composeShot(){
  matrices(); render();
  const c=document.createElement('canvas'); c.width=canvas.width; c.height=canvas.height;
  const g=c.getContext('2d'); g.drawImage(canvas,0,0);
  const k=canvas.width/canvas.clientWidth, cs=getComputedStyle(root);
  const fs=11.5*k, pad=6*k, pl=slabPlanes();
  g.font='600 '+fs+'px '+cs.getPropertyValue('--mono'); g.textBaseline='middle';
  for(const m of measures){
    const p=measAnchor(m), q=project(p);
    if(!q||(pl&&!inSlab(pl,p[0],p[1],p[2]))) continue;
    const txt=measText(m), w=g.measureText(txt).width+pad*2, h=fs+pad*1.2, x=q[0]*k-w/2, y=q[1]*k-h/2;
    g.fillStyle=cs.getPropertyValue('--panel-solid').trim()||'#0e1524';
    g.strokeStyle=cs.getPropertyValue('--line').trim()||'rgba(148,163,184,.18)';
    g.lineWidth=Math.max(1,k);
    roundRect(g,x,y,w,h,6*k); g.fill(); g.stroke();
    g.fillStyle=cs.getPropertyValue('--text').trim()||'#e8eef9';
    g.fillText(txt,x+pad,y+h/2+1);
  }
  const cap=scene.objs.filter(o=>o.visible).map(o=>o.name).join(' + ')+' · MolView';
  g.font='500 '+(11*k)+'px '+cs.getPropertyValue('--font');
  g.fillStyle=cs.getPropertyValue('--muted').trim()||'#93a2b8';
  g.fillText(cap,12*k,canvas.height-12*k);
  return c;
}
function screenshot(){
  const c=composeShot(), o=scene.objs[scene.active];
  const a=document.createElement('a');
  a.download=(o?o.name:'structure')+(slab.on?'-slab':'')+'.png';
  a.href=c.toDataURL('image/png'); a.click();
  toast('已导出 PNG（含标注）','ok');
}

/* ---------- canvas interaction ---------- */
function setHover(g){
  if(g===hov.gid) return;
  const prev=hov.o;
  hov.gid=g;
  const o=g>=0?objOfGid(g):null;
  hov.o=o; hov.res=o?o.atoms[g-o.gid0].res:-1;
  if(prev) writeColors(prev);
  if(o) writeColors(o);
  uploadCols(); dirty=true;
  if(o){ const r=o.residues[hov.res]; $('#seqInfo').textContent=r.resName+' '+r.chain+' '+r.resSeq+' · '+SS_NAME[r.ss]+' · '+o.name; }
  else $('#seqInfo').textContent='悬停残基查看详情';
}
function showTip(g,px,py){
  if(g<0){ tip.hidden=true; return; }
  const o=objOfGid(g), a=o.atoms[g-o.gid0];
  tip.innerHTML='<b>'+esc(a.name)+'</b> <span>'+esc(o.name)+' · '+esc(a.el)+' · '+esc(a.resName)+' '+esc(a.chain)+' '+a.resSeq+'</span>'+
    '<span>B = '+a.b.toFixed(1)+' · ('+a.x.toFixed(1)+', '+a.y.toFixed(1)+', '+a.z.toFixed(1)+')</span>';
  tip.hidden=false;
  const w=stageEl.clientWidth, h=stageEl.clientHeight;
  let left=px+14; if(left+tip.offsetWidth>w-8) left=px-tip.offsetWidth-14;
  tip.style.left=clamp(left,8,Math.max(8,w-tip.offsetWidth-8))+'px';
  tip.style.top=clamp(py+14,8,Math.max(8,h-tip.offsetHeight-8))+'px';
}
const ptrs=new Map();
canvas.addEventListener('pointerdown',e=>{
  try{ canvas.setPointerCapture(e.pointerId); }catch(_){}
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(ptrs.size===1) drag={x:e.clientX,y:e.clientY,moved:0,pan:e.button===2||e.button===1||e.shiftKey,pinch:0};
  else if(ptrs.size===2){ const [a,b]=[...ptrs.values()]; drag={x:0,y:0,moved:99,pan:false,pinch:Math.hypot(a.x-b.x,a.y-b.y)||1,dist:cam.dist}; }
  canvas.classList.add('drag'); tip.hidden=true;
});
canvas.addEventListener('pointermove',e=>{
  if(ptrs.has(e.pointerId)) ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(drag&&ptrs.size===1){
    const dx=e.clientX-drag.x, dy=e.clientY-drag.y;
    drag.x=e.clientX; drag.y=e.clientY; drag.moved+=Math.abs(dx)+Math.abs(dy);
    if(drag.pan) panBy(dx,dy);
    else { cam.yaw-=dx*.008; cam.pitch=clamp(cam.pitch+dy*.008,-1.45,1.45); cam.vyaw=-dx*.008; cam.vpitch=dy*.008; }
    dirty=true;
  } else if(drag&&ptrs.size===2){
    const [a,b]=[...ptrs.values()], d=Math.hypot(a.x-b.x,a.y-b.y)||1;
    cam.dist=clamp(drag.dist*drag.pinch/d,bounds.r*.05,bounds.r*30); dirty=true;
  } else if(!drag&&e.pointerType==='mouse'&&!hoverPending){
    const r=canvas.getBoundingClientRect(), x=e.clientX-r.left, y=e.clientY-r.top;
    hoverPending={x,y};
    requestAnimationFrame(()=>{
      const p=hoverPending; hoverPending=null;
      if(!p||drag) return;
      const g=pick(p.x,p.y);
      setHover(g); showTip(g,p.x,p.y);
      canvas.style.cursor=g>=0?'pointer':'grab';
    });
  }
});
function endPtr(e){
  ptrs.delete(e.pointerId);
  if(ptrs.size) return;
  if(drag&&drag.moved<5&&e.type==='pointerup'&&e.button===0){
    const r=canvas.getBoundingClientRect();
    clickAtom(pick(e.clientX-r.left,e.clientY-r.top),e.shiftKey||e.ctrlKey||e.metaKey);
  }
  drag=null; canvas.classList.remove('drag');
}
canvas.addEventListener('pointerup',endPtr);
canvas.addEventListener('pointercancel',endPtr);
canvas.addEventListener('pointerleave',()=>{ if(!drag){ tip.hidden=true; setHover(-1); } });
canvas.addEventListener('wheel',e=>{
  e.preventDefault(); anim=null;
  cam.dist=clamp(cam.dist*Math.exp(e.deltaY*.0012),bounds.r*.05,bounds.r*30); dirty=true;
},{passive:false});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('dblclick',()=>{ fitView(false); syncSlabUI(); });

/* ---------- header actions, drag & drop, theme, keyboard ---------- */
$('#btnFetch').addEventListener('click',()=>loadPDB($('#pdbId').value));
$('#pdbId').addEventListener('keydown',e=>{ if(e.key==='Enter') loadPDB(e.target.value); });
$('#btnAF').addEventListener('click',()=>loadAF($('#uniprot').value));
$('#uniprot').addEventListener('keydown',e=>{ if(e.key==='Enter') loadAF(e.target.value); });
$('#btnOpen').addEventListener('click',()=>$('#fileInput').click());
$('#fileInput').addEventListener('change',e=>{ if(e.target.files.length) readFiles(e.target.files); e.target.value=''; });
$('#btnShot').addEventListener('click',screenshot);
$('#btnDemo').addEventListener('click',demo2PTN);
let dragDepth=0;
window.addEventListener('dragenter',e=>{ e.preventDefault(); dragDepth++; $('#drop').hidden=false; });
window.addEventListener('dragover',e=>{ e.preventDefault(); if(e.dataTransfer) e.dataTransfer.dropEffect='copy'; });
window.addEventListener('dragleave',()=>{ dragDepth=Math.max(0,dragDepth-1); if(!dragDepth) $('#drop').hidden=true; });
window.addEventListener('drop',e=>{
  e.preventDefault(); dragDepth=0; $('#drop').hidden=true;
  if(e.dataTransfer&&e.dataTransfer.files.length) readFiles(e.dataTransfer.files);
});
function applyTheme(){
  opt.theme=store.get('mv.theme','dark')==='light'?'light':'dark';
  root.dataset.theme=opt.theme;
  bg=hex(getComputedStyle(root).getPropertyValue('--stage2').trim()||'#070b14');
  carbonCol=hex(opt.theme==='light'?'#475569':'#cbd5e1');
  refreshColors();
}
function toggleTheme(){
  store.set('mv.theme',opt.theme==='dark'?'light':'dark');
  applyTheme(); syncObjUI(); syncSeqUI(); syncLegend();
}
$('#btnTheme').addEventListener('click',toggleTheme);
window.addEventListener('keydown',e=>{
  if(e.target.tagName==='INPUT'||e.target.tagName==='SELECT'||e.ctrlKey||e.metaKey||e.altKey) return;
  const k=e.key.toLowerCase();
  if(k==='t') toggleTheme();
  else if(k==='r'){ fitView(true); syncSlabUI(); }
  else if(k==='f') focusSelection();
  else if(k===' '){ e.preventDefault(); opt.auto=!opt.auto; syncStyleUI(); dirty=true; }
  else if(k==='h'){ opt.hb=!opt.hb; syncStyleUI(); rebuild(); }
  else if(k==='escape'){ sel.clear(); pending.clear(); onSelChanged(); tip.hidden=true; }
  else if('123456'.includes(k)&&k.length===1) setScheme(['element','ss','chain','bfac','res','rainbow'][+k-1]);
});

function syncAllUI(){
  syncObjUI(); syncSelUI(); syncNamedUI(); syncStyleUI(); syncModeUI(); syncLegend(); syncSlabUI(); syncMeasUI(); syncAlignUI();
  $$('input[type=range]').forEach(setRange);
}
