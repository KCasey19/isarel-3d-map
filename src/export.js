function studio(){
 const dialogs=[q('.file'),q('.info')];
 for(const dialog of dialogs){
  dialog.querySelector('.close').onclick=()=>dialog.close();
  dialog.addEventListener('click',e=>{
   const b=dialog.getBoundingClientRect();
   if(e.target===dialog&&(e.clientX<b.x||e.clientX>b.right||e.clientY<b.y||e.clientY>b.bottom))dialog.close();
  });
 }
 const feedback=q('.result');
 q('.export').onclick=()=>{
  stop();busy=false;render();
  feedback.textContent='';
  q('.description').textContent=[q('.coverage').selectedOptions[0].textContent,tr('height')+' '+state.ex+'×'].join(' · ');
  dialogs[0].showModal();
 };
 q('.about').onclick=()=>dialogs[1].showModal();
 const panel=q('.map-controls'),find=q('.find'),suggestions=q('.suggestions'),clear=q('.clear-find');
 function setOpen(open){
  panel.setAttribute('aria-expanded',String(open));refresh();
 }
 panel.onclick=()=>setOpen(panel.getAttribute('aria-expanded')!=='true');
 q('.coverage').onchange=e=>{state.coverage=+e.target.value;stop();setOpen(false);clearSelection();orbit=null;state.dx=state.dy=0;state.zoom=1;refresh()};
 let options=[],cursor=-1;
 function closeSearch(){suggestions.hidden=true;find.setAttribute('aria-expanded','false');find.removeAttribute('aria-activedescendant')}
 function choose(site){
  stop();closeSearch();setOpen(false);find.blur();state.coverage=0;
  const [name,x,y,z,kind]=site;
  selected=name;find.value=placeName(name);clear.hidden=false;
  // Place lookup highlights a result without translating the terrain.
  animate({zoom:1,dx:0,dy:0,yaw:0,tilt:Math.min(state.tilt,defaultTilt())},270);
 }
 const aliases={'Sea of Galilee':'Kinneret Lake Tiberias','Tel Aviv':'Tel Aviv Yafo Jaffa','Jerusalem':'Yerushalayim Al Quds','Beersheba':'Beer Sheva','Gaza Strip':'Palestine','West Bank':'Palestine','Amman':'Ammān','Acre':'Akko','As-Salt':'Salt','Karak':'Al Karak','Dead Sea':'Salt Sea Yam HaMelah','Jordan Valley':'Jordan River'};
 const clean=s=>s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u0591-\u05c7\u0640\u064b-\u065f]/gu,'').normalize('NFC').replace(/[^\p{L}\p{N}]/gu,'');
 function results(){
  const term=clean(find.value);
  const favorites=['Amman','Dead Sea','Jerusalem','Petra','Sea of Galilee','Tel Aviv','Aqaba'];
  options=term?models[0].sites.filter(([n])=>[...places[n],aliases[n]||''].some(word=>clean(word).includes(term))).sort((a,b)=>Number(clean(placeName(b[0])).startsWith(term))-Number(clean(placeName(a[0])).startsWith(term))||placeName(a[0]).localeCompare(placeName(b[0]),languages[locale])).slice(0,8):favorites.map(n=>models[0].sites.find(x=>x[0]===n));
  cursor=-1;suggestions.replaceChildren();clear.hidden=!find.value;
  for(const [i,place] of options.entries()){
   const btn=document.createElement('button');btn.type='button';btn.id='match-'+i;btn.setAttribute('role','option');
   btn.setAttribute('aria-selected','false');btn.textContent=placeName(place[0]);btn.onclick=()=>choose(place);suggestions.appendChild(btn);
  }
  if(!options.length){const p=document.createElement('p');p.textContent=tr('empty');suggestions.append(p)}
  suggestions.hidden=false;find.setAttribute('aria-expanded','true');find.removeAttribute('aria-activedescendant');
 }
 find.onfocus=()=>{find.select();results()};
 find.oninput=results;
 find.onclick=()=>{if(suggestions.hidden)results()};
 clear.onclick=()=>{clearSelection();closeSearch();refresh();find.blur()};
 find.onkeydown=e=>{
  if(e.key==='Escape'){closeSearch();find.blur();return}
  if(e.key==='Enter'&&options.length){e.preventDefault();choose(options[Math.max(0,cursor)]);return}
  if(['ArrowDown','ArrowUp'].includes(e.key)&&options.length){
   e.preventDefault();
   cursor=e.key==='ArrowDown'?(cursor+1)%options.length:cursor<=0?options.length-1:cursor-1;
   Array.from(suggestions.children).forEach((b,i)=>b.setAttribute('aria-selected',String(i===cursor)));
   const focused=suggestions.children[cursor];find.setAttribute('aria-activedescendant',focused.id);
   focused.scrollIntoView({block:'nearest'});
  }
 };
 root.addEventListener('pointerdown',e=>{
  if(!e.target.closest('.finder'))closeSearch();
  if(panel.getAttribute('aria-expanded')==='true'&&!e.target.closest('.settings,.map-controls'))setOpen(false);
 },true);
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){setOpen(false);closeSearch()}
  if(e.key==='/'&&e.target!==find&&!q('dialog[open]')){e.preventDefault();find.focus()}
 });
 const buttons=Array.from(root.querySelectorAll('[data-fmt]'));
 for(const btn of buttons)btn.onclick=async()=>{
  buttons.forEach(b=>b.disabled=true);feedback.textContent=tr('preparing');
  try{
   await new Promise(done=>setTimeout(done,28));
   const format=btn.dataset.fmt;
   let blob;
   if(format==='html'){
    const doc=document.documentElement.cloneNode(true);
    doc.querySelectorAll('dialog').forEach(el=>el.removeAttribute('open'));
    doc.querySelectorAll('[data-fmt]').forEach(el=>el.removeAttribute('disabled'));
    doc.querySelector('.result').textContent='';
    doc.querySelector('.suggestions').replaceChildren();
    doc.querySelector('.suggestions').hidden=true;
    doc.querySelector('.clear-find').hidden=true;
    doc.querySelector('.map-controls').setAttribute('aria-expanded','false');
    doc.querySelector('.loading').removeAttribute('hidden');
    doc.querySelectorAll('canvas').forEach(el=>{el.removeAttribute('width');el.removeAttribute('height')});
    blob=new Blob(['<!doctype html>',doc.outerHTML],{type:'text/html;charset=utf-8'});
   }else if(format==='png'){
    const pic=document.createElement('canvas');pic.width=canvas.width;pic.height=canvas.height;
    const context=pic.getContext('2d');
    for(const layer of [canvas,overlay])context.drawImage(layer,0,0,pic.width,pic.height);
    blob=await new Promise(done=>pic.toBlob(done,'image/png'));
   }else blob=format==='glb'?glb(active,last):stl(active,last);
   if(!blob||!blob.size)throw Error('Export is empty');
   const link=document.createElement('a');link.href=URL.createObjectURL(blob);
   link.download='Israel-3D'+(format==='html'?'':'-'+state.ex+'x'+(['-regional','-cutout','-israel'][state.coverage]))+'.'+format;
   document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
   feedback.textContent=tr('ready')+' · '+(blob.size/1048576).toFixed(1)+' MB';
  }catch(error){feedback.textContent=tr('failed');console.error(error)}
  finally{buttons.forEach(b=>b.disabled=false)}
 };
}
function sizing(mesh){
 let lo=Infinity,hi=-Infinity;
 for(const id of mesh.ring){const y=mesh.v[id*7+1];lo=Math.min(lo,y);hi=Math.max(hi,y)}
 return 180/(hi-lo);
}
function stl(mesh,t){
 const {v,ring,faces,bottom,n,count}=mesh,scale=sizing(mesh);
 const total=faces.length/3+2*n+bottom.length/3;
 const data=new DataView(new ArrayBuffer(84+50*total));
 const text=new TextEncoder().encode('Israel terrain | '+t.ex+'x | millimetres | USGS / Mapzen / Natural Earth');
 new Uint8Array(data.buffer,0,80).set(text);data.setUint32(80,total,true);
 const xyz=new Float32Array((count+n)*3);
 for(let i=0;i<count+n;i++){
  const k=7*(i<count?i:ring[i-count]);
  xyz[3*i]=v[k]*scale;xyz[3*i+1]=-v[k+1]*scale;xyz[3*i+2]=i<count?(v[k+2]*t.ex+t.base)*scale:0;
 }
 let off=84;
 function write(x){data.setFloat32(off,x,true);off+=4}
 function triangle(a,b,c){
  a*=3;b*=3;c*=3;
  const ax=xyz[a],ay=xyz[a+1],az=xyz[a+2];
  const ux=xyz[b]-ax,uy=xyz[b+1]-ay,uz=xyz[b+2]-az,vx=xyz[c]-ax,vy=xyz[c+1]-ay,vz=xyz[c+2]-az;
  const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,m=Math.hypot(nx,ny,nz)||1;
  write(nx/m);write(ny/m);write(nz/m);
  write(ax);write(ay);write(az);
  write(xyz[b]);write(xyz[b+1]);write(xyz[b+2]);
  write(xyz[c]);write(xyz[c+1]);write(xyz[c+2]);
  off+=2;
 }
 for(let i=0;i<faces.length;i+=3)triangle(faces[i],faces[i+2],faces[i+1]);
 for(let a=0;a<n;a++){const b=(a+1)%n;triangle(ring[a],ring[b],count+b);triangle(count+b,count+a,ring[a])}
 for(let i=0;i<bottom.length;i+=3)triangle(count+bottom[i],count+bottom[i+1],count+bottom[i+2]);
 return new Blob([data],{type:'model/stl'});
}
function glb(mesh,t){
 const {v,f,count,faces,bottom}=mesh,scale=sizing(mesh)*.001;
 const attrs={version:'2.0',generator:'Israel 3D terrain map',copyright:'Elevation from USGS via Mapzen. Vegetation from NASA MODIS. Boundaries from Natural Earth.'};
 const g={asset:attrs,scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'Israel relief '+t.ex+'x'}],
  meshes:[{primitives:[],extras:{verticalExaggeration:t.ex,mapArea:state.coverage,north:'-Z',projection:'Azimuthal equidistant at 31.45 N, 35 E'}}],
  accessors:[],bufferViews:[],buffers:[],images:[],textures:[{source:0}],extensionsUsed:['KHR_materials_unlit'],materials:[]};
 const chunks=[];let length=0;
 function add(data,target){
  const n=data.byteLength,idx=g.bufferViews.length;
  g.bufferViews.push({buffer:0,byteLength:n,byteOffset:length,target});chunks.push(data);
  length+=n;
  if(n%4){chunks.push(new Uint8Array(4-n%4));length+=4-n%4}
  return idx;
 }
 function accessor(data,n,type,target,min,max){
  const id=g.accessors.length;
  g.accessors.push({bufferView:add(data,target),componentType:data instanceof Float32Array?5126:5125,count:n,type,min,max});return id;
 }
 for(let j=0;j<2;j++){
  const start=j?count:0,end=j?v.length/7:count,num=end-start,channels=j?3:2;
  const pos=new Float32Array(num*3),aux=new Float32Array(num*channels);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<num;i++){
   const k=7*(start+i);pos[3*i]=v[k]*scale;pos[3*i+1]=(v[k+2]*t.ex+(1-v[k+3])*t.base)*scale;pos[3*i+2]=v[k+1]*scale;
   for(let c=0;c<3;c++){const z=pos[3*i+c];min[c]=Math.min(min[c],z);max[c]=Math.max(max[c],z)}
   if(!j){aux[i*2]=(v[k]+126)/320;aux[i*2+1]=(v[k+1]+240)/480}
   else for(let c=0;c<3;c++)aux[3*i+c]=Math.pow(clamp(v[k+4+c],0,1),2.2);
  }
  const indices=j?f.slice(faces.length):faces.slice();
  for(let r=0;r<indices.length;r+=3){
    const a=indices[r]-start,b=indices[r+1]-start,c=indices[r+2]-start;
    const flip=!j||r>=indices.length-bottom.length;
    indices[r]=a;indices[r+1]=flip?c:b;indices[r+2]=flip?b:c;
  }
  const attributes={POSITION:accessor(pos,num,'VEC3',34962,min,max)};
  attributes[j?'COLOR_0':'TEXCOORD_0']=accessor(aux,num,j?'VEC3':'VEC2',34962);
  const pbr={metallicFactor:0,roughnessFactor:.95};if(!j)pbr.baseColorTexture={index:0};
  g.materials.push({name:j?'Cut edge':'Shaded relief',pbrMetallicRoughness:pbr,extensions:{KHR_materials_unlit:{}}});
  g.meshes[0].primitives.push({attributes,indices:accessor(indices,indices.length,'SCALAR',34963),material:j});
 }
 g.images.push({bufferView:add(bytes(image.src.split(',')[1])),mimeType:'image/jpeg'});
 g.buffers.push({byteLength:length});
 let json=JSON.stringify(g);while(json.length%4)json+=' ';
 const meta=new TextEncoder().encode(json);
 return new Blob([new Uint32Array([0x46546c67,2,28+meta.length+length,meta.length,0x4e4f534a]),meta,new Uint32Array([length,0x004e4942]),...chunks],{type:'model/gltf-binary'});
}
