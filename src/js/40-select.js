
/* ================= selection: granularity, PyMOL-like expressions, colouring ================= */
function expandGid(g,gran){
  const o=objOfGid(g); if(!o) return [];
  const a=o.atoms[g-o.gid0], out=[];
  if(gran==='atom') out.push(g);
  else if(gran==='res') for(const x of o.residues[a.res].atoms) out.push(o.gid0+x);
  else if(gran==='chain') for(const x of o.atoms) if(x.chain===a.chain) out.push(x.gid);
  else for(const x of o.atoms) out.push(x.gid);
  return out;
}
function selByObj(){
  const m=new Map();
  for(const g of sel){ const o=objOfGid(g); if(!o) continue; let a=m.get(o); if(!a){ a=[]; m.set(o,a); } a.push(g-o.gid0); }
  return m;
}
function setSel(gids,add){
  if(!add) sel.clear();
  for(const g of gids) sel.add(g);
  onSelChanged();
}
function onSelChanged(){ refreshColors(); syncSelUI(); }
function clickAtom(g,add){
  if(g<0){ if(!add){ sel.clear(); onSelChanged(); } return; }
  const o=objOfGid(g), oi=scene.objs.indexOf(o);
  if(oi>=0&&oi!==scene.active){ scene.active=oi; syncObjUI(); }
  if(opt.mode!=='select'){ measureClick(g); return; }
  const gs=expandGid(g,opt.gran);
  if(add){
    const all=gs.every(x=>sel.has(x));
    for(const x of gs){ if(all) sel.delete(x); else sel.add(x); }
    onSelChanged();
  } else setSel(gs,false);
}
function describeSel(){
  const by=selByObj();
  let nAtoms=0; const res=new Set(), chains=new Set(), objs=[];
  for(const [o,list] of by){
    objs.push(o.name); nAtoms+=list.length;
    for(const ai of list){ const a=o.atoms[ai]; res.add(o.gid0+'|'+a.res); chains.add(o.gid0+'|'+a.chain); }
  }
  return {nAtoms,nRes:res.size,nChains:chains.size,objs};
}
function selResidues(){
  const out=[], seen=new Set();
  for(const o of scene.objs){
    for(let ri=0;ri<o.residues.length;ri++){
      let hit=false;
      for(const ai of o.residues[ri].atoms) if(sel.has(o.gid0+ai)){ hit=true; break; }
      if(hit){ const k=o.gid0+'|'+ri; if(!seen.has(k)){ seen.add(k); out.push({o,ri}); } }
    }
  }
  return out;
}

/* ---------- selection language: resi/resn/chain/name/elem/object/ss + and/or/not + parentheses ---------- */
const SEL_KW={resi:1,resn:1,chain:1,name:1,elem:1,object:1,obj:1,ss:1,all:0,none:0,selected:0,visible:0,ligand:0,water:0,ion:0,polymer:0,protein:0,hetatm:0};
function inRange(n,spec){
  const m=spec.match(/^(-?\d+)-(-?\d+)$/);
  if(m) return n>=+m[1]&&n<=+m[2];
  return n===parseInt(spec,10);
}
function selParse(s){
  const tk=s.replace(/[()]/g,' $& ').trim().split(/\s+/).filter(Boolean);
  let pos=0;
  const peek=()=>tk[pos], next=()=>tk[pos++];
  const isOp=t=>t==='and'||t==='or'||t==='not'||t==='('||t===')';
  function primary(){
    const t=next();
    if(t===undefined) throw new Error('表达式不完整');
    if(t==='('){ const e=orExpr(); if(next()!==')') throw new Error('缺少右括号'); return e; }
    const k=t.toLowerCase();
    if(k in SEL_KW){
      if(SEL_KW[k]===0) return {op:'kw',k,v:''};
      const v=next();
      if(v===undefined||isOp(v)) throw new Error(k+' 后面需要取值，例如 '+k+' 57+102');
      return {op:'kw',k,v};
    }
    if(/^-?\d+$/.test(t)) return {op:'kw',k:'resi',v:t};
    return {op:'kw',k:'object',v:t};
  }
  function notExpr(){ return peek()==='not'?(next(),{op:'not',a:notExpr()}):primary(); }
  function andExpr(){ let a=notExpr(); while(peek()==='and'){ next(); a={op:'and',a,b:notExpr()}; } return a; }
  function orExpr(){ let a=andExpr(); while(peek()==='or'){ next(); a={op:'or',a,b:andExpr()}; } return a; }
  const e=orExpr();
  if(pos<tk.length) throw new Error('多余的词：'+tk[pos]);
  return e;
}
function kwMask(o,n,mask){
  const A=o.atoms, R=o.residues, k=n.k, v=(n.v||'').toUpperCase();
  const list=v.split('+').map(x=>x.trim()).filter(Boolean), set=new Set(list);
  for(let i=0;i<A.length;i++){
    const a=A[i], r=R[a.res];
    let hit=false;
    switch(k){
      case 'all': hit=true; break;
      case 'none': break;
      case 'selected': hit=sel.has(o.gid0+i); break;
      case 'visible': hit=!o.hidden[i]; break;
      case 'resi': for(const x of list) if(inRange(a.resSeq,x)){ hit=true; break; } break;
      case 'resn': hit=set.has(a.resName.toUpperCase()); break;
      case 'chain': hit=set.has(a.chain.toUpperCase()); break;
      case 'name': hit=set.has(a.name.toUpperCase()); break;
      case 'elem': hit=set.has(a.el.toUpperCase()); break;
      case 'object': case 'obj': hit=o.name.toUpperCase()===v||(o.info.id||'').toUpperCase()===v; break;
      case 'ss': hit=set.has(r.ss); break;
      case 'ligand': hit=a.kind===1; break;
      case 'water': hit=a.kind===2; break;
      case 'ion': hit=a.kind===3; break;
      case 'polymer': case 'protein': hit=a.kind===0; break;
      case 'hetatm': hit=a.het; break;
    }
    if(hit) mask[i]=1;
  }
}
function evalNode(o,n,mask){
  if(n.op==='kw'){ kwMask(o,n,mask); return; }
  const m2=new Uint8Array(mask.length);
  if(n.op==='not'){ evalNode(o,n.a,m2); for(let i=0;i<mask.length;i++) mask[i]=m2[i]?0:1; return; }
  evalNode(o,n.a,mask); evalNode(o,n.b,m2);
  if(n.op==='and') for(let i=0;i<mask.length;i++) mask[i]=mask[i]&&m2[i];
  else for(let i=0;i<mask.length;i++) mask[i]=mask[i]||m2[i];
}
function selEval(expr){
  const ast=selParse(expr), out=[];
  for(const o of scene.objs){
    const mask=new Uint8Array(o.atoms.length);
    evalNode(o,ast,mask);
    for(let i=0;i<mask.length;i++) if(mask[i]) out.push(o.gid0+i);
  }
  return out;
}
function selApply(expr,add){
  const gs=selEval(expr);
  setSel(gs,!!add);
  return gs.length;
}

