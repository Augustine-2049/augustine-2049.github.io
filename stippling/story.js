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

// Publish a whole capture together, including both sides of the wipe.
// A slower, previously requested scene must never overwrite a newer one.
(() => {
 const group=document.getElementById('temporal');
 const buttons=[...document.querySelectorAll('#temporalScenes button')];
 const wipe=document.getElementById('wipe');
 const error=document.getElementById('temporalError');
 const label=', current and three reprojected observations with the output of network S';
 let requested=0;
 async function change(button){
   const ticket=++requested;
   const scene=button.dataset.scene,name=button.textContent;
   group.setAttribute('aria-busy','true');
   error.hidden=true;
   const images=[...group.querySelectorAll('img')];
   try{
     const next=await Promise.all(images.map(async image=>{
       const copy=new Image();
       copy.alt=image.closest('#split') ? (image.src.endsWith('/current.png')?name+' at 1 spp':name+' reconstructed by network S') : image.alt;
       copy.src='./history/'+scene+'/'+image.getAttribute('src').split('/').pop();
       await copy.decode();
       return copy;
     }));
     if(ticket!==requested)return;

     images.forEach((image,i)=>image.replaceWith(next[i]));
     group.dataset.scene=scene;
     group.querySelector('.rebuild').setAttribute('aria-label',name+label);
     wipe.setAttribute('aria-label','Fraction of the '+name+' image showing raw 1 spp');
     for(const option of buttons)option.setAttribute('aria-pressed',String(option===button));
   }catch{
     if(ticket!==requested)return;
     error.textContent='Could not load '+name+'. Select the scene to retry.';
     error.hidden=false;
   }finally{
     if(ticket===requested)group.removeAttribute('aria-busy');
   }
 }
 for(const button of buttons)button.onclick=()=>change(button);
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
