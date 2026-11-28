import re,json,math,random,pathlib,hashlib
P=pathlib.Path('canvas/project')
# ---------- craquelure tile ----------
random.seed(7); W=360; N=46
seeds=[(random.random()*W,random.random()*W) for _ in range(N)]
allp=[(x+dx*W,y+dy*W) for dx in(-1,0,1) for dy in(-1,0,1) for x,y in seeds]
def clip(poly,a,b,c):  # keep a*x+b*y<=c
    out=[]
    for i in range(len(poly)):
        p,q=poly[i],poly[(i+1)%len(poly)]
        fp=a*p[0]+b*p[1]-c; fq=a*q[0]+b*q[1]-c
        if fp<=0: out.append(p)
        if (fp<0)!=(fq<0) and fp!=fq:
            t=fp/(fp-fq); out.append((p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])))
    return out
edges={}
for s in allp:
    if not(-90<s[0]<W+90 and -90<s[1]<W+90): continue
    poly=[(s[0]-200,s[1]-200),(s[0]+200,s[1]-200),(s[0]+200,s[1]+200),(s[0]-200,s[1]+200)]
    for o in sorted(allp,key=lambda o:(o[0]-s[0])**2+(o[1]-s[1])**2)[1:18]:
        a,b=o[0]-s[0],o[1]-s[1]; c=(o[0]**2+o[1]**2-s[0]**2-s[1]**2)/2
        poly=clip(poly,a,b,c)
        if not poly: break
    for i in range(len(poly)):
        p,q=poly[i],poly[(i+1)%len(poly)]
        if math.dist(p,q)<3: continue
        k=tuple(sorted([(round(p[0]),round(p[1])),(round(q[0]),round(q[1]))]))
        edges[k]=(p,q)
def h(k):
    m=((k[0][0]+k[1][0])%(2*W),(k[0][1]+k[1][1])%(2*W))
    return int(hashlib.md5(str(m).encode()).hexdigest()[:6],16)/0xffffff
thin=[];bold=[]
for k,(p,q) in edges.items():
    r=h(k)
    if r<0.2: continue
    if max(p[0],q[0])<-5 or min(p[0],q[0])>W+5 or max(p[1],q[1])<-5 or min(p[1],q[1])>W+5: continue
    mx,my=(p[0]+q[0])/2,(p[1]+q[1])/2; dx,dy=q[0]-p[0],q[1]-p[1]; L=math.hypot(dx,dy) or 1
    off=(r-0.6)*10
    cx,cy=mx-dy/L*off,my+dx/L*off
    a,b=(p,q) if k[0]==(round(p[0]),round(p[1])) else (q,p)
    d='M%.0f %.0fQ%.0f %.0f %.0f %.0f'%(a[0],a[1],cx,cy,b[0],b[1])
    (bold if r>0.78 else thin).append(d)
def svg(op1,op2):
    s="<svg xmlns='http://www.w3.org/2000/svg' width='%d' height='%d' viewBox='0 0 %d %d' fill='none' stroke='#fff' stroke-linecap='round'><path stroke-opacity='%s' stroke-width='.7' d='%s'/><path stroke-opacity='%s' stroke-width='1.1' d='%s'/></svg>"%(W,W,W,W,op1,''.join(thin),op2,''.join(bold))
    return 'url("data:image/svg+xml,'+s.replace('#','%23').replace('<','%3C').replace('>','%3E')+'")'
CSS=('.craq{position:absolute;inset:0;pointer-events:none;background:'+svg('.07','.11')+' 0 0/360px 360px}\n'
 '.glint{position:absolute;inset:0;pointer-events:none;-webkit-mask:'+svg('.8','1')+' 0 0/360px 360px;mask:'+svg('.8','1')+' 0 0/360px 360px;background:linear-gradient(115deg,transparent 44%,rgba(255,216,77,.6) 50%,transparent 56%) 0 0/300% 100% no-repeat;animation:glint 14s linear infinite}\n'
 '@keyframes glint{from{background-position:150% 0}to{background-position:-50% 0}}\n'
 'footer>*:not(.craq):not(.glint){position:relative;z-index:1}\n'
 '.clamp3{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}\n'
 '@media(prefers-reduced-motion:reduce){.glint{animation:none;display:none}}\n')
print('edges',len(thin),len(bold),'css',len(CSS))

