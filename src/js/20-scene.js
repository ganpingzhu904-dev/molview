
/* ================= scene: objects, representations, colours, picking ================= */
const REP_ID={hidden:0,cartoon:1,sticks:2,lines:3,spheres:4,surface:5};
const REP_NAME=['隐藏','卡通','球棍','线','球','表面'];
const REP_OPT={auto:'自动',cartoon:'卡通',sticks:'球棍',lines:'线',spheres:'球',surface:'表面',hidden:'隐藏'};
const KIND_REPS=[
  ['auto','cartoon','sticks','lines','spheres','surface','hidden'],
  ['auto','sticks','lines','spheres','surface','hidden'],
  ['auto','sticks','lines','spheres','hidden'],
  ['auto','spheres','lines','sticks','hidden']
];
const LIGC=[0.56,0.85,0.36];        /* ligand carbon */
const SELCOL=[0.96,0.45,0.71];      /* selection tint */
const scene={objs:[],gidNext:0,active:0,chainColNext:0};
const sel=new Set(), pending=new Set();
const measures=[], named=[];
const hov={o:null,res:-1,gid:-1};
const opt={scheme:'chain',stick:1,sph:1,fog:.45,surfOp:1,hb:false,auto:true,mode:'select',gran:'res',theme:'dark'};
let sData=new Float32Array(0), cData=new Float32Array(0), dData=new Float32Array(0), nS=0, nC=0, nD=0, drawMeshes=[];
let dirty=true, stats={}, carbonCol=hex('#cbd5e1');

/* add a finished structure (from any parser) to the scene */
function addStructure(p,name){
  if(!p||!p.atoms.length) throw new Error('没有解析到原子记录');
  const n=p.atoms.length;
  if(n>80000) throw new Error('原子数超过 80,000，建议先截取结构域');
  let total=n; for(const x of scene.objs) total+=x.atoms.length;
  if(total>400000) throw new Error('场景里的原子总数超过 40 万，请先移除一些对象');
  let nm=name||p.info.id||'结构';
  for(let i=0;i<2;i++) nm=nm.replace(/\.(pdb|ent|txt|cif|mmcif|pdbqt|sdf|mol|mol2|mae|gz)$/i,'');
  if(!nm) nm='结构';
  const base=nm; let k=2;
  while(scene.objs.some(o=>o.name===nm)) nm=base+' ('+(k++)+')';
  const o={name:nm,info:p.info,atoms:p.atoms,residues:p.residues,comps:p.comps,
    bonds:p.bonds||computeBonds(p.atoms),hbonds:computeHBonds(p.atoms,p.residues),
    gid0:scene.gidNext,hidden:new Uint8Array(n),repOv:new Uint8Array(n),col:new Float32Array(n*3),colSet:new Uint8Array(n),
    visible:true,meshCache:new Map(),orig:null,chainCol:{},bmin:1e9,bmax:-1e9};
  scene.gidNext+=n;
  let cx=0,cy=0,cz=0;
  for(const a of p.atoms){
    a.gid=o.gid0+a.idx; cx+=a.x; cy+=a.y; cz+=a.z;
    if(a.b<o.bmin) o.bmin=a.b; if(a.b>o.bmax) o.bmax=a.b;
    if(o.chainCol[a.chain]===undefined) o.chainCol[a.chain]=scene.chainColNext++;
  }
  o.center=[cx/n,cy/n,cz/n];
  for(const c of o.comps){
    c.rep='auto';
    if(c.kind===0){ const m=c.res.length; c.res.forEach((ri,q)=>{p.residues[ri].rk=q; p.residues[ri].rn=m}); }
  }
  scene.objs.push(o);
  return o;
}
function addObject(text,name){ return addStructure(parseAny(text,name).models[0],name); }
function removeObject(o){
  const i=scene.objs.indexOf(o); if(i<0) return;
  scene.objs.splice(i,1);
  for(const m of o.meshCache.values()) meshFree(m);
  o.meshCache.clear();
  const g0=o.gid0, g1=g0+o.atoms.length;
  for(const g of [...sel]) if(g>=g0&&g<g1) sel.delete(g);
  for(let q=measures.length-1;q>=0;q--) if(measures[q].gids.some(g=>g>=g0&&g<g1)) measures.splice(q,1);
  if(scene.active>=scene.objs.length) scene.active=Math.max(0,scene.objs.length-1);
  rebuild(); refreshColors();
}
function objOfGid(g){ for(const o of scene.objs) if(g>=o.gid0&&g<o.gid0+o.atoms.length) return o; return null; }
function atomOfGid(g){ const o=objOfGid(g); return o?o.atoms[g-o.gid0]:null; }

