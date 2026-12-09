
/* ================= init ================= */
try{
  applyTheme();
  resize();
  loadText($('#pdbData').textContent,'3PTB',false);
  fitView(true);
  syncAllUI();
  if(window.innerWidth<900){ $('#ctl').classList.add('collapsed'); $('#ctlToggle').setAttribute('aria-expanded','false'); }
  if(window.ResizeObserver) new ResizeObserver(resize).observe(stageEl);
}catch(e){
  errors.push(String(e&&e.stack||e)); root.dataset.jserror=errors.join(' | '); console.error(e);
}
let frames=0, lastF=performance.now(), lastT=performance.now();
function frame(now){
  const dt=Math.min(.05,(now-lastT)/1000); lastT=now; frames++;
  if(now-lastF>=500){ $('#hud').textContent=Math.round(frames*1000/(now-lastF))+' fps'; frames=0; lastF=now; }
  if(!drag){
    if(opt.auto) cam.yaw+=.35*dt;
    cam.yaw+=cam.vyaw; cam.pitch=clamp(cam.pitch+cam.vpitch,-1.45,1.45);
    cam.vyaw*=.9; cam.vpitch*=.9;
    if(opt.auto||Math.abs(cam.vyaw)+Math.abs(cam.vpitch)>1e-4) dirty=true;
  }
  if(anim){
    const k=clamp((now-anim.t0)/anim.dur,0,1), e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
    cam.tx=lerp(anim.from.tx,anim.to.tx,e); cam.ty=lerp(anim.from.ty,anim.to.ty,e); cam.tz=lerp(anim.from.tz,anim.to.tz,e);
    cam.dist=lerp(anim.from.dist,anim.to.dist,e);
    if(k>=1) anim=null;
    dirty=true;
  }
  if(dirty){ matrices(); render(); updateLabels(); dirty=false; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* hooks for automated checks */
window.__mv={
  scene,opt,cam,slab,sel,measures,named,bounds,gl,canvas,
  get stats(){ return stats; },
  get meshes(){ return drawMeshes; },
  get mats(){ return mats; },
  api:{loadText,addObject,addStructure,parseAny,readFiles,removeObject,rebuild,refreshColors,fitView,matrices,redraw:()=>{dirty=true},selApply,selEval,setSel,expandGid,clickAtom,setMode,setScheme,
    selColor,selRainbow,selClearColor,selHide,selSetRep,nearLigand,ligandContacts,addMeasure,measText,alignObjects,resetAlign,
    composeShot,pick,project,slabSet,slabFreeze,slabPlanes,objOfGid,atomOfGid,sphereOf,syncAllUI}
};
root.dataset.ready='1';
