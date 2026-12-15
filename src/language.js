const {languages,places,messages}=__TRANSLATIONS__;
let locale=0;
const tr=key=>messages[key][locale];
const placeName=name=>places[name]?.[locale]||name;
const languageKey='isarel-3d-map.language';
function setLanguage(code){
 locale=Math.max(0,languages.indexOf(code));
 const html=document.documentElement;
 html.lang=languages[locale];
 html.dir=['ar','he'].includes(html.lang)?'rtl':'ltr';
 document.title=tr('region')+' · '+tr('terrain');
 q('.language').value=html.lang;
 const fields={
  '.kicker':'terrain','.export span':'export','.eye span':'eye','.reset span':'fit',
  '.area':'area','[for=tilt]':'tilt','[for=height]':'height','.checks label':'names',
  '.about span':'info','.info h2':'info','.file h2':'file','.loading':'loading'
 };
 function write(el,key){
  const node=Array.from(el.childNodes).find(n=>n.nodeType===3&&n.textContent.trim());
  if(node)node.textContent=tr(key);
  else el.textContent=tr(key);
 }
 for(const [selector,key] of Object.entries(fields))write(q(selector),key);
 for(const [selector,keys] of [
  ['.coverage option',['all','cut','only']],['.hint span',['drag','turn','wheel']],
  ['.info p:not(.credits)',['guide','profile','lookup','relief','bounds','source']],
  ['.credits span',['credits','coordinates','projection']]
 ])root.querySelectorAll(selector).forEach((el,i)=>el.textContent=tr(keys[i]));
 for(const btn of root.querySelectorAll('[data-fmt]')){
  btn.querySelector('strong').textContent=tr(btn.dataset.fmt);
  btn.querySelector('small').textContent=tr(btn.dataset.fmt+'Note');
 }
 const labels={language:'language',find:'search','clear-find':'clear',export:'file',bearing:'north',eye:'eye',
 'view-toggle':'view',more:'more',less:'less',reset:'fit','map-controls':'settings',tilt:'tilt',height:'height',
 about:'info',close:'close','map-stage':'guide'};
 for(const [cls,key] of Object.entries(labels)){
  for(const el of root.querySelectorAll('.'+cls)){
   el.setAttribute('aria-label',tr(key));
   if(el.hasAttribute('title'))el.title=tr(key);
  }
 }
 q('.find').placeholder=tr('search');
 if(selected)q('.find').value=placeName(selected);
 q('.suggestions').hidden=true;q('.find').setAttribute('aria-expanded','false');
 refresh();
}
function setupLanguage(){
 let code=document.documentElement.lang;
 try{code=localStorage.getItem(languageKey)||code}catch{}
 setLanguage(code);
 q('.language').onchange=e=>{
  setLanguage(e.target.value);
  try{localStorage.setItem(languageKey,e.target.value)}catch{}
 };
}
