import pathlib

P = pathlib.Path('/private/tmp/claude-501/-Users-greg-Documents-Code-Atraniru/706ccd73-6386-4cbb-8430-2b085084c019/scratchpad/canvas/project')
main = (P / 'Main.dc.html').read_text()
i = main.index('const I = {\n') + len('const I = {\n')
ICONS = main[i:main.index('\n};\nconst APTS', i)]
ICONS += """,
house: 'M219.31,108.68l-80-80a16,16,0,0,0-22.62,0l-80,80A15.87,15.87,0,0,0,32,120v96a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V160h32v56a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V120A15.87,15.87,0,0,0,219.31,108.68ZM208,208H160V152a8,8,0,0,0-8-8H104a8,8,0,0,0-8,8v56H48V120l80-80,80,80Z',
cal: 'M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM72,48v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80H48V48ZM208,208H48V96H208V208Z',
sparkle: 'M197.58,129.06,146,110l-19-51.62a15.92,15.92,0,0,0-29.88,0L78,110l-51.62,19a15.92,15.92,0,0,0,0,29.88L78,178l19,51.62a15.92,15.92,0,0,0,29.88,0L146,178l51.62-19a15.92,15.92,0,0,0,0-29.88ZM137,164.22a8,8,0,0,0-4.74,4.74L112,223.85,91.78,169A8,8,0,0,0,87,164.22L32.15,144,87,123.78A8,8,0,0,0,91.78,119L112,64.15,132.22,119a8,8,0,0,0,4.74,4.74L191.85,144ZM144,40a8,8,0,0,1,8-8h16V16a8,8,0,0,1,16,0V32h16a8,8,0,0,1,0,16H184V64a8,8,0,0,1-16,0V48H152A8,8,0,0,1,144,40ZM248,88a8,8,0,0,1-8,8h-8v8a8,8,0,0,1-16,0V96h-8a8,8,0,0,1,0-16h8V72a8,8,0,0,1,16,0v8h8A8,8,0,0,1,248,88Z',
orange: 'M165.87,72.58A64.06,64.06,0,0,0,200,16a8,8,0,0,0-8-8h-8a64,64,0,0,0-56,33.06A64,64,0,0,0,72,8H64a8,8,0,0,0,0,16h8a48.08,48.08,0,0,1,47.4,40.42,88,88,0,1,0,46.47,8.16ZM183.33,24a48.09,48.09,0,0,1-46.66,40A48.09,48.09,0,0,1,183.33,24ZM128,224a72,72,0,1,1,72-72A72.08,72.08,0,0,1,128,224Zm55.89-62.68a57.5,57.5,0,0,1-46.57,46.57A8.52,8.52,0,0,1,136,208a8,8,0,0,1-1.31-15.89,41.29,41.29,0,0,0,33.43-33.43,8,8,0,0,1,15.78,2.64Z',
wine: 'M205.33,103.67,183.56,29.74A8,8,0,0,0,175.89,24H80.11a8,8,0,0,0-7.67,5.74L50.67,103.67a63.46,63.46,0,0,0,17.42,64.67A87.39,87.39,0,0,0,120,191.63V232H88a8,8,0,1,0,0,16h80a8,8,0,1,0,0-16H136V191.63a87.41,87.41,0,0,0,51.91-23.29A63.46,63.46,0,0,0,205.33,103.67ZM86.09,40h83.82L190,108.19c.09.3.17.6.25.9-21.42,7.68-45.54-1.6-58.63-8.23C106.43,88.11,86.43,86.49,71.68,88.93ZM177,156.65a71.69,71.69,0,0,1-98,0,47.55,47.55,0,0,1-13-48.46l.45-1.52c12-4.06,31.07-5.14,57.93,8.47,11.15,5.65,29.16,12.85,48.43,12.85a68.64,68.64,0,0,0,19.05-2.6A47.2,47.2,0,0,1,177,156.65Z',
bolt: 'M215.79,118.17a8,8,0,0,0-5-5.66L153.18,90.9l14.66-73.33a8,8,0,0,0-13.69-7l-112,120a8,8,0,0,0,3,13l57.63,21.61L88.16,238.43a8,8,0,0,0,13.69,7l112-120A8,8,0,0,0,215.79,118.17ZM109.37,214l10.47-52.38a8,8,0,0,0-5-9.06L62,132.71l84.62-90.66L136.16,94.43a8,8,0,0,0,5,9.06l52.8,19.8Z',
door: 'M232,216H208V40a16,16,0,0,0-16-16H64A16,16,0,0,0,48,40V216H24a8,8,0,0,0,0,16H232a8,8,0,0,0,0-16Zm-40,0H176V40h16ZM64,40h96V216H64Zm80,92a12,12,0,1,1-12-12A12,12,0,0,1,144,132Z',
heart: 'M178,40c-20.65,0-38.73,8.88-50,23.89C116.73,48.88,98.65,40,78,40a62.07,62.07,0,0,0-62,62c0,70,103.79,126.66,108.21,129a8,8,0,0,0,7.58,0C136.21,228.66,240,172,240,102A62.07,62.07,0,0,0,178,40ZM128,214.8C109.74,204.16,32,155.69,32,102A46.06,46.06,0,0,1,78,56c19.45,0,35.78,10.36,42.6,27a8,8,0,0,0,14.8,0c6.82-16.67,23.15-27,42.6-27a46.06,46.06,0,0,1,46,46C224,155.61,146.24,204.15,128,214.8Z',
crown: 'M248,80a28,28,0,1,0-51.12,15.77l-26.79,33L146,73.4a28,28,0,1,0-36.06,0L85.91,128.74l-26.79-33a28,28,0,1,0-26.6,12L47,194.63A16,16,0,0,0,62.78,208H193.22A16,16,0,0,0,209,194.63l14.47-86.85A28,28,0,0,0,248,80ZM128,40a12,12,0,1,1-12,12A12,12,0,0,1,128,40ZM24,80A12,12,0,1,1,36,92,12,12,0,0,1,24,80ZM193.22,192H62.78L48.86,108.52,81.79,149A8,8,0,0,0,88,152a7.83,7.83,0,0,0,1.08-.07,8,8,0,0,0,6.26-4.74l29.3-67.4a27,27,0,0,0,6.72,0l29.3,67.4a8,8,0,0,0,6.26,4.74A7.83,7.83,0,0,0,168,152a8,8,0,0,0,6.21-3l32.93-40.52ZM220,92a12,12,0,1,1,12-12A12,12,0,0,1,220,92Z',
music: 'M212.92,17.69a8,8,0,0,0-6.86-1.45l-128,32A8,8,0,0,0,72,56V166.08A36,36,0,1,0,88,196V110.25l112-28v51.83A36,36,0,1,0,216,164V24A8,8,0,0,0,212.92,17.69ZM52,216a20,20,0,1,1,20-20A20,20,0,0,1,52,216ZM88,93.75V62.25l112-28v31.5ZM180,184a20,20,0,1,1,20-20A20,20,0,0,1,180,184Z',
x: 'M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z',
buildings: 'M240,208H224V96a16,16,0,0,0-16-16H144V32a16,16,0,0,0-24.88-13.32L39.12,72A16,16,0,0,0,32,85.34V208H16a8,8,0,0,0,0,16H240a8,8,0,0,0,0-16ZM208,96V208H144V96ZM48,85.34,128,32V208H48ZM112,112v16a8,8,0,0,1-16,0V112a8,8,0,1,1,16,0Zm-32,0v16a8,8,0,0,1-16,0V112a8,8,0,1,1,16,0Zm0,56v16a8,8,0,0,1-16,0V168a8,8,0,0,1,16,0Zm32,0v16a8,8,0,0,1-16,0V168a8,8,0,0,1,16,0Z'"""


