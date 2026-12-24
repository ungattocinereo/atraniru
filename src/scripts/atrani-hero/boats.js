// GENERATED copy of docs/concepts/previews/atrani-newyear-live/3d/boats.js (see scene.js).
// boat models shared with the flat page (index.html): faces in metres, x along the boat (bow +), y across, z up
function hexRGB(c){const n=parseInt(c.slice(1),16);return [n>>16,n>>8&255,n&255]}
function outline(L,Wd,bow,aft){return [[L/2,0],[L*bow,Wd],[-L/2,Wd*aft],[-L/2,-Wd*aft],[L*bow,-Wd]]}
function scaleO(o,k,kz){return o.map(([a,b])=>[a*k,b*kz])}
function hull(F,L,Wd,hz,colH,colS,colD,bow=.28,aft=.9){
  const D=outline(L,Wd,bow,aft),Wl=scaleO(outline(L*.92,Wd*.78,bow,aft*.9),1,1),n=D.length;
  for(let i=0;i<n;i++){const j=(i+1)%n;
    F.push({p:[[...D[i],hz],[...D[j],hz],[...Wl[j],0],[...Wl[i],0]],c:colH});
    const m=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
    if(colS)F.push({p:[[...m(Wl[i],D[i],.86),hz*.86],[...m(Wl[j],D[j],.86),hz*.86],[...m(Wl[j],D[j],.66),hz*.66],[...m(Wl[i],D[i],.66),hz*.66]],c:colS,b:.05})}
  F.push({p:D.map(q=>[...q,hz]),c:colD,b:.02});
  F.push({p:scaleO(D,.86,.8).map(q=>[...q,hz+.02]),c:shadeHex(colD,.82),b:.03})}
function shadeHex(c,f){const [r,g,b]=hexRGB(c);return '#'+[r,g,b].map(v=>Math.min(255,v*f|0).toString(16).padStart(2,'0')).join('')}
function box(F,x0,x1,y0,y1,z0,z1,col,top,win){
  const P=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
  for(let i=0;i<4;i++){const a=P[i],b=P[(i+1)%4];F.push({p:[[...a,z0],[...b,z0],[...b,z1],[...a,z1]],c:col});
    if(win){const m=(t,z)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,z],zA=z0+(z1-z0)*win[0],zB=z0+(z1-z0)*win[1];
      F.push({p:[m(.08,zA),m(.92,zA),m(.92,zB),m(.08,zB)],c:win[2],e:1,b:.04})}}
  F.push({p:P.map(q=>[...q,z1]),c:top||col,b:.01})}
const BOATS={
  // a coastal passenger ferry: white hull with a blue band, two decks of long windows, an open sun deck with rails, bridge, funnel, mast, life rafts
  ferry:o=>{const F=[],L=34,Wd=4.2,W='#f6f4ee',BL='#1d4f8f',GL='#1f2d3a';hull(F,L,Wd,3.0,W,BL,'#d7d2c6',.28,.96);
    box(F,-14,9,-3.6,3.6,3.0,5.6,W,'#e9e6de',[.32,.78,GL]);box(F,-11,5,-3.2,3.2,5.6,7.9,W,'#d9d5cc',[.3,.8,GL]);
    box(F,2,6,-2.4,2.4,7.9,9.4,W,BL,[.42,.88,GL]);
    box(F,-11,2,-3.25,-3.12,7.9,8.85,'#e9e6de');box(F,-11,2,3.12,3.25,7.9,8.85,'#e9e6de');box(F,-11.1,-10.9,-3.2,3.2,7.9,8.85,'#e9e6de');
    box(F,-9.2,-6.6,-.95,.95,7.9,10.9,BL,'#1d1f22');box(F,-9.25,-6.55,-1,1,9.5,10.0,W,W);
    box(F,4,4.3,-.15,.15,9.4,12.4,'#e9e6de');box(F,3.2,5.1,-.08,.08,11.4,11.6,'#e9e6de');
    for(const x of[-9.5,-6.5,-3.5,-.5])for(const sg of[-1,1])box(F,x,x+1.8,sg>0?3.22:-3.72,sg>0?3.72:-3.22,6.1,6.8,'#f0eee8','#e46a2a');
    box(F,-17.3,-15.6,-2.6,2.6,2.6,3.1,'#3b3f44','#4a4f55');
    o.L=L;o.lz=12.4;return F},
  // a fast catamaran ferry: two slim hulls under one long cabin with a raked windscreen
  fast:o=>{const F=[],L=30,W='#f6f4ee',BL='#1d4f8f',GL='#1c2731';
    for(const sg of[-1,1]){const T=[];hull(T,L,1.15,2.0,W,BL,'#cfcac0',.3,.9);for(const f of T){f.p=f.p.map(q=>[q[0],q[1]+sg*2.7,q[2]]);F.push(f)}}
    box(F,-14,9,-3.6,3.6,2.0,2.4,'#e3e0d8');box(F,-14,8,-3.5,3.5,2.4,5.0,W,'#e3e0d8',[.3,.82,GL]);
    F.push({p:[[8,-3.5,2.4],[8,3.5,2.4],[11.5,3.3,2.4],[11.5,-3.3,2.4]],c:'#e3e0d8'});F.push({p:[[8,-3.5,5.0],[11.5,-3.3,2.4],[11.5,3.3,2.4],[8,3.5,5.0]],c:GL,e:1,b:.03});
    box(F,-8,5,-2.9,2.9,5.0,6.7,W,BL,[.35,.82,GL]);box(F,-6,-4.5,-.6,.6,6.7,8.2,BL,'#1d1f22');
    o.L=L;o.lz=8.5;return F},
  gozzo:o=>{const F=[],L=7.5,Wd=1.35;hull(F,L,Wd,.95,o.hull,o.stripe,'#c98d50',.22,.75);
    box(F,-2.6,1.6,-1.2,-1.08,.95,2.4,'#d9d6cf');box(F,-2.6,1.6,1.08,1.2,.95,2.4,'#d9d6cf');
    F.push({p:[[-2.9,-1.45,2.4],[1.9,-1.45,2.4],[1.9,1.45,2.4],[-2.9,1.45,2.4]],c:o.awn,b:-.02});
    box(F,-3.4,-2.9,-.5,.5,.95,1.35,'#8a5a35');o.L=L;o.lz=2.6;return F},
  speed:o=>{const F=[],L=7,Wd=1.3;hull(F,L,Wd,1.0,'#ffffff','#c8392b','#e9e4da',.3,.92);
    F.push({p:[[1.2,-1.05,1.0],[1.2,1.05,1.0],[.4,.95,1.7],[.4,-.95,1.7]],c:'#24313c',e:1,b:.03});
    box(F,-1.6,.4,-.95,.95,1.0,1.45,'#f4f1ea','#d8d2c4');box(F,-3.3,-2.7,-.4,.4,.8,1.4,'#2b2e33');o.L=L;o.lz=2;return F},
  yacht:o=>{const F=[],L=14,Wd=2.2;hull(F,L,Wd,1.8,'#fbfaf6','#1f2a36','#cfa77a',.32,.95);
    box(F,-4.5,3.2,-1.8,1.8,1.8,3.3,'#fbfaf6','#eeeae2',[.3,.8,'#1c2731']);box(F,-3.2,1.4,-1.5,1.5,3.3,4.4,'#fbfaf6','#e4e0d8',[.25,.8,'#1c2731']);
    o.L=L;o.lz=5;return F}};
export {BOATS,hull,box};
