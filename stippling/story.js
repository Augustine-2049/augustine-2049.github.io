'use strict';
(() => {
 const id = s => document.getElementById(s);
 id('wipe').oninput = e => id('split').style.setProperty('--cut', e.target.value + '%');
 // Exclusive prefix sum for point jobs, stable compaction for quad jobs.
 const counts=[0,2,1,0,3,0],offsets=[];
 let total=0,selected=4;
 function add(parent,g,label,aria){
   const button=document.createElement('button');
   button.className=counts[g]?'blue':'rose';
   button.dataset.g=g;button.textContent=label;
   button.setAttribute('aria-label',aria);
   button.onclick=()=>select(g);
   id(parent).append(button);
   return button;
 }
 counts.forEach((n,g)=>{
   offsets.push(total);
   const btn=add('gaussians',g,'G'+g,'Trace Gaussian '+g);
   const dot=document.createElement('i');
   dot.style.cssText='--angle:'+[-28,34,-5,65,-32,16][g]+'deg;--size:'+ [94,65,51,86,78,99][g]+'%';
   btn.prepend(dot);
   add('gids',g,'G'+g,'Select Gaussian '+g);
   add('routes',g,n?0:1,'G'+g+' goes to the '+(n?'primitive':'fragment')+' stream');
   add('amounts',g,n||'–','G'+g+' produces '+n+' points');
   add('prefix',g,total,'G'+g+' prefix sum '+total);
   if(!n){
     add('quads',g,'G'+g,'Fragment stream, Gaussian '+g);
     add('quadOwners',g,'G'+g,'Fragment stream, Gaussian '+g);
   }
   total+=n;
 });
 // Use upper_bound to skip equal offsets for Gaussians on the fragment path.
 for(let i=0;i<total;i++){
   let lo=0,hi=offsets.length;
   while(lo<hi){
     const mid=(lo+hi)>>1;
     if(offsets[mid]<=i)lo=mid+1;
     else hi=mid;
   }
   const g=lo-1,description='Sample '+i+' from Gaussian '+g;
   add('points',g,i,description);
   add('pointOwners',g,'G'+g,description);
 }
 function select(g){
   selected=g;
   const start=offsets[g],n=counts[g];
   const message=n?'G'+g+' goes to the primitive stream. '+(n===1?'One thread draws sample '+start+'.':n+' threads draw samples '+start+'–'+(start+n-1)+'.'):
     'G'+g+' goes to the fragment stream. The GPU tests each fragment in its footprint.';
   id('explain').textContent=message;
   for(const el of id('work').querySelectorAll('[data-g]')){
     const active=Number(el.dataset.g)===g;
     el.classList.toggle('active',active);
     if(el.tagName==='BUTTON')el.setAttribute('aria-pressed',active);
   }
 }
 function connect(){
   const svg=id('wires'),origin=svg.getBoundingClientRect();
   svg.replaceChildren();
   const pos=(el,top)=>{
     const r=el.getBoundingClientRect();
     return [r.x+r.width/2-origin.x,(top?r.top:r.bottom)-origin.y+(top?-2:2)];
   };
   function link(a,b,color,g){
     const [x,y]=pos(a,false),[u,v]=pos(b,true),mid=(y+v)/2;
     const path=document.createElementNS('http://www.w3.org/2000/svg','path');
     path.setAttribute('d','M'+x+' '+y+' C'+x+' '+mid+' '+u+' '+mid+' '+u+' '+v);
     path.setAttribute('class',color);
     if(g!==undefined)path.dataset.g=g;
     svg.append(path);
   }
   for(const job of document.querySelectorAll('.lanes button')){
     const g=Number(job.dataset.g);
     link(id('gaussians').children[g],job,counts[g]?'blue':'rose',g);
   }
   for(const lane of document.querySelectorAll('.lanes>div'))link(lane,id('merge'),'join');
   // Mark the first point of each nonempty interval.
   const arrows=id('jumps'),box=arrows.getBoundingClientRect();
   arrows.replaceChildren();
   function center(btn){
     const r=btn.getBoundingClientRect();
     return r.left+r.width/2-box.left;
   }
   offsets.forEach((offset,g)=>{
     if(!counts[g])return;
     const x=center(id('prefix').children[g+1]);
     const u=center(id('pointOwners').children[offset+1]);
     const y=box.height-2,mid=box.height/2;
     const path=document.createElementNS('http://www.w3.org/2000/svg','path');
     path.setAttribute('d','M'+x+' 2 V'+mid+' H'+u+' V'+y+' m-3 -4 l3 4 3 -4');
     path.dataset.g=g;
     arrows.append(path);
   });
   select(selected);
 }
 new ResizeObserver(connect).observe(id('dispatch'));
 new ResizeObserver(connect).observe(id('jumps'));
 connect();
})();