def ico(name, size=20, extra=''):
    return '<svg aria-hidden="true" width="%d" height="%d" viewBox="0 0 256 256" fill="currentColor"%s><path d="{{ %s }}"></path></svg>' % (size, size, extra, name)


NAVB = 'display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border: 0; border-radius: 999px; font: inherit; font-weight: 600; cursor: pointer'
PANEL = 'position: absolute; z-index: 4; top: 100px; right: 80px; box-sizing: border-box; padding: 12px; border-radius: 26px; background: #fff; color: #000A27; box-shadow: 0 30px 80px rgba(0,6,26,.45); display: grid; gap: 12px; transform-origin: 100% 0'
GH = 'display: flex; align-items: center; gap: 8px; margin: 0; padding: 6px 12px 3px; font-size: 12px; font-weight: 700; color: #4A5670'
MINI = 'display: inline-flex; align-items: center; gap: 5px; font-size: 14px; font-weight: 600; color: #4A5670; font-variant-numeric: tabular-nums'
CHIP = 'display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 0 10px; border-radius: 999px; background: #F3F5F9; font-size: 13px; font-weight: 600'
CTA = 'display: inline-flex; align-items: center; gap: 10px; min-height: 46px; padding: 0 20px; border-radius: 999px; background: #FF5722; color: #fff; text-shadow: 0 1px 2px rgba(110,28,0,.35); font-weight: 700'