rows=json.load(open('blog/posts.json'))
ids=['62bf84f89b2f28458c3611d81409a674','f9e92d5976d3f34f68d7a19d41ed43ba','60f8bded24d1b655664066944fe1127e','71ae003f017693a2658e3a8fc80db37a','6f20c71b7327411528684e7f47036bb2','261778d80c5a4223ead6a1c6197c05b4','83b2bd12c6aca6439be604c3eda7e7e7','52168f3aaa7dbafe3fa2c2319706ff32']
MON=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря']
posts=[]
for i,r in enumerate(rows):
    y,m,d=r['date'].split('-')
    posts.append({'href':r['href'],'img':'/_blob/'+ids[i],'date':'%d %s'%(int(d),MON[int(m)-1]),'iso':r['date'],'title':r['title'],'ex':r['ex'],'rt':r['rt']+' мин','tag':'Гид' if i==7 else 'Новости'})
POSTS='const POSTS = '+json.dumps(posts,ensure_ascii=False)+';\n'

def ico(n,s=18): return '<svg aria-hidden="true" width="%d" height="%d" viewBox="0 0 256 256" fill="currentColor"><path d="{{ %s }}"></path></svg>'%(s,s,n)
META='display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; margin: 0; font-size: 14px; font-weight: 700; color: #B8380F'
BLOG_D=f'''<section id="blog" class="pad" aria-labelledby="blog-title" style="max-width: 1440px; box-sizing: border-box; margin: 0 auto; padding: 0 80px 120px; scroll-margin-top: 24px">
<div style="display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 16px; margin-bottom: 56px">
<h2 id="blog-title" class="h2" style="margin: 0; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 56px; line-height: 1.05; letter-spacing: -0.03em">Бложенька</h2>
<a class="lnk" href="/blog" style="display: flex; align-items: center; gap: 8px; min-height: 44px; font-weight: 700">Все статьи{ico('I.go')}</a>
</div>
<div class="g2" style="display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 40px; align-items: stretch">
<a class="card" href="{{{{ lead.href }}}}" style="display: block">
<div style="position: relative; height: 440px; border-radius: 28px; overflow: hidden; background: #D9DFEA"><img src="{{{{ lead.img }}}}" alt="" width="1200" height="800" loading="lazy" style="width: 100%; height: 100%; object-fit: cover"><span style="position: absolute; left: 20px; top: 20px; display: inline-flex; align-items: center; min-height: 40px; padding: 0 18px; border-radius: 999px; background: #FF5722; color: #fff; text-shadow: 0 1px 2px rgba(110,28,0,.35); font-weight: 700; font-size: 14px">Свежее</span></div>
<p style="{META}; margin-top: 24px"><time datetime="{{{{ lead.iso }}}}">{{{{ lead.date }}}}</time><span style="color: #4A5670">{{{{ lead.tag }}}}</span><span style="display: inline-flex; align-items: center; gap: 6px; color: #4A5670">{ico('I.clock',16)}{{{{ lead.rt }}}}</span></p>
<h3 style="margin: 10px 0 12px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 32px; line-height: 1.15; letter-spacing: -0.025em">{{{{ lead.title }}}}</h3>
<p style="margin: 0; max-width: 620px; color: #4A5670">{{{{ lead.ex }}}}</p>
</a>
<ul style="margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 24px">
<sc-for list="{{{{ side }}}}" as="p" hint-placeholder-count="3">
<li style="flex: 1; padding-bottom: 24px; border-bottom: 1px solid #D5DBE8"><a class="card" href="{{{{ p.href }}}}" style="display: flex; gap: 20px; height: 100%">
<div style="flex: none; width: 190px; min-height: 150px; border-radius: 20px; overflow: hidden; background: #D9DFEA"><img src="{{{{ p.img }}}}" alt="" width="1200" height="800" loading="lazy" style="width: 100%; height: 100%; object-fit: cover"></div>
<div style="min-width: 0"><p style="{META}"><time datetime="{{{{ p.iso }}}}">{{{{ p.date }}}}</time><span style="color: #4A5670">{{{{ p.rt }}}}</span></p><h3 class="clamp3" style="margin: 8px 0 0; font-size: 20px; line-height: 1.3; font-weight: 700">{{{{ p.title }}}}</h3></div>
</a></li>
</sc-for>
</ul>
</div>
<div class="g4" style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 24px; margin-top: 48px">
<sc-for list="{{{{ rest }}}}" as="p" hint-placeholder-count="4">
<a class="card" href="{{{{ p.href }}}}" style="display: block">
<div style="height: 190px; border-radius: 20px; overflow: hidden; background: #D9DFEA"><img src="{{{{ p.img }}}}" alt="" width="1200" height="800" loading="lazy" style="width: 100%; height: 100%; object-fit: cover"></div>
<p style="{META}; margin-top: 16px"><time datetime="{{{{ p.iso }}}}">{{{{ p.date }}}}</time><span style="color: #4A5670">{{{{ p.rt }}}}</span></p>
<h3 class="clamp3" style="margin: 8px 0 0; font-size: 18px; line-height: 1.3; font-weight: 700">{{{{ p.title }}}}</h3>
</a>
</sc-for>
</div>
</section>'''
BLOG_M=f'''<section id="m-blog" aria-labelledby="m-blog-title" style="padding: 0 20px 72px; scroll-margin-top: 16px">
<div style="display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; margin-bottom: 24px">
<h2 id="m-blog-title" style="margin: 0; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 32px; line-height: 1.08; letter-spacing: -0.03em">Бложенька</h2>
<a href="/blog" style="display: flex; align-items: center; gap: 6px; min-height: 44px; font-weight: 700; font-size: 15px">Все{ico('I.go')}</a>
</div>
<a href="{{{{ lead.href }}}}" style="display: block">
<div style="position: relative; height: 230px; border-radius: 20px; overflow: hidden; background: #D9DFEA"><img src="{{{{ lead.img }}}}" alt="" width="1200" height="800" loading="lazy" style="width: 100%; height: 100%; object-fit: cover"><span style="position: absolute; left: 14px; top: 14px; display: inline-flex; align-items: center; min-height: 36px; padding: 0 16px; border-radius: 999px; background: #FF5722; color: #fff; text-shadow: 0 1px 2px rgba(110,28,0,.35); font-weight: 700; font-size: 13px">Свежее</span></div>
<p style="{META}; margin-top: 16px"><time datetime="{{{{ lead.iso }}}}">{{{{ lead.date }}}}</time><span style="color: #4A5670">{{{{ lead.tag }}}}</span><span style="color: #4A5670">{{{{ lead.rt }}}}</span></p>
<h3 style="margin: 8px 0 8px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 22px; line-height: 1.2; letter-spacing: -0.025em">{{{{ lead.title }}}}</h3>
<p style="margin: 0; color: #4A5670; font-size: 15px">{{{{ lead.ex }}}}</p>
</a>
<ul style="margin: 24px 0 0; padding: 0; list-style: none">
<sc-for list="{{{{ more }}}}" as="p" hint-placeholder-count="7">
<li style="border-top: 1px solid #D5DBE8"><a href="{{{{ p.href }}}}" style="display: flex; align-items: center; gap: 14px; padding: 14px 0">
<div style="flex: none; width: 96px; height: 96px; border-radius: 16px; overflow: hidden; background: #D9DFEA"><img src="{{{{ p.img }}}}" alt="" width="1200" height="800" loading="lazy" style="width: 100%; height: 100%; object-fit: cover"></div>
<div style="min-width: 0"><p style="{META}; font-size: 13px"><time datetime="{{{{ p.iso }}}}">{{{{ p.date }}}}</time><span style="color: #4A5670">{{{{ p.rt }}}}</span></p><h3 class="clamp3" style="margin: 4px 0 0; font-size: 16px; line-height: 1.3; font-weight: 700">{{{{ p.title }}}}</h3></div>
</a></li>
</sc-for>
</ul>
</section>'''
CLOCK="clock: 'M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm64-88a8,8,0,0,1-8,8H128a8,8,0,0,1-8-8V72a8,8,0,0,1,16,0v48h48A8,8,0,0,1,192,128Z',\n"
LEM='/_blob/b7ce48d3c537b1be87e79845e55d72bb'
def must(t,a,b,n=1):
    assert t.count(a)>=1,a[:70]; return t.replace(a,b)
