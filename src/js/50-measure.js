
/* ================= measurements: distance / angle / dihedral, ligand proximity ================= */
const MEAS_NAME={dist:'距离',angle:'角度',dihedral:'二面角',near:'最近距离'};
const MEAS_SEGS={dist:[[0,1]],near:[[0,1]],angle:[[0,1],[1,2]],dihedral:[[0,1],[1,2],[2,3]]};
function atomPos(g){ const a=atomOfGid(g); return a?[a.x,a.y,a.z]:[0,0,0]; }
function atomLabel(g){ const a=atomOfGid(g); return a?a.name+' '+a.resName+' '+a.chain+a.resSeq:'?'; }
function measValue(m){
  const P=m.gids.map(atomPos);
  if(m.type==='dist'||m.type==='near') return vlen(vsub(P[0],P[1]));
  if(m.type==='angle') return angle3(P[0],P[1],P[2]);
  return dihedral4(P[0],P[1],P[2],P[3]);
}
function measText(m){ const v=measValue(m); return (m.type==='angle'||m.type==='dihedral')?v.toFixed(1)+'°':v.toFixed(2)+' Å'; }
function measAnchor(m){
  const P=m.gids.map(atomPos);
  if(m.type==='angle') return P[1];
  if(m.type==='dihedral') return vscale(vadd(P[1],P[2]),.5);
  return vscale(vadd(P[0],P[1]),.5);
}
function addMeasure(type,gids){
  const m={type,gids:gids.slice(),el:null};
  measures.push(m);
  rebuildMeasures(); syncMeasUI();
  return m;
}
function rebuildMeasures(){
  const D=[];
  for(const m of measures){
    const P=m.gids.map(atomPos);
    for(const [i,j] of MEAS_SEGS[m.type]) D.push(P[i][0],P[i][1],P[i][2],P[j][0],P[j][1],P[j][2],.06,-1,-1,1,1.4);
  }
  dData=new Float32Array(D); nD=D.length/ST_C;
  gl.bindBuffer(gl.ARRAY_BUFFER,dBuf); gl.bufferData(gl.ARRAY_BUFFER,dData,gl.DYNAMIC_DRAW);
  syncLabels();
  dirty=true;
}
function syncLabels(){
  const box=$('#labels'); box.textContent='';
  for(const m of measures){
    const el=document.createElement('div'); el.className='lbl'; el.textContent=measText(m);
    box.appendChild(el); m.el=el;
  }
}
function updateLabels(){
  const pl=slabPlanes();
  for(const m of measures){
    if(!m.el) continue;
    const p=measAnchor(m), q=project(p);
    if(!q||(pl&&!inSlab(pl,p[0],p[1],p[2]))){ m.el.style.display='none'; continue; }
    m.el.style.display=''; m.el.style.left=q[0].toFixed(1)+'px'; m.el.style.top=q[1].toFixed(1)+'px';
  }
}
function clearMeasures(){ measures.length=0; rebuildMeasures(); syncMeasUI(); }
function removeMeasure(i){ measures.splice(i,1); rebuildMeasures(); syncMeasUI(); }
function measureClick(g){
  if(g<0){ if(pending.size){ pending.clear(); refreshColors(); } return; }
  pending.add(g);
  const need={dist:2,angle:3,dihedral:4}[opt.mode];
  if(pending.size>=need){
    const m=addMeasure(opt.mode,[...pending]);
    pending.clear();
    setMode('select');
    toast(MEAS_NAME[m.type]+' '+measText(m),'ok');
  }
  refreshColors();
}
function ligandAtoms(o){
  const out=[];
  for(const c of o.comps) if(c.kind===1) for(const ai of c.atoms) if(!o.hidden[ai]) out.push(ai);
  return out;
}
/* nearest distance between the current selection and any ligand atom of the same object */
function nearLigand(){
  if(!sel.size) return toast('先选中要测量的原子','err');
  let best=null;
  for(const [o,list] of selByObj()){
    const lig=ligandAtoms(o);
    if(!lig.length) continue;
    for(const ai of list){
      if(o.atoms[ai].kind===1) continue;
      const a=o.atoms[ai];
      for(const li of lig){
        const b=o.atoms[li], d=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
        if(!best||d<best.d) best={d,g1:o.gid0+ai,g2:o.gid0+li};
      }
    }
  }
  if(!best) return toast('选区所在对象里没有配体（HETATM）','err');
  const m=addMeasure('near',[best.g1,best.g2]);
  toast('最近距离 '+measText(m)+'：'+atomLabel(best.g1)+' ↔ '+atomLabel(best.g2),'ok',4200);
}
/* protein residues within `cut` Å of the ligand(s) of the active object */
function ligandContacts(cut){
  const o=scene.objs[scene.active];
  if(!o) return;
  const lig=ligandAtoms(o);
  if(!lig.length) return toast('当前对象没有配体（HETATM）','err');
  const A=o.atoms, R=o.residues, found=new Map();
  for(const li of lig){
    const b=A[li];
    for(const r of R){
      if(r.kind!==0) continue;
      for(const ai of r.atoms){
        if(o.hidden[ai]) continue;
        const a=A[ai], d=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
        if(d<cut){ const cur=found.get(r); if(cur===undefined||d<cur) found.set(r,d); }
      }
    }
  }
  const rows=[...found.entries()].sort((x,y)=>x[0].resSeq-y[0].resSeq);
  if(!rows.length) return toast(cut+' Å 内没有蛋白残基','err');
  const gids=[];
  for(const [r] of rows) for(const ai of r.atoms) gids.push(o.gid0+ai);
  setSel(gids,false);
  showContacts(o,rows.map(([r,d])=>({ri:R.indexOf(r),d})),cut);
  toast(rows.length+' 个残基在配体 '+cut+' Å 内（已选中）','ok');
}