HTML = f'''<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>Atrani.ru, навигация с деталями, десктоп</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;700;800&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
body{{margin:0;background:#00061A}}
a{{color:inherit;text-decoration:none}}
a:hover{{color:inherit}}
a:focus-visible,button:focus-visible{{outline:3px solid #FF5722;outline-offset:3px}}
.btn{{transition:transform .15s ease-out}}
.btn:hover{{transform:translateY(-2px)}}
.navb{{transition:background-color .15s,color .15s}}
.nrow{{transition:background-color .12s}}
.fade{{transition:opacity .3s ease-out}}
.lnk:hover{{text-decoration:underline;text-underline-offset:.3em}}
.tag{{display:inline-flex;align-items:center;height:34px;padding:0 14px 0 32px;font:700 13px/1 Unbounded,sans-serif;letter-spacing:-.01em;color:#fff;text-shadow:0 1px 2px rgba(110,28,0,.35);background:#FF5722;clip-path:polygon(13px 0,100% 0,100% 100%,13px 100%,0 50%);-webkit-mask:radial-gradient(circle 5px at 19px 50%,transparent 4px,#000 4.5px);mask:radial-gradient(circle 5px at 19px 50%,transparent 4px,#000 4.5px);transform:rotate(-3deg)}}
@keyframes drop{{from{{opacity:0;transform:translateY(-8px)}}to{{opacity:1;transform:none}}}}
.panel{{animation:drop .22s ease-out}}
@media(prefers-reduced-motion:reduce){{.btn,.navb,.nrow,.fade{{transition:none}}.btn:hover{{transform:none}}.panel{{animation:none}}}}
</style>
</helmet>
<div style="position: relative; width: 1440px; height: 900px; overflow: hidden; font-family: Manrope, Arial, sans-serif; font-size: 16px; line-height: 1.5; color: #fff; background: #000A27">
<img src="/_blob/097e91ee15666b68a1a66e569153e84d" alt="" width="1680" height="1000" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 50% 45%">
<div aria-hidden="true" style="position: absolute; inset: 0; background: rgba(0,10,39,.5)"></div>

<header style="position: absolute; top: 0; left: 0; right: 0; z-index: 5; display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 24px 80px">
<a href="Main.dc.html" aria-label="Главная страница Atrani.ru" style="display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 0 22px; border-radius: 999px; background: rgba(0,10,39,.72); backdrop-filter: blur(14px); font-family: Unbounded, sans-serif; font-weight: 700; font-size: 18px">
<svg aria-hidden="true" width="42" height="20" viewBox="0 0 42 20" fill="none" stroke="#FF5722" stroke-width="2.5"><path d="M1.5 20V9a6 6 0 0 1 12 0v11M14.5 20V9a6 6 0 0 1 12 0v11M27.5 20V9a6 6 0 0 1 12 0v11"></path></svg>
<span translate="no">ATRANI<span style="font-weight: 500; opacity: .7">.RU</span></span>
</a>
<nav aria-label="Основное меню" style="display: flex; align-items: center; gap: 4px; padding: 6px; border-radius: 999px; background: rgba(0,10,39,.72); backdrop-filter: blur(14px); font-size: 15px">
<button type="button" class="navb" onClick="{{{{ openExp }}}}" aria-expanded="{{{{ isExp }}}}" style="{NAVB}; background: {{{{ expBg }}}}; color: {{{{ expInk }}}}">{ico('I.map')}Впечатления{ico('I.caret', 14, ' style="transform: {{ expRot }}"')}</button>
<button type="button" class="navb" onClick="{{{{ openApt }}}}" aria-expanded="{{{{ isApt }}}}" style="{NAVB}; background: {{{{ aptBg }}}}; color: {{{{ aptInk }}}}">{ico('I.bed')}Апартаменты{ico('I.caret', 14, ' style="transform: {{ aptRot }}"')}</button>
<button type="button" class="navb" onClick="{{{{ openMore }}}}" aria-expanded="{{{{ isMore }}}}" style="{NAVB}; background: {{{{ moreBg }}}}; color: {{{{ moreInk }}}}; text-shadow: 0 1px 2px rgba(110,28,0,.35); font-weight: 700">{ico('moreIcon')}Меню</button>
</nav>
</header>

<sc-if value="{{{{ isApt }}}}" hint-placeholder-val="{{{{ true }}}}">
<div class="panel" style="{PANEL}; width: 860px; grid-template-columns: minmax(0, 1fr) 318px">
<nav aria-label="Апартаменты">
<sc-for list="{{{{ aptGroups }}}}" as="g" hint-placeholder-count="3">
<h2 style="{GH}">{ico('g.d', 16)}{{{{ g.title }}}}<span style="font-weight: 600; color: #8A94AB">{{{{ g.note }}}}</span></h2>
<ul style="margin: 0; padding: 0; list-style: none">
<sc-for list="{{{{ g.rows }}}}" as="r" hint-placeholder-count="4">
<li><a class="nrow" href="{{{{ r.href }}}}" onMouseEnter="{{{{ r.pick }}}}" onFocus="{{{{ r.pick }}}}" style="display: flex; align-items: center; gap: 10px; min-height: 38px; padding: 0 10px; border-radius: 12px; background: {{{{ r.bg }}}}">
<span style="display: grid; place-items: center; flex: none; width: 30px; height: 30px; border-radius: 10px; background: {{{{ r.tint }}}}; color: {{{{ r.color }}}}">{ico('r.d', 18)}</span>
<strong translate="no" style="flex: 1; min-width: 0; font-size: 15px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{{{ r.name }}}}</strong>
<sc-if value="{{{{ r.inquiry }}}}" hint-placeholder-val="{{{{ false }}}}"><span style="flex: none; padding: 2px 10px; border-radius: 999px; background: #FFD84D; font-size: 12px; font-weight: 700">по&nbsp;запросу</span></sc-if>
<span style="{MINI}; flex: none; width: 44px">{ico('I.users', 16)}{{{{ r.g }}}}</span>
<span style="{MINI}; flex: none; width: 40px">{ico('I.bed', 16)}{{{{ r.b }}}}</span>
{ico('I.go', 16, ' style="flex: none; color: #FF5722; opacity: {{ r.arrow }}"')}
</a></li>
</sc-for>
</ul>
</sc-for>
<a class="lnk" href="Apartments.dc.html" style="display: inline-flex; align-items: center; gap: 8px; min-height: 40px; margin: 2px 12px 0; font-size: 15px; font-weight: 700">Все апартаменты{ico('I.right', 18)}</a>
</nav>
<aside aria-live="polite" style="box-sizing: border-box; padding: 10px 10px 14px; border-radius: 18px; background: #F3F5F9; display: flex; flex-direction: column">
<div style="position: relative; height: 168px; border-radius: 12px; overflow: hidden; background: #D9DFEA">
<sc-for list="{{{{ aptPhotos }}}}" as="ph" hint-placeholder-count="10">
<img class="fade" src="{{{{ ph.img }}}}" alt="" width="1400" height="933" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: {{{{ ph.op }}}}">
</sc-for>
<span style="position: absolute; left: 12px; top: 12px; display: inline-flex; align-items: center; gap: 8px; min-height: 30px; padding: 0 12px 0 5px; border-radius: 999px; background: #fff; font-size: 13px; font-weight: 700"><span style="display: grid; place-items: center; width: 22px; height: 22px; border-radius: 999px; background: {{{{ cur.tint }}}}; color: {{{{ cur.color }}}}">{ico('cur.d', 16)}</span>{{{{ cur.kind }}}}</span>
</div>
<p translate="no" style="margin: 12px 6px 4px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 18px; line-height: 1.15; letter-spacing: -0.025em">{{{{ cur.name }}}}</p>
<p style="margin: 0 6px 10px; font-size: 14px; color: #4A5670">{{{{ cur.desc }}}}</p>
<p style="display: flex; flex-wrap: wrap; gap: 5px; margin: 0 6px 12px">
<span style="{CHIP}; background: #fff">{ico('I.pin', 16)}{{{{ cur.place }}}}</span>
<span style="{CHIP}; background: #fff">{ico('I.users', 16)}{{{{ cur.guests }}}}</span>
<span style="{CHIP}; background: #fff">{ico('I.bed', 16)}{{{{ cur.beds }}}}</span>
<span style="{CHIP}; background: #fff">{ico('I.buildings', 16)}{{{{ cur.house }}}}</span>
</p>
<a class="btn" href="{{{{ cur.href }}}}" style="{CTA}; align-self: flex-start; margin: auto 6px 0">{ico('I.cal')}{{{{ cur.cta }}}}</a>
</aside>
</div>
</sc-if>

<sc-if value="{{{{ isExp }}}}" hint-placeholder-val="{{{{ false }}}}">
<div class="panel" style="{PANEL}; width: 800px; grid-template-columns: minmax(0, 1fr) 300px">
<nav aria-label="Впечатления">
<h2 style="{GH}">{ico('I.map', 16)}Планы на&nbsp;день</h2>
<ul style="margin: 0; padding: 0; list-style: none">
<sc-for list="{{{{ expRows }}}}" as="r" hint-placeholder-count="5">
<li><a class="nrow" href="{{{{ r.href }}}}" onMouseEnter="{{{{ r.pick }}}}" onFocus="{{{{ r.pick }}}}" style="display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 0 10px; border-radius: 14px; background: {{{{ r.bg }}}}">
<span style="display: grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: 999px; background: #000A27; color: #fff">{ico('r.d', 20)}</span>
<span style="flex: 1; min-width: 0"><strong style="display: block; font-size: 15px; font-weight: 700">{{{{ r.label }}}}</strong><span style="display: block; font-size: 13px; color: #4A5670">{{{{ r.note }}}}</span></span>
<sc-if value="{{{{ r.hasPrice }}}}" hint-placeholder-val="{{{{ true }}}}"><span class="tag" style="flex: none">{{{{ r.price }}}}</span></sc-if>
</a></li>
</sc-for>
</ul>
<a class="lnk" href="/experience" style="display: inline-flex; align-items: center; gap: 8px; min-height: 40px; margin: 2px 12px 0; font-size: 15px; font-weight: 700">Все впечатления{ico('I.right', 18)}</a>
</nav>
<aside aria-live="polite" style="box-sizing: border-box; padding: 10px 10px 14px; border-radius: 18px; background: #000A27; color: #fff; display: flex; flex-direction: column">
<div style="position: relative; height: 168px; border-radius: 84px 84px 12px 12px; overflow: hidden; background: #0A1628; display: grid; place-items: center; color: #FF5722">
{ico('exp.d', 72)}
<sc-for list="{{{{ expPhotos }}}}" as="ph" hint-placeholder-count="3">
<img class="fade" src="{{{{ ph.img }}}}" alt="" width="1200" height="800" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: {{{{ ph.op }}}}">
</sc-for>
</div>
<p style="margin: 12px 6px 4px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 18px; line-height: 1.15; letter-spacing: -0.025em">{{{{ exp.label }}}}</p>
<p style="margin: 0 6px 12px; font-size: 14px; color: #C5CDDF">{{{{ exp.desc }}}}</p>
<a class="btn" href="{{{{ exp.href }}}}" style="{CTA}; align-self: flex-start; margin: auto 6px 0">Подробнее{ico('I.go')}</a>
</aside>
</div>
</sc-if>

<sc-if value="{{{{ isMore }}}}" hint-placeholder-val="{{{{ false }}}}">
<div class="panel" style="{PANEL}; width: 800px; grid-template-columns: minmax(0, 1fr) 250px">
<nav aria-label="Меню" style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-content: start">
<sc-for list="{{{{ moreGroups }}}}" as="g" hint-placeholder-count="2">
<div>
<h2 style="{GH}">{ico('g.d', 16)}{{{{ g.title }}}}</h2>
<ul style="margin: 0; padding: 0; list-style: none">
<sc-for list="{{{{ g.rows }}}}" as="r" hint-placeholder-count="5">
<li><a class="nrow" href="{{{{ r.href }}}}" onMouseEnter="{{{{ r.pick }}}}" onFocus="{{{{ r.pick }}}}" style="display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 10px; border-radius: 12px; background: {{{{ r.bg }}}}">
<span style="display: grid; place-items: center; flex: none; width: 34px; height: 34px; border-radius: 10px; background: #F3F5F9; color: #FF5722">{ico('r.d', 18)}</span>
<span style="flex: 1; min-width: 0"><strong style="display: block; font-size: 15px; font-weight: 700">{{{{ r.label }}}}</strong><span translate="{{{{ r.tr }}}}" style="display: block; font-size: 12px; color: #4A5670">{{{{ r.note }}}}</span></span>
</a></li>
</sc-for>
</ul>
</div>
</sc-for>
</nav>
<aside style="display: flex; flex-direction: column; gap: 12px">
<a class="btn" href="https://t.me/amalfinovosti" style="flex: 1; box-sizing: border-box; padding: 16px 16px 14px; border-radius: 18px; background: #FFD84D; color: #000A27; display: flex; flex-direction: column">
<img src="/_blob/1ac1bd214d9f3c7ed9167d83b13fcb2e" alt="" width="1180" height="1180" style="width: 104px; height: auto; align-self: center; margin: -4px 0 4px">
<strong style="font-family: Unbounded, sans-serif; font-size: 16px; line-height: 1.15; letter-spacing: -0.02em">Меж двух лимонов</strong>
<span style="margin: 4px 0 10px; font-size: 13px">Море, дороги и&nbsp;события глазами местных.</span>
<span style="display: inline-flex; align-items: center; gap: 8px; margin-top: auto; font-weight: 700">{ico('I.tg')}Читать канал</span>
</a>
<button type="button" onClick="{{{{ toggleNight }}}}" style="display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 16px; border: 0; border-radius: 16px; background: #000A27; color: #fff; font: inherit; font-weight: 700; cursor: pointer"><span style="color: #FFD84D; display: grid">{ico('themeIcon', 22)}</span>{{{{ themeLabel }}}}</button>
</aside>
</div>
</sc-if>

<p style="position: absolute; left: 80px; bottom: 28px; z-index: 1; margin: 0; font-family: Unbounded, sans-serif; font-weight: 800; font-size: 84px; line-height: .9; letter-spacing: -0.04em; opacity: .9">АТРАНИ</p>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"panel":{{"editor":"enum","options":["Апартаменты","Впечатления","Меню"],"default":"Апартаменты"}},"$preview":{{"width":1440,"height":900}}}}'>
class Component extends DCLogic {{
lib() {{
if (this._lib) return this._lib;
const I = {{
{ICONS}
}};
return (this._lib = I);
}}
renderVals() {{
const I = this.lib();
const s = this.state || {{}};
const fromProp = {{ 'Апартаменты': 'apt', 'Впечатления': 'exp', 'Меню': 'more' }}[this.props.panel] || 'apt';
const tab = s.tab === undefined ? fromProp : s.tab;
const night = s.night ?? false;
const sel = s.sel || {{}};
const open = (t) => () => this.setState({{ tab: tab === t ? null : t }});
const pick = (t, k) => () => this.setState({{ sel: {{ ...sel, [t]: k }} }});
const A = (id, kind, name, d, color, tint, g, b, place, house, img, desc, inquiry) => ({{ id, kind, name, d, color, tint, g, b, place, house, img, desc, inquiry: !!inquiry }});
const APTS = [
A('casa-carina', 'apt', 'Casa Carina', I.heart, '#e11d48', '#fff1f2', 4, 2, 'Атрани', 'дом Dipino', 'ba85e4f390ac299981da3925294078fb', 'Светлые апартаменты в самом центре: гостиная, кухня и терраса с видом на море.'),
A('awesome-view', 'apt', 'Apartments with an awesome view', I.sparkle, '#8b5cf6', '#f5f3ff', 4, 2, 'Атрани', 'дом Dragone', '26accf610b09475889ef32f7fd456f29', 'Панорамный вид на побережье из каждого окна.'),
A('harmony-suite', 'apt', 'Harmony Suite', I.music, '#059669', '#ecfdf5', 2, 1, 'Атрани', 'дом Dipino', '1244b77d506d376b7d1b6eeaef370371', 'Элегантный люкс для пар в сердце Атрани.'),
A('royal-suite', 'apt', 'Royal Suite', I.crown, '#ca8a04', '#fefce8', 4, 2, 'Атрани', 'дом Dipino', '41a9d79eda3fc4916aa46ab80536548a', 'Просторная планировка, стильный интерьер и полное оснащение.'),
A('vintage-room', 'room', 'Vintage Room', I.wine, '#be185d', '#fdf2f8', 2, 1, 'Атрани', 'дом Dragone', '040b23651ee3988d933b15a5877bbdb4', 'Комната в историческом стиле с подлинными деталями интерьера.'),
A('central-room', 'room', 'Central Room', I.door, '#2563eb', '#eff6ff', 2, 1, 'Атрани', 'дом Dragone', '65f56e83575c6ff6360da18dc9f87aa2', 'Комната в самом центре, рядом с мишленовским рестораном и пляжем.', true),
A('orange-room', 'room', 'Orange Room', I.orange, '#ea580c', '#fff7ed', 2, 1, 'Атрани', 'дом Dragone', 'b3cf32e09008a3270457024919e1c819', 'Яркая комната с солнечным настроением и всем необходимым.'),
A('solo-room', 'room', 'Solo Room', I.user, '#4f46e5', '#eef2ff', 1, 1, 'Атрани', 'дом Dragone', '8c9e51060b3db64c8ecbd2f54536ea15', 'Для тех, кто путешествует в одиночку.'),
A('bunkbed-room', 'room', 'Bunkbed Room', I.bolt, '#0891b2', '#ecfeff', 2, 2, 'Атрани', 'дом Dragone', 'f1b4c48a4a144bd28cec3e1185fafcc8', 'Двухъярусная кровать и компактное пространство для друзей.'),
A('villa-ravello', 'villa', 'Villa in Ravello', I.buildings, '#0f766e', '#f0fdfa', 6, 3, 'Равелло', 'отдельная вилла', 'cd1dd6d03b5ebcebe14f52101b3253e0', 'Вилла с видом на горы и море. Уединение для особого отдыха.')
];
const KIND = {{ apt: 'Апартаменты', room: 'Комната', villa: 'Вилла' }};
const curId = sel.apt || 'casa-carina';
const gw = (n) => (n === 1 ? '1 гость' : n === 2 ? '2 гостя' : 'до ' + n + ' гостей');
const bw = (n) => (n === 1 ? '1 кровать' : n + ' кровати');
const row = (a) => ({{ ...a, href: 'Apartments.dc.html#apt-' + a.id, pick: pick('apt', a.id), bg: a.id === curId ? '#F3F5F9' : 'transparent', arrow: a.id === curId ? 1 : 0 }});
const grp = (k, title, d) => {{ const rows = APTS.filter((a) => a.kind === k).map(row); return {{ title, d, note: String(rows.length), rows }}; }};
const c = APTS.find((a) => a.id === curId);
const E = (id, label, note, href, d, price, img, desc) => ({{ id, label, note, href, d, price: price || '', hasPrice: !!price, img, desc }});
const EXP = [
E('boat', 'По морю', 'Гроты, бухты и купание с лодки', '/tours-boat', I.boat, 'По запросу', 'f75e75829c8947ab9cd5c61eb52100ff', 'Вдоль берега к гротам и бухтам, где можно бросить якорь и искупаться.'),
E('car', 'На машине', 'Горные деревни и панорамы', '/tours-car', I.car, '', '', 'Горные деревни и смотровые площадки над побережьем.'),
E('moto', 'Мото', 'Серпантин на двух колёсах', '/tours-moto', I.moto, '', '', 'Серпантин Амальфитанского побережья на двух колёсах.'),
E('food', 'Гастрономия', 'Вино, моцарелла, местная кухня', '/tours-gastronomy', I.fork, 'от €450', 'af9c59485d6d48afad1c5d1f734ad8a8', 'На машине в горные деревни Трамонти за местным вином и моцареллой.'),
E('photo', 'Фотопрогулки', 'Атрани, Равелло, Позитано', '/photos', I.camera, 'от €200', '6ca3ff7b1eeaa8dfecb1ec5581b8011a', 'Улочки Атрани, сады Равелло или террасы Позитано в вашем фотоальбоме.')
];
const expId = sel.exp || 'boat';
const ex = EXP.find((e) => e.id === expId);
const moreId = sel.more || '';
const M = (label, note, href, d, tr) => ({{ label, note, href, d, tr: tr || 'yes', pick: pick('more', label), bg: moreId === label ? '#F3F5F9' : 'transparent' }});
const on = (t) => (tab === t ? '#fff' : 'transparent');
const ink = (t) => (tab === t ? '#000A27' : '#fff');
return {{
I,
isApt: tab === 'apt', isExp: tab === 'exp', isMore: tab === 'more',
openApt: open('apt'), openExp: open('exp'), openMore: open('more'),
aptBg: on('apt'), aptInk: ink('apt'), expBg: on('exp'), expInk: ink('exp'),
moreBg: tab === 'more' ? '#fff' : '#FF5722',
moreInk: tab === 'more' ? '#000A27' : '#fff',
moreIcon: tab === 'more' ? I.x : I.list,
aptRot: tab === 'apt' ? 'rotate(180deg)' : 'none',
expRot: tab === 'exp' ? 'rotate(180deg)' : 'none',
aptGroups: [grp('apt', 'Апартаменты', I.house), grp('room', 'Комнаты', I.bed), grp('villa', 'Вилла', I.sun)],
aptPhotos: APTS.map((a) => ({{ img: '/_blob/' + a.img, op: a.id === curId ? 1 : 0 }})),
cur: {{ ...c, kind: KIND[c.kind], guests: gw(c.g), beds: bw(c.b), href: 'Apartments.dc.html#apt-' + c.id, cta: c.inquiry ? 'Запросить даты' : 'Смотреть даты' }},
expRows: EXP.map((e) => ({{ ...e, pick: pick('exp', e.id), bg: e.id === expId ? '#F3F5F9' : 'transparent' }})),
expPhotos: EXP.filter((e) => e.img).map((e) => ({{ img: '/_blob/' + e.img, op: e.id === expId ? 1 : 0 }})),
exp: ex,
moreGroups: [
{{ title: 'Связь и блог', d: I.chat, rows: [
M('Telegram', '@cinereo', 'https://t.me/cinereo', I.tg, 'no'),
M('Контакты', 'Форма и адрес', '/contacts', I.chat),
M('Бложенька', 'Истории и советы', '/blog', I.book),
M('О нас', 'Кто вас встречает', '/about', I.user) ] }},
{{ title: 'Побережье', d: I.pin, rows: [
M('Гришин гид', 'Путеводитель по побережью', 'https://guide.amalfi.day/ru', I.guide),
M('Как добраться', 'Автобусы, паромы, трансфер', '/transport', I.bus),
M('Парковки', 'Где оставить машину', '/parking', I.parking),
M('«Орёл и решка»', 'Как снимали выпуск в Амальфи', '/orel-i-reshka-amalfi', I.video) ] }}
],
toggleNight: () => this.setState({{ night: !night }}),
themeIcon: night ? I.sun : I.moon,
themeLabel: night ? 'Светлая тема' : 'Тёмная тема'
}};
}}
}}
</script>
</body>
</html>
'''
(P / 'Nav.dc.html').write_text(HTML)
print(len(HTML))