/* ---------- colours ---------- */
function schemeColor(o,ai){
  const a=o.atoms[ai], r=o.residues[a.res], s=opt.scheme;
  const elem=a.el==='C'?(a.kind===0?carbonCol:LIGC):(ELC[a.el]||ELC.C);
  if(s==='element'||a.kind!==0) return elem;
  if(s==='ss') return SS_COL[r.ss];
  if(s==='chain') return CHAIN_COL[o.chainCol[a.chain]%CHAIN_COL.length];
  if(s==='bfac') return mix3([0.23,0.51,0.96],[0.94,0.27,0.27],clamp((a.b-o.bmin)/((o.bmax-o.bmin)||1),0,1));
  if(s==='res') return RES_COL[RESCLASS[r.resName]||'other'];
  return hsl(240*(1-(r.rn>1?r.rk/(r.rn-1):0)),.78,.56);   /* rainbow: blue N-terminus -> red C-terminus */
}
function colorFor(o,ai){
  let c;
  if(o.colSet[ai]){ const q=ai*3; c=[o.col[q],o.col[q+1],o.col[q+2]]; }
  else c=schemeColor(o,ai);
  const g=o.gid0+ai;
  if(sel.has(g)||pending.has(g)) c=mix3(c,SELCOL,.62);
  else if(hov.o===o&&o.atoms[ai].res===hov.res) c=mix3(c,[1,1,1],.35);
  return c;
}
function writeColors(o){
  const n=o.atoms.length, g0=o.gid0;
  for(let i=0;i<n;i++){ const c=colorFor(o,i), q=(g0+i)*4; colData[q]=c[0]; colData[q+1]=c[1]; colData[q+2]=c[2]; colData[q+3]=1; }
}
function colorAll(){ for(const o of scene.objs) writeColors(o); }
function refreshColors(o){ if(o) writeColors(o); else colorAll(); uploadCols(); dirty=true; }