// Keep the selected descriptor when changing scenes. A compact composite
// covers the initial view. Only fetch a full-resolution field on request.
(() => {
 const maps=document.getElementById('maps');
 const tag=document.getElementById('channelTag');
 const channels=[...document.querySelectorAll('#channels button')];
 const scenes=[...document.querySelectorAll('#mapScenes button')];
 const labels={teaser:'RGB · 1 spp',rgb:'RGB',alpha:'Alpha · α',maha:'Squared Mahalanobis distance · δ²',
   opacity:'Opacity · o',q00:'Conic x · xx',q01:'Conic y · xy',
   q11:'Conic z · yy',depth:'Inverse depth · z⁻¹'};
 let current=document.getElementById('mapImage');
 let scene=scenes[0],channel=channels[0],request=0;
 const mark=(group,choice)=>group.forEach(button=>button.setAttribute('aria-pressed',String(button===choice)));
 async function show(){
   const id=++request;
   const key=channel.dataset.view,name=scene.dataset.scene;
   mark(scenes,scene);
   mark(channels,channel);
   const next=new Image();
   next.id='mapImage';
   next.alt=scene.textContent+' at 1 spp, '+(key==='teaser'?'RGB above the diagonal and five descriptor channels below':labels[key]);
   next.src='./observation/'+(name==='drjohnson'?'':name+'/')+(key==='teaser'?'teaser.webp':key+'.png');
   maps.setAttribute('aria-busy','true');
   try{
     await next.decode();
     if(id!==request)return;
     current.replaceWith(next);
     current=next;
     maps.dataset.view=key;
     maps.dataset.scene=name;
     tag.textContent=labels[key];
   }catch{
     if(id!==request)return;
     scene=scenes.find(b=>b.dataset.scene===maps.dataset.scene);
     channel=channels.find(b=>b.dataset.view===maps.dataset.view);
     mark(scenes,scene);
     mark(channels,channel);
     tag.textContent='Could not load the selected view';
   }finally{
     if(id===request)maps.removeAttribute('aria-busy');
   }
 }
 for(const button of channels)button.onclick=()=>{channel=button;show()};
 for(const button of scenes)button.onclick=()=>{scene=button;show()};
})();

