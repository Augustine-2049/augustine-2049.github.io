'use strict';

// A deterministic, stippled Gaussian mark. It is independent of the experiment frames.
function drawMark() {
  const ctx = document.getElementById('symbol').getContext('2d');
  let seed = 441;
  const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296;
  ctx.translate(89,79);
  ctx.rotate(-.53);
  for (let i=0;i<580;i++) {
    const r=Math.sqrt(-2*Math.log(1-rand())), a=rand()*2*Math.PI;
    if (r>2.45) continue;
    ctx.beginPath();
    ctx.arc(38*r*Math.cos(a),19*r*Math.sin(a),1.05+rand()*2.2,0,2*Math.PI);
    ctx.fillStyle=rand()<.73?'#116962':'#1c252b';
    ctx.fill();
  }
}
drawMark();
const $=id=>document.getElementById(id);
const methods=[['ours_raw','1 spp'],['ours_s','1 spp + S'],['3dgs_gl','3DGS']];
const viewer=$('viewer'), photo=$('photo'), frame=$('frame');
let scene=0, camera=0, selected=1, preview=null, images=[], request=0;
let scale=1, dx=0, dy=0, focusX=.5, focusY=.38, drag=null, pinned=false;
const view=()=>scenes[scene].views[camera];
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const press=(b,v)=>b.setAttribute('aria-pressed',String(v));
const focusViewer=()=>viewer.focus({preventScroll:true});
function button(parent,text,onClick) {
  const b=document.createElement('button');
  b.textContent=text;
  b.onclick=onClick;
  $(parent).appendChild(b);
  return b;
}
const sceneButtons=scenes.map((s,i)=>button('scenes',s.name,()=>load(i,0)));
const camButtons=scenes[0].views.map((v,i)=>button('cameras',i+1,()=>load(scene,i)));
const tiles=methods.map(([key,label],i)=>{
  const b=button('methods','',()=>select(i));
  b.className='tile';
  b.innerHTML='<span>'+label+'<em></em></span><canvas aria-hidden="true"></canvas>';
  b.onpointerenter=e=>{if(e.pointerType==='mouse') {preview=i; display()}};
  b.onpointerleave=()=>{preview=null;display()};
  return b;
});
function select(i) {
  selected=i;
  preview=null;
  display();
}
function display() {
  const shown=preview??selected;
  if(images.length && frame.src!==images[shown].src) frame.src=images[shown].src;
  frame.alt=scenes[scene].name+', view '+(camera+1)+', '+methods[shown][1];
  $('badge').textContent=methods[shown][1];
  tiles.forEach((b,i)=>press(b,i===selected));
}
async function load(s,c) {
  const token=++request;
  scene=s; camera=c; preview=null; images=[]; drag=null; pin(false);
  const data=view();
  sceneButtons.forEach((b,i)=>press(b,i===scene));
  camButtons.forEach((b,i)=>{press(b,i===camera); b.title=scenes[s].views[i].id});
  tiles.forEach(b=>{b.querySelector('em').textContent=''; b.querySelector('canvas').width=1});
  viewer.classList.add('loading');
  $('message').textContent='Loading '+scenes[s].name+'…';
  $('message').hidden=false;
  photo.classList.remove('inspect');
  scale=1; dx=dy=0; focusX=.5; focusY=.38;
  resize(); display();
  try {
    const batch=await Promise.all(methods.map(async ([method])=>{
      const img=new Image();
      img.src='./frames/'+scenes[s].id+'/'+data.id+'/'+method+'.png';
      await img.decode();
      if(img.naturalWidth!==data.width || img.naturalHeight!==data.height) throw Error('Frame size mismatch');
      return img;
    }));
    if(token!==request) return;
    images=batch;
    tiles.forEach((b,i)=>{
      const score=data.scores[i].toFixed(2)+' dB';
      b.querySelector('em').textContent=score;
      const label=methods[i][0]==='3dgs_gl'?'3DGS (OpenGL)':methods[i][1];
      b.title=label+' · Full-frame PSNR '+score+' · '+data.id;
      b.setAttribute('aria-label',label+', full-frame PSNR '+score);
    });
    display();
    // Source images are already decoded. A hover can change the frame while loading.
    await new Promise(resolve=>requestAnimationFrame(resolve));
    if(token!==request) return;
    $('message').hidden=true;
    viewer.classList.remove('loading');
    resize();
  } catch(error) {
    if(token!==request) return;
    $('message').textContent='Could not load this view.';
    button('message','Retry',()=>load(scene,camera));
  }
}

