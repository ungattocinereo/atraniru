const { chromium } = require('playwright');
const path=require('path'), fs=require('fs');
const P='/home/user/atraniru/docs/redesign-nb/prototype/';
const A=JSON.parse(fs.readFileSync(P+'img/hero-gaku-anchors.json'));
const OUT=process.argv[2]||'/mnt/project-files/hero-gaku/web-preview/'; // node shoot-hero.js <outdir/>
const sizes=[[1920,900],[1440,900],[1024,1024],[768,1024],[390,844]];
(async()=>{
  const b=await chromium.launch();
  const res=[];
  for(const [w,h] of sizes){
    const pg=await b.newPage({viewport:{width:w,height:h}});
    await pg.goto('file://'+P+'hero-gaku-preview.html');
    await pg.waitForFunction(()=>{const i=document.querySelector('.hero-art img');return i.complete&&i.naturalWidth>0});
    await pg.evaluate(()=>document.fonts.ready);
    await pg.waitForTimeout(400);
    const m=await pg.evaluate(()=>{
      const i=document.querySelector('.hero-art img'), r=i.getBoundingClientRect();
      const q=s=>{const e=document.querySelector(s); if(!e) return null; let b=e.getBoundingClientRect(); if(/h1|p\.it/.test(s)){const rg=document.createRange(); rg.selectNodeContents(e); b=rg.getBoundingClientRect();} return {x0:b.left,y0:b.top,x1:b.right,y1:b.bottom}};
      return {src:i.currentSrc.split('/').pop(), img:{x:r.left,y:r.top,w:r.width,h:r.height}, hero:q('.hero'), h1:q('.hero h1'), sub:q('.hero p.it'), header:q('.hero header'), fonts:document.fonts.check('400 40px "Noto Serif Display"')};
    });
    const a=A[m.src];
    const c={cx:m.img.x+a.ax*m.img.w, cy:m.img.y+a.ay*m.img.h, cw:a.cw*m.img.w, ch:a.ch*m.img.h};
    const ch={x0:c.cx-c.cw/2,x1:c.cx+c.cw/2,y0:c.cy-c.ch/2,y1:c.cy+c.ch/2};
    const ov=(p,q)=>p&&!(p.x1<q.x0||q.x1<p.x0||p.y1<q.y0||q.y1<p.y0);
    const inside=ch.x0>=0&&ch.x1<=w&&ch.y0>=0&&ch.y1<=m.hero.y1;
    const r={w,h,src:m.src,imgW:Math.round(m.img.w),churchW:Math.round(c.cw),churchFracW:+(c.cw/w).toFixed(3),church:{x0:Math.round(ch.x0),y0:Math.round(ch.y0),x1:Math.round(ch.x1),y1:Math.round(ch.y1)},inside,overlapTitle:ov(m.h1,ch)||ov(m.sub,ch),overlapHeader:ov(m.header,ch),title:{x0:Math.round(Math.min(m.h1.x0,m.sub.x0)),x1:Math.round(Math.max(m.h1.x1,m.sub.x1)),y1:Math.round(m.sub.y1)},fonts:m.fonts};
    res.push(r); console.log(JSON.stringify(r));
    await pg.screenshot({path:path.join(OUT,`hero-${w}x${h}.png`)});
    await pg.close();
  }
  await b.close();
  fs.writeFileSync(path.join(OUT,'measure.json'),JSON.stringify(res,null,1));
})();
