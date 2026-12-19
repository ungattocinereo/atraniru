# Собирает prototype/hero-gaku-preview.html из уже собранного Main.dc.html:
# тот же CSS и та же разметка hero, только без движка канваса (переменные темы подставлены).
# Запуск: python3 build.py && python3 build_preview.py
import re,os
HERE=os.path.dirname(os.path.abspath(__file__))
P=os.path.join(HERE,'..','prototype')
m=open(os.path.join(P,'Main.dc.html')).read()
fonts=re.search(r'<link href="https://fonts.googleapis.com[^>]*>',m).group(0)
css=re.search(r'<style>(.*?)</style>',m,re.S).group(1)
keep=[l for l in css.split('\n') if l.startswith(('body','a{','.serif','.h2','.t{','.it{','.wc-text','.navi','.cap','.btn','.wrap','.head'))]
herocss=re.search(r'/\* hero-gaku:.*?(?=@media \(prefers-reduced-motion)',css,re.S).group(0)
svgdefs=re.search(r'<filter id="paper">.*?</filter>',m,re.S).group(0)
hero=re.search(r'<section class="hero">.*?</section>',m,re.S).group(0)
hero=hero.replace(' style="{{heroImg}}"','').replace('onClick="{{toggleNight}}"','onclick="toggleTheme()"')
hero=re.sub(r'<sc-if value="\{\{day\}\}"[^>]*>(.*?)</sc-if><sc-if value="\{\{night\}\}"[^>]*>.*?</sc-if>',r'\1',hero,flags=re.S)
# логотип в канвасе лежит в /_blob/ — в превью вне канваса его нет, оставляем только надпись
hero=re.sub(r'<span style="width: 44px;.*?</span>','',hero,count=1,flags=re.S)
assert '_blob' not in hero
assert '{{' not in hero, re.findall(r'\{\{\w+\}\}',hero)
DAY="--paper:#FBFBF8;--ink:#12161D;--muted:#5D6676;--rule:rgba(18,22,29,.13);--card:#FFFFFF;--accent:#1E5D8C;--on-accent:#FFFFFF"
NIGHT="--paper:#0B0E14;--ink:#EEF1F6;--muted:#9AA4B4;--rule:rgba(238,241,246,.14);--card:#151A23;--accent:#8EC3EA;--on-accent:#0B0E14"
html=f"""<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Атрани — hero «Гаку», превью</title>
<link rel="preload" as="image" href="img/hero-gaku-k1.webp" media="(min-width: 1100px) and (min-aspect-ratio: 5/4)">
{fonts}
<style>
/* Сгенерировано gen/build_preview.py из Main.dc.html — правьте gen/tpl.html */
{chr(10).join(keep)}
.root{{--serif:'Noto Serif Display';--wd:72%;--hw:300;--tw:500;{DAY};background:var(--paper);color:var(--ink);font:400 16px/1.6 Manrope,sans-serif;overflow-x:clip;position:relative;transition:background .6s,color .6s}}
.root.night{{{NIGHT}}}
.root.night .hero-art img{{filter:brightness(.62) saturate(.85) hue-rotate(-8deg)}}
.hero-art img{{transition:filter .6s}}
.next{{padding:110px 0 120px;position:relative;z-index:2}}
{herocss}</style>
</head>
<body>
<div class="root" id="root">
<svg width="0" height="0" style="position:absolute" aria-hidden="true">{svgdefs}</svg>
<div aria-hidden="true" style="position:absolute;inset:0;filter:url(#paper);pointer-events:none;z-index:1"></div>
{hero}
<section class="wrap next"><div class="head"><h2 class="serif h2">Путешественнику</h2><p class="cap" style="max-width:340px">Дальше — остальная главная, как в Main.dc.html.</p></div></section>
</div>
<script>function toggleTheme(){{document.getElementById('root').classList.toggle('night')}}</script>
</body>
</html>
"""
open(os.path.join(P,'hero-gaku-preview.html'),'w').write(html)
print('ok',len(html))
