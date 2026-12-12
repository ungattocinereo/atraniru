#!/usr/bin/env python3
"""Generates the logo-sketch canvas (project/*.dc.html + canvas.json) for atrani.ru."""
import json, math, os, sys

OUT = sys.argv[1]
os.makedirs(os.path.join(OUT, 'project'), exist_ok=True)

# ---------------------------------------------------------------- palettes
PAL = {
  'day': dict(sky='#BFE3F5', sky2='#E8F5FB', sea='#1C8FC2', sea2='#46B3DE', cliff='#7E8C6A', cliff2='#A2AD86',
              stone='#C9B08A', arch='#8A6F4C', sand='#E9D6B0', win='#3B4A63',
              houses=['#F7F1E6', '#F4D9C6', '#FBE7B5', '#EFEAE0', '#F6C9B5', '#FFFFFF'],
              drum='#FBF6EA', dome='#2E8B57', stripe='#FFD84D', tower='#E9DDC6', roof='#C0541D'),
  'dawn': dict(sky='#F7B9A6', sky2='#FDE6C8', sea='#6F86B8', sea2='#E9A9A0', cliff='#8C6F86', cliff2='#B08CA0',
               stone='#D9AE94', arch='#8E5F57', sand='#F1D2B8', win='#7A4E5A',
               houses=['#FBE3D6', '#F7C9B8', '#FCE6C4', '#F5DCD3', '#F9D0BE', '#FFF3EA'],
               drum='#FFF0E4', dome='#3F8F6A', stripe='#FFD84D', tower='#F4D7C6', roof='#C0541D'),
  'autumn': dict(sky='#F6C770', sky2='#FBE7B8', sea='#2F6E8F', sea2='#4D8EA8', cliff='#8F6A3A', cliff2='#B48A4F',
                 stone='#C79A68', arch='#7A4F2A', sand='#E8C994', win='#5A3A22',
                 houses=['#F8E7CC', '#F2C69A', '#F9D98E', '#EFD9BD', '#E9A877', '#FFF4E0'],
                 drum='#FBEFD9', dome='#3A7D4E', stripe='#FFD84D', tower='#EAD3AE', roof='#B8380F'),
  'night': dict(sky='#000A27', sky2='#0E2350', sea='#0A1628', sea2='#16305C', cliff='#0E1C3A', cliff2='#18294D',
                stone='#3B3A4A', arch='#FF8A50', sand='#2A2E45', win='#FFD84D',
                houses=['#2B3A60', '#34406A', '#2F3D63', '#3A4672', '#283659', '#3E4B78'],
                drum='#4A5680', dome='#1F5B45', stripe='#FFD84D', tower='#46527C', roof='#8E3412'),
  'ceramic': dict(sky='#FBF6EA', sky2='#FBF6EA', sea='#1E4FA8', sea2='#3D72C9', cliff='#3C8D4B', cliff2='#5BA866',
                  stone='#F2B705', arch='#1E4FA8', sand='#F7D774', win='#1E4FA8',
                  houses=['#FBF6EA', '#FFFFFF', '#FBF6EA', '#FFFFFF', '#FBF6EA', '#FFFFFF'],
                  drum='#FBF6EA', dome='#3C8D4B', stripe='#F2B705', tower='#FBF6EA', roof='#E0661B'),
}

HOUSES = [  # x, y, w, h  (base of town at y=110)
  (44, 86, 22, 24), (66, 80, 20, 30), (86, 88, 18, 22), (104, 82, 14, 28),
  (52, 66, 18, 22), (70, 58, 20, 24), (90, 66, 16, 22), (106, 62, 12, 22),
  (62, 46, 16, 20), (78, 40, 18, 20), (96, 48, 14, 20),
  (72, 28, 14, 14), (86, 24, 12, 18),
]


def town(p, uid, frame='arch', glow=False, outline=None):
  """Atrani 'character': viewBox 0 -40 200 200. Returns svg inner markup."""
  s = []
  s.append(f'<defs><linearGradient id="{uid}-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{p["sky"]}"></stop><stop offset="1" stop-color="{p["sky2"]}"></stop></linearGradient>'
           f'<linearGradient id="{uid}-sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{p["sea2"]}"></stop><stop offset="1" stop-color="{p["sea"]}"></stop></linearGradient>')
  if frame == 'arch':
    s.append(f'<clipPath id="{uid}-clip"><path d="M8 160V52A92 92 0 0 1 192 52V160Z"></path></clipPath>')
  else:
    s.append(f'<clipPath id="{uid}-clip"><rect x="0" y="-40" width="200" height="200"></rect></clipPath>')
  s.append('</defs>')
  s.append(f'<g clip-path="url(#{uid}-clip)">')
  s.append(f'<rect x="0" y="-40" width="200" height="200" fill="url(#{uid}-sky)"></rect>')
  return s


