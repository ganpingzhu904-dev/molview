
/* ================= superposition: sequence alignment + Kabsch + iterative refinement ================= */
function polyChain(o){
  for(const c of o.comps){
    if(c.kind!==0) continue;
    let n=0; for(const ri of c.res) if(o.residues[ri].ca>=0) n++;
    if(n>=3) return c;
  }
  return null;
}
function applyTr(tr,p){
  const R=tr.R, t=tr.t;
  return [R[0]*p[0]+R[1]*p[1]+R[2]*p[2]+t[0], R[3]*p[0]+R[4]*p[1]+R[5]*p[2]+t[1], R[6]*p[0]+R[7]*p[1]+R[8]*p[2]+t[2]];
}
function caPos(o,ri){ const a=o.atoms[o.residues[ri].ca]; return [a.x,a.y,a.z]; }
function alignObjects(ref,mob){
  const rc=polyChain(ref), mc=polyChain(mob);
  if(!rc||!mc) throw new Error('两个对象都需要一条带 Cα 的蛋白链');
  const rr=rc.res.filter(ri=>ref.residues[ri].ca>=0), mr=mc.res.filter(ri=>mob.residues[ri].ca>=0);
  const pairs=nw(rr.map(ri=>ref.residues[ri].one), mr.map(ri=>mob.residues[ri].one));
  let cur=pairs.map(([i,j])=>[rr[i],mr[j]]);
  if(cur.length<3) throw new Error('可对齐的残基太少');
  for(let cyc=0;cyc<5;cyc++){
    const t=kabsch(cur.map(p=>caPos(mob,p[1])), cur.map(p=>caPos(ref,p[0])));
    if(!t) break;
    const next=cur.filter(p=>vlen(vsub(applyTr(t,caPos(mob,p[1])),caPos(ref,p[0])))<2.0);
    if(next.length<3){ break; }
    const same=next.length===cur.length;
    cur=next;
    if(same) break;
  }
  const tr=kabsch(cur.map(p=>caPos(mob,p[1])), cur.map(p=>caPos(ref,p[0])));
  if(!tr) throw new Error('叠合计算失败');
  if(!mob.orig) mob.orig=Float32Array.from(mob.atoms.flatMap(a=>[a.x,a.y,a.z]));
  mob.atoms.forEach((a,i)=>{
    const p=applyTr(tr,[mob.orig[i*3],mob.orig[i*3+1],mob.orig[i*3+2]]);
    a.x=p[0]; a.y=p[1]; a.z=p[2];
  });
  for(const m of mob.meshCache.values()) meshFree(m);
  mob.meshCache.clear();
  rebuild(); refreshColors();
  const same=cur.filter(p=>ref.residues[p[0]].one===mob.residues[p[1]].one).length;
  return {n:cur.length,rmsd:tr.rmsd,identity:same/cur.length,pairs:cur,ref,mob,total:rr.length};
}
function resetAlign(o){
  if(!o.orig) return false;
  o.atoms.forEach((a,i)=>{ a.x=o.orig[i*3]; a.y=o.orig[i*3+1]; a.z=o.orig[i*3+2]; });
  o.orig=null;
  for(const m of o.meshCache.values()) meshFree(m);
  o.meshCache.clear();
  rebuild(); refreshColors();
  return true;
}
function alignHtml(res){
  const A=res.pairs.map(p=>res.ref.residues[p[0]].one), B=res.pairs.map(p=>res.mob.residues[p[1]].one);
  const name=Math.max(res.ref.name.length,res.mob.name.length), ind=' '.repeat(name+9);
  const out=[];
  for(let s=0;s<A.length;s+=60){
    const a=A.slice(s,s+60), b=B.slice(s,s+60);
    const l1=a.map((c,i)=>c===b[i]?'<b>'+c+'</b>':c).join(''), l2=b.map((c,i)=>c===a[i]?'<b>'+c+'</b>':c).join('');
    const bar='<i>'+a.map((c,i)=>c===b[i]?'|':' ').join('')+'</i>';
    out.push(esc(res.ref.name)+' '+String(res.ref.residues[res.pairs[s][0]].resSeq).padStart(5,' ')+'  '+l1+'\n'+ind+bar+'\n'+ind+l2);
  }
  return out.join('\n\n');
}
