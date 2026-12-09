
/* ================= more structure formats: mmCIF, SDF/MOL, MOL2, MAE ================= */

/* ---- mmCIF: token scanner that reports key/value pairs and loop rows without materialising every token ---- */
function cifScan(text,onKV,onRow){
  const n=text.length; let i=0, cols=null, vals=[];
  const ws=c=>c===' '||c==='\t'||c==='\n'||c==='\r';
  const next=()=>{
    while(i<n){
      const c=text[i];
      if(ws(c)){ i++; continue; }
      if(c==='#'){ while(i<n&&text[i]!=='\n') i++; continue; }
      if(c===';'&&(i===0||text[i-1]==='\n')){ const e=text.indexOf('\n;',i+1); const v=e<0?text.slice(i+1):text.slice(i+1,e); i=e<0?n:e+2; return v; }
      if(c==="'"||c==='"'){ let j=i+1; while(j<n){ if(text[j]===c&&(j+1>=n||ws(text[j+1]))) break; j++; } const v=text.slice(i+1,j); i=j+1; return v; }
      let j=i; while(j<n&&!ws(text[j])) j++; const v=text.slice(i,j); i=j; return v;
    }
    return null;
  };
  const isTag=t=>t.charCodeAt(0)===95;
  let t=next();
  while(t!==null){
    if(t==='loop_'){
      if(cols&&vals.length===cols.length) onRow(cols,vals);
      cols=[]; vals=[];
      t=next();
      while(t!==null&&isTag(t)){ cols.push(t); t=next(); }
      continue;
    }
    if(isTag(t)){
      if(cols){ if(vals.length===cols.length) onRow(cols,vals); cols=null; vals=[]; }
      const v=next();
      if(v!==null) onKV(t,v);
      t=next(); continue;
    }
    if((t.startsWith('data_')||t==='save_'||t==='stop_'||t==='global_')&&(!cols||!vals.length)){ cols=null; vals=[]; t=next(); continue; }
    if(cols){ vals.push(t); if(vals.length===cols.length){ onRow(cols,vals); vals=[]; } }
    t=next();
  }
  if(cols&&vals.length===cols.length) onRow(cols,vals);
}
function parseCIF(text){
  const info=mkInfo(), lhelix=[], lsheet=[], helix=[], sheet=[], atoms=[], residues=[], resKey=new Map();
  let ix=null, ixCols=null, firstModel=null;
  const num=v=>{ const x=parseFloat(v); return isFinite(x)?x:NaN; };
  const onKV=(k,v)=>{
    switch(k){
      case '_entry.id': info.id=v; break;
      case '_struct.title': info.title=v.replace(/\s+/g,' ').trim(); break;
      case '_struct_keywords.pdbx_keywords': info.classification=v; break;
      case '_exptl.method': if(!info.method) info.method=v; break;
      case '_refine.ls_d_res_high': case '_em_3d_reconstruction.resolution': if(!info.resolution) info.resolution=v; break;
      case '_entity_src_gen.pdbx_gene_src_scientific_name': case '_entity_src_nat.pdbx_organism_scientific': case '_ma_target_ref_db_details.organism_scientific': if(!info.organism) info.organism=v; break;
      case '_pdbx_database_status.recvd_initial_deposition_date': info.deposit=v; break;
    }
  };
  const onRow=(cols,vals)=>{
    const c0=cols[0];
    if(c0.startsWith('_atom_site.')){
      if(cols!==ixCols){ ix={}; cols.forEach((c,q)=>{ ix[c.slice(11)]=q; }); ixCols=cols; }      const g=(k,d)=>{ const q=ix[k]; if(q===undefined) return d; const v=vals[q]; return (v===undefined||v==='?'||v==='.')?d:v; };
      const model=g('pdbx_PDB_model_num','1');
      if(firstModel===null) firstModel=model;
      if(model!==firstModel) return;
      const alt=g('label_alt_id',''); if(alt&&alt!=='A'&&alt!=='1') return;
      const het=g('group_PDB','ATOM')==='HETATM';
      const name=g('label_atom_id','')||g('auth_atom_id','');
      let el=g('type_symbol','').replace(/[^A-Za-z]/g,'').toUpperCase();
      if(!isElement(el)){ const c=name.replace(/[0-9]/g,'').trim().toUpperCase().slice(0,1); el=isElement(c)?c:'C'; }
      const x=num(g('Cartn_x','')), y=num(g('Cartn_y','')), z=num(g('Cartn_z',''));
      if(!isFinite(x+y+z)) return;
      const resName=(g('auth_comp_id','')||g('label_comp_id','')).toUpperCase();
      const lch=g('label_asym_id','');
      const chain=(g('auth_asym_id','')||lch||'').trim()||'A';
      const lseqS=g('label_seq_id','');
      const resSeq=parseInt(g('auth_seq_id','')||lseqS,10)||0;
      const ic=g('pdbx_PDB_ins_code',''); const iCode=ic?ic[0]:' ';
      const key=chain+'|'+resSeq+'|'+iCode+'|'+resName+'|'+het;
      let ri=resKey.get(key);
      if(ri===undefined){ ri=residues.length; resKey.set(key,ri); residues.push({chain,resSeq,iCode,resName,ss:'C',atoms:[],het,kind:0,lchain:lch||chain,lseq:parseInt(lseqS,10)}); }
      const idx=atoms.length;
      atoms.push({idx,name,resName,chain,resSeq,iCode,el,x,y,z,b:num(g('B_iso_or_equiv','0'))||0,het,res:ri});
      residues[ri].atoms.push(idx);
    }
    else if(c0.startsWith('_struct_conf.')||c0.startsWith('_struct_sheet_range.')){
      const pre=c0.indexOf('.')+1, isHelix=c0.startsWith('_struct_conf.');
      if(cols!==ixCols){ ix={}; cols.forEach((c,q)=>{ ix[c.slice(pre)]=q; }); ixCols=cols; }
      const g=(k,d)=>{ const q=ix[k]; if(q===undefined) return d; const v=vals[q]; return (v===undefined||v==='?'||v==='.')?d:v; };
      if(isHelix&&!g('conf_type_id','').startsWith('HELX')) return;
      const lf=num(g('beg_label_seq_id','')), lt=num(g('end_label_seq_id','')), lch=g('beg_label_asym_id','');
      if(isFinite(lf)&&isFinite(lt)&&lch) (isHelix?lhelix:lsheet).push({chain:lch,from:lf,to:lt});
      else{
        const af=num(g('beg_auth_seq_id','')), at=num(g('end_auth_seq_id','')), ach=g('beg_auth_asym_id','');
        if(isFinite(af)&&isFinite(at)&&ach) (isHelix?helix:sheet).push({chain:ach,from:af,to:at});
      }
    }
  };
  cifScan(text,onKV,onRow);
  return finishStructure(atoms,residues,{info,helix,sheet,lhelix,lsheet});
}