// Each still matches the first frame of its continuous camera path.
// Forward and return frames are rendered in order with separate histories.
// One video keeps the six views and the three warped inputs in sync.
(() => {
 const id=s=>document.getElementById(s);
 const group=id('temporal'),split=id('split'),wipe=id('wipe'),error=id('temporalError');
 const scenes=[...id('temporalScenes').children],methods=[...id('compareMethods').children];
 const samples=[...id('compareSamples').children],play=id('playClip'),time=id('clipTime');
 const scrub=time.querySelector('input'),back=time.querySelector('button');
 const files=['current-small.png','t1-small.png','t2-small.png','t3-small.png','output-small.png','output.png'];
 const names={raw:'Raw',gps:'GPS',ss:'SS'};
 let selected={scene:'stump',method:'raw',spp:4},desired=selected;
 let ticket=0,video=null,playing=false,visible=true,frameHandle;
 const sceneTab=scene=>scenes.find(b=>b.dataset.scene===scene);
 const nameOf=scene=>sceneTab(scene).textContent;
 let fps;
 const mark=(buttons,key,value)=>buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset[key]===String(value))));
 const leftTitle=({method,spp})=>method==='raw'?'Raw · 1 spp':names[method]+' · '+spp+' spp + TAA';
 function showSelection(){
   const {scene,method,spp}=selected;
   group.dataset.scene=scene;
   mark(scenes,'scene',scene);
   mark(methods,'method',method);
   mark(samples,'spp',spp);
   id('compareSamples').hidden=method==='raw';
   const note=id('sampleNote');
   note.hidden=method==='raw' || spp!==4;
   note.textContent=note.hidden?'':method==='gps'
     ?' · GPS uses 2 × 2 supersampling for 4 spp.'
     :' · We extend SS to apply TAA after the 4× MSAA resolve.';
   split.querySelector('.left').textContent=leftTitle(selected);
   wipe.setAttribute('aria-label','Fraction of the '+nameOf(scene)+' image showing '+leftTitle(selected));
   group.querySelector('.rebuild').setAttribute('aria-label',nameOf(scene)+', current and three reprojected observations with the output of network S');
 }
 function report(message){
   error.hidden=!message;
   error.textContent=message;
 }
 function loading(busy){
   if(busy)group.setAttribute('aria-busy','true');
   else group.removeAttribute('aria-busy');
   play.disabled=busy && !video;
 }
 async function still(choice){
   const request=++ticket;
   desired=choice;
   const {scene,method,spp}=choice;
   const base='./history/'+scene+'/';
   const left=method==='raw'?'current.png':method+'_'+spp+'spp_taa.webp';
   const images=[...group.querySelectorAll('img')];
   const sources=[...files,left];
   loading(true);
   report('');
   try{
     const decoded=await Promise.all(images.map(async (img,i)=>{
       if(img.getAttribute('src')===base+sources[i])return img;
       const next=new Image();
       next.alt=i===6?nameOf(scene)+' '+leftTitle(choice):i===5?nameOf(scene)+' reconstructed by network S':img.alt;
       next.src=base+sources[i];
       await next.decode();
       return next;
     }));
     if(request!==ticket)return;
     const resume=playing && scene!==selected.scene;
     stop();
     images.forEach((img,i)=>{if(img!==decoded[i])img.replaceWith(decoded[i])});
     selected=choice;
     showSelection();
     if(resume)start();
   }catch{
     if(request!==ticket)return;
     desired=selected;
     report('Could not load the comparison. Select it again to retry.');
   }finally{
     if(request===ticket)loading(false);
   }
 }
 const views=[...group.querySelectorAll('img')].map((img,i)=>{
   const canvas=document.createElement('canvas');
   canvas.setAttribute('aria-hidden','true');
   if(i<5)img.after(canvas);
   else split.insertBefore(canvas,split.querySelector('.left'));
   return canvas.getContext('2d',{alpha:false});
 });
 function draw(seconds=video?.currentTime){
   if(!video || video.readyState<2)return;
   const w=video.videoWidth/3,h=(video.videoHeight-176)/2;
   const thumbH=Math.round(256*split.querySelector('img').naturalHeight/split.querySelector('img').naturalWidth)||Math.round(256*h/w);
   const {method,spp}=selected;
   const left=method==='raw'?0:(method==='gps'?1:2)+(spp===4?3:0);
   // Rows: raw / GPS 1 / SS 1, S / GPS 4 / SS 4. Bottom strip: t-1, t-2, t-3.
   [0,-1,-2,-3,3,3,left].forEach((tile,i)=>{
     const ctx=views[i],canvas=ctx.canvas;
     const x=tile<0?(-tile-1)*256:tile%3*w,y=tile<0?2*h:Math.floor(tile/3)*h;
     const width=tile<0?256:w,height=tile<0?thumbH:h;
     const dw=i<5?256:w,dh=i<5?thumbH:h;
     if(canvas.width!==dw || canvas.height!==dh){canvas.width=dw;canvas.height=dh}
     ctx.drawImage(video,x,y,width,height,0,0,dw,dh);
   });
   if(!video.seeking)scrub.value=Math.min(Number(scrub.max),Math.floor(seconds*fps+1e-4));
   group.classList.add('motion');
   time.hidden=false;
 }
 function setPlay(active){
   playing=active;
   const label=active?'Pause':'Play';
   play.querySelector('span').textContent=label;
   play.querySelector('path').setAttribute('d',active?'M4 3h4v14H4zM12 3h4v14h-4z':'M5 3v14l11-7z');
   play.setAttribute('aria-label',label+' comparison');
 }
 function cancelFrame(){
   if(frameHandle===undefined)return;
   if(video?.cancelVideoFrameCallback)video.cancelVideoFrameCallback(frameHandle);
   else cancelAnimationFrame(frameHandle);
   frameHandle=undefined;
 }
 function schedule(){
   cancelFrame();
   if(!video || video.paused)return;
   const next=(_,frame)=>{frameHandle=undefined;draw(frame?.mediaTime);schedule()};
   frameHandle=video.requestVideoFrameCallback ? video.requestVideoFrameCallback(next) : requestAnimationFrame(next);
 }
 function stop(){
   if(!video)return;
   cancelFrame();
   const old=video;
   video=null;
   old.pause();
   old.removeAttribute('src');
   old.load();
   group.classList.remove('motion');
   setPlay(false);
   time.hidden=true;
   play.removeAttribute('aria-busy');
 }
 function failed(clip){
   if(video!==clip)return;
   stop();
   const restore=still(selected),request=ticket;
   restore.then(()=>{
     if(request===ticket && error.hidden)report('Video unavailable. You can still compare individual images.');
   });
 }
 function sync(){
   const clip=video;
   if(!clip)return;
   if(!playing || !visible || document.hidden){
     clip.pause();cancelFrame();
   }else{
     clip.play().catch(e=>{if(e.name!=='AbortError')failed(clip)});
   }
 }
 function start(){
   const clip=document.createElement('video');
   fps=Number(sceneTab(selected.scene).dataset.fps);
   video=clip;
   clip.muted=true;
   clip.loop=true;
   clip.playsInline=true;
   clip.onloadedmetadata=()=>{
     if(video===clip)scrub.max=Math.round(clip.duration*fps)-1;
   };
   play.setAttribute('aria-busy','true');
   clip.onplaying=()=>{
     if(video!==clip)return;
     play.removeAttribute('aria-busy');
     draw();schedule();
   };
   clip.onseeked=()=>{if(video===clip)draw()};
   clip.onerror=()=>failed(clip);
   clip.src='./history/'+selected.scene+'/loop.mp4';
   setPlay(true);
   sync();
 }
 function choose(patch){
   desired={...desired,...patch};
   if(!video || desired.scene!==selected.scene){still(desired);return}
   ++ticket;
   loading(false);
   selected=desired;
   draw();showSelection();
 }
 for(const b of scenes)b.onclick=()=>{
   if(b.dataset.scene===selected.scene && video){choose({scene:selected.scene});return}
   still({...desired,scene:b.dataset.scene});
 };
 for(const b of methods)b.onclick=()=>choose({method:b.dataset.method});
 for(const b of samples)b.onclick=()=>choose({spp:Number(b.dataset.spp)});
 play.onclick=()=>{
   report('');
   if(!video){
     start();
   }else if(!group.classList.contains('motion')){
     stop();still(selected);
   }else{
     setPlay(!playing);sync();
   }
 };
 scrub.oninput=()=>{
   if(!video)return;
   setPlay(false);sync();
   video.currentTime=(scrub.valueAsNumber+.1)/fps;
 };
 back.onclick=()=>still(selected);
 new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;sync()}).observe(split);
 document.addEventListener('visibilitychange',sync);
})();

