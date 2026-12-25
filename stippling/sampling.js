'use strict';
(() => {
 const el = name => document.getElementById(name);
 const w=111,h=71,theta=-.36,turn=2*Math.PI;
 let area,sx,sy,size,hits,zoom=1;
 // Fixed visual scan rate, independent of the measured GPU timings.
 const testsPerSecond=750,passEnd=.55,tailMs=5040,leadMs=700;
 let scanMs,pointMs,passMs;
 const blue='#0079d4',red='#e03d55';
 // The first pass encodes the number of arrivals. Later passes average
 // binary coverage, so a pixel hit five times still contributes only once.
 const palette=['#55b9e9','#147fd2','#384fc1','#482180','#170b36'];
 const hitColor=n=>palette[Math.min(n,palette.length)-1];
 palette.forEach((color,i)=>{
   const chip=document.createElement('span');
   chip.style.setProperty('--hit',color);
   chip.textContent=i===palette.length-1?'5+':i+1;
   el('hitKey').append(chip);
 });
 const cos=Math.cos(theta),sin=Math.sin(theta);
 const cells=[],events=[];
 function random(seed){
   // Mulberry32, for repeatable animation samples.
   return ()=>{
     let z=seed=(seed+0x6D2B79F5)|0;
     z=Math.imul(z^(z>>>15),z|1);
     z^=z+Math.imul(z^(z>>>7),z|61);
     return (((z^(z>>>14))>>>0)+.5)/4294967296;
   };
 }
 // Reuse each pixel’s Poisson arrivals across opacity and area changes.
 function setFootprint(A){
   area=A;
   zoom=1;
   el('magnify').hidden=area>128;
   syncZoom();
   // Keep the pixel grid, eccentricity and viewing angle fixed.
   sx=Math.sqrt(2*A/Math.PI);
   sy=sx/2;
   cells.length=events.length=0;
   // Draw independent stream seeds for every grid location, including
   // off-footprint cells, so changing area reuses the same random field.
   const seeds=random(44937);
   for(let j=0;j<h;j++)for(let i=0;i<w;i++){
     const u=i+.5-w/2,v=j+.5-h/2;
     const d=((u*cos+v*sin)/sx)**2+((v*cos-u*sin)/sy)**2;
     const r=seeds(),s=seeds(),uTest=seeds();
     if(d>9)continue;
     const arrival=random(r*4294967296),order=random(s*4294967296);
     const c={i:cells.length,x:i+.5,y:j+.5,density:Math.exp(-.5*d),u:uTest};
     cells.push(c);
     const maxRate=-Math.log1p(-levels[levels.length-1]*c.density);
     for(let t=-Math.log(arrival());t<maxRate;t-=Math.log(arrival())){
       events.push({c,t,order:order()});
     }
   }
   events.sort((a,b)=>a.order-b.order);
   size=cells.length;
   scanMs=1000*size/testsPerSecond;
   passes.length=0;
   rand=random(501);
   hits=new Uint16Array(size);
   el('areaReadout').textContent=area;
   for(const btn of el('areas').children)btn.classList.toggle('current',Number(btn.textContent)===area);
 }
 const passes=[];
 let state;
 let points,opacity,rand;
 let active=true,started=false,raf,previous;
 let progress=0,leadRemaining=leadMs,dragging=false;
 function rewind(){
   progress=0;
   leadRemaining=leadMs;
   previous=undefined;
 }

 function update(){
   rewind();
   if(area!==areaSlider.valueAsNumber)setFootprint(areaSlider.valueAsNumber);
   const x=slider.valueAsNumber,lo=Math.floor(x),hi=Math.ceil(x);
   opacity=Number((levels[lo]+(levels[hi]-levels[lo])*(x-lo)).toFixed(4));
   const index=levels.indexOf(opacity);
   el('opacityReadout').textContent=String(opacity);
   slider.setAttribute('aria-valuetext',String(opacity));
   [...el('opacityTicks').children].forEach((tick,i)=>tick.classList.toggle('current',i===index));
   for(const c of cells){
     c.alpha=opacity*c.density;
     // GPS correction: P(at least one hit) = 1 - exp(-rate) = alpha.
     c.rate=-Math.log1p(-c.alpha);
     c.accepted=c.u<c.alpha;
   }
   points=events.filter(e=>e.t<e.c.rate);
   state=null;
   compareTime();
   paint();
 }
 // Each random event has a minimum peak opacity. Cache the thresholds
 // for this footprint once, so scrubbing doesn't resample the whole image.
 function makePass(){
   const points=[],fragments=[],repeats=[];
   const max=levels[levels.length-1];
   for(const c of cells){
     let u=rand();
     if(u<max*c.density){
       points.push(c.i,u/c.density);
       // Transform exponential arrival times to probabilities: u=1-exp(-t).
       // Only the first arrival affects coverage. Later arrivals add work.
       u+=(1-u)*rand();
       while(u<max*c.density){
         repeats.push(u/c.density);
         u+=(1-u)*rand();
       }
     }
     const v=rand();
     if(v<max*c.density)fragments.push(c.i,v/c.density);
   }
   return {p:new Float32Array(points),s:new Float32Array(fragments),r:new Float32Array(repeats)};
 }
 function addHits(events,coverage,weight=1){
   let count=0;
   for(let j=0;j<events.length;j+=2){
     if(events[j+1]<opacity){
       coverage[events[j]]+=weight;
       count++;
     }
   }
   return count;
 }
 function average(spp){
   if(!state||state.spp>spp){
     state={spp:1,p:new Uint16Array(size),s:new Uint16Array(size),draws:points.length,repeats:0,rejects:0};
     for(const {c} of points){
       if(state.p[c.i])state.repeats++;
       state.p[c.i]=1;
     }
     for(const c of cells){
       if(c.accepted)state.s[c.i]=1;else state.rejects++;
     }
   }
   while(state.spp<spp){
     const pass=passes[state.spp]??=makePass();
     state.draws+=addHits(pass.p,state.p);
     state.rejects+=size-addHits(pass.s,state.s);
     for(let i=0;i<pass.r.length;i++){
       if(pass.r[i]<opacity){state.draws++;state.repeats++}
     }
     state.spp++;
   }
   return state;
 }
 function canvas(name){
   const box=el(name),ctx=box.getContext('2d');
   const width=Math.round(box.clientWidth*Math.min(3,devicePixelRatio||1));
   const height=Math.round(width*h/w);
   if(box.width!==width||box.height!==height){box.width=width;box.height=height}
   ctx.setTransform(width/w,0,0,height/h,0,0);ctx.clearRect(0,0,w,h);
   ctx.translate(w/2,h/2);ctx.scale(zoom,zoom);ctx.translate(-w/2,-h/2);
   ctx.globalAlpha=1;
   return ctx;
 }
 function footprint(ctx,color,alpha){
   ctx.save();
   ctx.translate(w/2,h/2);ctx.rotate(theta);ctx.scale(sx,sy);
   const grad=ctx.createRadialGradient(0,0,0,0,0,3);
   for(let n=0;n<=24;n++)grad.addColorStop(n/24,color+Math.round(255*Math.exp(-.5*(n/8)**2)).toString(16).padStart(2,'0'));
   ctx.fillStyle=grad;ctx.globalAlpha=alpha;
   ctx.beginPath();ctx.arc(0,0,3,0,turn);ctx.fill();ctx.restore();
 }
 function ring(ctx,c,r,color,alpha){
   ctx.globalAlpha=alpha;ctx.strokeStyle=color;ctx.lineWidth=.21;
   ctx.beginPath();ctx.arc(c.x,c.y,r,0,turn);ctx.stroke();
 }
 function counts(n,r,m,f){
   for(const [name,v] of Object.entries({draws:n,repeats:r,tests:m,rejects:f})){
     const text=v.toLocaleString('en-US');
     if(el(name).textContent!==text)el(name).textContent=text;
   }
 }
 function single(a,b,t){
   // Both streams start together, but each stops on its own clock.
   const elapsed=t*passMs;
   const pt=Math.min(1,elapsed/pointMs),ft=Math.min(1,elapsed/scanMs);
   const n=Math.floor(pt*points.length),m=Math.floor(ft*size);
   el('scatter').classList.toggle('finished',pt===1&&ft<1);
   el('scan').classList.toggle('finished',ft===1&&pt<1);
   hits.fill(0);
   let repeats=0,rejected=0;
   for(const [ctx,color] of [[a,blue],[b,red]]){
     const fraction=ctx===a?pt:ft;
     footprint(ctx,color,opacity*(.12+.77*Math.max(0,1-fraction*6)));
     ctx.beginPath();ctx.ellipse(w/2,h/2,sx*3,sy*3,theta,0,turn);
     ctx.strokeStyle='#c9d7df';ctx.lineWidth=.22;ctx.stroke();
   }
   for(let i=0;i<n;i++){
     const c=points[i].c;
     if(hits[c.i]++)repeats++;
   }
   for(const c of cells){
     const k=hits[c.i];
     if(!k)continue;
     a.fillStyle=hitColor(k);
     a.fillRect(c.x-.47,c.y-.47,.94,.94);
   }
   // Expanding ripples show the order of arrivals, including collisions.
   for(let i=Math.max(n-22,0);i<n;i++){
     const c=points[i].c;
     const age=(points.length*pt-i-1)/Math.min(22,Math.max(2,points.length*.06));
     if(age<1&&pt<1)ring(a,c,.49+age*1.5,hitColor(hits[c.i]),(1-age)**2);
   }
   a.globalAlpha=1;
   // Old rejects fade to a faint cross while the latest decisions stay bright.
   b.lineWidth=.19;b.strokeStyle='#bbc8d1';b.beginPath();
   for(let i=0;i<size;i++){
     const c=cells[i],x=c.x,y=c.y;
     if(i>=m){
       b.fillStyle='#dae3e9';b.fillRect(x-.105,y-.105,.21,.21);
     }else if(c.accepted){
       b.fillStyle=red;b.fillRect(x-.47,y-.47,.94,.94);
     }else{
       rejected++;
       b.moveTo(x-.21,y-.21);b.lineTo(x+.21,y+.21);
       b.moveTo(x-.21,y+.21);b.lineTo(x+.21,y-.21);
     }
   }
   b.stroke();
   if(m>0&&m<size){
     const head=cells[m];
     for(let i=Math.max(0,m-Math.min(108,Math.round(sx*6)));i<m;i++){
       const c=cells[i];
       if(c.accepted)continue;
       b.globalAlpha=(1-(m-i)/(1+Math.min(108,Math.round(sx*6))))**2;
       b.fillStyle='#f29e38';b.fillRect(c.x-.43,c.y-.43,.86,.86);
     }
     b.globalAlpha=1;
     b.fillStyle='#24394e';b.fillRect(head.x-.56,head.y-.56,1.12,1.12);
     ring(b,head,1.07,'#152e44',1);
   }
   counts(n,repeats,m,rejected);
 }
 // Rasterize each mean as one texel per grid cell. Scaling the completed
 // image avoids antialiasing seams between adjacent translucent rectangles.
 const layer=document.createElement('canvas');
 layer.width=w;layer.height=h;
 const raster=layer.getContext('2d');
 const preview=new Float64Array(w*h);
 const meanStart=.65,fadeStart=meanStart-.035;
 function drawMean(ctx,color,map,spp,extra,events,blend){
   // Preview the next binary coverage with fractional weight. Only
   // complete passes enter the cached sums and the work counters.
   preview.set(map);
   if(extra)addHits(events,preview,extra);
   raster.clearRect(0,0,w,h);
   raster.fillStyle=color;
   for(const c of cells){
     if(!preview[c.i])continue;
     raster.globalAlpha=preview[c.i]/(spp+extra);
     raster.fillRect(c.x-.5,c.y-.5,1,1);
   }
   ctx.save();
   if(blend<1){
     // Crossfade the annotations into the *same* 1 spp coverage.
     // Sum premultiplied colors so overlapping pixels don't dim.
     ctx.globalAlpha=blend;
     ctx.globalCompositeOperation='destination-out';
     ctx.fillStyle='#000';
     ctx.fillRect(0,0,w,h);
     ctx.globalCompositeOperation='lighter';
   }
   ctx.imageSmoothingEnabled=false;
   ctx.drawImage(layer,0,0);
   ctx.restore();
 }
 function paint(){
   const a=canvas('scatter'),b=canvas('scan');
   const p=progress;
   let phase;
   const t=Math.max(0,Math.min(1,(p-fadeStart)/(meanStart-fadeStart)));
   const blend=t*t*(3-2*t);
   el('demo').style.setProperty('--coverage',blend);
   if(p<meanStart){
     single(a,b,Math.min(1,p/passEnd));
     phase=p===0?'Ready':p<passEnd?'Sampling':'1 spp';
   }
   if(p>fadeStart){
     el('scatter').classList.remove('finished');
     el('scan').classList.remove('finished');
     const samples=Math.min(256,Math.max(1,2**((p-meanStart)/.27*8)));
     const spp=Math.floor(samples),extra=samples-spp;
     const state=average(spp);
     const next=extra ? passes[spp]??=makePass() : null;
     drawMean(a,blue,state.p,spp,extra,next?.p,blend);
     drawMean(b,red,state.s,spp,extra,next?.s,blend);
     counts(state.draws,state.repeats,spp*size,state.rejects);
     phase=spp+' spp';
   }
   el('phase').textContent=phase;
   el('time').value=Math.round(p*1000);
   el('time').setAttribute('aria-valuetext',phase);
 }
 function tick(now){
   // The first pass ends when the slower stream finishes. The remaining
   // time for the 1 spp hold and accumulation is independent of GPU times.
   if(previous!==undefined){
     const elapsed=progress<passEnd ? passMs*progress/passEnd
       : passMs+tailMs*(progress-passEnd)/(1-passEnd);
     let delta=now-previous;
     const hold=Math.min(leadRemaining,delta);
     leadRemaining-=hold;
     delta-=hold;
     let ms=elapsed+delta;
     if(ms>=passMs+tailMs){
       const next=(ms-passMs-tailMs)%(leadMs+passMs+tailMs);
       leadRemaining=Math.max(0,leadMs-next);
       ms=Math.max(0,next-leadMs);
     }
     progress=ms<passMs ? passEnd*ms/passMs
       : passEnd+(1-passEnd)*(ms-passMs)/tailMs;
   }
   previous=now;paint();raf=requestAnimationFrame(tick);
 }
 function play(on){
   cancelAnimationFrame(raf);previous=undefined;active=on;
   el('toggle').classList.toggle('paused',!active);
   el('toggle').title=active?'Pause animation':'Play animation';
   el('toggle').setAttribute('aria-label',el('toggle').title);
   if(started&&active&&!dragging)raf=requestAnimationFrame(tick);
 }
 const {times,opacity:levels}=samplingProfile;
 const areas=Object.keys(times).map(Number);
 const slider=el('opacity'),areaSlider=el('area');
 function compareTime(){
   // Interpolate the two GPU times independently in opacity and area.
   // Only the original sweep grid represents direct measurements.
   const x=slider.valueAsNumber,lo=Math.floor(x),hi=Math.ceil(x);
   const upper=areas.findIndex(a=>a>=area);
   const right=areas[upper],left=right===area?right:areas[upper-1];
   const mix=left===right?0:(area-left)/(right-left);
   const at=(a,j)=>times[a][lo][j]+(times[a][hi][j]-times[a][lo][j])*(x-lo);
   const [p,f]=[0,1].map(j=>at(left,j)+(at(right,j)-at(left,j))*mix);
   // SS defines the playback scale. Use the unrounded GPU ratio for GPS.
   pointMs=scanMs*(p/f);
   passMs=Math.max(pointMs,scanMs);
   const slower=Math.max(p,f);
   el('pointBar').style.width=(100*p/slower)+'%';
   el('quadBar').style.width=(100*f/slower)+'%';
   el('pointMs').textContent=p.toFixed(3)+' ms';
   el('quadMs').textContent=f.toFixed(3)+' ms';
   el('timingSource').textContent=(lo===hi&&left===right?'Measured':'Interpolated')+' · 1M Gaussians · RTX 4090';
   const ratio=Math.max(p,f)/Math.min(p,f);
   const near=ratio<1.005;
   el('choice').textContent=near?'Nearly equal GPU time':(p<f?'GPS':'SS')+' is '+ratio.toFixed(2)+'× faster';
   el('choice').className=near?'':p<f?'blue':'rose';
 }
 function setupRange(input,container,values,positions,label){
   values.forEach((value,i)=>{
     const tick=document.createElement('button');
     tick.type='button';
     tick.setAttribute('aria-label','Set '+label+' to '+value);
     tick.onclick=()=>{input.value=positions[i];update()};
     tick.style.left=(100*(positions[i]-input.min)/(input.max-input.min))+'%';
     tick.textContent=value;
     container.append(tick);
   });
   input.oninput=update;
 }
 function bindDrag(input){
   input.addEventListener('pointerdown',e=>{
     dragging=true;
     input.setPointerCapture(e.pointerId);
     play(active);
   });
   input.addEventListener('lostpointercapture',()=>{
     dragging=false;
     play(active);
   });
 }
 [areaSlider,slider,el('time')].forEach(bindDrag);
 slider.max=levels.length-1;
 setupRange(areaSlider,el('areas'),areas,areas,'area');
 setupRange(slider,el('opacityTicks'),levels,levels.map((_,i)=>i),'opacity');
 function syncZoom(){
   const button=el('magnify');
   button.textContent=zoom===1?'Zoom 2×':'Reset 2×';
   button.setAttribute('aria-label',zoom===1?'Enlarge both Gaussians':'Return both Gaussians to scale');
   button.setAttribute('aria-pressed',zoom>1);
 }
 el('magnify').onclick=()=>{
   zoom=zoom>1?1:2;
   rewind();syncZoom();paint();
 };
 el('toggle').onclick=()=>play(!active);
 el('time').oninput=e=>{
   progress=e.target.valueAsNumber/1000;
   previous=undefined;
   leadRemaining=progress?0:leadMs;
   paint();
 };
 update();
 // Start once. Scrolling away never rewinds the animation.
 const start=new IntersectionObserver(([entry])=>{
   if(entry.intersectionRatio<.4)return;
   start.disconnect();
   started=true;
   play(active);
 },{threshold:.4});
 start.observe(el('scatter'));
 new ResizeObserver(paint).observe(el('scatter'));
})();