/* ---- small molecules with explicit bonds (SDF/MOL, MOL2, MAE) ---- */
function buildMolecule(raw,bondsRaw,o){
  const atoms=[], residues=[], resKey=new Map();
  for(const a of raw){
    const chain=a.chain||'A', resSeq=a.resSeq||1, iCode=a.iCode||' ', resName=(a.resName||'LIG').toUpperCase(), het=a.het!==false;
    const key=chain+'|'+resSeq+'|'+iCode+'|'+resName+'|'+het;
    let ri=resKey.get(key);
    if(ri===undefined){ ri=residues.length; resKey.set(key,ri); residues.push({chain,resSeq,iCode,resName,ss:'C',atoms:[],het,kind:0}); }
    const idx=atoms.length;
    atoms.push({idx,name:a.name,resName,chain,resSeq,iCode,el:a.el,x:a.x,y:a.y,z:a.z,b:a.b||0,het,res:ri});
    residues[ri].atoms.push(idx);
  }
  const bonds=[], seen=new Set();
  for(const bd of (bondsRaw||[])){
    const i=bd[0], j=bd[1];
    if(!(i>=0&&j>=0)||i===j||i>=atoms.length||j>=atoms.length) continue;
    const k=i<j?i+'-'+j:j+'-'+i;
    if(seen.has(k)) continue;
    seen.add(k); bonds.push([i,j,bd[2]||1]);
  }
  return finishStructure(atoms,residues,{info:Object.assign(mkInfo(),o&&o.info),bonds:bonds.length?bonds:null});
}
/* SDF / MOL, V2000 and V3000 connection tables; one molecule per $$$$ record */
function parseSDF(text){
  const out=[];
  for(let rec of text.split(/^\$\$\$\$[ \t]*\r?$/m)){
    rec=rec.replace(/^\r?\n/,'');
    const lines=rec.split(/\r?\n/);
    let ci=-1;
    for(let i=0;i<Math.min(lines.length,8);i++) if(/V2000|V3000/.test(lines[i])&&/^\s*\d+\s+\d+/.test(lines[i])){ ci=i; break; }
    if(ci<0) continue;
    const title=(lines[0]||'').trim(), raw=[], bondsRaw=[], cnt={};
    const pushAtom=(el,x,y,z)=>{
      el=(el||'').replace(/[^A-Za-z]/g,'').toUpperCase();
      if(!isElement(el)||!isFinite(x+y+z)) return;
      cnt[el]=(cnt[el]||0)+1;
      raw.push({el,name:el+cnt[el],x,y,z,resName:/^[A-Za-z0-9]{1,3}$/.test(title)?title.toUpperCase():'LIG',chain:'A',resSeq:1,het:true});
    };
    if(lines[ci].includes('V3000')){
      let mode='';
      for(let i=ci+1;i<lines.length;i++){
        const l=lines[i];
        if(!l.startsWith('M  V30')){ if(l.startsWith('M  END')) break; continue; }
        const t=l.slice(7).trim().split(/\s+/), key=t[0];
        if(key==='BEGIN'){ mode=t[1]||''; continue; }
        if(key==='END'){ if(t[1]==='CTAB') break; mode=''; continue; }
        if(mode==='ATOM') pushAtom(t[1],+t[2],+t[3],+t[4]);
        else if(mode==='BOND') bondsRaw.push([+t[2]-1,+t[3]-1,+t[1]||1]);
      }
    } else {
      const na=parseInt(lines[ci].slice(0,3),10)||0, nb=parseInt(lines[ci].slice(3,6),10)||0;
      for(let i=0;i<na;i++){ const l=lines[ci+1+i]||''; pushAtom(l.slice(31,34),parseFloat(l.slice(0,10)),parseFloat(l.slice(10,20)),parseFloat(l.slice(20,30))); }
      for(let i=0;i<nb;i++){ const l=lines[ci+1+na+i]||''; bondsRaw.push([(parseInt(l.slice(0,3),10)||0)-1,(parseInt(l.slice(3,6),10)||0)-1,parseInt(l.slice(6,9),10)||1]); }
    }
    if(raw.length) out.push(buildMolecule(raw,bondsRaw,{info:{title}}));
  }
  return out;
}
/* Tripos MOL2; one molecule per @<TRIPOS>MOLECULE block */
function parseMOL2(text){
  const out=[]; let cur=null, mode='';
  for(const l of text.split(/\r?\n/)){
    if(l.startsWith('@<TRIPOS>')){
      mode=l.slice(9).trim().toUpperCase();
      if(mode==='MOLECULE'){ cur={name:'',raw:[],bonds:[],idMap:new Map()}; out.push(cur); }
      continue;
    }
    if(!cur) continue;
    if(mode==='MOLECULE'){ if(!cur.name&&l.trim()) cur.name=l.trim(); }
    else if(mode==='ATOM'){
      const t=l.trim().split(/\s+/); if(t.length<6) continue;
      const el=t[5].split('.')[0].toUpperCase(); if(!isElement(el)) continue;
      const x=+t[2], y=+t[3], z=+t[4]; if(!isFinite(x+y+z)) continue;
      const rn=(t[7]||'').toUpperCase()||'LIG';
      cur.idMap.set(+t[0],cur.raw.length);
      cur.raw.push({el,name:t[1],x,y,z,resSeq:parseInt(t[6],10)||1,resName:rn,chain:'A',het:!(AA1[rn]||NUC1[rn])});
    }
    else if(mode==='BOND'){
      const t=l.trim().split(/\s+/); if(t.length<4) continue;
      const ord=t[3]==='2'?2:(t[3]==='3'?3:1);
      cur.bonds.push([cur.idMap.get(+t[1]),cur.idMap.get(+t[2]),ord]);
    }
  }
  return out.filter(m=>m.raw.length).map(m=>buildMolecule(m.raw,m.bonds,{info:{title:m.name}}));
}
/* Schrödinger Maestro MAE; one molecule per f_m_ct block */
function parseMAE(text){
  const tok=[], n=text.length; let i=0;
  while(i<n){
    const c=text[i];
    if(c===' '||c==='\t'||c==='\n'||c==='\r'){ i++; continue; }
    if(c==='#'){ while(i<n&&text[i]!=='\n') i++; continue; }
    if(c==='"'){
      let j=i+1, s='';
      while(j<n){
        const d=text[j];
        if(d==='\\'&&j+1<n&&(text[j+1]==='"'||text[j+1]==='\\')){ s+=text[j+1]; j+=2; continue; }
        if(d==='"') break;
        s+=d; j++;
      }
      tok.push(s); i=j+1; continue;
    }
    let j=i; while(j<n&&!/[ \t\r\n]/.test(text[j])) j++;
    tok.push(text.slice(i,j)); i=j;
  }
  const T=tok.length, mols=[]; let k=0;
  const isBlock=t=>t.length>3&&t[0]==='m'&&t[1]==='_'&&t.includes('[');
  const names=()=>{ const a=[]; while(k<T&&tok[k]!==':::'){ if(tok[k]!=='{') a.push(tok[k]); k++; } k++; return a; };
  const readBlock=mol=>{
    const m=tok[k].match(/^(m_\w+)\[(\d+)\]$/), kind=m?m[1]:'', cnt=m?+m[2]:0;
    k++; if(tok[k]==='{') k++;
    const nm=names(), nc=nm.length+1, ix={};
    nm.forEach((s,q)=>{ ix[s]=q+1; });
    for(let r=0;r<cnt;r++){
      if(k>=T||tok[k]===':::'||tok[k]==='}'||isBlock(tok[k])) break;
      const row=new Array(nc);
      for(let c=0;c<nc;c++) row[c]=tok[k++];
      if(kind==='m_atom'&&mol){
        const Z=parseInt(row[ix.i_m_atomic_number],10)||0;
        let el=(ZSYM[Z-1]||'').toUpperCase();
        const nmv=row[ix.s_m_pdb_atom_name]!==undefined?row[ix.s_m_pdb_atom_name]:row[ix.s_m_atom_name];
        const an=(nmv||'').trim();
        if(!isElement(el)){ const c=an.replace(/[0-9]/g,'').toUpperCase().slice(0,1); el=isElement(c)?c:'C'; }
        const x=+row[ix.r_m_x_coord], y=+row[ix.r_m_y_coord], z=+row[ix.r_m_z_coord];
        if(!isFinite(x+y+z)) continue;
        const rnRaw=row[ix.s_m_pdb_residue_name]!==undefined?row[ix.s_m_pdb_residue_name]:row[ix.s_m_mmod_residue_name];
        const rn=((rnRaw||'').trim().toUpperCase())||'LIG';
        const chRaw=row[ix.s_m_chain_name], icRaw=row[ix.s_m_insertion_code];
        const bf=row[ix.r_m_pdb_tfactor]!==undefined?row[ix.r_m_pdb_tfactor]:row[ix.r_m_b_factor];
        mol.cnt[el]=(mol.cnt[el]||0)+1;
        mol.idMap.set(+row[0],mol.raw.length);
        mol.raw.push({el,name:an||el+mol.cnt[el],x,y,z,b:parseFloat(bf)||0,resSeq:parseInt(row[ix.i_m_residue_number],10)||1,resName:rn,
          chain:((chRaw||'').trim()||'A').slice(0,1),iCode:((icRaw||'').trim()||' ').slice(0,1),het:!(AA1[rn]||NUC1[rn])});
      }
      else if(kind==='m_bond'&&mol){
        mol.bonds.push([mol.idMap.get(+row[ix.i_m_from]),mol.idMap.get(+row[ix.i_m_to]),parseInt(row[ix.i_m_order],10)||1]);
      }
    }
    while(k<T&&tok[k]!=='}') k++;
    k++;
  };
  while(k<T){
    if(tok[k]==='f_m_ct'){
      k++; if(tok[k]==='{') k++;
      const nm=names(), vals={};
      for(const s of nm){ if(k>=T||isBlock(tok[k])||tok[k]==='}') break; vals[s]=tok[k++]; }
      const mol={title:(vals.s_m_title||'').trim(),raw:[],bonds:[],idMap:new Map(),cnt:{}};
      mols.push(mol);
      while(k<T&&tok[k]!=='}'){ if(isBlock(tok[k])) readBlock(mol); else k++; }
      k++;
      continue;
    }
    k++;
  }
  return mols.filter(m=>m.raw.length).map(m=>buildMolecule(m.raw,m.bonds,{info:{title:m.title}}));
}