/* ---------- representations ---------- */
function compDefaultRep(o,c){
  if(c.kind===0){ for(const ri of c.res) if(o.residues[ri].ca>=0) return 1; return 2; }
  return c.kind===1?2:c.kind===2?0:4;
}
function compRep(o,c){ return c.rep==='auto'?compDefaultRep(o,c):REP_ID[c.rep]; }
function effRep(o,ai){ return o.hidden[ai]?0:(o.repOv[ai]||compRep(o,o.comps[o.atoms[ai].comp])); }
function getMesh(o,type,run){
  const key=type+':'+run.join(',');
  let m=o.meshCache.get(key);
  if(!m){
    const ids=type==='ribbon'?null:run.flatMap(ri=>o.residues[ri].atoms);
    const b=type==='ribbon'?buildRibbon(o,run):buildSurface(o,ids);
    if(!b) return null;
    m={type,key,o,pos:b.pos,nor:b.nor,idx:b.idx||null,count:b.count,gids:Float32Array.from(b.vidx,ai=>o.gid0+ai),atoms:ids?Int32Array.from(ids):null};
    o.meshCache.set(key,m);
  }
  m.used=performance.now();
  return m;
}
function rebuild(){
  const S=[], C=[];
  drawMeshes=[];
  const sr=opt.stick*.30, br=opt.stick*.17, vr=opt.sph;
  let nAtoms=0;
  for(const o of scene.objs){
    if(!o.visible) continue;
    const A=o.atoms, R=o.residues, n=A.length, g0=o.gid0, rep=new Uint8Array(n);
    nAtoms+=n;
    for(let i=0;i<n;i++) rep[i]=effRep(o,i);
    for(let i=0;i<n;i++){
      const r=rep[i]; if(r!==2&&r!==4) continue;
      const a=A[i]; S.push(a.x,a.y,a.z,r===4?elInfo(a.el).vdw*vr*(a.kind===3?.5:1):sr,g0+i);
    }
    for(const bd of o.bonds){
      const i=bd[0], j=bd[1], ri=rep[i], rj=rep[j];
      const si=ri===2||ri===3, sj=rj===2||rj===3;
      if(!si&&!sj) continue;
      const a=A[i], b=A[j];
      if(si&&sj&&ri===rj){
        C.push(a.x,a.y,a.z,b.x,b.y,b.z,ri===2?br:.045,g0+i,g0+j,0,ri===2?0:1.1);
      } else {
        const mx=(a.x+b.x)/2, my=(a.y+b.y)/2, mz=(a.z+b.z)/2;
        if(si) C.push(a.x,a.y,a.z,mx,my,mz,ri===2?br:.045,g0+i,g0+i,0,ri===2?0:1.1);
        if(sj) C.push(mx,my,mz,b.x,b.y,b.z,rj===2?br:.045,g0+j,g0+j,0,rj===2?0:1.1);
      }
    }
    if(opt.hb) for(const hb of o.hbonds){
      const i=hb[0], j=hb[1]; if(rep[i]===0||rep[j]===0) continue;
      const a=A[i], b=A[j]; C.push(a.x,a.y,a.z,b.x,b.y,b.z,.05,-1,-1,1,1.0);
    }
    for(const c of o.comps){
      const runs={1:[],5:[]}; let cur=null;
      for(const ri of c.res){
        let f=0;
        for(const ai of R[ri].atoms){ const x=rep[ai]; if(x===1||x===5){ f=x; break; } }
        if(f&&cur&&cur.f===f) cur.res.push(ri);
        else { if(cur) runs[cur.f].push(cur.res); cur=f?{f,res:[ri]}:null; }
      }
      if(cur) runs[cur.f].push(cur.res);
      for(const run of runs[1]){ const m=getMesh(o,'ribbon',run); if(m) drawMeshes.push(m); }
      for(const run of runs[5]){ const m=getMesh(o,'surface',run); if(m) drawMeshes.push(m); }
    }
    if(o.meshCache.size>40){
      const arr=[...o.meshCache.values()].sort((a,b)=>a.used-b.used);
      for(let q=0;q<arr.length-40;q++){ meshFree(arr[q]); o.meshCache.delete(arr[q].key); }
    }
  }
  sData=new Float32Array(S); nS=S.length/ST_S;
  cData=new Float32Array(C); nC=C.length/ST_C;
  gl.bindBuffer(gl.ARRAY_BUFFER,sBuf); gl.bufferData(gl.ARRAY_BUFFER,sData,gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,cBuf); gl.bufferData(gl.ARRAY_BUFFER,cData,gl.DYNAMIC_DRAW);
  rebuildMeasures();
  let tris=0; for(const m of drawMeshes) tris+=m.idx?m.idx.length/3:m.count/3;
  stats={objs:scene.objs.length,atoms:nAtoms,spheres:nS,cyls:nC,meshes:drawMeshes.length,tris,sel:sel.size,meas:measures.length};
  root.dataset.stats=JSON.stringify(stats);
  dirty=true;
}

