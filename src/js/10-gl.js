
/* ================= WebGL2 renderer ================= */
const canvas=$('#gl'), stageEl=$('#stage');
const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance'});
if(!gl){$('#fallback').hidden=false;return}

/* shared fragment code: colour lookup by atom id, lighting, fog, slab clipping (view-space planes) */
const COMMON=`
uniform vec3 uLightDir; uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar;
uniform vec4 uClipA; uniform vec4 uClipB; uniform float uOpacity;
uniform highp sampler2D uCol; uniform vec3 uFixed; uniform float uUseTex;
vec3 atomCol(float id){
  if(uUseTex<0.5||id<0.0) return uFixed;
  int i=int(id+0.5);
  return texelFetch(uCol,ivec2(i&2047,i>>11),0).rgb;
}
vec3 shade(vec3 base,vec3 n,vec3 rd,vec3 vp){
  if(dot(uClipA.xyz,vp)+uClipA.w<0.0||dot(uClipB.xyz,vp)+uClipB.w<0.0) discard;
  vec3 L=normalize(uLightDir), V=-rd, H=normalize(L+V);
  float wrap=max(0.0,(dot(n,L)+0.30)/1.30);
  float spec=pow(max(dot(n,H),0.0),56.0);
  float fres=pow(1.0-max(dot(n,V),0.0),3.0);
  float hemi=0.5+0.5*n.y;
  vec3 col=base*(0.20+0.80*wrap)+base*0.16*hemi+vec3(1.0)*spec*0.5+mix(base,vec3(1.0),0.35)*fres*0.30;
  return mix(col,uFogColor,smoothstep(uFogNear,uFogFar,-vp.z));
}`;

/* impostor sphere: camera-facing quad, ray/sphere intersection in the fragment shader, exact depth */
const VS_S=`#version 300 es
layout(location=0) in vec2 aQuad;
layout(location=1) in vec3 iCenter;
layout(location=2) in float iRadius;
layout(location=3) in float iId;
uniform mat4 uView; uniform mat4 uProj;
out vec3 vCenter; out float vRadius; out float vId; out vec3 vViewPos;
void main(){
  vec3 c=(uView*vec4(iCenter,1.0)).xyz;
  float d=length(c);
  float cosA=sqrt(max(1e-4,1.0-(iRadius*iRadius)/(d*d)));
  vec3 p=c+vec3(aQuad*(iRadius/cosA*1.03),0.0);
  vCenter=c; vRadius=iRadius; vId=iId; vViewPos=p;
  gl_Position=uProj*vec4(p,1.0);
}`;
const FS_S=`#version 300 es
precision highp float;
in vec3 vCenter; in float vRadius; in float vId; in vec3 vViewPos;
uniform mat4 uProj;
${COMMON}
out vec4 frag;
void main(){
  vec3 rd=normalize(vViewPos);
  vec3 oc=-vCenter;
  float b=dot(oc,rd);
  float c=dot(oc,oc)-vRadius*vRadius;
  float disc=b*b-c;
  if(disc<0.0) discard;
  vec3 hit=rd*(-b-sqrt(disc));
  vec3 n=normalize(hit-vCenter);
  vec4 clip=uProj*vec4(hit,1.0);
  gl_FragDepth=clamp(clip.z/clip.w*0.5+0.5,0.0,1.0);
  frag=vec4(shade(atomCol(vId),n,rd,hit),uOpacity);
}`;