/* ---- format detection and the common entry point ---- */
function sniffFormat(text,name){
  const head=text.slice(0,6000), nm=name||'';
  if(/^\s*data_/i.test(head)||/^_atom_site\./m.test(head)) return 'cif';
  if(/@<TRIPOS>/.test(head)) return 'mol2';
  if(/f_m_ct\s*\{/.test(head)||/m_atom\[/.test(head)) return 'mae';
  if(/V2000|V3000/.test(head)&&text.includes('M  END')) return 'sdf';
  if(/\.(cif|mmcif)(\.gz)?$/i.test(nm)) return 'cif';
  if(/\.(sdf|mol)(\.gz)?$/i.test(nm)) return 'sdf';
  if(/\.mol2(\.gz)?$/i.test(nm)) return 'mol2';
  if(/\.mae(\.gz)?$/i.test(nm)) return 'mae';
  if(/\.pdbqt(\.gz)?$/i.test(nm)) return 'pdbqt';
  if(/^(ROOT|ENDROOT|TORSDOF|BRANCH|ENDBRANCH)\b/m.test(head)) return 'pdbqt';
  if(/^(?:ATOM  |HETATM).{71}[A-Za-z]{1,2}\s*$/m.test(head)) return 'pdbqt';
  return 'pdb';
}
/* returns {format, models:[structure...]}; models are finished structures ready for addStructure */
function parseAny(text,name){
  const fmt=sniffFormat(text,name);
  let models;
  if(fmt==='cif') models=[parseCIF(text)];
  else if(fmt==='sdf') models=parseSDF(text);
  else if(fmt==='mol2') models=parseMOL2(text);
  else if(fmt==='mae') models=parseMAE(text);
  else models=parsePDBModels(text,fmt==='pdbqt').map(m=>finishStructure(m.atoms,m.residues,m));
  return {format:fmt,models:models.filter(m=>m&&m.atoms.length)};
}