def town_body(p, glow=False):
  s = []
  # cliffs
  s.append(f'<path d="M0 124V30Q18 6 36 16L48 40Q56 60 54 90L58 124Z" fill="{p["cliff"]}"></path>')
  s.append(f'<path d="M200 124V22Q182 0 164 14L150 44Q140 70 146 124Z" fill="{p["cliff"]}"></path>')
  s.append(f'<path d="M0 124V60Q14 44 30 54L40 80L44 124Z" fill="{p["cliff2"]}" opacity=".7"></path>')
  # houses
  for i, (x, y, w, h) in enumerate(HOUSES):
    c = p['houses'][i % len(p['houses'])]
    s.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{c}"></rect>')
    nx = max(1, w // 8)
    for k in range(nx):
      wx = x + (w / (nx + 1)) * (k + 1) - 1.2
      wy = y + 5
      s.append(f'<rect x="{wx:.1f}" y="{wy}" width="2.4" height="3.6" rx=".6" fill="{p["win"]}"></rect>')
      if h > 18:
        s.append(f'<rect x="{wx:.1f}" y="{wy+8}" width="2.4" height="3.6" rx=".6" fill="{p["win"]}"></rect>')
  # bell tower
  s.append(f'<rect x="150" y="50" width="11" height="62" fill="{p["tower"]}"></rect>')
  s.append(f'<path d="M148.5 50L155.5 37L162.5 50Z" fill="{p["roof"]}"></path>')
  s.append(f'<path d="M153 64V60a2.5 2.5 0 0 1 5 0V64Z" fill="{p["win"]}"></path>')
  s.append(f'<path d="M153 78V74a2.5 2.5 0 0 1 5 0V78Z" fill="{p["win"]}"></path>')
  # church + majolica dome
  s.append(f'<rect x="118" y="84" width="30" height="28" fill="{p["drum"]}"></rect>')
  s.append(f'<rect x="121" y="80" width="24" height="5" fill="{p["drum"]}"></rect>')
  s.append(f'<path d="M121 80A12 12 0 0 1 145 80Z" fill="{p["dome"]}"></path>')
  for dx in (-8, -4, 0, 4, 8):
    s.append(f'<path d="M133 68.4Q{133+dx*1.25:.1f} 71 {133+dx} 80" fill="none" stroke="{p["stripe"]}" stroke-width="1.4"></path>')
  s.append(f'<rect x="131.5" y="63" width="3" height="5.5" fill="{p["drum"]}"></rect>')
  s.append(f'<path d="M133 58V63M131 60.2H135" stroke="{p["roof"]}" stroke-width="1"></path>')
  s.append(f'<path d="M127 98V93a3 3 0 0 1 6 0V98Z" fill="{p["win"]}"></path><path d="M137 98V93a3 3 0 0 1 6 0V98Z" fill="{p["win"]}"></path>')
  # viaduct arcade
  s.append(f'<rect x="0" y="110" width="200" height="18" fill="{p["stone"]}"></rect>')
  s.append(f'<rect x="0" y="108" width="200" height="2.4" fill="{p["arch"]}" opacity=".55"></rect>')
  for i in range(9):
    x0 = 6 + i * 22
    s.append(f'<path d="M{x0} 128V120A7 7 0 0 1 {x0+14} 120V128Z" fill="{p["arch"]}"></path>')
    if glow:
      s.append(f'<circle cx="{x0+7}" cy="121" r="2.2" fill="#FFD84D"></circle>')
  # beach + umbrellas
  s.append(f'<rect x="0" y="128" width="200" height="6" fill="{p["sand"]}"></rect>')
  for i, c in enumerate(['#FF5722', '#FFFFFF', '#FFD84D', '#FF5722', '#FFFFFF', '#FFD84D', '#FF5722']):
    ux = 40 + i * 18
    s.append(f'<path d="M{ux-4} 130A4 3 0 0 1 {ux+4} 130Z" fill="{c}"></path>')
  # sea
  s.append(f'<rect x="0" y="134" width="200" height="30" fill="url(#__SEA__)"></rect>')
  for y, a in ((142, .5), (150, .35), (156, .25)):
    s.append(f'<path d="M30 {y}q6 -2.5 12 0t12 0M110 {y+2}q6 -2.5 12 0t12 0" fill="none" stroke="#FFFFFF" stroke-opacity="{a}" stroke-width="1.2" stroke-linecap="round"></path>')
  return s


def town_svg(pal, uid, extras_back='', extras_front='', frame='arch', glow=False, label='', size='100%', rim=None):
  p = PAL[pal]
  s = town(p, uid, frame)
  s.append(extras_back)
  s += [x.replace('__SEA__', f'{uid}-sea') for x in town_body(p, glow)]
  s.append(extras_front)
  s.append('</g>')
  if frame == 'arch' and rim:
    s.append(f'<path d="M8 160V52A92 92 0 0 1 192 52V160" fill="none" stroke="{rim}" stroke-width="5"></path>')
  return (f'<svg role="img" aria-label="{label}" viewBox="0 -40 200 200" style="display: block; width: {size}; height: auto">'
          + ''.join(s) + '</svg>')


def leaf(x, y, r, c, s=1.0):
  return (f'<path transform="translate({x} {y}) rotate({r}) scale({s})" d="M0 -6C5 -3 5 3 0 7C-5 3 -5 -3 0 -6Z" fill="{c}"></path>'
          f'<path transform="translate({x} {y}) rotate({r}) scale({s})" d="M0 -5V6" stroke="#7A4F2A" stroke-width=".6"></path>')


def lemon(x, y, r, s=1.0):
  return (f'<g transform="translate({x} {y}) rotate({r}) scale({s})">'
          f'<path d="M-9 0C-9 -6 -4 -8 0 -8C4 -8 9 -6 9 0C9 6 4 8 0 8C-4 8 -9 6 -9 0Z" fill="#FFD84D"></path>'
          f'<path d="M-9 0L-11.5 0M9 0L11.5 0" stroke="#E0B300" stroke-width="2" stroke-linecap="round"></path>'
          f'<ellipse cx="-3" cy="-3" rx="3" ry="1.4" fill="#FFF3B0"></ellipse></g>')


def lemon_leaf(x, y, r, s=1.0):
  return (f'<g transform="translate({x} {y}) rotate({r}) scale({s})"><path d="M0 0C6 -6 16 -6 22 0C16 6 6 6 0 0Z" fill="#3C8D4B"></path>'
          f'<path d="M1 0H20" stroke="#2A6B36" stroke-width=".8"></path></g>')


def grapes(x, y, s=1.0):
  pts = [(0, 0), (6, 0), (12, 0), (3, 5), (9, 5), (15, 5), (6, 10), (12, 10), (9, 15), (3, -5), (9, -5)]
  g = [f'<g transform="translate({x} {y}) scale({s})">', '<path d="M7 -10Q8 -16 13 -18" fill="none" stroke="#6B4A2B" stroke-width="1.4"></path>',
       '<path d="M8 -12C14 -22 26 -18 24 -8C18 -12 12 -10 8 -12Z" fill="#6E8F3A"></path>']
  for (a, b) in pts:
    g.append(f'<circle cx="{a}" cy="{b}" r="3.4" fill="#6B2E5E"></circle><circle cx="{a-1}" cy="{b-1}" r="1" fill="#B77AA6"></circle>')
  g.append('</g>')
  return ''.join(g)


# ---------------------------------------------------------------- seasonal decor
def dawn_back():
  return ('<circle cx="100" cy="96" r="30" fill="#FFD9A0" opacity=".9"></circle>'
          '<circle cx="100" cy="96" r="46" fill="#FFE7C2" opacity=".35"></circle>'
          + ''.join(f'<path d="M100 96L{100+70*math.cos(math.radians(a)):.1f} {96-70*math.sin(math.radians(a)):.1f}" stroke="#FFF1DC" stroke-width="2" opacity=".5"></path>' for a in range(20, 170, 20)))


def dawn_front():
  petals = [(30, -6, 20), (56, 14, -30), (160, -2, 45), (178, 30, 10), (130, 18, -60), (92, -16, 30)]
  return ''.join(f'<ellipse transform="translate({x} {y}) rotate({r})" rx="3.2" ry="1.8" fill="#F7A6B8"></ellipse>' for x, y, r in petals) + \
         '<path d="M26 -8q8 -6 16 0" fill="none" stroke="#7A4E5A" stroke-width="1.2" stroke-linecap="round"></path><path d="M44 -2q6 -4 12 0" fill="none" stroke="#7A4E5A" stroke-width="1.2" stroke-linecap="round"></path>'


def summer_back():
  return '<circle cx="170" cy="-4" r="16" fill="#FFF3B0"></circle><circle cx="170" cy="-4" r="26" fill="#FFFFFF" opacity=".35"></circle>'


def summer_front():
  return (lemon_leaf(6, -8, 20, 1.2) + lemon_leaf(18, 4, 70, 1.0) + lemon(30, 10, -20, 1.1) + lemon(14, 24, 30, .95)
          + lemon_leaf(194, 6, 160, 1.2) + lemon(176, 22, 20, 1.1)
          + '<path d="M120 4q4 -4 8 0q4 -4 8 0" fill="none" stroke="#3B4A63" stroke-width="1.3" stroke-linecap="round"></path>')


def autumn_back():
  return '<circle cx="34" cy="0" r="18" fill="#FFE2A0" opacity=".85"></circle>'


def autumn_front():
  lv = [(60, -10, 30, '#FFD84D'), (120, 0, -40, '#FF8A50'), (150, -22, 60, '#FFD84D'), (100, 30, 10, '#E9A13B'),
        (36, 40, -70, '#FF8A50'), (176, 50, 120, '#FFD84D'), (80, 98, 45, '#E9A13B'), (168, 92, -20, '#FF8A50')]
  return grapes(150, 6, 1.05) + ''.join(leaf(x, y, r, c, 1.1) for x, y, r, c in lv)


def night_back():
  stars = [(30, -4), (60, 10), (112, -14), (176, 6), (140, 20), (88, 4), (20, 30), (186, 40)]
  return (''.join(f'<circle cx="{x}" cy="{y}" r="1.2" fill="#E4E9F5"></circle>' for x, y in stars)
          + '<path d="M164 -8a12 12 0 1 0 10 18a10 10 0 1 1 -10 -18Z" fill="#FFD84D"></path>')


def night_front():
  # string of lights over the town + fireworks for Maddalena
  dots = []
  for i in range(14):
    t = i / 13
    x = 12 + t * 176
    y = 30 + 14 * math.sin(math.pi * t)
    dots.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="1.8" fill="{"#FFD84D" if i % 2 else "#FF8A50"}"></circle>')
  fw = ''.join(f'<path d="M100 0L{100+12*math.cos(math.radians(a)):.1f} {0+12*math.sin(math.radians(a)):.1f}" stroke="#FF8A50" stroke-width="1.2" stroke-linecap="round"></path>' for a in range(0, 360, 30))
  return ('<path d="M12 30Q100 58 188 30" fill="none" stroke="#C5CDDF" stroke-opacity=".5" stroke-width=".6"></path>' + ''.join(dots) + fw)


# ---------------------------------------------------------------- concept marks
def mark_arches(color='#FF5722', dome='#FFD84D', stripe='#2E8B57', w=84):
  return (f'<svg aria-hidden="true" viewBox="0 0 60 40" style="display: block; width: {w}px; height: auto">'
          f'<path d="M4 39V24a6 6 0 0 1 12 0V39M21 39V20a9 9 0 0 1 18 0V39M44 39V24a6 6 0 0 1 12 0V39" fill="none" stroke="{color}" stroke-width="3.2"></path>'
          f'<path d="M22.5 10.5A7.5 7.5 0 0 1 37.5 10.5Z" fill="{dome}"></path>'
          f'<path d="M30 3.2Q28.6 6 27 10.5M30 3.2Q31.4 6 33 10.5M30 3.2V10.5" fill="none" stroke="{stripe}" stroke-width="1.1"></path>'
          f'<path d="M30 0.5V3.2" stroke="{dome}" stroke-width="1.4"></path></svg>')


def mark_lemon_dome(w=170, bg='none'):
  stripes = ''.join(f'<path d="M60 26Q{60+dx*1.5:.0f} 50 {60+dx} 86" fill="none" stroke="#2E8B57" stroke-width="3.2"></path>' for dx in (-28, -14, 0, 14, 28))
  return (f'<svg role="img" aria-label="Лимон-купол: майоликовый купол церкви в форме лимона" viewBox="0 0 120 120" style="display: block; width: {w}px; height: auto">'
          '<defs><clipPath id="ld-clip"><path d="M60 22C88 22 104 50 104 74C104 92 86 100 60 100C34 100 16 92 16 74C16 50 32 22 60 22Z"></path></clipPath></defs>'
          '<path d="M60 22C88 22 104 50 104 74C104 92 86 100 60 100C34 100 16 92 16 74C16 50 32 22 60 22Z" fill="#FFD84D"></path>'
          f'<g clip-path="url(#ld-clip)">{stripes}<rect x="10" y="90" width="100" height="14" fill="#F3F5F9"></rect>'
          '<path d="M16 90H104" stroke="#2E8B57" stroke-width="2"></path></g>'
          '<path d="M60 22V8" stroke="#B8380F" stroke-width="3"></path><path d="M55 12H65" stroke="#B8380F" stroke-width="3"></path>'
          '<path d="M60 22C66 10 80 6 90 10C84 20 72 24 60 22Z" fill="#3C8D4B"></path>'
          '<ellipse cx="44" cy="46" rx="8" ry="4" transform="rotate(-35 44 46)" fill="#FFF3B0"></ellipse>'
          '<path d="M18 104H102" stroke="#FF5722" stroke-width="4" stroke-linecap="round"></path></svg>')


def mark_stamp(w=230):
  inner = []
  for i in range(5):
    x0 = 58 + i * 17
    inner.append(f'<path d="M{x0} 142V132A6.5 6.5 0 0 1 {x0+13} 132V142" fill="none" stroke="#000A27" stroke-width="2.6"></path>')
  return (f'<svg role="img" aria-label="Круглая печать: ATRANI, Costiera Amalfitana, арки и купол" viewBox="0 0 200 200" style="display: block; width: {w}px; height: auto">'
          '<defs><path id="st-ring" d="M100 100m-74 0a74 74 0 1 1 148 0a74 74 0 1 1 -148 0"></path></defs>'
          '<circle cx="100" cy="100" r="94" fill="#F3F5F9" stroke="#000A27" stroke-width="3"></circle>'
          '<circle cx="100" cy="100" r="86" fill="none" stroke="#000A27" stroke-width="1.2"></circle>'
          '<circle cx="100" cy="100" r="60" fill="none" stroke="#000A27" stroke-width="1.2"></circle>'
          '<text font-family="Unbounded, sans-serif" font-weight="700" font-size="13" letter-spacing="3.2" fill="#000A27">'
          '<textPath href="#st-ring" startOffset="0">ATRANI · COSTIERA AMALFITANA · ATRANI.RU ·</textPath></text>'
          '<path d="M78 100A22 22 0 0 1 122 100Z" fill="#FF5722"></path>'
          + ''.join(f'<path d="M100 79Q{100+dx*1.25:.1f} 84 {100+dx} 100" fill="none" stroke="#F3F5F9" stroke-width="2"></path>' for dx in (-12, 0, 12))
          + '<rect x="80" y="100" width="40" height="14" fill="#000A27"></rect><path d="M100 79V70M96 73H104" stroke="#000A27" stroke-width="2.2"></path>'
          '<path d="M44 120H156" stroke="#000A27" stroke-width="2.6"></path>' + ''.join(inner)
          + '<path d="M60 152q6 -3 12 0t12 0t12 0t12 0t12 0t12 0" fill="none" stroke="#FF5722" stroke-width="2.2" stroke-linecap="round"></path>'
          '</svg>')


def mark_line(w=380, stroke='#000A27'):
  d = ('M6 96H30V60Q40 40 52 52L58 70H66V48H80V36H94V50H104V40H116V62'
       'H124V58A14 14 0 0 1 152 58V62H156V30L162 18L168 30V96'
       'M6 104H176M18 104V114M36 104V114M54 104V114M72 104V114M90 104V114M108 104V114M126 104V114M144 104V114M162 104V114')
  return (f'<svg role="img" aria-label="Атрани одной линией: скалы, дома, купол и колокольня над виадуком" viewBox="0 0 182 126" style="display: block; width: {w}px; height: auto">'
          f'<path d="{d}" fill="none" stroke="{stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"></path>'
          '<path d="M131 58Q138 46 145 58" fill="none" stroke="#FF5722" stroke-width="2.2" stroke-linecap="round"></path>'
          '<path d="M10 121q14 -8 30 -2t32 0" fill="none" stroke="#FF5722" stroke-width="2.6" stroke-linecap="round"></path></svg>')


def tile(uid='tile', w=250):
  p = PAL['ceramic']
  corners = ''
  for (cx, cy) in ((0, 0), (200, 0), (0, 200), (200, 200)):
    corners += f'<circle cx="{cx}" cy="{cy}" r="34" fill="#1E4FA8"></circle><circle cx="{cx}" cy="{cy}" r="22" fill="#F2B705"></circle><circle cx="{cx}" cy="{cy}" r="10" fill="#3C8D4B"></circle>'
  dots = ''.join(f'<circle cx="{x}" cy="10" r="2.2" fill="#1E4FA8"></circle><circle cx="{x}" cy="190" r="2.2" fill="#1E4FA8"></circle><circle cx="10" cy="{x}" r="2.2" fill="#1E4FA8"></circle><circle cx="190" cy="{x}" r="2.2" fill="#1E4FA8"></circle>' for x in range(46, 160, 12))
  inner = town(p, uid, 'arch')
  inner += [x.replace('__SEA__', f'{uid}-sea') for x in town_body(p)]
  inner.append('</g><path d="M8 160V52A92 92 0 0 1 192 52V160" fill="none" stroke="#1E4FA8" stroke-width="4"></path>')
  return (f'<svg role="img" aria-label="Майоликовая плитка с видом Атрани" viewBox="0 0 200 200" style="display: block; width: {w}px; height: auto">'
          '<rect width="200" height="200" rx="6" fill="#FBF6EA"></rect>' + corners + dots
          + '<g transform="translate(36 48) scale(.64)">' + ''.join(inner) + '</g>'
          + '<text x="100" y="186" text-anchor="middle" font-family="Unbounded, sans-serif" font-weight="800" font-size="15" letter-spacing="1" fill="#1E4FA8">ATRANI</text>'
          '<rect x="2" y="2" width="196" height="196" rx="6" fill="none" stroke="#1E4FA8" stroke-width="3"></rect></svg>')


# ---------------------------------------------------------------- page chrome
HEAD = '''<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;700;800&family=Manrope:wght@400;500;600;700&family=Caveat:wght@600&display=swap" rel="stylesheet">
<style>
body{{margin:0}}
a{{color:#B8380F}}a:hover{{color:#000A27}}
</style>
</helmet>
'''
TAIL = '''</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{w},"height":{h}}}}}'>
class Component extends DCLogic {{
renderVals() {{
return {{}};
}}
}}
</script>
</body>
</html>
'''

ROOT = 'box-sizing: border-box; padding: 64px 72px; display: flex; flex-direction: column; gap: 44px; font-family: Manrope, Arial, sans-serif; font-size: 16px; line-height: 1.5; color: #000A27; background: #F3F5F9'
H2 = 'margin: 0; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 24px; line-height: 1.1; letter-spacing: -0.025em'


def card(num, title, preview_bg, preview, text, best):
  return f'''<article style="display: flex; flex-direction: column; border-radius: 24px; overflow: hidden; background: #FFFFFF; box-shadow: 0 1px 0 #D5DBE8">
<div style="height: 320px; display: flex; align-items: center; justify-content: center; background: {preview_bg}; position: relative">
<span style="position: absolute; top: 18px; left: 20px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 14px; color: {'#FFFFFF' if preview_bg.startswith('#0') else '#B8380F'}">{num}</span>
{preview}
</div>
<div style="padding: 26px 28px 30px; display: flex; flex-direction: column; gap: 12px">
<h2 style="{H2}">{title}</h2>
<p style="margin: 0; color: #4A5670">{text}</p>
<p style="margin: 0; font-size: 14px; color: #B8380F"><strong>Где хорош:</strong> {best}</p>
</div>
</article>'''


def wordmark(color, size=30):
  return f'<span style="font-family: Unbounded, sans-serif; font-weight: 700; font-size: {size}px; letter-spacing: -0.01em; color: {color}" translate="no">ATRANI<span style="font-weight: 500; opacity: .7">.RU</span></span>'


# ---------- Main: six concepts
cards = []
cards.append(card('01', 'Арки с&nbsp;куполом', '#000A27',
  f'<div style="display: flex; flex-direction: column; align-items: center; gap: 34px"><div style="display: flex; align-items: center; gap: 18px">{mark_arches(w=96)}{wordmark("#FFFFFF", 34)}</div>'
  f'<div style="display: flex; align-items: center; gap: 22px"><div style="width: 64px; height: 64px; border-radius: 16px; background: #FF5722; display: flex; align-items: center; justify-content: center">{mark_arches("#FFFFFF", "#FFD84D", "#B8380F", 44)}</div>'
  f'<div style="width: 32px; height: 32px; border-radius: 8px; background: #FF5722; display: flex; align-items: center; justify-content: center">{mark_arches("#FFFFFF", "#FFD84D", "#B8380F", 22)}</div>'
  f'<div style="padding: 10px 18px; border-radius: 999px; background: #F3F5F9; display: flex; align-items: center; gap: 10px">{mark_arches(w=34)}{wordmark("#000A27", 15)}</div></div></div>',
  'Эволюция нынешнего знака. Те&nbsp;же три арки виадука, но&nbsp;средняя выше и&nbsp;несёт майоликовый купол церкви Маддалены. Ничего не&nbsp;ломаем, добавляем узнаваемость.',
  'шапка сайта, фавикон, аватар в&nbsp;Telegram. Читается от&nbsp;16&nbsp;px.'))
cards.append(card('02', 'Город-персонаж в&nbsp;арке', '#F3F5F9',
  f'<div style="width: 250px">{town_svg("day", "c2", label="Атрани в арке: скалы, дома, купол, колокольня, виадук и пляж", rim="#000A27")}</div>',
  'Канонический вид Атрани целиком: дома в&nbsp;расщелине, купол, колокольня, арки и&nbsp;зонтики. Рамка в&nbsp;форме арки, как фото на&nbsp;сайте. Это и&nbsp;есть «персонаж», который меняется по&nbsp;сезонам.',
  'первый экран, футер, сезонные баннеры, сувениры и&nbsp;открытки.'))
cards.append(card('03', 'Майоликовая плитка', '#E8EEF8',
  tile('c3', 236),
  'Знак как расписная плитка Вьетри: кобальт, жёлтый, зелёный, угловые розетки. Внутри тот&nbsp;же персонаж. Самый «итальянский» вариант и&nbsp;прямой мост к&nbsp;стилю иллюстраций для Nano Banana.',
  'печать, наклейки, упаковка, обложки разделов блога.'))
cards.append(card('04', 'Лимон-купол', '#000A27',
  f'<div style="display: flex; align-items: center; gap: 26px">{mark_lemon_dome(150)}<div style="display: flex; flex-direction: column; gap: 6px"><span style="font-family: Unbounded, sans-serif; font-weight: 800; font-size: 30px; line-height: .95; letter-spacing: -0.03em; color: #FFFFFF">АМАЛЬ-<br>ФИГЕТЬ!</span><span style="font-size: 14px; color: #A9B4CC">atrani.ru</span></div></div>',
  'Игра в&nbsp;духе «АМАЛЬФИГЕТЬ»: купол Маддалены с&nbsp;полосками майолики оказывается лимоном, крест становится хвостиком, рядом листик. Весёлый, запоминается с&nbsp;одного взгляда.',
  'мерч, стикеры, Telegram-канал, иконка приложения.'))
cards.append(card('05', 'Печать путешественника', '#F3F5F9',
  mark_stamp(236),
  'Круглый штамп, как в&nbsp;старом паспорте: надпись по&nbsp;кругу, купол, виадук и&nbsp;волна. Подходит для «пройденных» мест в&nbsp;блоге и&nbsp;для гарантий на&nbsp;страницах услуг. ',
  'печати «проверено», бейджи в&nbsp;блоге, водяной знак на&nbsp;фото.'))
cards.append(card('06', 'Росчерк одной линией', '#FFFFFF',
  f'<div style="display: flex; flex-direction: column; align-items: center; gap: 4px">{mark_line(300)}<span style="font-family: Caveat, cursive; font-weight: 600; font-size: 46px; line-height: 1; color: #000A27" translate="no">Atrani</span></div>',
  'Силуэт города нарисован одной непрерывной линией: скала, дома, купол, колокольня, арки. Оранжевый росчерк волны снизу. Тот самый «росчерк» для подачи в&nbsp;стиле Awwwards.',
  'анимация отрисовки на&nbsp;первом экране, разделители, подписи.'))

main_html = HEAD.format(title='Логотип Атрани, шесть идей') + f'''<div style="width: 1440px; {ROOT}">
<header style="display: flex; align-items: flex-end; justify-content: space-between; gap: 40px">
<div style="display: flex; flex-direction: column; gap: 14px">
<p style="margin: 0; font-size: 14px; font-weight: 700; color: #B8380F">Эскизы, декабрь 2026</p>
<h1 style="margin: 0; font-family: Unbounded, sans-serif; font-weight: 800; font-size: 64px; line-height: .95; letter-spacing: -0.035em">Логотип Атрани:<br>шесть идей</h1>
</div>
<p style="margin: 0; max-width: 560px; color: #4A5670">Все шесть растут из&nbsp;одного вида города: арки виадука, майоликовый купол Маддалены, колокольня и&nbsp;дома в&nbsp;расщелине. Это наброски формы и&nbsp;идеи. Финальную отрисовку в&nbsp;стиле керамики или акварели делаем в&nbsp;Nano Banana по&nbsp;промптам на&nbsp;соседнем листе.</p>
</header>
<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 28px">
{''.join(cards)}
</div>
<p style="margin: 0; padding: 22px 28px; border-radius: 20px; background: #000A27; color: #E4E9F5">Моя рекомендация: <strong style="color: #FF8A50">01</strong> как основной знак в&nbsp;шапке и&nbsp;фавиконе, <strong style="color: #FF8A50">02</strong> как сезонный персонаж для первых экранов и&nbsp;футера. Плитка <strong style="color: #FF8A50">03</strong> задаёт стиль всех иллюстраций сайта.</p>
</div>
''' + TAIL.format(w=1440, h=1560)

# ---------- Seasons
def season(name, sub, pal, uid, back, front, glow=False, dark=False, note=''):
  bg = '#000A27' if dark else '#FFFFFF'
  tc = '#FFFFFF' if dark else '#000A27'
  mc = '#A9B4CC' if dark else '#4A5670'
  return f'''<article style="display: flex; flex-direction: column; border-radius: 24px; overflow: hidden; background: {bg}">
<div style="padding: 28px 28px 0">{town_svg(pal, uid, back, front, glow=glow, label=name + ': Атрани, сезонный вариант', rim='#FF5722' if dark else '#000A27')}</div>
<div style="padding: 20px 28px 28px; display: flex; flex-direction: column; gap: 8px">
<h2 style="{H2}; font-size: 22px; color: {tc}">{name}</h2>
<p style="margin: 0; font-size: 15px; color: {mc}">{sub}</p>
<p style="margin: 0; font-size: 14px; color: {'#FF8A50' if dark else '#B8380F'}">{note}</p>
</div>
</article>'''

seasons = [
  season('Весна, рассвет', 'Розово-персиковое небо, солнце встаёт из-за&nbsp;города, летят лепестки глицинии, чайки.', 'dawn', 's1', dawn_back(), dawn_front(), note='март–май, утро'),
  season('Лето, лимоны', 'Яркое небо и&nbsp;море, ветка с&nbsp;лимонами входит в&nbsp;кадр, пёстрые зонтики на&nbsp;пляже.', 'day', 's2', summer_back(), summer_front(), note='июнь–август, день'),
  season('Осень, виноград', 'Янтарный свет, гроздь винограда, падают жёлтые и&nbsp;оранжевые листья.', 'autumn', 's3', autumn_back(), autumn_front(), note='сентябрь–ноябрь, вечер'),
  season('Ночь, праздник', 'Ночной Атрани: светятся окна и&nbsp;арки, гирлянда над городом, салют на&nbsp;Маддалену и&nbsp;Рождество.', 'night', 's4', night_back(), night_front(), glow=True, dark=True, note='декабрь–февраль и&nbsp;22&nbsp;июля'),
]

seasons_html = HEAD.format(title='Атрани-персонаж по сезонам') + f'''<div style="width: 1440px; {ROOT}">
<header style="display: flex; align-items: flex-end; justify-content: space-between; gap: 40px">
<h1 style="margin: 0; font-family: Unbounded, sans-serif; font-weight: 800; font-size: 56px; line-height: .95; letter-spacing: -0.035em">Персонаж<br>по&nbsp;сезонам</h1>
<p style="margin: 0; max-width: 600px; color: #4A5670">Один и&nbsp;тот&nbsp;же вид Атрани в&nbsp;арке, меняются только небо, свет и&nbsp;то, что летит вокруг. Сайт может сам подставлять вариант по&nbsp;дате, а&nbsp;ночной включать в&nbsp;тёмной теме.</p>
</header>
<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 24px">
{''.join(seasons)}
</div>
</div>
''' + TAIL.format(w=1440, h=760)

# ---------- Prompts
STYLE = ('Style: hand-painted Italian majolica ceramic from Vietri sul Mare combined with loose Amalfi watercolor; '
         'cobalt blue, lemon yellow, majolica green, terracotta orange and night navy #000A27 accents; visible brush strokes and slight glaze crackle; '
         'flat front view, clean silhouette, centered, generous empty margin, no text unless asked, no photorealism.')
SUBJ = ('Subject: the canonical view of Atrani on the Amalfi Coast seen from the sea: a narrow ravine between two rocky cliffs filled with stacked white, cream and pale pink houses; '
        'on the right the church of Santa Maria Maddalena with a green-and-yellow striped majolica dome and a tall bell tower; '
        'below, a long stone road viaduct with a row of round arches; a small beach with colorful umbrellas; calm sea.')
prompts = [
  ('01 · Арки с куполом', 'Знак: вектор из эскиза, Nano Banana только для подачи', 'Minimal flat logo mark, three round arches of a stone viaduct drawn with thick orange #FF5722 lines, the middle arch taller and crowned by a small green-and-yellow striped majolica dome with a tiny cross; pure flat vector look, no gradients, no texture, centered on solid navy #000A27, square 1:1.'),
  ('02 · Город-персонаж', 'База для всех сезонов. Приложить эскиз 02 и фото города', f'{SUBJ} The whole scene is framed inside a tall round-topped arch shape with a thin navy outline; outside the arch is transparent/white. {STYLE} Square 1:1.'),
  ('03 · Майоликовая плитка', 'Одна плитка, потом из неё же стиль иллюстраций', f'A single square hand-painted majolica tile, Vietri style. In the center, inside an arch, a small painting of Atrani. {SUBJ} Corners decorated with cobalt, yellow and green rosettes, a dotted cobalt border, the word ATRANI lettered at the bottom. {STYLE} Square 1:1, tile edges slightly irregular.'),
  ('04 · Лимон-купол', 'Мерч и стикеры', 'A playful logo illustration: a lemon that is also a church dome, its yellow peel painted with green vertical majolica stripes like the dome of Santa Maria Maddalena in Atrani, a tiny terracotta cross as the lemon tip and one glossy green leaf; sitting on a small white drum; sticker look with thick white outline, flat colors, on solid navy #000A27, square 1:1.'),
  ('05 · Печать', 'Бейдж «проверено»', 'A round vintage passport stamp in navy ink on off-white paper: text around the ring "ATRANI · COSTIERA AMALFITANA", in the center a striped dome, a bell tower and a row of five round viaduct arches over a wavy orange sea line; slight ink texture and uneven pressure, flat, square 1:1.'),
  ('06 · Росчерк', 'Для анимации отрисовки', 'A single continuous line drawing of the Atrani skyline: cliff, stacked houses, a church dome, a bell tower and a viaduct with arches, drawn with one confident navy ink line like a fountain pen sketch, with one orange brush flourish for the sea underneath; lots of white space, white background, wide 3:2.'),
]
seasons_p = [
  ('Весна, рассвет', 'Edit the attached Atrani arch illustration, keep the composition, buildings and framing identical. Change only light and season: early spring dawn, peach and pink sky, the sun rising behind the town, soft pink glow on the walls, a few wisteria petals and two seagulls drifting across the arch.'),
  ('Лето, лимоны', 'Edit the attached Atrani arch illustration, keep the composition identical. Bright midsummer noon, deep blue sea, crisp shadows, a lemon branch with three ripe lemons and glossy leaves entering the arch from the top corners, colorful beach umbrellas.'),
  ('Осень, виноград', 'Edit the attached Atrani arch illustration, keep the composition identical. Golden autumn late afternoon, amber sky, a bunch of dark grapes with a vine leaf hanging at the top of the arch, yellow and orange leaves falling across the scene.'),
  ('Ночь, праздник', 'Edit the attached Atrani arch illustration, keep the composition identical. Night: navy sky #000A27, a crescent moon and stars, warm lit windows, glowing lanterns under every viaduct arch, a string of festive lights across the town and a small orange firework above the dome; reflections in the dark sea.'),
]

def pblock(title, sub, text):
  return f'''<article style="display: flex; flex-direction: column; gap: 10px; padding: 24px 26px; border-radius: 20px; background: #FFFFFF">
<div style="display: flex; align-items: baseline; justify-content: space-between; gap: 16px"><h3 style="margin: 0; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 18px; letter-spacing: -0.02em">{title}</h3><span style="font-size: 13px; color: #B8380F; text-align: right">{sub}</span></div>
<p style="margin: 0; font-family: ui-monospace, Menlo, monospace; font-size: 13px; line-height: 1.55; color: #4A5670" translate="no">{text}</p>
</article>'''

prompts_html = HEAD.format(title='Промпты для Nano Banana') + f'''<div style="width: 1440px; {ROOT}">
<header style="display: flex; align-items: flex-end; justify-content: space-between; gap: 40px">
<h1 style="margin: 0; font-family: Unbounded, sans-serif; font-weight: 800; font-size: 56px; line-height: .95; letter-spacing: -0.035em">Промпты<br>для&nbsp;<span translate="no">Nano Banana</span></h1>
<div style="max-width: 640px; display: flex; flex-direction: column; gap: 10px; color: #4A5670">
<p style="margin: 0">Промпты на&nbsp;английском: модель так точнее держит стиль. К&nbsp;каждому прикладывайте эскиз с&nbsp;этого холста и&nbsp;фото Атрани с&nbsp;моря, тогда силуэт города будет верным.</p>
<p style="margin: 0"><strong style="color: #000A27">Бюджет на&nbsp;логотип: около 12 из&nbsp;50 картинок.</strong> Шесть идей по&nbsp;одной, четыре сезона правкой выбранного персонажа, две на&nbsp;доводку. Остальные 38 остаются на&nbsp;редизайн сайта.</p>
</div>
</header>
<section style="display: flex; flex-direction: column; gap: 16px">
<h2 style="{H2}">Общий стиль, вставлять в&nbsp;каждый промпт</h2>
<p style="margin: 0; padding: 22px 26px; border-radius: 20px; background: #000A27; color: #E4E9F5; font-family: ui-monospace, Menlo, monospace; font-size: 13px; line-height: 1.6" translate="no">{STYLE}</p>
</section>
<section style="display: flex; flex-direction: column; gap: 16px">
<h2 style="{H2}">Шесть идей</h2>
<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px">{''.join(pblock(*x) for x in prompts)}</div>
</section>
<section style="display: flex; flex-direction: column; gap: 16px">
<h2 style="{H2}">Сезоны: правка готового персонажа</h2>
<p style="margin: 0; color: #4A5670">Сначала получаем удачный вариант 02, потом прикладываем именно его и&nbsp;просим поменять только сезон. Так город остаётся одним и&nbsp;тем&nbsp;же персонажем.</p>
<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px">{''.join(pblock(t, 'правка картинки', x) for t, x in seasons_p)}</div>
</section>
</div>
''' + TAIL.format(w=1440, h=2120)

files = {'Main.dc.html': main_html, 'Seasons.dc.html': seasons_html, 'Prompts.dc.html': prompts_html}
for n, c in files.items():
  open(os.path.join(OUT, 'project', n), 'w').write(c)

canvas = {"v": 3, "createdOnFiles": {"v": 1, "at": "2026-12-12T07:45:00Z"}, "title": "Логотип Атрани: эскизы",
          "launch": {"view": "canvas"}, "pages": [],
          "boards": {"Main.dc.html": {"x": 0, "y": 0, "w": 1440, "h": 1560, "title": "Шесть идей логотипа"},
                     "Seasons.dc.html": {"x": 1520, "y": 0, "w": 1440, "h": 760, "title": "Персонаж по сезонам"},
                     "Prompts.dc.html": {"x": 3040, "y": 0, "w": 1440, "h": 2120, "title": "Промпты для Nano Banana"}},
          "order": ["Main.dc.html", "Seasons.dc.html", "Prompts.dc.html"], "notes": {}, "designSystems": []}
open(os.path.join(OUT, 'project', 'canvas.json'), 'w').write(json.dumps(canvas, ensure_ascii=False, indent=1))
print({k: len(v) for k, v in files.items()})