/* impostor cylinder (bond / line / dash): oriented box proxy, ray/capsule intersection, half-and-half colour */
const VS_C=`#version 300 es
layout(location=0) in vec3 aBox;
layout(location=1) in vec3 iA;
layout(location=2) in vec3 iB;
layout(location=3) in float iRadius;
layout(location=4) in float iIdA;
layout(location=5) in float iIdB;
layout(location=6) in float iKind;
layout(location=7) in float iMinPx;
uniform mat4 uView; uniform mat4 uProj; uniform float uPix;
out vec3 vA; out vec3 vB; out float vRadius; out float vIdA; out float vIdB; out float vKind; out vec3 vViewPos;
void main(){
  vec3 A=(uView*vec4(iA,1.0)).xyz, B=(uView*vec4(iB,1.0)).xyz;
  vec3 axis=B-A; float len=length(axis); axis/=max(len,1e-5);
  vec3 mid=(A+B)*0.5;
  vec3 side=cross(axis,normalize(mid)); float sl=length(side); side=sl>1e-5?side/sl:vec3(1.0,0.0,0.0);
  vec3 side2=cross(side,axis);
  float r=max(iRadius,iMinPx*uPix*max(1.0,-mid.z));
  float e=r*1.3;
  vec3 p=mid+axis*(aBox.y*(len*0.5+e))+side*(aBox.x*e)+side2*(aBox.z*e);
  vA=A; vB=B; vRadius=r; vIdA=iIdA; vIdB=iIdB; vKind=iKind; vViewPos=p;
  gl_Position=uProj*vec4(p,1.0);
}`;
const FS_C=`#version 300 es
precision highp float;
in vec3 vA; in vec3 vB; in float vRadius; in float vIdA; in float vIdB; in float vKind; in vec3 vViewPos;
uniform mat4 uProj;
${COMMON}
out vec4 frag;
void main(){
  vec3 rd=normalize(vViewPos);
  vec3 axis=vB-vA; float len=length(axis); axis/=max(len,1e-5);
  vec3 oc=-vA;
  float rda=dot(rd,axis);
  float a=1.0-rda*rda;
  if(a<1e-5) discard;
  float b=dot(oc,rd)-dot(oc,axis)*rda;
  float c=dot(oc,oc)-pow(dot(oc,axis),2.0)-vRadius*vRadius;
  float disc=b*b-a*c;
  if(disc<0.0) discard;
  vec3 hit=rd*((-b-sqrt(disc))/a);
  float h=dot(hit-vA,axis);
  if(h<-vRadius||h>len+vRadius) discard;
  if(vKind>0.5&&fract(h/0.55)>0.55) discard;
  vec3 n=normalize((hit-vA)-axis*h);
  vec4 clip=uProj*vec4(hit,1.0);
  gl_FragDepth=clamp(clip.z/clip.w*0.5+0.5,0.0,1.0);
  frag=vec4(shade(atomCol(h<len*0.5?vIdA:vIdB),n,rd,hit),uOpacity);
}`;

/* triangle meshes: cartoon ribbon and Gaussian surface */
const VS_M=`#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in float aId;
uniform mat4 uView; uniform mat4 uProj;
out vec3 vViewPos; out vec3 vN; out float vId;
void main(){
  vec4 p=uView*vec4(aPos,1.0);
  vViewPos=p.xyz; vN=mat3(uView)*aNor; vId=aId;
  gl_Position=uProj*p;
}`;
const FS_M=`#version 300 es
precision highp float;
in vec3 vViewPos; in vec3 vN; in float vId;
${COMMON}
out vec4 frag;
void main(){
  vec3 rd=normalize(vViewPos);
  vec3 n=normalize(vN);
  if(dot(n,rd)>0.0) n=-n;
  frag=vec4(shade(atomCol(vId),n,rd,vViewPos),uOpacity);
}`;

function shader(type,src){
  const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error('shader: '+gl.getShaderInfoLog(s));
  return s;
}
const UN=['uView','uProj','uPix','uLightDir','uFogColor','uFogNear','uFogFar','uClipA','uClipB','uOpacity','uCol','uFixed','uUseTex'];
function mkProg(vs,fs){
  const p=gl.createProgram();
  gl.attachShader(p,shader(gl.VERTEX_SHADER,vs)); gl.attachShader(p,shader(gl.FRAGMENT_SHADER,fs));
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw new Error('link: '+gl.getProgramInfoLog(p));
  const u={}; for(const n of UN) u[n]=gl.getUniformLocation(p,n);
  gl.useProgram(p); gl.uniform1i(u.uCol,0);
  return {p,u};
}
const P_S=mkProg(VS_S,FS_S), P_C=mkProg(VS_C,FS_C), P_M=mkProg(VS_M,FS_M);

/* proxy geometry */
const quadBuf=gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER,quadBuf);
gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
const BOX=(()=>{
  const c=[]; for(let i=0;i<8;i++) c.push([i&1?1:-1,i&2?1:-1,i&4?1:-1]);
  const f=[[0,1,3,2],[4,6,7,5],[0,4,5,1],[2,3,7,6],[0,2,6,4],[1,5,7,3]], o=[];
  for(const [a,b,cc,d] of f) for(const k of [a,b,cc,a,cc,d]) o.push(c[k][0],c[k][1],c[k][2]);
  return new Float32Array(o);
})();
const boxBuf=gl.createBuffer();
gl.bindBuffer(gl.ARRAY_BUFFER,boxBuf);
gl.bufferData(gl.ARRAY_BUFFER,BOX,gl.STATIC_DRAW);

/* instanced buffers: spheres [x y z r id] (ST_S=5), cylinders [A B r idA idB kind minPx] (ST_C=11) */
const ST_S=5, ST_C=11;
const sBuf=gl.createBuffer(), cBuf=gl.createBuffer(), dBuf=gl.createBuffer();
function instVAO(buf,stride,layout,base,bsize){
  const vao=gl.createVertexArray(); gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,base); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,bsize,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  for(const [loc,size,off] of layout){
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,size,gl.FLOAT,false,stride*4,off*4); gl.vertexAttribDivisor(loc,1);
  }
  gl.bindVertexArray(null); return vao;
}
const LAY_C=[[1,3,0],[2,3,3],[3,1,6],[4,1,7],[5,1,8],[6,1,9],[7,1,10]];
const vaoS=instVAO(sBuf,ST_S,[[1,3,0],[2,1,3],[3,1,4]],quadBuf,2);
const vaoC=instVAO(cBuf,ST_C,LAY_C,boxBuf,3);
const vaoD=instVAO(dBuf,ST_C,LAY_C,boxBuf,3);