// Mobile Pipeline Profiling (a–c). Totals, FPS and in-bar labels are
// transcribed from the paper. Segment weights preserve the PDF bar geometry.
(() => {
 const data={
   Train:   [[42.41,'23.6',[2.08278,29.35223,38.12950],['17.9','23.2']],
             [19.79,'50.5',[1.00203,10.48633,20.85506],['','12.7']]],
   Counter: [[45.10,'22.2',[1.77327,27.08696,31.94974],['20.1','23.7']],
             [22.30,'44.8',[0.77411,12.16930,17.08307],['','12.7']]],
   Bonsai:  [[41.75,'24.0',[1.80496,26.06602,34.62172],['17.4','23.1']],
             [19.49,'51.3',[0.84067,9.55960,18.69626],['','12.5']]]
 };
 const buttons=document.querySelectorAll('#profiling button');
 const bars=document.getElementById('profileBars');
 function show(button){
   for(const option of buttons)option.setAttribute('aria-pressed',String(button===option));
   const name=button.textContent;
   bars.innerHTML=data[name].map(([ms,fps,weights,labels],i)=>{
     const stage=i?'overlap':'recon';
     const mode=i?'GPU–NPU':'GPU-only';
     return `<div class="profileRow">
       <span>${mode}</span>
       <div class="duration" style="width:${ms/46*100}%">
         <i class="other" style="flex:${weights[0]}"></i>
         <i class="rendering" style="flex:${weights[1]}">${labels[0]}</i>
         <i class="${stage}" style="flex:${weights[2]}">${labels[1]}</i>
       </div>
       <strong>${ms.toFixed(2)} ms</strong><small>${fps} FPS</small>
     </div>`;
   }).join('');
 }
 for(const button of buttons)button.onclick=()=>show(button);
 show(buttons[0]);
})();