// Work in the native pixel grid so all three crops stay registered during pan and zoom.
function crops() {
  if(!images.length) return;
  const {width:w,height:h}=view();
  const sample=tiles[0].querySelector('canvas');
  const sw=Math.round(w*.18/scale), sh=Math.round(sw*sample.clientHeight/sample.clientWidth);
  const x=clamp(Math.round(focusX*w-sw/2),0,w-sw);
  const y=clamp(Math.round(focusY*h-sh/2),0,h-sh);
  Object.assign($('region').style,{left:(dx+x/w*photo.clientWidth*scale)+'px',top:(dy+y/h*photo.clientHeight*scale)+'px',
    width:sw/w*photo.clientWidth*scale+'px',height:sh/h*photo.clientHeight*scale+'px'});
  tiles.forEach((b,i)=>{
    const canvas=b.querySelector('canvas');
    if(canvas.width!==sw || canvas.height!==sh) { canvas.width=sw; canvas.height=sh }
    canvas.getContext('2d').drawImage(images[i],x,y,sw,sh,0,0,sw,sh);
  });
}
function transform() {
  dx=clamp(dx,photo.clientWidth*(1-scale),0);
  dy=clamp(dy,photo.clientHeight*(1-scale),0);
  frame.style.transform='translate('+dx+'px,'+dy+'px) scale('+scale+')';
  photo.classList.toggle('zoom',scale>1);
  $('less').disabled=scale===1;
  $('more').disabled=scale===5;
  $('scale').textContent=scale+'×';
  crops();
}
function resize() {
  const {width,height}=view();
  const ratio=width/height;
  const full=viewer.classList.contains('wide');
  const space=full?Math.max(190,innerHeight-$('methods').offsetHeight-viewer.querySelector('.bar').offsetHeight-$('hint').offsetHeight-45):Infinity;
  const w=Math.min(photo.parentNode.clientWidth,Math.floor(space*ratio));
  photo.style.width=w+'px';
  photo.style.height=Math.round(w/ratio)+'px';
  dx=photo.clientWidth*(.5-scale*focusX);
  dy=photo.clientHeight*(.5-scale*focusY);
  transform();
}
function zoom(next,x=photo.clientWidth/2,y=photo.clientHeight/2) {
  pin(false);
  next=clamp(next,1,5);
  focusX=(x-dx)/photo.clientWidth/scale;
  focusY=(y-dy)/photo.clientHeight/scale;
  dx=x-(x-dx)*next/scale;
  dy=y-(y-dy)*next/scale;
  scale=next;
  transform();
}
function pin(value) {
  pinned=value;
  photo.classList.toggle('pinned',value);
  $('unpin').hidden=!value;
}
$('unpin').onclick=()=>{pin(false);photo.classList.remove('inspect')};
function inspect(e) {
  const r=photo.getBoundingClientRect();
  focusX=clamp((e.clientX-r.left-dx)/r.width/scale,0,1);
  focusY=clamp((e.clientY-r.top-dy)/r.height/scale,0,1);
  photo.classList.add('inspect');
  crops();
}
photo.onpointerdown=e=>{
  focusViewer();
  if(!e.isPrimary)return;
  drag={x:e.clientX,y:e.clientY,dx,dy};
  photo.setPointerCapture(e.pointerId);
  if(!pinned)inspect(e);
};
photo.onpointermove=e=>{
  if(!e.isPrimary)return;
  if(drag && scale>1) {
    dx=drag.dx+e.clientX-drag.x;
    dy=drag.dy+e.clientY-drag.y;
    transform();
  }
  if(!pinned)inspect(e);
};
photo.onpointerup=e=>{
  if(!drag || !e.isPrimary)return;
  if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6) {
    inspect(e);
    pin(e.pointerType==='mouse'?!pinned:true);
  }
  drag=null;
};
photo.onpointercancel=photo.onlostpointercapture=()=>{drag=null};
photo.onpointerleave=e=>{if(e.pointerType==='mouse')photo.classList.remove('inspect')};
photo.ondblclick=e=>{
  const r=photo.getBoundingClientRect();
  zoom(scale===1?2:1,e.clientX-r.left,e.clientY-r.top);
};
photo.addEventListener('wheel',e=>{
  if(e.ctrlKey || !e.deltaY || (!viewer.classList.contains('wide') && document.activeElement!==viewer)) return;
  e.preventDefault();
  const r=photo.getBoundingClientRect();
  zoom(scale-Math.sign(e.deltaY),e.clientX-r.left,e.clientY-r.top);
},{passive:false});
$('more').onclick=()=>zoom(scale+1);
$('less').onclick=()=>zoom(scale-1);
$('scale').onclick=()=>{zoom(1);focusX=.5;focusY=.38;crops()};
function toggleWide() {
  const wide=viewer.classList.toggle('wide');
  press($('expand'),wide);
  $('expand').title=wide?'Close expanded viewer':'Expand viewer';
  $('expand').setAttribute('aria-label',$('expand').title);
  $('expand').querySelector('path').setAttribute('d',wide?'M5 5l14 14M19 5L5 19':'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6');
  document.querySelector('header').inert=wide;
  document.querySelectorAll('main > :not(#viewer)').forEach(el=>el.inert=wide);
  viewer.scrollTop=0;
  focusViewer();
  resize();
  if(!wide) viewer.scrollIntoView({block:'nearest'});
}
$('expand').onclick=toggleWide;
window.addEventListener('resize',resize);
document.addEventListener('keydown',e=>{
  if(e.target.tagName==="INPUT" || e.altKey||e.ctrlKey||e.metaKey)return;
  const r=viewer.getBoundingClientRect();
  if(r.bottom<0 || r.top>innerHeight)return;
  if(e.key==='Escape'&&viewer.classList.contains('wide'))toggleWide();
  else if(e.key==='Escape'&&pinned)$('unpin').click();
  else if(['1','2','3'].includes(e.key))select(Number(e.key)-1);
  else if(e.key==='ArrowRight'||e.key==='ArrowLeft') {
    e.preventDefault();
    select((selected+(e.key==='ArrowRight'?1:2))%3);
  }
});
$('copy').onclick=async()=>{
  const text=$('bib').textContent;
  try {
    await navigator.clipboard.writeText(text);
    $('copy').textContent='Copied';
  } catch {
    const range=document.createRange();
    range.selectNodeContents($('bib'));
    const sel=window.getSelection();
    sel.removeAllRanges(); sel.addRange(range);
    $('copy').textContent=document.execCommand('copy')?'Copied':'Select and copy';
  }
  setTimeout(()=>$('copy').textContent='Copy citation',2200);
};
load(0,0);
