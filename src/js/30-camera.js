
/* ================= camera, slab, projection ================= */
const FOV=28*Math.PI/180;
const cam={tx:0,ty:0,tz:0,yaw:.7,pitch:.3,dist:60,vyaw:0,vpitch:0};
const bounds={c:[0,0,0],r:10};
const slab={on:false,near:-60,far:60,range:60,freeze:false,fc:[0,0,0],ff:[0,0,-1]};
let mats=null, bg=hex('#070b14'), fogN=0, fogF=0, clipA=[0,0,0,1], clipB=[0,0,0,1], anim=null;
const M4={
  persp(fovy,aspect,near,far){
    const f=1/Math.tan(fovy/2), nf=1/(near-far);
    return [f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)*nf,-1, 0,0,2*far*near*nf,0];
  },
  lookAt(e,c,u){
    let z=[e[0]-c[0],e[1]-c[1],e[2]-c[2]]; let l=Math.hypot(z[0],z[1],z[2])||1; z=[z[0]/l,z[1]/l,z[2]/l];
    let x=[u[1]*z[2]-u[2]*z[1],u[2]*z[0]-u[0]*z[2],u[0]*z[1]-u[1]*z[0]]; l=Math.hypot(x[0],x[1],x[2])||1; x=[x[0]/l,x[1]/l,x[2]/l];
    const y=[z[1]*x[2]-z[2]*x[1],z[2]*x[0]-z[0]*x[2],z[0]*x[1]-z[1]*x[0]];
    return [x[0],y[0],z[0],0, x[1],y[1],z[1],0, x[2],y[2],z[2],0,
      -(x[0]*e[0]+x[1]*e[1]+x[2]*e[2]), -(y[0]*e[0]+y[1]*e[1]+y[2]*e[2]), -(z[0]*e[0]+z[1]*e[1]+z[2]*e[2]), 1];
  }
};
function camEye(){ const cp=Math.cos(cam.pitch), sp=Math.sin(cam.pitch); return [cam.tx+cam.dist*cp*Math.sin(cam.yaw), cam.ty+cam.dist*sp, cam.tz+cam.dist*cp*Math.cos(cam.yaw)]; }
function camFwd(){ const cp=Math.cos(cam.pitch), sp=Math.sin(cam.pitch); return [-cp*Math.sin(cam.yaw), -sp, -cp*Math.cos(cam.yaw)]; }
function sceneBounds(){
  const mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9];
  let objs=scene.objs.filter(o=>o.visible);
  if(!objs.length) objs=scene.objs;
  if(!objs.length){ bounds.c=[0,0,0]; bounds.r=10; return; }
  for(const o of objs) for(const a of o.atoms){
    if(a.x<mn[0]) mn[0]=a.x; if(a.y<mn[1]) mn[1]=a.y; if(a.z<mn[2]) mn[2]=a.z;
    if(a.x>mx[0]) mx[0]=a.x; if(a.y>mx[1]) mx[1]=a.y; if(a.z>mx[2]) mx[2]=a.z;
  }
  const c=[(mn[0]+mx[0])/2,(mn[1]+mx[1])/2,(mn[2]+mx[2])/2];
  let r=0;
  for(const o of objs) for(const a of o.atoms){ const d=Math.hypot(a.x-c[0],a.y-c[1],a.z-c[2]); if(d>r) r=d; }
  bounds.c=c; bounds.r=Math.max(r,2);
}
/* slab: two world-space planes perpendicular to the view axis, offsets in Å from the view centre */
function slabPlanes(){
  if(!slab.on) return null;
  const c=slab.freeze?slab.fc:[cam.tx,cam.ty,cam.tz], f=slab.freeze?slab.ff:camFwd();
  const d0=f[0]*c[0]+f[1]*c[1]+f[2]*c[2];
  return [[f[0],f[1],f[2],-(d0+slab.near)],[-f[0],-f[1],-f[2],d0+slab.far]];
}
function slabSet(near,far){
  slab.near=clamp(near,-slab.range,slab.range); slab.far=clamp(far,-slab.range,slab.range);
  if(slab.near>slab.far){ const t=slab.near; slab.near=slab.far; slab.far=t; }
  slab.on=slab.near>-slab.range+1e-6||slab.far<slab.range-1e-6;
  dirty=true;
}
function slabFreeze(on){
  slab.freeze=on;
  if(on){ slab.fc=[cam.tx,cam.ty,cam.tz]; slab.ff=camFwd(); }
  dirty=true;
}
function matrices(){
  const eye=camEye(), V=M4.lookAt(eye,[cam.tx,cam.ty,cam.tz],[0,1,0]);
  const near=Math.max(0.1,cam.dist-bounds.r*1.7), far=cam.dist+bounds.r*3.2+20;
  const P=M4.persp(FOV,canvas.width/canvas.height,near,far);
  mats={V,P,eye,near,far,pix:2*Math.tan(FOV/2)/canvas.height};
  const s=opt.fog, R=bounds.r;
  fogN=cam.dist+R*(1.05-1.85*s); fogF=cam.dist+R*(2.1-1.6*s);
  const pl=slabPlanes();
  if(pl){
    const tv=p=>{
      const n=[V[0]*p[0]+V[4]*p[1]+V[8]*p[2], V[1]*p[0]+V[5]*p[1]+V[9]*p[2], V[2]*p[0]+V[6]*p[1]+V[10]*p[2]];
      return [n[0],n[1],n[2],p[3]-(n[0]*V[12]+n[1]*V[13]+n[2]*V[14])];
    };
    clipA=tv(pl[0]); clipB=tv(pl[1]);
  } else { clipA=[0,0,0,1]; clipB=[0,0,0,1]; }
  return mats;
}
function fitView(reset){
  sceneBounds();
  cam.tx=bounds.c[0]; cam.ty=bounds.c[1]; cam.tz=bounds.c[2];
  if(reset){ cam.yaw=.7; cam.pitch=.3; }
  cam.vyaw=cam.vpitch=0; anim=null;
  /* keep the molecule clear of the top bar and the sequence bar */
  const free=clamp((canvas.clientHeight-130)/canvas.clientHeight,.4,1);
  cam.dist=bounds.r/Math.sin(FOV/2)*1.06/Math.min(1,free);
  slab.range=Math.ceil(bounds.r*1.25+6);
  if(!slab.on){ slab.near=-slab.range; slab.far=slab.range; }
  dirty=true;
}
function flyTo(c,dist,dur=650){
  anim={t0:performance.now(),dur,from:{tx:cam.tx,ty:cam.ty,tz:cam.tz,dist:cam.dist},to:{tx:c[0],ty:c[1],tz:c[2],dist}};
  dirty=true;
}
function sphereOf(gids){
  const mn=[1e9,1e9,1e9], mx=[-1e9,-1e9,-1e9];
  for(const g of gids){ const a=atomOfGid(g); if(!a) continue;
    if(a.x<mn[0]) mn[0]=a.x; if(a.y<mn[1]) mn[1]=a.y; if(a.z<mn[2]) mn[2]=a.z;
    if(a.x>mx[0]) mx[0]=a.x; if(a.y>mx[1]) mx[1]=a.y; if(a.z>mx[2]) mx[2]=a.z; }
  if(mn[0]>mx[0]) return null;
  const c=[(mn[0]+mx[0])/2,(mn[1]+mx[1])/2,(mn[2]+mx[2])/2];
  let r=0;
  for(const g of gids){ const a=atomOfGid(g); if(a){ const d=Math.hypot(a.x-c[0],a.y-c[1],a.z-c[2]); if(d>r) r=d; } }
  return {c,r:Math.max(r,2)};
}
function focusSelection(){
  const s=sphereOf(sel);
  if(!s) return toast('先选择原子','err');
  flyTo(s.c,s.r/Math.sin(FOV/2)*1.3);
}
function project(p){
  if(!mats) return null;
  const V=mats.V;
  const x=V[0]*p[0]+V[4]*p[1]+V[8]*p[2]+V[12], y=V[1]*p[0]+V[5]*p[1]+V[9]*p[2]+V[13], z=V[2]*p[0]+V[6]*p[1]+V[10]*p[2]+V[14];
  if(z>-0.05) return null;
  const f=1/Math.tan(FOV/2), w=canvas.clientWidth, h=canvas.clientHeight;
  return [(x*f/(-z)/(w/h)*0.5+0.5)*w, (0.5-y*f/(-z)*0.5)*h, -z];
}
function panBy(dx,dy){
  const V=mats?mats.V:matrices().V;
  const k=2*cam.dist*Math.tan(FOV/2)/canvas.clientHeight;
  cam.tx+=-dx*k*V[0]+dy*k*V[1];
  cam.ty+=-dx*k*V[4]+dy*k*V[5];
  cam.tz+=-dx*k*V[8]+dy*k*V[9];
}
function resize(){
  const r=stageEl.getBoundingClientRect(), w=Math.max(1,r.width), h=Math.max(1,r.height);
  /* ?q=1 (or any number) caps the supersampling factor, e.g. for software rendering */
  const q=parseFloat(new URLSearchParams(location.search).get('q'));
  const k=Math.max(1,Math.min(q>0?q:clamp((window.devicePixelRatio||1)*2,2,3),Math.sqrt(3.6e6/(w*h))));
  const cw=Math.round(w*k), ch=Math.round(h*k);
  if(canvas.width!==cw||canvas.height!==ch){ canvas.width=cw; canvas.height=ch; mats=null; }
  /* on narrow screens the control panel would cover the molecule: fold it away unless the user opened it */
  if(w<900&&!ctlUser){ $('#ctl').classList.add('collapsed'); $('#ctlToggle').setAttribute('aria-expanded','false'); }
  dirty=true;
}