/* ---------- picking (CPU ray casting against the same primitives that are drawn) ---------- */
function raySphere(o,d,x,y,z,r){
  const ox=o[0]-x, oy=o[1]-y, oz=o[2]-z;
  const b=ox*d[0]+oy*d[1]+oz*d[2], c=ox*ox+oy*oy+oz*oz-r*r;
  const disc=b*b-c; if(disc<0) return -1;
  const t=-b-Math.sqrt(disc); return t>0?t:-1;
}
function rayCapsule(o,d,ax,ay,az,bx,by,bz,r){
  const ux=bx-ax, uy=by-ay, uz=bz-az, wx=o[0]-ax, wy=o[1]-ay, wz=o[2]-az;
  const b=d[0]*ux+d[1]*uy+d[2]*uz, c=ux*ux+uy*uy+uz*uz, dd=d[0]*wx+d[1]*wy+d[2]*wz, e=ux*wx+uy*wy+uz*wz;
  const den=c-b*b;
  const s=clamp(den>1e-9?(e-b*dd)/den:0,0,1);
  let t=s*b-dd; if(t<0) t=0;
  const px=o[0]+d[0]*t-(ax+ux*s), py=o[1]+d[1]*t-(ay+uy*s), pz=o[2]+d[2]*t-(az+uz*s);
  const d2=px*px+py*py+pz*pz;
  if(d2>r*r) return -1;
  return Math.max(0,t-Math.sqrt(r*r-d2));
}
function rayTri(o,d,P,q){
  const ax=P[q], ay=P[q+1], az=P[q+2];
  const e1x=P[q+3]-ax, e1y=P[q+4]-ay, e1z=P[q+5]-az, e2x=P[q+6]-ax, e2y=P[q+7]-ay, e2z=P[q+8]-az;
  const px=d[1]*e2z-d[2]*e2y, py=d[2]*e2x-d[0]*e2z, pz=d[0]*e2y-d[1]*e2x;
  const det=e1x*px+e1y*py+e1z*pz;
  if(det>-1e-9&&det<1e-9) return -1;
  const inv=1/det, tx=o[0]-ax, ty=o[1]-ay, tz=o[2]-az;
  const u=(tx*px+ty*py+tz*pz)*inv; if(u<0||u>1) return -1;
  const qx=ty*e1z-tz*e1y, qy=tz*e1x-tx*e1z, qz=tx*e1y-ty*e1x;
  const v=(d[0]*qx+d[1]*qy+d[2]*qz)*inv; if(v<0||u+v>1) return -1;
  const t=(e2x*qx+e2y*qy+e2z*qz)*inv; return t>0?t:-1;
}
function pickRay(cx,cy){
  const w=canvas.clientWidth, h=canvas.clientHeight, f=1/Math.tan(FOV/2), V=mats.V;
  const nx=(cx/w)*2-1, ny=1-(cy/h)*2, vx=nx*(w/h)/f, vy=ny/f;
  /* world direction = R^T * (vx, vy, -1); V is column-major, so the columns of R are (V[0],V[1],V[2]) etc. */
  return vnorm([V[0]*vx+V[1]*vy-V[2], V[4]*vx+V[5]*vy-V[6], V[8]*vx+V[9]*vy-V[10]]);
}
function inSlab(pl,x,y,z){
  return x*pl[0][0]+y*pl[0][1]+z*pl[0][2]+pl[0][3]>=0 && x*pl[1][0]+y*pl[1][1]+z*pl[1][2]+pl[1][3]>=0;
}
function pick(cx,cy){
  if(!mats) return -1;
  const d=pickRay(cx,cy), o=mats.eye, pl=slabPlanes();
  const ok=t=>!pl||inSlab(pl,o[0]+d[0]*t,o[1]+d[1]*t,o[2]+d[2]*t);
  let best=-1, bt=1e9;
  for(let i=0;i<nS;i++){
    const q=i*ST_S, t=raySphere(o,d,sData[q],sData[q+1],sData[q+2],sData[q+3]);
    if(t>0&&t<bt&&ok(t)){ bt=t; best=sData[q+4]; }
  }
  for(let i=0;i<nC;i++){
    const q=i*ST_C; if(cData[q+7]<0) continue;
    const ax=cData[q], ay=cData[q+1], az=cData[q+2], bx=cData[q+3], by=cData[q+4], bz=cData[q+5];
    const dm=((ax+bx)/2-o[0])*d[0]+((ay+by)/2-o[1])*d[1]+((az+bz)/2-o[2])*d[2];
    const t=rayCapsule(o,d,ax,ay,az,bx,by,bz,Math.max(cData[q+6],3*mats.pix*Math.max(dm,1)));
    if(t>0&&t<bt&&ok(t)){ bt=t; best=cData[q+7]; }
  }
  for(const m of drawMeshes){
    if(m.atoms){
      /* surfaces are picked as the union of their atoms' vdW spheres: far cheaper than testing ~10^5 triangles */
      const A=m.o.atoms, H=m.o.hidden;
      for(const ai of m.atoms){
        if(H[ai]) continue;
        const a=A[ai], t=raySphere(o,d,a.x,a.y,a.z,elInfo(a.el).vdw);
        if(t>0&&t<bt&&ok(t)){ bt=t; best=m.o.gid0+ai; }
      }
      continue;
    }
    const P=m.pos, G=m.gids;
    if(m.idx){ const I=m.idx; for(let q=0;q<I.length;q+=3){ const t=rayTri(o,d,P,I[q]*3); if(t>0&&t<bt&&ok(t)){ bt=t; best=G[I[q]]; } } }
    else for(let q=0;q<m.count*3;q+=9){ const t=rayTri(o,d,P,q); if(t>0&&t<bt&&ok(t)){ bt=t; best=G[q/3]; } }
  }
  return best;
}
