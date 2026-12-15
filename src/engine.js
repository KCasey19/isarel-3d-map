(() => {
'use strict';
const root=document.getElementById("israel-relief");
const q=selector=>root.querySelector(selector);
const stage=q('.map-stage'), ground=q('.terrain'), paper=q('.paper'), overlay=q('.labels'), altitude=q('.height'), factor=q('.multiplier');
const embedded=!root.hasAttribute('data-studio');
const pi=Math.PI, clamp=(v,a,b)=>Math.min(b,Math.max(a,v)), abs=Math.abs;
const payload=JSON.parse(q('.terrain-source').textContent);
const image=new Image();
image.src=q('.terrain-texture').textContent.trim();
function bytes(b64){
 const s=atob(b64), data=new Uint8Array(s.length);
 for(let i=0;i<s.length;i++) data[i]=s.charCodeAt(i);
 return data;
}
async function unzip(s) {
 const stream=new Blob([bytes(s)]).stream().pipeThrough(new DecompressionStream('gzip'));
 const r=stream.getReader(),chunks=[];let total=0;
 for(;;){const next=await r.read();if(next.done)break;chunks.push(next.value);total+=next.value.byteLength}
 const b=new Uint8Array(total);let offset=0;
 for(const a of chunks){b.set(a,offset);offset+=a.length}
 return b.buffer;
}
async function prepare(pack){
 const [data,rimData]=await Promise.all([unzip(pack.terrain),unzip(pack.rim)]);
 const [count,nf,nb,n]=new Uint32Array(data,0,4),ring=new Uint32Array(rimData);
 let offset=16;
 function read(size,signed=true){
  const a=signed?new Int16Array(data,offset,size):new Uint16Array(data,offset,size);
  offset+=size*2;return a;
 }
 function accum(size){
  const delta=read(size),arr=new Int32Array(size);
  let run=0;for(let i=0;i<size;i++)arr[i]=(run+=delta[i]);
  return arr;
 }
 const x=accum(count),y=accum(count),z=accum(count);
 function tris(size) {
  const a=accum(size),b=read(size,false),c=read(size,false),f=new Uint32Array(size*3);
  for(let i=0;i<size;i++){f[3*i]=a[i];f[3*i+1]=a[i]+b[i];f[3*i+2]=a[i]+c[i]}
  return f;
 }
 const faces=tris(nf),bottom=tris(nb);
 return finish(x,y,z,ring,faces,bottom,pack.sites);
}
function gridMesh(h,cols,step){
 const nx=cols/step,ny=nx*3/2,row=nx+1,N=row*(ny+1),n=2*(nx+ny);
 const x=new Int32Array(N),y=new Int32Array(N),z=new Int32Array(N),ring=new Uint32Array(n);
 const faces=new Uint32Array(6*nx*ny),bottom=new Uint32Array(3*(n-2));
 let pointer=0,edge=0;
 for(let j=0;j<=ny;j++){
  for(let i=0;i<=nx;i++){
   const a=j*row+i;
   x[a]=Math.round((-125.75+i*319.5/nx)*128);
   y[a]=Math.round((-239.75+j*479.5/ny)*128);
   z[a]=h[j*step*(cols+1)+i*step];
   if(i===nx||j===ny)continue;
   const b=a+1,c=a+row,d=c+1;
   if(((i^j)&1)===0){
    faces[pointer++]=a;faces[pointer++]=b;faces[pointer++]=c;
    faces[pointer++]=b;faces[pointer++]=d;faces[pointer++]=c;
   }else{
    faces[pointer++]=a;faces[pointer++]=b;faces[pointer++]=d;
    faces[pointer++]=a;faces[pointer++]=d;faces[pointer++]=c;
   }
  }
 }
 for(let i=0;i<nx;i++)ring[edge++]=i;
 for(let j=0;j<ny;j++)ring[edge++]=j*row+nx;
 for(let i=nx;i>0;i--)ring[edge++]=ny*row+i;
 for(let j=ny;j>0;j--)ring[edge++]=j*row;
 // Triangulate the bottom by connecting opposite long edges, including every edge vertex.
 pointer=0;
 function tri(a,b,c){bottom[pointer++]=a;bottom[pointer++]=b;bottom[pointer++]=c}
 for(let i=0;i<nx;i++)tri(i,i+1,n-1);
 for(let j=0;j<ny-1;j++){
  const p=nx+j,r=n-1-j;
  tri(p,p+1,r);
  if(j<ny-2)tri(r,p+1,r-1);
 }
 const sw=2*nx+ny;
 for(let i=0;i<nx;i++)tri(sw+1,nx+ny+i,nx+ny+i+1);
 tri(sw+1,nx+ny-1,nx+ny);
 if(pointer!==bottom.length)throw Error('Base triangle count');
 return finish(x,y,z,ring,faces,bottom,payload.main.sites,true);
}
const smooth=(v,lo,hi)=>{const f=clamp((v-lo)/(hi-lo),0,1);return f*f*(3-2*f)};
function feather(x,y){
 const a=159.75-abs(x-34),b=239.75-abs(y);
 if(a>58&&b>58)return 1;
 const rough=Math.sin(y*.072+x*.04)+Math.cos(x*.11-y*.025)*.6+Math.sin(x*.34+y*.24)*.23;
 const edge=1+.11*rough;
 const radius=55;
 const dist=radius-Math.hypot(Math.max(0,radius-a),Math.max(0,radius-b));
 return smooth(dist,1.8,39*edge);
}
function finishEdges(v,ring,count,regional){
 // Vertex opacity follows projected distance to the boundary. Solid exports keep their base.
 if(regional){
  for(let i=0;i<count*7;i+=7)v[i+5]=feather(v[i],v[i+1]);
 }else{
  const buckets=new Map();
  for(const j of ring){
   const key=Math.floor(v[j*7]/6)*200+Math.floor(v[j*7+1]/6);
   if(!buckets.has(key))buckets.set(key,[]);
   buckets.get(key).push(j*7);
  }
  for(let i=0;i<count*7;i+=7){
   const x=v[i],y=v[i+1],key=Math.floor(x/6)*200+Math.floor(y/6);
   let best=36;
   for(let c=-200;c<=200;c+=200)for(let b=-1;b<=1;b++){
    const group=buckets.get(key+c+b);if(!group)continue;
    for(const j of group)best=Math.min(best,(x-v[j])**2+(y-v[j+1])**2);
   }
   v[i+5]=smooth(Math.sqrt(best),0,5.2);
  }
 }
}
function finish(x,y,z,ring,faces,bottom,sites,regional=false){
 const count=x.length,n=ring.length;
 const bands=[[0,1.09],[.035,1.06],[.048,.80],[.16,.86],[.195,.92],[.23,.86],[.37,.79],[.4,.71],[.43,.83],[.59,.75],[.7,.65],[.73,.79],[.755,.68],[.86,.66],[.9,.58],[.94,.61],[1,.48]];
 const v=new Float32Array((count+n*bands.length)*7),f=new Uint32Array(faces.length+6*n*(bands.length-1)+bottom.length);
 const rim=(j,k)=>count+j*n+(k+n)%n;
 f.set(faces);
 let cursor=faces.length;
 for(let i=0;i<count;i++){
   v[7*i]=x[i]/128;v[7*i+1]=y[i]/128;v[7*i+2]=z[i]/1000;v[7*i+4]=-1;
 }
 for(let k=0;k<n;k++){
   const id=ring[k],p=ring[(k+n-1)%n],next=ring[(k+1)%n],dx=x[next]-x[p],dy=y[next]-y[p];
   const angle=(-dy*.83+dx*.55)/Math.max(Math.hypot(dx,dy),1);
   const lit=(.93+.25*angle+.037*Math.cos(k*6.345)+.028*Math.cos(k*1.618));
   const waviness=.019*Math.sin(x[id]/1290+y[id]/470)+.013*Math.cos(y[id]/310);
   for(let j=0;j<bands.length;j++){
    const [fraction,tint]=bands[j],t=fraction+waviness*Math.sin(fraction*pi),i=rim(j,k)*7;
    v[i]=v[id*7];v[i+1]=v[id*7+1];v[i+2]=v[id*7+2]*(1-t);v[i+3]=t;
    const c=lit*tint;
    v[i+4]=(.87-t*.145)*c;v[i+5]=(.71-t*.19)*c;v[i+6]=(.49-t*.11)*c;
    if(j){
     const a=rim(j-1,k),b=rim(j-1,k+1),c=rim(j,k+1),d=rim(j,k);
     f[cursor++]=a;f[cursor++]=b;f[cursor++]=c;f[cursor++]=c;f[cursor++]=d;f[cursor++]=a;
    }
   }
 }
 for(let i=0;i<bottom.length;i+=3){
   f[cursor++]=rim(bands.length-1,bottom[i]);f[cursor++]=rim(bands.length-1,bottom[i+2]);f[cursor++]=rim(bands.length-1,bottom[i+1]);
 }
 finishEdges(v,ring,count,regional);
 const silhouette=[];
 // Vary the stride along each row of the grid so extrema remain represented.
 for(let i=0;i<count*7;i+=7){
  if(v[i+5]<.34)continue;
  if(v[i+5]>.53&&i%31!==0)continue;
  silhouette.push(v[i],v[i+1],v[i+2]);
 }
 return {v,f,ring,count,faces,bottom,n,sites,fit:new Float32Array(silhouette)};
}
function renderer(canvas){
 const gl=canvas.getContext('webgl',{failIfMajorPerformanceCaveat:true,alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:true});
 if(!gl||!gl.getExtension('OES_element_index_uint'))return null;
 const driver=gl.getExtension('WEBGL_debug_renderer_info');
 if(driver&&/SwiftShader|llvmpipe|Software Rasterizer/i.test(gl.getParameter(driver.UNMASKED_RENDERER_WEBGL)))return null;
 function shader(type,src){
  const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
  return s;
 }
 const program=gl.createProgram();
 gl.attachShader(program,shader(gl.VERTEX_SHADER,`
  precision highp float;
  attribute vec4 pos;
  attribute vec3 ink;
  uniform vec4 lens;
  uniform vec2 bearing;
  uniform vec4 frame;
  uniform vec4 view;
  varying vec2 uv;
  varying vec2 air;
  void main(){
    vec2 local=vec2(pos.x-view.z,pos.y);
    float x=dot(local,vec2(bearing.x,-bearing.y));
    float y=dot(local,bearing.yx);
    float z=pos.z*view.y-view.w;
    float depth=y*lens.y+z*lens.x;
    float w=1.-depth*lens.z;
    vec2 plane=vec2(x,y*lens.x-z*lens.y);
    vec2 off=(frame.zw/frame.xy*vec2(2.,-2.)+vec2(-1.,1.))*w;
    float nd=lens.w;
    // Prefer visible terrain over translucent fringes where slopes overlap.
    float order=(1.-nd*lens.z)*(depth+360.)/(nd+360.);
    float clipZ=w-2.*mix(order,w*ink.g,.82);
    gl_Position=vec4(off+plane*view.x/frame.xy*vec2(2.,-2.),clipZ,w);
    uv=(pos.xy+vec2(126.,240.))/vec2(320.,480.);
    air=vec2(ink.g,depth);
  }`));
 gl.attachShader(program,shader(gl.FRAGMENT_SHADER,`
  precision highp float;
  uniform sampler2D art;
  uniform vec2 haze;
  varying vec2 uv;
  varying vec2 air;
  void main(){
    vec3 tex=texture2D(art,uv).rgb;
    float fog=haze.x*(1.-exp(-max(0.,haze.y-air.y)*.00165));
    vec3 rgb=mix(tex,vec3(.835,.892,.901),fog);
    gl_FragColor=vec4(rgb*air.x,air.x);
  }`));
 gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));gl.useProgram(program);
 const uniform=k=>gl.getUniformLocation(program,k);
 const bearing=uniform('bearing'),lens=uniform('lens'),frame=uniform('frame'),view=uniform('view'),haze=uniform('haze');
 gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
 const tmp=document.createElement('canvas');
 tmp.width=1024;tmp.height=2048;
 const maxTexture=gl.getParameter(gl.MAX_TEXTURE_SIZE);
 if(maxTexture>=4096&&!embedded){tmp.width=2048;tmp.height=4096}
 const ctx=tmp.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,tmp.width,tmp.height);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,tmp);
 gl.generateMipmap(gl.TEXTURE_2D);
 const ext=gl.getExtension('EXT_texture_filter_anisotropic');
 if(ext)gl.texParameterf(gl.TEXTURE_2D,ext.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(2,gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
 tmp.width=tmp.height=1;
 gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
 gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
 gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
 for(const [name,n,offset] of [['pos',4,0],['ink',3,16]]){
   const a=gl.getAttribLocation(program,name);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,n,gl.FLOAT,false,28,offset);
 }
 let current;
 return function(mesh,t) {
  if(current!==mesh){
   gl.bufferData(gl.ARRAY_BUFFER,mesh.v,gl.STATIC_DRAW);
   gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.f,gl.STATIC_DRAW);
   current=mesh;
  }
  gl.viewport(0,0,canvas.width,canvas.height);
  gl.uniform2f(bearing,t.ca,t.sa);
  gl.uniform4f(lens,t.u,t.d,t.persp,t.near);
  gl.uniform4f(frame,t.w,t.h,t.ox,t.oy);
  gl.uniform4f(view,t.k,t.ex,t.x,t.focus);
  gl.uniform2f(haze,t.haze,287);
  gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.drawElements(gl.TRIANGLES,mesh.faces.length,gl.UNSIGNED_INT,0);
 }
}
// Depth-buffered triangle drawing for devices without a graphics context.
function raster(canvas){
 const ctx=canvas.getContext('2d'),source=document.createElement('canvas');
 const tw=source.width=image.width,th=source.height=image.height;
 const tc=source.getContext('2d');tc.drawImage(image,0,0);
 const tex=new Uint32Array(tc.getImageData(0,0,tw,th).data.buffer);
 let out,zbuf,px,py,pz,inv,uu,vv,alpha;
 return ({v,faces,count},t)=>{
  const w=canvas.width,h=canvas.height,r=w/t.w,k=t.k*r,ox=t.ox*r-.5,oy=t.oy*r-.5;
  if(!out||out.width!==w||out.height!==h){out=ctx.createImageData(w,h);zbuf=new Float32Array(w*h)}
  const buf=new Uint32Array(out.data.buffer);buf.fill(0);zbuf.fill(-1e6);
  const size=count;
  if(!px||size>px.length)[px,py,pz,inv,uu,vv,alpha]=Array.from({length:7},()=>new Float32Array(size));
  const q=t.persp,blend=t.haze;
  const fringe=(.82/.18)*700/((1+360*q)*(1-t.near*q));
  for(let a=0,i=0;a<count;a++,i+=7){
   const x=v[i],y=v[i+1],z=v[i+2]*t.ex-t.focus;
   const front=(x-t.x)*t.sa+y*t.ca,right=(x-t.x)*t.ca-y*t.sa;
   const dz=front*t.d+z*t.u;
   const m=inv[a]=1/(1-q*dz);
   px[a]=right*k*m+ox;py[a]=(front*t.u-z*t.d)*k*m+oy;
   pz[a]=dz*m;
   uu[a]=(x+126)*m;vv[a]=(y+240)*m;alpha[a]=v[i+5]*m;
  }
  const bilinear=t.tilt>67||t.k>tw/320*.65;
  function draw(a,b,c){
   const x=px[a],y=py[a],xx=px[b],yy=py[b],xxx=px[c],yyy=py[c];
   const minx=Math.max(0,Math.ceil(Math.min(x,xx,xxx))),maxx=Math.min(w-1,Math.floor(Math.max(x,xx,xxx)));
   const miny=Math.max(0,Math.ceil(Math.min(y,yy,yyy))),maxy=Math.min(h-1,Math.floor(Math.max(y,yy,yyy)));
   if(maxx<minx||maxy<miny)return;
   const dx=xx-x,dy=yy-y,ex=xxx-x,ey=yyy-y,D=dx*ey-dy*ex;
   if(abs(D)<1e-7)return;
   const id=1/D;
   for(let row=miny;row<=maxy;row++){
    let p=((minx-x)*ey-(row-y)*ex)*id,beta=((row-y)*dx-(minx-x)*dy)*id;
    for(let col=minx,at=row*w+col;col<=maxx;col++,at++,p+=ey*id,beta-=dy*id){
     const o=1-p-beta;
     if(p<-.00001||beta<-.00001||o<-.00001)continue;
     const z=pz[a]*o+pz[b]*p+pz[c]*beta;
     const W=1/(inv[a]*o+inv[b]*p+inv[c]*beta);
     const opacity=Math.min(1,W*(alpha[a]*o+alpha[b]*p+alpha[c]*beta));
     const score=z+fringe*(opacity-1);
     if(score<zbuf[at])continue;
     zbuf[at]=score;
     const A=Math.round(255*opacity);
     const tx=(uu[a]*o+uu[b]*p+uu[c]*beta)*W*tw/320,ty=(vv[a]*o+vv[b]*p+vv[c]*beta)*W*th/480;
     if(!bilinear&&!blend){buf[at]=(tex[(ty|0)*tw+(tx|0)]&0xffffff)|(A<<24);continue}
     const ix=clamp(tx-.5,0,tw-1.01),iy=clamp(ty-.5,0,th-1.01),xi=ix|0,yi=iy|0,u=ix-xi,vv0=iy-yi;
     const i=yi*tw+xi,s0=tex[i],s1=tex[i+1],s2=tex[i+tw],s3=tex[i+tw+1];
     const fog=blend*(1-Math.exp(-Math.max(0,287-z*W)*.00165));
     const k0=(1-u)*(1-vv0)*(1-fog),k1=u*(1-vv0)*(1-fog),k2=(1-u)*vv0*(1-fog),k3=u*vv0*(1-fog);
     const red=(s0&255)*k0+(s1&255)*k1+(s2&255)*k2+(s3&255)*k3+213*fog;
     const green=(s0>>8&255)*k0+(s1>>8&255)*k1+(s2>>8&255)*k2+(s3>>8&255)*k3+227*fog;
     const blue=(s0>>16&255)*k0+(s1>>16&255)*k1+(s2>>16&255)*k2+(s3>>16&255)*k3+230*fog;
     buf[at]=(A<<24)|(red|0)|(green<<8)|(blue<<16);
    }
   }
  }
  for(let i=0;i<faces.length;i+=3)draw(faces[i],faces[i+1],faces[i+2]);
  ctx.putImageData(out,0,0);
 };
}
const pointers=new Map(),small=()=>stage.clientWidth<560;
const defaultTilt=()=>small()?27:embedded?38:44;
const initial=()=>({tilt:defaultTilt(),zoom:1,yaw:0,dx:0,dy:0,ex:9,labels:true,coverage:0});
let state=initial(),active,models,levels,drawMap,canvas=ground,scheduled=0,last,restoreTimer,soft=false,anim=0,settling=0,busy=false,selected='',previousTilt=defaultTilt(),colors;
const wrap=deg=>((deg+180)%360+360)%360-180;
let orbit=null;
function frame(){
 const w=stage.clientWidth,h=stage.clientHeight,tilt=state.tilt;
 const u=Math.cos(tilt*pi/180),d=Math.sin(tilt*pi/180),ex=state.ex,base=8+.46*ex;
 const yaw=state.yaw,ca=Math.cos(yaw*pi/180),sa=Math.sin(yaw*pi/180);
 const full=!state.coverage,portrait=!embedded&&w<730;
 const top=embedded?10:portrait?74:w<1110?80:23;
 const bottom=embedded?22:portrait?94:w<1110?84:64;
 const side=embedded?(small()?0:25):portrait?2:w<1110?50:Math.max(245,w*.19);
 const x=full?34:2;
 // Every terrain vertex lies within 300 km of the pivot. The lens stays
 // beyond the full footprint at every bearing, independent of magnification.
 const low=smooth(tilt,43,90),into=smooth(tilt,62,90);
 const persp=low*low/451;
 const near=340,focus=into*(45+ex*1.1);
 const haze=.76*smooth(tilt,60,90);
 function plane(X,Y,Z){
  const right=(X-x)*ca-Y*sa,front=(X-x)*sa+Y*ca,height=Z-focus;
  const depth=front*d+height*u,m=1/(1-depth*persp);
  return [right*m,(front*u-height*d)*m];
 }
 // Follow the visible footprint, including its rounded, translucent border.
 // A sparse sample of the actual model also fits the two irregular cutouts.
 const samples=models[state.coverage].fit;
 let left=Infinity,right=-Infinity,up=Infinity,down=-Infinity;
 for(let i=0;i<samples.length;i+=3){
  const X=samples[i]-x,Y=samples[i+1],Z=samples[i+2]*ex-focus;
  const fr=X*sa+Y*ca,inv=1/(1-(fr*d+Z*u)*persp);
  const a=(X*ca-Y*sa)*inv,b=(fr*u-Z*d)*inv;
  left=Math.min(left,a);right=Math.max(right,a);up=Math.min(up,b);down=Math.max(down,b);
 }
 const midX=(left+right)/2,midY=(up+down)/2;
 const cx=w*.5,cy=(h+top-bottom)*.5;
 const usableW=Math.max(180,w-2*side*(1-into*.61)),usableH=Math.max(160,h-top-bottom);
 const span=right-left;
 const k=state.zoom*Math.min(usableW/(span+4),usableH/(down-up+6));
 if(orbit){
  const p=plane(orbit.x,orbit.y,orbit.z*ex);
  state.dx=orbit.rx+midX-p[0];state.dy=orbit.ry+midY-p[1];
 }
 // Leave cursor anchoring exact over the map. If repeated zoom on blank
 // space would lose the terrain, keep the nearest visible slope in reach.
 if(Math.abs(state.dx)+Math.abs(state.dy)>.001){
  const pad=Math.min(82,w*.16,h*.14);
  const ax=cx+(state.dx-midX)*k,ay=cy+(state.dy-midY)*k;
  let best=Infinity,fixX=0,fixY=0;
  for(let i=0;i<samples.length;i+=3){
   const X=samples[i]-x,Y=samples[i+1],Z=samples[i+2]*ex-focus;
   const fr=X*sa+Y*ca,scale=k/(1-(fr*d+Z*u)*persp);
   const px=ax+(X*ca-Y*sa)*scale,py=ay+(fr*u-Z*d)*scale;
   const dx=clamp(px,pad,w-pad)-px,dy=clamp(py,pad,h-pad)-py;
   const r=dx*dx+dy*dy;
   if(r<best){best=r;fixX=dx;fixY=dy}
   if(!r)break;
  }
  state.dx+=fixX/k;state.dy+=fixY/k;
 }
 const ox=cx+(state.dx-midX)*k,oy=cy+(state.dy-midY)*k;
 function project(X,Y,Z){
  const p=plane(X,Y,Z);return [p[0]*k+ox,p[1]*k+oy];
 }
 return {w,h,k,ox,oy,cx,cy,x,u,d,ex,base,tilt,yaw,ca,sa,focus,haze,persp,near,project,span};
}
// Orbit about a visible patch after zooming. Find it once per gesture so
// foreshortening or a change of heading cannot move the pivot mid-drag.
function beginOrbit(){
 if(orbit||state.zoom<=1.02||Math.hypot(state.dx,state.dy)<.001)return;
 const t=frame(),{v,count}=models[state.coverage];
 let best=Infinity;
 for(let i=0;i<count*7;i+=7){
  if(v[i+5]<.08)continue;
  const X=v[i]-t.x,Y=v[i+1],Z=v[i+2]*t.ex-t.focus;
  const fr=X*t.sa+Y*t.ca,depth=fr*t.d+Z*t.u,inv=t.k/(1-depth*t.persp);
  const a=(X*t.ca-Y*t.sa)*inv+t.ox-t.cx,b=(fr*t.u-Z*t.d)*inv+t.oy-t.cy;
  const dist=a*a+b*b-.001*depth;
  if(dist<best){best=dist;orbit={x:v[i],y:Y,z:v[i+2],rx:a/t.k,ry:b/t.k}}
 }
}
function color(prop,fallback){
 const e=q('.swatch');e.style.color='var(--'+prop+','+fallback+')';
 if(embedded&&(prop==='blue'||prop==='muted-foreground'))e.style.color='color-mix(in srgb, var(--'+prop+') 68%, var(--foreground))';
 return getComputedStyle(e).color;
}
function palette(){
 const fg=color('foreground','CanvasText'),bg=color('background','Canvas'),water=color('blue',fg),green=color('green',fg),muted=color('muted-foreground',fg);
 let dark=false;const rgb=fg.match(/[\d.]+/g);
 if(rgb&&rgb.length>=3)dark=+rgb[0]+ +rgb[1]+ +rgb[2]>395;
 return {fg,bg,water,green,muted,dark};
}
function atmosphere(t,dp){
 const g=paper.getContext('2d');
 g.setTransform(dp,0,0,dp,0,0);g.clearRect(0,0,t.w,t.h);
 if(!t.haze)return;
 const sky=g.createLinearGradient(0,0,0,t.h);
 sky.addColorStop(0,colors.dark?'#405b6b':'#afd1e4');
 sky.addColorStop(.48,colors.dark?'#73828a':'#f7f3e8');
 sky.addColorStop(1,colors.bg);
 g.globalAlpha=t.haze;g.fillStyle=sky;g.fillRect(0,0,t.w,t.h);g.globalAlpha=1;
}
const priority=['Jerusalem','Amman','Tel Aviv','Israel','Jordan','Dead Sea','Haifa','Eilat','Aqaba','West Bank','Gaza Strip','Sea of Galilee','Beersheba','Irbid','Petra','Damascus','Syria','Egypt','Golan Heights','Mediterranean Sea','Lebanon','Mitzpe Ramon','Karak','Nazareth','Wadi Rum','Ma’an','Ashdod','Gaza City','Jericho','Nablus','Ramallah','Zarqa','Mount Hermon','Daraa','Madaba','Tyre','Tiberias','Netanya','Masada','Hebron','Negev','Bethlehem','Jordan Valley'];
const preferLeft=new Set(['Tel Aviv','Haifa','Jerusalem','Ashdod','Eilat','Beersheba','Mitzpe Ramon','Gaza Strip','Gaza City','Sea of Galilee','Netanya','Acre','Arish','West Bank','Tyre','Nazareth','Nahariya','Netanya','Rafah','Tiberias']);
const primary=['Jerusalem','Amman','Tel Aviv','Haifa','Beersheba','Aqaba','Eilat','Petra','Irbid'];
let fontFamily,baseSize;
function annotate(t,dp){
 const ctx=overlay.getContext('2d'),{w,h,k}=t;
 ctx.setTransform(dp,0,0,dp,0,0);ctx.clearRect(0,0,w,h);
 const tight=w<520,topAngle=t.yaw*pi/180;
 const baseline=embedded?Math.max(11,baseSize*.8):12;
 const step=[.5,1,2,5,10,20,25,50,100,200].filter(v=>v*k<(tight?61:92)).pop()||.5;
 const fb=colors.dark?colors.bg:colors.fg,halo=colors.dark?colors.fg:colors.bg;
 ctx.lineCap='round';ctx.lineJoin='round';ctx.textBaseline='middle';
 const boxes=[];
 if(embedded){
  ctx.save();
  ctx.translate(26,32);
  ctx.fillStyle=fb;ctx.strokeStyle=halo;ctx.lineWidth=3;
  ctx.font='500 '+baseline+'px '+fontFamily;ctx.textAlign='center';
  const nx=Math.sin(topAngle)*19,ny=-Math.cos(topAngle)*19;
  ctx.strokeText('N',nx,ny);ctx.fillText('N',nx,ny);ctx.rotate(topAngle);
  ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(4,9);ctx.lineTo(0,5);ctx.lineTo(-4,9);ctx.closePath();ctx.stroke();ctx.fill();ctx.restore();
  if(t.tilt<69){ctx.save();ctx.textAlign='left';ctx.font='400 '+baseline+'px '+fontFamily;
  ctx.beginPath();ctx.moveTo(6,h-11);ctx.lineTo(6,h-6);ctx.lineTo(6+step*k,h-6);ctx.lineTo(6+step*k,h-11);
  for(const paint of [halo,fb]){
   ctx.strokeStyle=paint;ctx.lineWidth=paint===halo?3.5:1.3;ctx.stroke();
   if(paint===halo)ctx.strokeText(step+' km',6,h-19);
   else{ctx.fillStyle=fb;ctx.fillText(step+' km',6,h-19)}
  }
  ctx.restore()}boxes.push([0,0,53,58],[0,h-30,step*k+10,h]);
 }else{
  q('.rule').hidden=t.tilt>68;
  q('.bar').style.width=step*k+'px';q('.distance').textContent=step+' km';
  for(const el of root.querySelectorAll('.map-tools,.bearing,.topbar,.settings,.export,.quick,.about,.rule,.hint,.map-controls')){
   const b=el.getBoundingClientRect();
   if(b.width&&b.height)boxes.push([b.left-4,b.top-4,b.right+4,b.bottom+4]);
  }
 }
 if((!state.labels&&!selected)||t.tilt>=82)return;
 const list=active.sites.map(site=>{
  const [name,x,y,z,kind='place']=site;
  let pr=priority.indexOf(name);
  if(pr<0)pr=100;
  if(selected===name)pr=-1;
  const [px,py]=t.project(x,y,z*t.ex*.001);
  const opacity=(pr===-1||state.coverage?1:smooth(feather(x,y),.05,.86))*(1-smooth(t.tilt,68,82));
  return {name,kind,pr,px,py,opacity};
 }).filter(o=>o.opacity>.02&&o.px>0&&o.px<w&&o.py>0&&o.py<h&&(o.pr===-1||state.labels)).sort((a,b)=>a.pr-b.pr);
 const clashes=(box)=>boxes.some(b=>box[0]<b[2]&&b[0]<box[2]&&box[1]<b[3]&&b[1]<box[3]);
 const marks=[];
 for(const {name,kind,px,py,pr,opacity} of list){
  const isActive=pr===-1;
  if(!isActive&&pr>=(state.zoom<1.25?(tight?21:25):state.zoom<1.8?39:state.zoom<2.5?50:1000))continue;
  const country=kind==='country',water=kind==='water'||kind==='sea',area=kind==='area'||country||kind==='sea'||name==='Negev';
  if(!isActive&&(country&&state.zoom>3||name==='Saudi Arabia'&&state.zoom<2))continue;
  const point=!water&&!area||isActive;
  const major=primary.includes(name);
  const fs=embedded?Math.max(11,baseSize*(tight?.75:.88)+(isActive?2:0)):clamp((tight?11.5:w<1110?12.5:13.5)+(isActive?2:major?1:country?.5:-.5),11,16);
  const style=(water?'italic ':'')+(embedded?'500 ':(country||major||isActive?'700 ':'600 '))+fs+'px '+fontFamily;
  ctx.font=style;
  let label=country?name.toUpperCase().split('').join(' '):name;
  if(tight&&name==='Mediterranean Sea'&&!isActive)continue;
  const width=ctx.measureText(label).width;
  const left=preferLeft.has(name),margin=isActive?10:7,dy=fs+2;
  const west=[px-margin-width,py],east=[px+margin,py],above=[px-width/2,py-dy],below=[px-width/2,py+dy];
  const spots=left?[west,east,above,below]:[east,west,above,below];
  if(area&&!isActive)spots.unshift([px-width/2,py]);
  if(name==='Mediterranean Sea'&&!isActive)spots.splice(1);
  if(name==='Eilat'||name==='Aqaba')spots.splice(1,0,[left?px-margin-width:px+margin,py+(left?-6:6)]);
  if(name==='Gaza Strip'&&!isActive)spots.unshift(west);
  if(name==='Dead Sea'&&!isActive)spots.unshift([px+8,py+9]);
  if(point&&name!=='Aqaba'&&clashes([px-3.2,py-3.2,px+3.2,py+3.2]))continue;
  for(const [lx,ly] of spots){
   const pad=isActive?7:3;
   const box=[lx-pad,ly-fs*.61-pad,lx+width+pad,ly+fs*.61+pad];
   if(box[0]<1||box[2]>w-1||box[1]<1||box[3]>h-1||clashes(box))continue;
   boxes.push(box);
   if(point)boxes.push([px-4.5,py-4.5,px+4.5,py+4.5]);
   marks.push({opacity,px,py,lx,ly,style,point,water,isActive,width,label,fs,major,country,kind});
   break;
  }
 }
 ctx.textAlign='left';
 for(const a of marks){
  const {px,py,lx,ly,style,point,water,isActive,width,label,fs,major,country,kind}=a;
  ctx.font=style;ctx.globalAlpha=a.opacity;
  const ink=water?(colors.dark?colors.bg:colors.water):fb;
  ctx.strokeStyle=halo;ctx.lineWidth=embedded?2.8:3.4;
  if(isActive){
   ctx.beginPath();ctx.roundRect(lx-6,ly-fs*.55-4,width+12,fs*1.1+8,6);ctx.fillStyle=fb;ctx.fill();ctx.strokeStyle=halo;ctx.lineWidth=1.4;ctx.stroke();
   ctx.fillStyle=halo;
  }else{
   ctx.globalAlpha=a.opacity*(country?.90:1);
   ctx.strokeText(label,lx,ly);ctx.fillStyle=ink;
  }
  ctx.fillText(label,lx,ly);ctx.globalAlpha=a.opacity;
  if(point){
   ctx.beginPath();ctx.arc(px,py,isActive?5:tight?2.45:major?3.4:2.6,0,2*pi);
   ctx.fillStyle=isActive?colors.green:ink;ctx.fill();ctx.lineWidth=1.7;ctx.strokeStyle=halo;ctx.stroke();
  }
 }
}
let cache=null;
function render(){
 scheduled=0;
 if(!drawMap||!stage.clientWidth)return;
 active=models[state.coverage];
 const t=last=frame(),low=busy||anim||pointers.size;
 const dp=Math.min(2.5,Math.max(1.65,devicePixelRatio||1),Math.sqrt(6e6/(t.w*t.h)));
 const matches=cache&&cache.model===active&&cache.w===t.w&&cache.h===t.h&&cache.ex===t.ex&&cache.tilt===t.tilt&&cache.yaw===t.yaw;
 const scale=matches?t.k/cache.k:1;
 const dx=matches?t.ox-cache.ox*scale:0,dy=matches?t.oy-cache.oy*scale:0;
 // Apply the exact cursor-anchored transform while the next frame is pending.
 const canMove=matches&&low&&scale<2.5&&scale>.62&&(cache.full||(dx<.1&&dy<.1&&dx+t.w*scale>=t.w-.1&&dy+t.h*scale>=t.h-.1));
 const gp=low?Math.min(dp,soft?1:1.28):dp;
 function resize(cv,ratio){
  const w=Math.round(t.w*ratio),h=Math.round(t.h*ratio);
  if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h}
 }
 resize(overlay,dp);
 if(canMove){
  canvas.style.transform='matrix('+[scale,0,0,scale,dx,dy].join(',')+')';
 }else{
  canvas.style.transform='';
  resize(canvas,gp);resize(paper,dp);
  const mesh=state.coverage?active:low&&state.zoom<3&&t.tilt<65?levels.fast:low||state.zoom<2.1&&t.tilt<75?levels.normal:active;
  atmosphere(t,dp);drawMap(mesh,t);
  const full=t.tilt<=43&&[[-126,-240],[-126,240],[194,-240],[194,240]].every(([x,y])=>{
   const [a,b]=t.project(x,y,0);
   return a>=1&&a<t.w-1&&b-t.ex*t.k*t.d*2.85>=0&&b+t.base*t.k*t.d<=t.h;
  });
  cache={...t,model:active,full};
 }
 if(!embedded){
  const header=q('header');
  const bearing=q('.bearing'),angle=wrap(t.yaw);
  bearing.querySelector('.needle').style.transform='rotate('+angle+'deg)';
  bearing.setAttribute('aria-label','Reset north. Current heading '+(Math.round(-angle)+360)%360+' degrees');
  header.hidden=Math.abs(state.zoom-1)>.04||state.tilt>52||t.w<2*(q('.topbar').getBoundingClientRect().right-5)+t.k*t.span+2*Math.abs(state.dx*t.k);
  const title=state.coverage?'Israel':'Israel & Jordan';
  if(q('h1').textContent!==title)q('h1').textContent=title;
  q('.coverage').value=state.coverage;
  altitude.style.setProperty('--pct',(state.ex-1)*100/21+'%');
 }
 q('.tilt').value=Math.round(state.tilt);
 q('.degrees').textContent=Math.round(state.tilt)+'°';
 q('.tilt').style.setProperty('--pct',state.tilt/90*100+'%');
 q('.eye').setAttribute('aria-pressed',String(state.tilt===90));
 q('.view-toggle').textContent=state.tilt<.01?'3D':'2D';
 q('.view-toggle').setAttribute('aria-label',state.tilt<.01?'Switch to 3D':'Switch to 2D');
 q('.places').checked=state.labels;
 if(altitude){altitude.value=state.ex;factor.textContent=state.ex+'×';
 altitude.setAttribute('aria-valuetext',state.ex===1?'True scale':state.ex+' times')}
 q('.less').disabled=state.zoom<=.7;q('.more').disabled=state.zoom>=12;
 annotate(t,dp);
}
function refresh(){if(!scheduled)scheduled=requestAnimationFrame(render)}
function save(){
 if(!embedded||!window.openai?.setWidgetState)return;
 clearTimeout(restoreTimer);
 restoreTimer=setTimeout(()=>{window.openai.setWidgetState({modelContent:{verticalExaggeration:state.ex,labels:state.labels},privateContent:{regionView:4,...state}}).catch(()=>{})},240);
}
function updateTheme(){
 colors=palette();fontFamily=getComputedStyle(root).fontFamily;baseSize=parseFloat(getComputedStyle(root).fontSize)||14;
 refresh();
}
function applyState(raw){
 const v=raw?.privateContent;if(v?.regionView!==4)return;orbit=null;
 for(const name of ['ex','tilt','zoom','yaw','dx','dy'])if(Number.isFinite(v[name]))state[name]=v[name];
 state.ex=clamp(Math.round(state.ex),1,22);
 if(typeof v.labels==='boolean')state.labels=v.labels;
 constrain();refresh();
}
function constrain(){
 state.tilt=clamp(state.tilt,0,90);state.yaw=wrap(state.yaw);
 state.zoom=clamp(state.zoom,.7,12);
}
let targetZoom=null;
function stop(){targetZoom=null;if(anim){cancelAnimationFrame(anim);anim=0}}
function animate(goal,ms=240,anchored=false){
 stop();
 if('zoom' in goal)orbit=null;
 else if('tilt' in goal||'yaw' in goal)beginOrbit();
 const start={...state},now=performance.now();
 const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:ms;
 function step(time){
  const u=duration?clamp((time-now)/duration,0,1):1,ease=1-(1-u)**3;
  for(const key in goal)state[key]=u===1?goal[key]:start[key]+(goal[key]-start[key])*ease;
  if(anchored){
   const f=(1/state.zoom-1/start.zoom)/(1/goal.zoom-1/start.zoom);
   if(Number.isFinite(f))for(const key of ['dx','dy'])state[key]=start[key]+(goal[key]-start[key])*f;
  }
  anim=u<1?requestAnimationFrame(step):0;constrain();refresh();if(!anim){targetZoom=null;save()}
 }
 anim=requestAnimationFrame(step);
}
function live(){
 busy=true;clearTimeout(settling);settling=setTimeout(()=>{busy=false;refresh();save()},125);
 constrain();refresh();
}
function recenter(){
 clearSelection();previousTilt=defaultTilt();animate({zoom:1,tilt:defaultTilt(),yaw:0,dx:0,dy:0});
}
function clearSelection(){
 selected='';
 if(!embedded){q('.find').value='';q('.clear-find').hidden=true;q('.suggestions').hidden=true;q('.find').setAttribute('aria-expanded','false')}
}
function changeView(){
 if(state.tilt<.01)animate({tilt:previousTilt||defaultTilt()});
 else{previousTilt=state.tilt;animate({tilt:0})}
}
// Magnification changes the focal length, never the camera's position.
// The lens shift keeps the same projected terrain point under the pointer
// at every depth, including on a ridge at the lowest viewing angle.
function zoomTarget(zoom,anchor){
 const t=frame(),box=stage.getBoundingClientRect();
 const x=anchor?anchor.x-box.left-t.cx:0,y=anchor?anchor.y-box.top-t.cy:0;
 const shift=(state.zoom/zoom-1)/t.k;
 return {zoom,dx:state.dx+x*shift,dy:state.dy+y*shift};
}
function navigate(factor,anchor){
 stop();
 const goal=zoomTarget(clamp(state.zoom*factor,.7,12),anchor);
 orbit=null;Object.assign(state,goal);live();
}
function increment(factor,anchor){
 const goal=clamp((targetZoom??state.zoom)*factor,.7,12);
 animate(zoomTarget(goal,anchor),150,true);targetZoom=goal;
}
function spread(){
 const [a,b]=pointers.values();
 return !b?0:Math.hypot(a.x-b.x,a.y-b.y);
}
function connect(){
 if(altitude)altitude.oninput=()=>{state.ex=+altitude.value;live()};
 q('.places').onchange=e=>{state.labels=e.target.checked;refresh();save()};
 q('.more').onclick=()=>increment(1.6);
 q('.less').onclick=()=>increment(1/1.6);
 q('.reset').onclick=recenter;
 q('.view-toggle').onclick=changeView;
 q('.eye').onclick=()=>animate({tilt:90},390);
 if(!embedded)q('.bearing').onclick=()=>animate({yaw:0});
 q('.tilt').oninput=e=>{stop();beginOrbit();state.tilt=+e.target.value;if(state.tilt)previousTilt=state.tilt;live()};
 stage.oncontextmenu=e=>e.preventDefault();
 let tap=null,prior=null,dragStart=null,multi=false,pinch=null,cursor=null;
 stage.addEventListener('pointerleave',()=>{cursor=null});
 stage.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'&&e.button!==0)return;
  stop();
  if(!embedded){q('.suggestions').hidden=true;q('.find').blur()}
  stage.setPointerCapture(e.pointerId);
  const a={x:e.clientX,y:e.clientY};pointers.set(e.pointerId,a);
  if(pointers.size===1){
   multi=false;tap={...a,at:performance.now()};
   dragStart={x:a.x,y:a.y,downY:a.y,tilt:state.tilt,yaw:state.yaw};
  }else{
   multi=true;tap=prior=null;
   const [p,r]=pointers.values();
   pinch={x:(p.x+r.x)/2,y:(p.y+r.y)/2};
  }
  stage.classList.add('grabbing');
 });
 stage.addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse')cursor={x:e.clientX,y:e.clientY};
  if(!pointers.has(e.pointerId))return;
  const before=spread();
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(tap&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>5)tap=null;
  if(pointers.size===1&&!multi){
   beginOrbit();
   // Suppress small sideways deviations on a vertical swipe, and vice versa.
   const mx=e.clientX-dragStart.x,my=dragStart.y-e.clientY;
   const axis=(a,b)=>a*smooth(abs(a),Math.min(5,abs(b)*.07),Math.max(.001,Math.min(14,abs(b)*.19)));
   const amount=axis(my,mx)*90/clamp(stage.clientHeight*.58,190,430);
   state.tilt=clamp(dragStart.tilt+amount,0,90);
   state.yaw=dragStart.yaw-axis(mx,dragStart.downY-e.clientY)*180/clamp(stage.clientWidth*.64,248,760);
   if(state.tilt===0||state.tilt===90){dragStart.y=e.clientY;dragStart.tilt=state.tilt}
   live();
  }else if(pointers.size===2&&before>3&&spread()>3)navigate(spread()/before,pinch);
 });
 function up(e){
  if(!pointers.has(e.pointerId))return;
  pointers.delete(e.pointerId);
  if(!pointers.size){
   if(e.type==='pointerup'&&tap&&performance.now()-tap.at<400){
    if(prior&&tap.at-prior.at<370&&Math.hypot(tap.x-prior.x,tap.y-prior.y)<22){navigate(2,tap);prior=null}
    else prior=tap;
   }
   stage.classList.remove('grabbing');refresh();save();
  }
 }
 for(const evt of ['pointerup','pointercancel','lostpointercapture'])stage.addEventListener(evt,up);
 stage.addEventListener('wheel',e=>{
  e.preventDefault();if(!e.deltaY||abs(e.deltaX)>abs(e.deltaY))return;
  const rate=e.deltaMode===1?.085:e.ctrlKey?.009:.0027;
  cursor={x:e.clientX,y:e.clientY};
  navigate(Math.exp(clamp(-e.deltaY*rate,-.6,.6)),cursor);
 },{passive:false});
 root.addEventListener('keydown',e=>{
  if(['INPUT','SELECT'].includes(e.target.tagName)||e.ctrlKey||e.metaKey||e.target.closest('dialog'))return;
  if(e.key==='Home'||e.key==='0')recenter();
  else if(e.key==='+'||e.key==='=')increment(1.6,cursor);
  else if(e.key==='-')increment(1/1.6,cursor);
  else if(e.key==='ArrowLeft'||e.key==='ArrowRight')animate({yaw:state.yaw+(e.key==='ArrowRight'?-12:12)},120);
  else if(e.key==='ArrowUp'||e.key==='ArrowDown')animate({tilt:clamp(state.tilt+(e.key==='ArrowUp'?7:-7),0,90)},100);
  else return;
  e.preventDefault();
 });
 new ResizeObserver(refresh).observe(stage);
 new MutationObserver(updateTheme).observe(document.documentElement,{attributes:true,attributeFilter:['class','style','data-theme']});
 matchMedia('(prefers-color-scheme: dark)').addEventListener('change',updateTheme);
 document.fonts.ready.then(updateTheme);
 if(embedded){
  applyState(window.openai?.widgetState);
  window.addEventListener('openai:set_globals',e=>applyState(e.detail?.globals?.widgetState));
 }
}
function fallback(){
 if(soft)return;soft=true;cache=null;
 const replacement=canvas.cloneNode(false);canvas.replaceWith(replacement);canvas=replacement;
 drawMap=raster(canvas);refresh();
}
async function init(){
 const pack=payload.main,cols=pack.cols;
 const delta=new Int16Array(await unzip(pack.grid));
 for(let i=1;i<delta.length;i++)delta[i]+=delta[i-1];
 const normal=gridMesh(delta,cols,cols/256);
 levels={normal,fast:gridMesh(delta,cols,cols/128)};
 models=[embedded?normal:gridMesh(delta,cols,1)];
 if(!embedded){
  models.push(...await Promise.all([prepare(payload.near),prepare(payload.country)]));
  for(const i of [1,2]){
   const names=new Set(models[i].sites.map(a=>a[0]));
   models[i].sites=pack.sites.filter(([name])=>names.has(name)&&(i===1||!['West Bank','Golan Heights','Gaza Strip','Dead Sea'].includes(name)));
  }
 }
 await image.decode();
 try{drawMap=renderer(canvas)}catch(err){console.warn(err)}
 if(!drawMap)fallback();else canvas.addEventListener('webglcontextlost',fallback);
 connect();updateTheme();
 if(!embedded)studio();
 render();q('.loading').hidden=true;
}
init().catch(err=>{console.error(err);q('.loading').hidden=false;q('.loading').textContent='This map needs a recent browser. Try opening it in Chrome, Firefox or Safari.'});
/*__STUDIO__*/
})();