(() => {
 function compare(id,paths,change){
   const group=document.getElementById(id);
   const tabs=[...group.querySelectorAll('button')], check=group.querySelector('input[type=checkbox]');
   const view=group.querySelector('.compareView'),slider=view.querySelector('input');
   const status=document.createElement('span');
   status.setAttribute('role','status');
   group.append(status);
   let selected=0,ticket=0;
   slider.oninput=()=>view.style.setProperty('--cut',slider.value+'%');
   async function select(i){
     const request=++ticket, name=tabs[i].textContent, flat=check?.checked;
     const files=paths(name.toLowerCase(),flat);
     group.setAttribute('aria-busy','true');
     try {
       const images=await Promise.all(files.map(async ([src,label])=>{
         const img=new Image();
         img.src=src;img.alt=name+' '+label;
         await img.decode();return img;
       }));
       if(request!==ticket)return;
       view.querySelectorAll('img').forEach((img,j)=>img.replaceWith(images[j]));
       selected=i;
       tabs.forEach((b,j)=>b.setAttribute('aria-pressed',String(j===i)));
       if(change)change(group,i);
       status.textContent='';
     }catch{
       if(request!==ticket)return;
       if(check)check.checked=view.querySelector('img').src.includes('_flat');
       status.textContent='Could not load this view. Select a scene to retry.';
     }finally{
       if(request===ticket)group.removeAttribute('aria-busy');
     }
   }
   tabs.forEach((button,i)=>button.onclick=()=>select(i));
   if(check)check.onchange=()=>select(selected);
 }
 compare('visibleRoutes',(s,flat)=>[
   ['./routing/'+s+'-route_colors'+(flat?'_flat':'')+'.png','visible samples by stream'],
   ['./routing/'+s+'-hybrid.png','at 1 spp']
 ],(group,i)=>{
   const [p,f]=i?[832359,1153509]:[878425,1173756];
   const [point,fragment]=group.querySelectorAll('figcaption b');
   point.textContent='Point '+(100*p/(p+f)).toFixed(1)+'%';
   fragment.textContent='Fragment '+(100*f/(p+f)).toFixed(1)+'%';
 });
 compare('unseen',s=>[
   ['./unseen/'+s+'-ours_s.png','reconstructed by the shared S network'],
   ['./unseen/'+s+'-raw_1spp.png','at 1 spp']
 ]);
 // GPS, SS, hybrid at 1 spp. Dataset rows use the paper's mobile table.
 const fps={
   "Mip-NeRF 360": [43.02, 37.17, 66.74],
   "Tanks and Temples": [46.86, 43.31, 82.22],
   "Deep Blending": [39.63, 43.33, 77.53]
 };
 const menu=document.querySelector('#samplingSpeed select');
 function renderSpeed(){
   document.getElementById('samplingBars').innerHTML=fps[menu.value].map((v,i)=>
     '<div class="barline"><span>'+['GPS','SS','Hybrid'][i]+'</span><div><i style="width:'+v+'%"></i></div><b>'+v.toFixed(2)+' FPS</b></div>'
   ).join('');
 }
 menu.onchange=renderSpeed;
 renderSpeed();
})();
