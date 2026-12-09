
/* ================= utils ================= */
const root=document.documentElement;
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>Array.from(r.querySelectorAll(s));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const lerp=(a,b,t)=>a+(b-a)*t;
const store={
  get(k,d){try{const v=localStorage.getItem(k);return v===null?d:v}catch(e){return d}},
  set(k,v){try{localStorage.setItem(k,String(v))}catch(e){}}
};
const errors=[];
window.addEventListener('error',e=>{errors.push(String(e.message||e));root.dataset.jserror=errors.join(' | ')});
window.addEventListener('unhandledrejection',e=>{errors.push('promise: '+String(e.reason));root.dataset.jserror=errors.join(' | ')});
const hex=h=>{const n=parseInt(h.slice(1),16);return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]};
const rgb=c=>'rgb('+Math.round(c[0]*255)+','+Math.round(c[1]*255)+','+Math.round(c[2]*255)+')';
const mix3=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
const hsl=(h,s,l)=>{
  const f=n=>{const k=(n+h/30)%12,a=s*Math.min(l,1-l);return l-a*Math.max(-1,Math.min(k-3,9-k,1))};
  return [f(0),f(8),f(4)];
};
const vsub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const vadd=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const vscale=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const vdot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const vcross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const vnorm=a=>{const l=Math.hypot(a[0],a[1],a[2])||1;return [a[0]/l,a[1]/l,a[2]/l]};
const vlen=a=>Math.hypot(a[0],a[1],a[2]);

/* ================= chemistry tables ================= */
const EL={
  H:{cov:.31,vdw:1.20,col:'#e5e7eb'}, C:{cov:.76,vdw:1.70,col:'#cbd5e1'}, N:{cov:.71,vdw:1.55,col:'#3b82f6'}, O:{cov:.66,vdw:1.52,col:'#ef4444'},
  S:{cov:1.05,vdw:1.80,col:'#eab308'}, P:{cov:1.07,vdw:1.80,col:'#f97316'}, F:{cov:.57,vdw:1.47,col:'#84cc16'}, CL:{cov:1.02,vdw:1.75,col:'#22c55e'},
  BR:{cov:1.20,vdw:1.85,col:'#b45309'}, I:{cov:1.39,vdw:1.98,col:'#a21caf'}, SE:{cov:1.20,vdw:1.90,col:'#f59e0b'}, FE:{cov:1.32,vdw:1.95,col:'#ea580c'},
  ZN:{cov:1.22,vdw:1.39,col:'#818cf8'}, MG:{cov:1.41,vdw:1.73,col:'#22c55e'}, CA:{cov:1.76,vdw:2.31,col:'#16a34a'}, NA:{cov:1.66,vdw:2.27,col:'#a78bfa'},
  K:{cov:2.03,vdw:2.75,col:'#c084fc'}, MN:{cov:1.39,vdw:1.95,col:'#9ca3af'}, CU:{cov:1.32,vdw:1.40,col:'#d97706'}, CO:{cov:1.26,vdw:1.92,col:'#f472b6'},
  NI:{cov:1.24,vdw:1.63,col:'#2dd4bf'}, CD:{cov:1.44,vdw:1.58,col:'#fde047'}, HG:{cov:1.32,vdw:1.55,col:'#94a3b8'}, SR:{cov:1.95,vdw:2.49,col:'#22c55e'},
  BA:{cov:2.15,vdw:2.68,col:'#22c55e'}, LI:{cov:1.28,vdw:1.82,col:'#a78bfa'}, RB:{cov:2.20,vdw:3.03,col:'#c084fc'}, CS:{cov:2.44,vdw:3.43,col:'#c084fc'}
};
const ELC={}; for(const k in EL) ELC[k]=hex(EL[k].col);
const WATER=new Set(['HOH','DOD','WAT','H2O','TIP','SOL']);
const ION=new Set(['NA','CL','K','MG','CA','ZN','FE','MN','CU','CO','NI','CD','HG','SR','BA','LI','RB','CS','SO4','PO4','NO3','IOD','BR','F','CU2','MN2','CO2','NI2','ZN2','MG2','CA2','FE2','FE3']);
const AA1={ALA:'A',ARG:'R',ASN:'N',ASP:'D',CYS:'C',GLN:'Q',GLU:'E',GLY:'G',HIS:'H',ILE:'I',LEU:'L',LYS:'K',MET:'M',PHE:'F',PRO:'P',SER:'S',THR:'T',TRP:'W',TYR:'Y',VAL:'V',MSE:'M',SEC:'U',PYL:'O'};
const NUC1={DA:'A',DC:'C',DG:'G',DT:'T',DI:'I',DU:'U',A:'A',C:'C',G:'G',U:'U',I:'I',PSU:'U','5MC':'C',OMC:'C',OMG:'G',H2U:'U',M2G:'G','7MG':'G'};
const RESCLASS={ALA:'hydro',VAL:'hydro',LEU:'hydro',ILE:'hydro',MET:'hydro',PHE:'hydro',TRP:'hydro',PRO:'hydro',TYR:'hydro',CYS:'hydro',SER:'polar',THR:'polar',ASN:'polar',GLN:'polar',LYS:'pos',ARG:'pos',HIS:'pos',ASP:'neg',GLU:'neg',GLY:'gly'};
const SS_COL={H:[0.96,0.45,0.71],E:[0.98,0.75,0.14],C:[0.58,0.64,0.72]};
const RES_COL={hydro:[0.98,0.75,0.14],polar:[0.37,0.92,0.83],pos:[0.38,0.65,0.98],neg:[0.97,0.44,0.44],gly:[0.58,0.64,0.72],other:[0.58,0.64,0.72]};
const SS_NAME={H:'螺旋',E:'折叠',C:'无规卷曲'};
const CHAIN_COL=[[0.38,0.65,0.98],[0.98,0.75,0.14],[0.37,0.92,0.83],[0.96,0.45,0.71],[0.65,0.55,0.98],[0.98,0.57,0.24],[0.58,0.64,0.72],[0.74,0.9,0.35]];
const KIND_NAME=['蛋白/核酸','配体','水','离子'];