/* global colour texture: one RGBA32F texel per atom (id = gid), 2048 wide */
const COLW=2048, colTex=gl.createTexture();
let colData=new Float32Array(0), colH=0;
gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,colTex);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
function uploadCols(){
  const h=Math.max(1,Math.ceil(scene.gidNext/COLW));
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,colTex);
  if(h>colH){ colH=h; colData=new Float32Array(COLW*h*4); colorAll(); gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,COLW,h,0,gl.RGBA,gl.FLOAT,colData); }
  else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,COLW,colH,gl.RGBA,gl.FLOAT,colData);
}

/* mesh GPU objects (created lazily, freed on cache eviction) */
function meshGPU(m){
  if(m.vao) return;
  m.vao=gl.createVertexArray(); gl.bindVertexArray(m.vao);
  m.bPos=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,m.bPos); gl.bufferData(gl.ARRAY_BUFFER,m.pos,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
  m.bNor=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,m.bNor); gl.bufferData(gl.ARRAY_BUFFER,m.nor,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,3,gl.FLOAT,false,0,0);
  m.bId=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,m.bId); gl.bufferData(gl.ARRAY_BUFFER,m.gids,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2,1,gl.FLOAT,false,0,0);
  if(m.idx){ m.bIdx=gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,m.bIdx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,m.idx,gl.STATIC_DRAW); }
  gl.bindVertexArray(null);
}
function meshFree(m){
  if(!m.vao) return;
  gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.bPos); gl.deleteBuffer(m.bNor); gl.deleteBuffer(m.bId);
  if(m.bIdx) gl.deleteBuffer(m.bIdx);
  m.vao=m.bPos=m.bNor=m.bId=m.bIdx=null;
}
function drawMesh(m){
  gl.bindVertexArray(m.vao);
  if(m.idx) gl.drawElements(gl.TRIANGLES,m.idx.length,gl.UNSIGNED_INT,0);
  else gl.drawArrays(gl.TRIANGLES,0,m.count);
}

const LIGHT=[0.35,0.55,0.75], HBCOL=[0.99,0.88,0.28], MEASCOL=[0.37,0.92,0.83];
function frameUniforms(P){
  const u=P.u;
  gl.useProgram(P.p);
  gl.uniformMatrix4fv(u.uView,false,mats.V); gl.uniformMatrix4fv(u.uProj,false,mats.P);
  gl.uniform1f(u.uPix,mats.pix);
  gl.uniform3fv(u.uLightDir,LIGHT); gl.uniform3fv(u.uFogColor,bg);
  gl.uniform1f(u.uFogNear,fogN); gl.uniform1f(u.uFogFar,fogF);
  gl.uniform4fv(u.uClipA,clipA); gl.uniform4fv(u.uClipB,clipB);
  gl.uniform1f(u.uOpacity,1); gl.uniform1f(u.uUseTex,1); gl.uniform3fv(u.uFixed,[1,1,1]);
}
function render(){
  const w=canvas.width, h=canvas.height;
  gl.viewport(0,0,w,h);
  gl.clearColor(bg[0],bg[1],bg[2],1);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  if(!mats) matrices();
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
  gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,colTex);
  const opq=[], trn=[];
  for(const m of drawMeshes){ meshGPU(m); (m.type==='surface'&&opt.surfOp<0.995?trn:opq).push(m); }
  if(opq.length){ frameUniforms(P_M); for(const m of opq) drawMesh(m); }
  if(nS){ frameUniforms(P_S); gl.bindVertexArray(vaoS); gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,nS); }
  if(nC){ frameUniforms(P_C); gl.uniform3fv(P_C.u.uFixed,HBCOL); gl.bindVertexArray(vaoC); gl.drawArraysInstanced(gl.TRIANGLES,0,36,nC); }
  if(nD){ frameUniforms(P_C); gl.uniform1f(P_C.u.uUseTex,0); gl.uniform3fv(P_C.u.uFixed,MEASCOL); gl.bindVertexArray(vaoD); gl.drawArraysInstanced(gl.TRIANGLES,0,36,nD); }
  if(trn.length){
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    frameUniforms(P_M); gl.uniform1f(P_M.u.uOpacity,opt.surfOp);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT); for(const m of trn) drawMesh(m);
    gl.cullFace(gl.BACK); for(const m of trn) drawMesh(m);
    gl.disable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  gl.bindVertexArray(null);
}