/* ---------- operations on the current selection ---------- */
function selColor(hexc){
  if(!sel.size) return toast('先选择原子','err');
  const c=hex(hexc);
  for(const [o,list] of selByObj()) for(const ai of list){ o.colSet[ai]=1; o.col[ai*3]=c[0]; o.col[ai*3+1]=c[1]; o.col[ai*3+2]=c[2]; }
  refreshColors();
}
function selRainbow(){
  if(!sel.size) return toast('先选择原子','err');
  for(const [o,list] of selByObj()){
    const res=[...new Set(list.map(ai=>o.atoms[ai].res))].sort((a,b)=>a-b), m=res.length;
    res.forEach((ri,q)=>{
      const c=hsl(240*(1-(m>1?q/(m-1):0)),.78,.56);
      for(const ai of o.residues[ri].atoms) if(sel.has(o.gid0+ai)){ o.colSet[ai]=1; o.col[ai*3]=c[0]; o.col[ai*3+1]=c[1]; o.col[ai*3+2]=c[2]; }
    });
  }
  refreshColors();
}
function selClearColor(){
  if(!sel.size) return toast('先选择原子','err');
  for(const [o,list] of selByObj()) for(const ai of list) o.colSet[ai]=0;
  refreshColors();
}
function selHide(hide){
  if(!sel.size) return toast('先选择原子','err');
  for(const [o,list] of selByObj()){
    let ch=false;
    for(const ai of list) if(o.hidden[ai]!==(hide?1:0)){ o.hidden[ai]=hide?1:0; ch=true; }
    if(ch){ for(const m of o.meshCache.values()) meshFree(m); o.meshCache.clear(); }
  }
  rebuild(); refreshColors(); syncSeqUI();
}
function selSetRep(code){
  if(!sel.size) return toast('先选择原子','err');
  for(const [o,list] of selByObj()) for(const ai of list) o.repOv[ai]=code;
  rebuild();
}
function namedGids(n){
  if(n.expr){ try{ return selEval(n.expr); }catch(e){ return []; } }
  return (n.gids||[]).filter(g=>objOfGid(g));
}
function namedAdd(name,expr){
  const n={name,expr:expr||null,gids:expr?null:[...sel]};
  named.push(n);
  syncNamedUI();
  return n;
}
function namedColor(n,hexc){
  const c=hex(hexc);
  for(const g of namedGids(n)){ const o=objOfGid(g), ai=g-o.gid0; o.colSet[ai]=1; o.col[ai*3]=c[0]; o.col[ai*3+1]=c[1]; o.col[ai*3+2]=c[2]; }
  refreshColors();
}