/* ================= elements ================= */
const ZSYM=('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' ');
const ZS=new Set(ZSYM.map(s=>s.toUpperCase()));
const isElement=s=>!!s&&ZS.has(s);
const ELX={cov:1.5,vdw:1.9,col:'#9ca3af'};      /* fallback for elements without a tuned radius */
const elInfo=el=>EL[el]||ELX;
const mkInfo=()=>({id:'',title:'',classification:'',method:'',resolution:'',organism:'',deposit:''});

/* AutoDock atom types (columns 78-79 of PDBQT) -> element. "NA" is a nitrogen acceptor here, not sodium. */
const AD_TYPE={C:'C',A:'C',N:'N',NA:'N',NS:'N',O:'O',OA:'O',OS:'O',S:'S',SA:'S',H:'H',HD:'H',HS:'H',F:'F',P:'P',I:'I',CL:'CL',BR:'BR',MG:'MG',ZN:'ZN',CA:'CA',FE:'FE',MN:'MN',SI:'SI',B:'B',SE:'SE'};

/* ================= PDB / PDBQT parser (fixed columns) ================= */
function parsePDBModels(text,isPdbqt){
  const models=[];
  let atoms=[],residues=[],helix=[],sheet=[],info=mkInfo(),resKey=new Map(),modelDone=false;
  const flush=()=>{ if(atoms.length) models.push({atoms,residues,helix,sheet,info}); };
  const reset=()=>{ atoms=[];residues=[];helix=[];sheet=[];info=mkInfo();resKey=new Map(); };
  for(const ln of text.split(/\r?\n/)){
    const rec=ln.slice(0,6);
    if(rec==='ATOM  '||rec==='HETATM'){
      if(modelDone) continue;
      const alt=ln[16]; if(alt!==' '&&alt!=='A'&&alt!=='1') continue;
      const resName=ln.slice(17,20).trim();
      let el=ln.slice(76,78).trim().toUpperCase();
      /* PDBQT: the AutoDock atom type sits in columns 78-79 (OA, HD, NA, CL ...; "A" is an aromatic carbon) */
      if(isPdbqt){ const ad=AD_TYPE[ln.slice(77,79).trim().toUpperCase()]; if(ad) el=ad; }
      if(!isElement(el)){ const g=ln.slice(12,14).replace(/[0-9]/g,'').trim().toUpperCase().slice(0,1); el=isElement(g)?g:'C'; }
      const x=parseFloat(ln.slice(30,38)),y=parseFloat(ln.slice(38,46)),z=parseFloat(ln.slice(46,54));
      if(!isFinite(x+y+z)) continue;
      const chain=(ln[21]&&ln[21]!==' ')?ln[21]:'A', resSeq=parseInt(ln.slice(22,26),10)||0, iCode=ln[26]||' ';
      /* docking files write ligands, ions and waters as ATOM records: anything that is not a standard residue is "het" */
      const het=rec==='HETATM'||(isPdbqt&&!AA1[resName]&&!NUC1[resName]);
      const key=chain+'|'+resSeq+'|'+iCode+'|'+resName+'|'+het;
      let ri=resKey.get(key);
      if(ri===undefined){ri=residues.length;resKey.set(key,ri);residues.push({chain,resSeq,iCode,resName,ss:'C',atoms:[],het,kind:0})}
      const idx=atoms.length;
      atoms.push({idx,name:ln.slice(12,16).trim(),resName,chain,resSeq,iCode,el,x,y,z,b:parseFloat(ln.slice(60,66))||0,het,res:ri});
      residues[ri].atoms.push(idx);
    }
    else if(rec==='MODEL '){ if(atoms.length){ flush(); reset(); } modelDone=false; }
    else if(rec==='ENDMDL'){ modelDone=true; if(!isPdbqt) break; }
    else if(rec==='HELIX '){const m=ln.match(/^HELIX\s+\d+\s+\S+\s+(\S{1,3})\s+(\S)\s+(-?\d+)\s+(\S{1,3})\s+(\S)\s+(-?\d+)/); if(m) helix.push({chain:m[2],from:+m[3],to:+m[6]})}
    else if(rec==='SHEET '){const m=ln.match(/^SHEET\s+\d+\s+\S+\s+\d+\s+(\S{1,3})\s+(\S)\s+(-?\d+)\s+(\S{1,3})\s+(\S)\s+(-?\d+)/); if(m) sheet.push({chain:m[2],from:+m[3],to:+m[6]})}
    else if(rec==='HEADER'){info.classification=ln.slice(10,50).trim();info.deposit=ln.slice(50,59).trim();info.id=ln.slice(62,66).trim()}
    else if(rec==='TITLE '){info.title+=(info.title?' ':'')+ln.slice(10,80).trim()}
    else if(rec==='EXPDTA'){if(!info.method) info.method=ln.slice(10,79).trim()}
    else if(rec==='REMARK'){if(ln.slice(7,10).trim()==='2'&&/RESOLUTION/.test(ln)&&!info.resolution){const m=ln.match(/RESOLUTION\.\s+([\d.]+)/); if(m) info.resolution=m[1]}}
    else if(rec==='SOURCE'){const m=ln.match(/ORGANISM_SCIENTIFIC:\s*(.+?);?\s*$/); if(m&&!info.organism) info.organism=m[1].trim()}
  }
  flush();
  return models;
}
function parsePDB(text){ const m=parsePDBModels(text,false)[0]; return m?finishStructure(m.atoms,m.residues,m):null; }

/* shared tail of every parser: secondary structure, per-residue helpers, components.
   helix/sheet use (chain, resSeq) ranges; lhelix/lsheet use mmCIF label (asym_id, seq_id) ranges. */
function finishStructure(atoms,residues,o){
  o=o||{};
  const helix=o.helix||[], sheet=o.sheet||[], lhelix=o.lhelix||[], lsheet=o.lsheet||[], info=o.info||mkInfo();
  const hit=(list,ch,seq)=>{ for(const h of list) if(h.chain===ch&&seq>=h.from&&seq<=h.to) return true; return false; };
  for(const r of residues){
    r.ss=hit(helix,r.chain,r.resSeq)?'H':hit(sheet,r.chain,r.resSeq)?'E':'C';
    if(r.ss==='C'&&r.lchain!==undefined&&isFinite(r.lseq)) r.ss=hit(lhelix,r.lchain,r.lseq)?'H':hit(lsheet,r.lchain,r.lseq)?'E':'C';
    let cx=0,cy=0,cz=0,bs=0;
    r.ca=-1; r.n=-1; r.c=-1; r.o=-1;
    for(const ai of r.atoms){
      const a=atoms[ai]; cx+=a.x; cy+=a.y; cz+=a.z; bs+=a.b;
      if(a.name==='CA') r.ca=ai; else if(a.name==='N') r.n=ai; else if(a.name==='C') r.c=ai; else if(a.name==='O') r.o=ai;
    }
    const n=r.atoms.length||1;
    r.c3=[cx/n,cy/n,cz/n]; r.bmean=bs/n;
    r.one=AA1[r.resName]||NUC1[r.resName]||r.resName.slice(0,1);
  }
  // components: polymer per chain, ligand per residue, water per chain, ion per chain+name
  const comps=[], resComp=new Int32Array(residues.length);
  const chainComp=new Map(), waterComp=new Map(), ionComp=new Map();
  for(let ri=0;ri<residues.length;ri++){
    const r=residues[ri];
    let kind, ci;
    if(!r.het){kind=0}
    else if(WATER.has(r.resName)){kind=2}
    else if(ION.has(r.resName)&&r.atoms.length<=8){kind=3}
    else{kind=1}
    r.kind=kind;
    if(kind===0){
      ci=chainComp.get(r.chain);
      if(ci===undefined){ci=comps.length;chainComp.set(r.chain,ci);comps.push({id:'c'+ci,kind:0,name:'链 '+r.chain,res:[],atoms:[],visible:true,rep:'auto',color:null,rainbow:false})}
    } else if(kind===2){
      ci=waterComp.get(r.chain);
      if(ci===undefined){ci=comps.length;waterComp.set(r.chain,ci);comps.push({id:'c'+ci,kind:2,name:'水 '+r.chain,res:[],atoms:[],visible:true,rep:'auto',color:null,rainbow:false})}
    } else if(kind===3){
      const k=r.chain+'|'+r.resName; ci=ionComp.get(k);
      if(ci===undefined){ci=comps.length;ionComp.set(k,ci);comps.push({id:'c'+ci,kind:3,name:r.resName+' '+r.chain,res:[],atoms:[],visible:true,rep:'auto',color:null,rainbow:false})}
    } else {
      ci=comps.length;
      comps.push({id:'c'+ci,kind:1,name:r.resName+' '+r.chain+r.resSeq,res:[],atoms:[],visible:true,rep:'auto',color:null,rainbow:false});
    }
    resComp[ri]=ci; comps[ci].res.push(ri);
    for(const ai of r.atoms){comps[ci].atoms.push(ai); atoms[ai].comp=ci; atoms[ai].kind=kind}
  }
  return {atoms,residues,comps,resComp,info,bonds:o.bonds||null};
}

/* ================= geometry ================= */
function computeBonds(atoms){
  const n=atoms.length, cell=2.6, grid=new Map(), bonds=[];
  const key=(a,b,c)=>a+','+b+','+c;
  for(let i=0;i<n;i++){
    const a=atoms[i], k=key(Math.floor(a.x/cell),Math.floor(a.y/cell),Math.floor(a.z/cell));
    let arr=grid.get(k); if(!arr){arr=[];grid.set(k,arr)} arr.push(i);
  }
  for(let i=0;i<n;i++){
    const a=atoms[i], ca=elInfo(a.el).cov, ix=Math.floor(a.x/cell), iy=Math.floor(a.y/cell), iz=Math.floor(a.z/cell);
    for(let dx=-1;dx<=1;dx++) for(let dy=-1;dy<=1;dy++) for(let dz=-1;dz<=1;dz++){
      const arr=grid.get(key(ix+dx,iy+dy,iz+dz)); if(!arr) continue;
      for(const j of arr){
        if(j<=i) continue;
        const b=atoms[j], d=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
        if(d>0.35 && d<(ca+elInfo(b.el).cov)*1.22) bonds.push([i,j]);
      }
    }
  }
  return bonds;
}
function computeHBonds(atoms,residues){
  const cell=3.6, grid=new Map(), out=[], seen=new Set(), acc=[];
  for(let i=0;i<atoms.length;i++) if(atoms[i].el==='O') acc.push(i);
  if(!acc.length) return out;
  for(const i of acc){
    const a=atoms[i], k=Math.floor(a.x/cell)+','+Math.floor(a.y/cell)+','+Math.floor(a.z/cell);
    let arr=grid.get(k); if(!arr){arr=[];grid.set(k,arr)} arr.push(i);
  }
  for(let i=0;i<atoms.length;i++){
    const a=atoms[i]; if(a.el!=='N') continue;
    const ix=Math.floor(a.x/cell), iy=Math.floor(a.y/cell), iz=Math.floor(a.z/cell);
    for(let dx=-1;dx<=1;dx++) for(let dy=-1;dy<=1;dy++) for(let dz=-1;dz<=1;dz++){
      const arr=grid.get((ix+dx)+','+(iy+dy)+','+(iz+dz)); if(!arr) continue;
      for(const j of arr){
        const b=atoms[j], ra=residues[a.res], rb=residues[b.res];
        if(ra===rb) continue;
        if(ra.chain===rb.chain && Math.abs(ra.resSeq-rb.resSeq)<2) continue;
        const d=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
        if(d<3.5 && d>2.2){const k=i<j?i+'-'+j:j+'-'+i; if(!seen.has(k)){seen.add(k); out.push([i,j])}}
      }
    }
  }
  return out;
}

/* ribbon: Catmull-Rom over CA, frame from C->O, slab with flat faces. resList: ordered residue indices */
function buildRibbon(obj,resList){
  const R=obj.residues, A=obj.atoms;
  const rs=resList.filter(ri=>R[ri].ca>=0);
  if(rs.length<2) return null;
  const n=rs.length, SUB=n>4000?2:(n>1500?3:(n>500?4:6));
  const pos=[],nor=[],vid=[];
  const pushTri=(p1,p2,p3,n1,n2,n3,ai)=>{pos.push(p1[0],p1[1],p1[2],p2[0],p2[1],p2[2],p3[0],p3[1],p3[2]);nor.push(n1[0],n1[1],n1[2],n2[0],n2[1],n2[2],n3[0],n3[1],n3[2]);vid.push(ai,ai,ai)};
  const pushQuad=(a,b,c,d,na,nc,ai)=>{pushTri(a,b,c,na,na,nc,ai);pushTri(a,c,d,na,nc,nc,ai)};
  // split into segments at chain breaks
  let segStart=0;
  const segs=[];
  for(let i=1;i<=n;i++){
    const brk=i===n || vlen(vsub(A[R[rs[i]].ca],A[R[rs[i-1]].ca]))>4.6;
    if(brk){segs.push([segStart,i-1]); segStart=i}
  }
  for(const [s,e] of segs){
    const m=e-s+1; if(m<2) continue;
    const P=[],D=[],W=[],SS=[];
    const ap=a=>[a.x,a.y,a.z];
    for(let i=s;i<=e;i++){
      const r=R[rs[i]], ca=ap(A[r.ca]);
      P.push(ca); SS.push(r.ss);
      const prev=i>s?ap(A[R[rs[i-1]].ca]):null, next=i<e?ap(A[R[rs[i+1]].ca]):null;
      let d=prev&&next?vsub(next,prev):(next?vsub(next,ca):vsub(ca,prev));
      D.push(vnorm(d));
      let w;
      if(r.c>=0&&r.o>=0) w=vsub(ap(A[r.o]),ap(A[r.c]));
      else if(prev&&next) w=vcross(vsub(next,ca),vsub(ca,prev));
      else w=[0,1,0];
      W.push(w);
    }
    // sign-align inside beta strands so the sheet stays flat
    for(let i=s+1;i<=e;i++){const j=i-s; if(SS[j]==='E'&&SS[j-1]==='E'&&vdot(W[j],W[j-1])<0) W[j]=vscale(W[j],-1)}
    const ortho=()=>{for(let j=0;j<m;j++){const d=D[j];let w=vsub(W[j],vscale(d,vdot(W[j],d))); if(vlen(w)<1e-3) w=vcross(d,[0.3,0.9,0.2]); W[j]=vnorm(w)}};
    ortho();
    for(let pass=0;pass<2;pass++){
      const W2=W.slice();
      for(let j=1;j<m-1;j++){let acc=[0,0,0]; for(const k of [j-1,j,j+1]){const f=k===j?2:1; acc=vadd(acc,vscale(W[k],f))} W2[j]=acc}
      for(let j=1;j<m-1;j++) W[j]=W2[j];
      ortho();
    }
    const HW=SS.map(s=>s==='H'?1.15:s==='E'?1.35:0.32), HT=SS.map(s=>s==='C'?0.16:0.22);
    const sm=arr=>{const o=arr.slice(); for(let pass=0;pass<2;pass++){const t=o.slice(); for(let j=1;j<m-1;j++) o[j]=(t[j-1]+2*t[j]+t[j+1])/4} return o};
    const hw=sm(HW), ht=sm(HT);
    const cr=(p0,p1,p2,p3,t)=>{const t2=t*t,t3=t2*t;return [0,1,2].map(k=>0.5*((2*p1[k])+(-p0[k]+p2[k])*t+(2*p0[k]-5*p1[k]+4*p2[k]-p3[k])*t2+(-p0[k]+3*p1[k]-3*p2[k]+p3[k])*t3))};
    const sample=(j,t)=>{
      const i0=Math.max(0,j-1), i3=Math.min(m-1,j+2);
      const p=cr(P[i0],P[j],P[j+1],P[i3],t);
      const d=vnorm(vsub(P[j+1],P[j]));
      let w=mix3(W[j],W[j+1],t); w=vnorm(vsub(w,vscale(d,vdot(w,d))));
      const nrm=vcross(d,w);
      return {p,d,w,n:nrm,hw:lerp(hw[j],hw[j+1],t),ht:lerp(ht[j],ht[j+1],t),ai:R[rs[s+(t<.5?j:j+1)]].ca};
    };
    const c=(s,k)=>vadd(vadd(s.p,vscale(s.w,s.hw*k[0])),vscale(s.n,s.ht*k[1]));
    // one slab segment between two cross-sections; normals are per vertex so the ribbon shades smoothly along its length
    const emit=(p,q)=>{
      const a0=c(p,[1,1]),a1=c(p,[-1,1]),a2=c(p,[-1,-1]),a3=c(p,[1,-1]);
      const b0=c(q,[1,1]),b1=c(q,[-1,1]),b2=c(q,[-1,-1]),b3=c(q,[1,-1]), ai=q.ai;
      pushQuad(a0,a1,b1,b0,p.n,q.n,ai);
      pushQuad(a2,a3,b3,b2,vscale(p.n,-1),vscale(q.n,-1),ai);
      pushQuad(a1,a2,b2,b1,vscale(p.w,-1),vscale(q.w,-1),ai);
      pushQuad(a3,a0,b0,b3,p.w,q.w,ai);
    };
    // arrow head on the last interval of every beta strand: a step up to 1.6x width, then a taper to the tip
    const lastE=SS.map((s,j)=>s==='E'&&(j+1>=m||SS[j+1]!=='E'));
    let prev=null;
    for(let j=0;j<m-1;j++){
      for(let q=0;q<SUB;q++){
        const t=q/SUB, cur=sample(j,t);
        if(prev) emit(prev,cur);
        if(lastE[j]){
          if(q===0){ const back={...cur,hw:cur.hw*1.6}; emit(cur,back); prev=back; continue; }
          cur.hw*=1.6*(1-t*0.93);
        }
        prev=cur;
      }
    }
    // last sample + end caps
    const last=sample(m-2,1);
    if(prev){
      emit(prev,last);
      const b0=c(last,[1,1]),b1=c(last,[-1,1]),b2=c(last,[-1,-1]),b3=c(last,[1,-1]);
      pushQuad(b0,b1,b2,b3,last.d,last.d,last.ai);
      const f=sample(0,0);
      const f0=c(f,[1,1]),f1=c(f,[-1,1]),f2=c(f,[-1,-1]),f3=c(f,[1,-1]);
      pushQuad(f0,f3,f2,f1,vscale(f.d,-1),vscale(f.d,-1),f.ai);
    }
  }
  if(!pos.length) return null;
  return {pos:new Float32Array(pos),nor:new Float32Array(nor),vidx:new Int32Array(vid),count:pos.length/3};
}

/* Solvent-excluded surface on a grid: vdW occupancy -> exact Euclidean distance transform -> morphological closing
   with a 1.4 Å probe (dilate, then erode) -> Gaussian blur -> marching tetrahedra at 0.5.
   The closing bridges grooves narrower than the probe, which gives the smooth "PyMOL-like" envelope. */
function buildSurface(obj,idList){
  const A=obj.atoms;
  const ids=idList.filter(ai=>!obj.hidden[ai]&&A[ai].el!=='H');
  if(!ids.length||ids.length>16000) return null;
  const RP=1.4, n=ids.length, h=n>6000?1.0:(n>2000?0.85:0.7), pad=RP+2.2;
  const min=[1e9,1e9,1e9],max=[-1e9,-1e9,-1e9];
  for(const ai of ids){const a=A[ai]; min[0]=Math.min(min[0],a.x);min[1]=Math.min(min[1],a.y);min[2]=Math.min(min[2],a.z);max[0]=Math.max(max[0],a.x);max[1]=Math.max(max[1],a.y);max[2]=Math.max(max[2],a.z)}
  const x0=min[0]-pad,y0=min[1]-pad,z0=min[2]-pad;
  const nx=Math.ceil((max[0]-min[0]+2*pad)/h)+1, ny=Math.ceil((max[1]-min[1]+2*pad)/h)+1, nz=Math.ceil((max[2]-min[2]+2*pad)/h)+1;
  const N=nx*ny*nz;
  if(N>3e6) return null;
  /* 1. van der Waals occupancy, remembering the atom that reaches closest to each voxel */
  const occ=new Uint8Array(N), owner=new Int32Array(N).fill(-1), best=new Float32Array(N).fill(-1e9);
  for(const ai of ids){
    const a=A[ai], r=elInfo(a.el).vdw, r2=r*r;
    const i0=Math.max(0,Math.floor((a.x-r-x0)/h)), i1=Math.min(nx-1,Math.ceil((a.x+r-x0)/h));
    const j0=Math.max(0,Math.floor((a.y-r-y0)/h)), j1=Math.min(ny-1,Math.ceil((a.y+r-y0)/h));
    const k0=Math.max(0,Math.floor((a.z-r-z0)/h)), k1=Math.min(nz-1,Math.ceil((a.z+r-z0)/h));
    for(let k=k0;k<=k1;k++){const dz=z0+k*h-a.z;
      for(let j=j0;j<=j1;j++){const dy=y0+j*h-a.y; let o=(k*ny+j)*nx+i0;
        for(let i=i0;i<=i1;i++,o++){const dx=x0+i*h-a.x, s=r2-(dx*dx+dy*dy+dz*dz); if(s>best[o]){best[o]=s; owner[o]=ai} if(s>=0) occ[o]=1}
      }
    }
  }
  /* 2. exact squared Euclidean distance transform (Felzenszwalb & Huttenlocher), optionally with the nearest feature voxel */
  const INF=1e20, mx=Math.max(nx,ny,nz);
  const f=new Float64Array(mx), dd=new Float64Array(mx), zz=new Float64Array(mx+1), vv=new Int32Array(mx), aa=new Int32Array(mx);
  const g=new Float32Array(N), g2=new Float32Array(N), ax=new Int32Array(N), axy=new Int32Array(N), dist=new Float32Array(N), near=new Int32Array(N);
  const dt1=len=>{
    let k=0; vv[0]=0; zz[0]=-INF; zz[1]=INF;
    for(let q=1;q<len;q++){
      let s;
      for(;;){ const p=vv[k]; s=((f[q]+q*q)-(f[p]+p*p))/(2*q-2*p); if(s<=zz[k]&&k>0) k--; else break; }
      k++; vv[k]=q; zz[k]=s; zz[k+1]=INF;
    }
    k=0;
    for(let q=0;q<len;q++){ while(zz[k+1]<q) k++; const p=vv[k]; dd[q]=(q-p)*(q-p)+f[p]; aa[q]=f[p]<INF/2?p:-1; }
  };
  const edt=feat=>{
    for(let i=0;i<N;i++) g[i]=feat[i]?0:INF;
    for(let k=0;k<nz;k++) for(let j=0;j<ny;j++){
      const b=(k*ny+j)*nx;
      for(let i=0;i<nx;i++) f[i]=g[b+i];
      dt1(nx);
      for(let i=0;i<nx;i++){ g[b+i]=dd[i]; ax[b+i]=aa[i]; }
    }
    for(let k=0;k<nz;k++) for(let i=0;i<nx;i++){
      for(let j=0;j<ny;j++) f[j]=g[(k*ny+j)*nx+i];
      dt1(ny);
      for(let j=0;j<ny;j++){ const o=(k*ny+j)*nx+i, p=aa[j]; if(p<0){ g2[o]=INF; axy[o]=-1; } else { g2[o]=dd[j]; axy[o]=(k*ny+p)*nx+ax[(k*ny+p)*nx+i]; } }
    }
    for(let j=0;j<ny;j++) for(let i=0;i<nx;i++){
      for(let k=0;k<nz;k++) f[k]=g2[(k*ny+j)*nx+i];
      dt1(nz);
      for(let k=0;k<nz;k++){ const o=(k*ny+j)*nx+i, p=aa[k]; if(p<0){ dist[o]=INF; near[o]=-1; } else { dist[o]=dd[k]; near[o]=axy[(p*ny+j)*nx+i]; } }
    }
    return dist;
  };
  /* 3. closing with the probe sphere: dilate the molecule, then erode by the same radius */
  const rp2=(RP/h)*(RP/h);
  const d1=edt(occ);
  /* the second transform reuses the buffers, so keep the nearest-vdW-voxel index for colouring */
  const nearV=near.slice();
  const dil=new Uint8Array(N);
  for(let i=0;i<N;i++) dil[i]=d1[i]<=rp2?0:1;       /* outside of the dilated set = features for the second transform */
  const d2=edt(dil);
  const F=new Float32Array(N);
  for(let i=0;i<N;i++) F[i]=d2[i]>rp2?1:0;
  /* 4. separable Gaussian blur so that the voxel staircase disappears */
  const sg=0.8/h, kr=Math.max(1,Math.ceil(3*sg)), ker=new Float32Array(2*kr+1), T=new Float32Array(N);
  let ks=0;
  for(let i=-kr;i<=kr;i++){ const w=Math.exp(-(i*i)/(2*sg*sg)); ker[i+kr]=w; ks+=w; }
  for(let i=0;i<ker.length;i++) ker[i]/=ks;
  for(let k=0;k<nz;k++) for(let j=0;j<ny;j++){
    const b=(k*ny+j)*nx;
    for(let i=0;i<nx;i++){ let s=0; for(let q=-kr;q<=kr;q++){ const ii=i+q; if(ii>=0&&ii<nx) s+=F[b+ii]*ker[q+kr]; } T[b+i]=s; }
  }
  for(let k=0;k<nz;k++) for(let i=0;i<nx;i++){
    for(let j=0;j<ny;j++){ let s=0; for(let q=-kr;q<=kr;q++){ const jj=j+q; if(jj>=0&&jj<ny) s+=T[(k*ny+jj)*nx+i]*ker[q+kr]; } F[(k*ny+j)*nx+i]=s; }
  }
  for(let j=0;j<ny;j++) for(let i=0;i<nx;i++){
    for(let k=0;k<nz;k++){ let s=0; for(let q=-kr;q<=kr;q++){ const kk=k+q; if(kk>=0&&kk<nz) s+=F[(kk*ny+j)*nx+i]*ker[q+kr]; } T[(k*ny+j)*nx+i]=s; }
  }
  F.set(T);
  /* 5. marching tetrahedra on the blurred occupancy */
  const LEVEL=0.5, pos=[], nor=[], vid=[], idx=[], emap=new Map();
  const grad=(i,j,k)=>{
    const o=(k*ny+j)*nx+i;
    const gx=(F[(k*ny+j)*nx+Math.min(nx-1,i+1)]-F[(k*ny+j)*nx+Math.max(0,i-1)])/(2*h);
    const gy=(F[(k*ny+Math.min(ny-1,j+1))*nx+i]-F[(k*ny+Math.max(0,j-1))*nx+i])/(2*h);
    const gz=(F[(Math.min(nz-1,k+1)*ny+j)*nx+i]-F[(Math.max(0,k-1)*ny+j)*nx+i])/(2*h);
    return [gx,gy,gz];
  };
  const vert=(a,b)=>{
    const lo=a<b?a:b, hi=a<b?b:a, key=lo*N+hi;
    let v=emap.get(key);
    if(v!==undefined) return v;
    const v1=F[lo], v2=F[hi], t=(LEVEL-v1)/((v2-v1)||1e-6);
    const i1=lo%nx, j1=Math.floor(lo/nx)%ny, k1=Math.floor(lo/(nx*ny));
    const i2=hi%nx, j2=Math.floor(hi/nx)%ny, k2=Math.floor(hi/(nx*ny));
    const g1=grad(i1,j1,k1), g2=grad(i2,j2,k2);
    const nrm=vnorm(vscale([g1[0]+g2[0],g1[1]+g2[1],g1[2]+g2[2]],-1));
    v=pos.length/3;
    pos.push(x0+(i1+(i2-i1)*t)*h, y0+(j1+(j2-j1)*t)*h, z0+(k1+(k2-k1)*t)*h);
    nor.push(nrm[0],nrm[1],nrm[2]);
    /* colour by the atom owning the nearest vdW voxel (the endpoint that is inside the surface) */
    const src=v1>v2?lo:hi, ni=nearV[src];
    vid.push(ni>=0?owner[ni]:-1);
    emap.set(key,v); return v;
  };
  const tri=(a,b,c)=>{
    const ax=pos[a*3],ay=pos[a*3+1],az=pos[a*3+2];
    const ux=pos[b*3]-ax,uy=pos[b*3+1]-ay,uz=pos[b*3+2]-az, vx=pos[c*3]-ax,vy=pos[c*3+1]-ay,vz=pos[c*3+2]-az;
    const gx=uy*vz-uz*vy, gy=uz*vx-ux*vz, gz=ux*vy-uy*vx;
    const sx=nor[a*3]+nor[b*3]+nor[c*3], sy=nor[a*3+1]+nor[b*3+1]+nor[c*3+1], sz=nor[a*3+2]+nor[b*3+2]+nor[c*3+2];
    if(gx*sx+gy*sy+gz*sz<0) idx.push(a,c,b); else idx.push(a,b,c);
  };
  /* cube corners indexed by bits (x=1, y=2, z=4); six tetrahedra around the main diagonal 0-7 */
  const TETS=[[0,1,3,7],[0,1,5,7],[0,2,3,7],[0,2,6,7],[0,4,5,7],[0,4,6,7]];
  const sx=[0,1,0,1,0,1,0,1], sy=[0,0,1,1,0,0,1,1], sz=[0,0,0,0,1,1,1,1];
  const co=new Int32Array(8), cv=new Float32Array(8);
  for(let k=0;k<nz-1;k++) for(let j=0;j<ny-1;j++) for(let i=0;i<nx-1;i++){
    let inside=0;
    for(let c=0;c<8;c++){const o=((k+sz[c])*ny+(j+sy[c]))*nx+(i+sx[c]); co[c]=o; cv[c]=F[o]; if(cv[c]>LEVEL) inside++}
    if(inside===0||inside===8) continue;
    for(const t of TETS){
      const ins=[],outs=[];
      for(let q=0;q<4;q++){const c=t[q]; (cv[c]>LEVEL?ins:outs).push(c)}
      if(!ins.length||!outs.length) continue;
      const e=(a,b)=>vert(co[a],co[b]);
      if(ins.length===1||ins.length===3){
        const i0=ins.length===1?ins[0]:outs[0], o3=ins.length===1?outs:ins;
        tri(e(i0,o3[0]),e(i0,o3[1]),e(i0,o3[2]));
      } else {
        const v0=e(ins[0],outs[0]),v1=e(ins[0],outs[1]),v2=e(ins[1],outs[1]),v3=e(ins[1],outs[0]);
        tri(v0,v1,v2); tri(v0,v2,v3);
      }
    }
  }
  if(!idx.length) return null;
  return {pos:new Float32Array(pos),nor:new Float32Array(nor),vidx:new Int32Array(vid),idx:new Uint32Array(idx),count:pos.length/3,icount:idx.length};
}

/* ================= superposition math ================= */
function kabsch(P,Q){
  const n=P.length; if(n<3) return null;
  let cx=0,cy=0,cz=0,dx=0,dy=0,dz=0;
  for(let i=0;i<n;i++){cx+=P[i][0];cy+=P[i][1];cz+=P[i][2];dx+=Q[i][0];dy+=Q[i][1];dz+=Q[i][2]}
  cx/=n;cy/=n;cz/=n;dx/=n;dy/=n;dz/=n;
  let Sxx=0,Sxy=0,Sxz=0,Syx=0,Syy=0,Syz=0,Szx=0,Szy=0,Szz=0;
  for(let i=0;i<n;i++){
    const px=P[i][0]-cx,py=P[i][1]-cy,pz=P[i][2]-cz,qx=Q[i][0]-dx,qy=Q[i][1]-dy,qz=Q[i][2]-dz;
    Sxx+=px*qx;Sxy+=px*qy;Sxz+=px*qz;Syx+=py*qx;Syy+=py*qy;Syz+=py*qz;Szx+=pz*qx;Szy+=pz*qy;Szz+=pz*qz;
  }
  const N=[[Sxx+Syy+Szz,Syz-Szy,Szx-Sxz,Sxy-Syx],[Syz-Szy,Sxx-Syy-Szz,Sxy+Syx,Szx+Sxz],[Szx-Sxz,Sxy+Syx,-Sxx+Syy-Szz,Syz+Szy],[Sxy-Syx,Szx+Sxz,Syz+Szy,-Sxx-Syy+Szz]];
  // power iteration for the dominant eigenvector of N (Horn's quaternion method); several starts, keep the best fit
  let best=null;
  for(const st of [[1,0.5,0.5,0.5],[0.5,1,0.5,0.5],[0.5,0.5,1,0.5],[0.5,0.5,0.5,1],[0.3,-0.6,0.5,-0.4]]){
    let v=st;
    for(let it=0;it<200;it++){
      const w=[0,0,0,0];
      for(let i=0;i<4;i++){let s=0;for(let j=0;j<4;j++)s+=N[i][j]*v[j];w[i]=s}
      const l=Math.hypot(w[0],w[1],w[2],w[3]); if(l<1e-12) break; v=[w[0]/l,w[1]/l,w[2]/l,w[3]/l];
    }
    const a=v[0],b=v[1],c=v[2],d=v[3];
    const R=[a*a+b*b-c*c-d*d,2*(b*c-a*d),2*(b*d+a*c),2*(b*c+a*d),a*a-b*b+c*c-d*d,2*(c*d-a*b),2*(b*d-a*c),2*(c*d+a*b),a*a-b*b-c*c+d*d];
    const t=[dx-(R[0]*cx+R[1]*cy+R[2]*cz),dy-(R[3]*cx+R[4]*cy+R[5]*cz),dz-(R[6]*cx+R[7]*cy+R[8]*cz)];
    let s=0;
    for(let i=0;i<n;i++){
      const x=R[0]*P[i][0]+R[1]*P[i][1]+R[2]*P[i][2]+t[0]-Q[i][0];
      const y=R[3]*P[i][0]+R[4]*P[i][1]+R[5]*P[i][2]+t[1]-Q[i][1];
      const z=R[6]*P[i][0]+R[7]*P[i][1]+R[8]*P[i][2]+t[2]-Q[i][2];
      s+=x*x+y*y+z*z;
    }
    const rmsd=Math.sqrt(s/n);
    if(!best||rmsd<best.rmsd) best={R,t,rmsd};
  }
  return best;
}
function nw(a,b){
  const n=a.length,m=b.length; if(!n||!m) return [];
  if(n*m>5e6){const k=Math.min(n,m),o=[];for(let i=0;i<k;i++)o.push([i,i]);return o}
  const W=m+1,S=new Int32Array((n+1)*W),T=new Uint8Array((n+1)*W);
  for(let i=1;i<=n;i++){S[i*W]=-2*i;T[i*W]=1}
  for(let j=1;j<=m;j++){S[j]=-2*j;T[j]=2}
  for(let i=1;i<=n;i++) for(let j=1;j<=m;j++){
    const d=S[(i-1)*W+j-1]+(a[i-1]===b[j-1]?2:-1),u=S[(i-1)*W+j]-2,l=S[i*W+j-1]-2;
    let best=d,bt=0; if(u>best){best=u;bt=1} if(l>best){best=l;bt=2}
    S[i*W+j]=best;T[i*W+j]=bt;
  }
  const pairs=[]; let i=n,j=m;
  while(i>0&&j>0){const t=T[i*W+j]; if(t===0){pairs.push([i-1,j-1]);i--;j--} else if(t===1) i--; else j--}
  return pairs.reverse();
}
function angle3(a,b,c){const u=vnorm(vsub(a,b)),v=vnorm(vsub(c,b));return Math.acos(clamp(vdot(u,v),-1,1))*180/Math.PI}
function dihedral4(a,b,c,d){
  const b1=vsub(b,a),b2=vsub(c,b),b3=vsub(d,c);
  const n1=vcross(b1,b2),n2=vcross(b2,b3);
  const m=vcross(n1,vnorm(b2));
  return Math.atan2(vdot(m,n2),vdot(n1,n2))*180/Math.PI;
}