for name in ('Main.dc.html','Mobile.dc.html'):
    f=P/name; t=f.read_text(); d=name=='Main.dc.html'
    assert '.craq{' not in t
    t=must(t,'@media(prefers-reduced-motion:reduce){',CSS+'@media(prefers-reduced-motion:reduce){')
    # arches
    if d:
        t=must(t,'M4 150V58a50 50 0 0 1 100 0v92M108 150V58a50 50 0 0 1 100 0v92M212 150V58a50 50 0 0 1 100 0v92','M4 143V58a50 50 0 0 1 100 0v85M108 143V58a50 50 0 0 1 100 0v85M212 143V58a50 50 0 0 1 100 0v85')
        t=must(t,'<path d="M4 146h312" stroke="#FFD84D" stroke-width="8">','<path d="M0 146h320" stroke="#FFD84D" stroke-width="8">')
        t=must(t,'<footer style="background: #000A27; color: #fff">','<footer style="position: relative; overflow: hidden; background: #000A27; color: #fff">\n<div class="craq" aria-hidden="true"></div><div class="glint" aria-hidden="true"></div>')
    else:
        t=must(t,'M4 110V54a50 50 0 0 1 100 0v56M108 110V54a50 50 0 0 1 100 0v56M212 110V54a50 50 0 0 1 100 0v56','M4 103V54a50 50 0 0 1 100 0v49M108 103V54a50 50 0 0 1 100 0v49M212 103V54a50 50 0 0 1 100 0v49')
        t=must(t,'<path d="M4 106h312" stroke="#FFD84D" stroke-width="8">','<path d="M0 106h320" stroke="#FFD84D" stroke-width="8">')
        t=must(t,'<footer style="background: #000A27; color: #fff; padding: 64px 16px 0">','<footer style="position: relative; overflow: hidden; background: #000A27; color: #fff; padding: 64px 16px 0">\n<div class="craq" aria-hidden="true"></div><div class="glint" aria-hidden="true"></div>')
    # lemons
    if d:
        t=must(t,'<section class="pad" aria-labelledby="tg-title" style="max-width: 1440px; box-sizing: border-box; margin: 0 auto; padding: 0 80px 120px">','<section class="pad" aria-labelledby="tg-title" style="position: relative; z-index: 2; max-width: 1440px; box-sizing: border-box; margin: 0 auto; padding: 0 80px 120px">')
        t=must(t,'min-height: 440px; box-sizing: border-box; padding: 56px 72px; border-radius: 32px; background: #FFD84D; overflow: hidden">\n<div>','min-height: 440px; box-sizing: border-box; padding: 56px 72px; border-radius: 32px; background: #FFD84D; position: relative">\n<div aria-hidden="true" style="position: absolute; top: -220px; bottom: -220px; left: 0; right: 0; overflow: hidden; pointer-events: none"><img src="'+LEM+'" alt="" width="1000" height="1000" loading="lazy" style="position: absolute; right: -110px; top: 110px; width: 740px; height: auto; transform: rotate(-9deg); filter: drop-shadow(0 28px 36px rgba(110,70,0,.28))"></div>\n<div style="position: relative; z-index: 1">')
        t=re.sub(r'<img src="/_blob/1ac1bd214d9f3c7ed9167d83b13fcb2e" alt="" width="1180" height="1180" loading="lazy" style="width: 100%; max-width: 380px; height: auto; justify-self: center; margin: -24px 0">\n','',t)
    else:
        t=must(t,'<section aria-labelledby="m-tg-title" style="padding: 0 20px 72px">\n<div style="padding: 20px 24px 28px; border-radius: 28px; background: #FFD84D; overflow: hidden">','<section aria-labelledby="m-tg-title" style="position: relative; z-index: 2; padding: 70px 20px 72px">\n<div style="position: relative; padding: 210px 24px 28px; border-radius: 28px; background: #FFD84D">\n<div aria-hidden="true" style="position: absolute; top: -160px; bottom: 0; left: 0; right: 0; overflow: hidden; border-radius: 0 0 28px 28px; pointer-events: none"><img src="'+LEM+'" alt="" width="1000" height="1000" loading="lazy" style="position: absolute; right: -80px; top: 50px; width: 400px; height: auto; transform: rotate(-9deg); filter: drop-shadow(0 20px 26px rgba(110,70,0,.28))"></div>')
        t=re.sub(r'<img src="/_blob/1ac1bd214d9f3c7ed9167d83b13fcb2e" alt="" width="1180" height="1180" loading="lazy" style="display: block; width: 210px; height: 210px; margin: 0 auto 8px">\n','',t)
        t=must(t,'<h2 id="m-tg-title" style="margin: 0 0 10px;','<h2 id="m-tg-title" style="position: relative; margin: 0 0 10px;')
    assert '1ac1bd214d9f3c7ed9167d83b13fcb2e' not in t
    # blog
    sid='blog' if d else 'm-blog'
    i=t.index('<section id="%s"'%sid); j=t.index('</section>',i)+10
    t=t[:i]+(BLOG_D if d else BLOG_M)+t[j:]
    t=must(t,"go: 'M200,64V168",CLOCK+"go: 'M200,64V168")
    t=must(t,'return (this._lib = { I, APTS });',POSTS+'return (this._lib = { I, APTS, POSTS });')
    t=must(t,'const { I, APTS } = this.lib();','const { I, APTS, POSTS } = this.lib();')
    t=must(t,'return {\nI,\naccent:','return {\nI,\nlead: POSTS[0], side: POSTS.slice(1, 4), rest: POSTS.slice(4, 8), more: POSTS.slice(1, 8),\naccent:')
    f.write_text(t); print(name,len(t))
