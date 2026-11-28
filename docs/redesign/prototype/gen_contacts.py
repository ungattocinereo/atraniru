import re, pathlib
P = pathlib.Path('canvas/project')
main = (P / 'Main.dc.html').read_text(); mob = (P / 'Mobile.dc.html').read_text()
def between(s, a, b, inc=False):
    i = s.index(a); j = s.index(b, i + len(a)); return s[i:j + len(b)] if inc else s[i + len(a):j]
ICONS = between(main, 'const I = {\n', '\n};\nconst APTS') + """,
check: 'M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z',
house: 'M219.31,108.68l-80-80a16,16,0,0,0-22.62,0l-80,80A15.87,15.87,0,0,0,32,120v96a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V160h32v56a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V120A15.87,15.87,0,0,0,219.31,108.68ZM208,208H160V152a8,8,0,0,0-8-8H104a8,8,0,0,0-8,8v56H48V120l80-80,80,80Z'"""
def ico(n, s=20, extra=''):
    return '<svg aria-hidden="true" width="%d" height="%d" viewBox="0 0 256 256" fill="currentColor"%s><path d="{{ %s }}"></path></svg>' % (s, s, extra, n)
SH = 'text-shadow: 0 1px 2px rgba(110,28,0,.35)'
CSSX = '''.fld{width:100%;box-sizing:border-box;min-height:56px;padding:0 18px;border:1.5px solid #D5DBE8;border-radius:16px;background:#fff;color:#000A27;font:inherit;transition:border-color .15s}
textarea.fld{min-height:140px;padding:16px 18px;resize:vertical}
.fld:focus-visible{outline:3px solid #FF5722;outline-offset:2px;border-color:#000A27}
.fld::placeholder{color:#8A94AB}
.svc{transition:background-color .15s,color .15s}
'''
LOGIC = r'''
class Component extends DCLogic {
lib() {
if (this._lib) return this._lib;
const I = {
__ICONS__
};
return (this._lib = I);
}
renderVals() {
const I = this.lib();
const s = this.state || {};
const night = s.night ?? false;
const svc = s.svc || 'apartments';
const err = s.err || {};
const S = [['apartments', 'Апартаменты', I.house], ['boat', 'По морю', I.boat], ['car', 'На машине', I.car], ['moto', 'Мото', I.moto], ['food', 'Гастрономия', I.fork], ['photo', 'Фотосессия', I.camera], ['transfer', 'Трансфер', I.plane], ['other', 'Другое', I.chat]];
const val = (id) => ((document.getElementById(id) || {}).value || '').trim();
return {
I, accent: '#FF5722',
services: S.map(([k, label, d]) => ({ label, d, on: svc === k, bg: svc === k ? '#000A27' : '__CHIP__', ink: svc === k ? '#fff' : '#000A27', pick: () => this.setState({ svc: k }) })),
send: (e) => { if (e && e.preventDefault) e.preventDefault(); const er = { name: !val('c-name'), contact: !val('c-contact') }; this.setState(er.name || er.contact ? { err: er } : { err: {}, sent: true }); },
again: () => this.setState({ sent: false }),
isForm: !s.sent, isSent: !!s.sent,
nameErr: err.name ? 'Напишите, как к вам обращаться' : '',
contactErr: err.contact ? 'Оставьте почту или телефон для ответа' : '',
nameLine: err.name ? '#B8380F' : '#D5DBE8',
contactLine: err.contact ? '#B8380F' : '#D5DBE8',
facts: [['С 2006', 'года на побережье, знаем здесь многих'], ['S.R.L.', 'работаем официально, это как российское ООО'], ['3 дела', 'гостеприимство, фотография и программирование'], ['6 школ', 'итальянский, дизайн, туризм, маркетинг, литература, эногастрономия']].map(([a, b]) => ({ a, b })),
toggleNight: () => this.setState({ night: !night }),
themeIcon: night ? I.sun : I.moon,
themeLabel: night ? 'Светлая тема' : 'Тёмная тема',
groups: [
__GROUPS__
]
};
}
}
'''
LBL = 'display: block; margin: 0 0 8px; font-weight: 700; font-size: 15px'
ERRS = 'margin: 6px 0 0; min-height: 20px; font-size: 14px; font-weight: 600; color: #B8380F'
def form(cols, pad, chipbg):
    return f'''<div style="box-sizing: border-box; padding: {pad}; border-radius: 28px; background: #fff">
<sc-if value="{{{{ isForm }}}}" hint-placeholder-val="{{{{ true }}}}">
<form onSubmit="{{{{ send }}}}" novalidate>
<fieldset style="margin: 0 0 24px; padding: 0; border: 0">
<legend style="{LBL}; padding: 0">Что интересует</legend>
<div style="display: flex; flex-wrap: wrap; gap: 8px">
<sc-for list="{{{{ services }}}}" as="v" hint-placeholder-count="8">
<button type="button" class="svc" onClick="{{{{ v.pick }}}}" aria-pressed="{{{{ v.on }}}}" style="display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border: 0; border-radius: 999px; background: {{{{ v.bg }}}}; color: {{{{ v.ink }}}}; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer">{ico('v.d', 18)}{{{{ v.label }}}}</button>
</sc-for>
</div>
</fieldset>
<div style="display: grid; grid-template-columns: {cols}; gap: 4px 20px">
<div><label for="c-name" style="{LBL}">Имя <span aria-hidden="true" style="color: #B8380F">*</span></label><input class="fld" id="c-name" name="name" type="text" autocomplete="given-name" required aria-describedby="c-name-e" style="border-color: {{{{ nameLine }}}}"><p id="c-name-e" role="alert" style="{ERRS}">{{{{ nameErr }}}}</p></div>
<div><label for="c-contact" style="{LBL}">Почта или телефон <span aria-hidden="true" style="color: #B8380F">*</span></label><input class="fld" id="c-contact" name="contact" type="text" autocomplete="email" spellcheck="false" required placeholder="hello@example.com или +39…" aria-describedby="c-contact-e" style="border-color: {{{{ contactLine }}}}"><p id="c-contact-e" role="alert" style="{ERRS}">{{{{ contactErr }}}}</p></div>
</div>
<div style="margin-bottom: 24px"><label for="c-dates" style="{LBL}">Даты и&nbsp;место</label><input class="fld" id="c-dates" name="dates" type="text" autocomplete="off" placeholder="15–22 июня, Атрани…"></div>
<div style="margin-bottom: 24px"><label for="c-msg" style="{LBL}">Сообщение</label><textarea class="fld" id="c-msg" name="message" autocomplete="off" placeholder="Сколько вас, что хотите увидеть, есть ли пожелания…"></textarea></div>
<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px">
<button type="submit" class="btn" style="display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 56px; padding: 0 32px; border: 0; border-radius: 999px; background: #FF5722; color: #fff; {SH}; font: inherit; font-weight: 700; cursor: pointer">{ico('I.mail', 22)}Отправить сообщение</button>
<p style="margin: 0; font-size: 14px; color: #4A5670">Поля со&nbsp;звёздочкой обязательны</p>
</div>
</form>
</sc-if>
<sc-if value="{{{{ isSent }}}}" hint-placeholder-val="{{{{ false }}}}">
<div role="status" style="display: flex; flex-direction: column; align-items: flex-start; gap: 16px; padding: 24px 0">
<span style="display: grid; place-items: center; width: 72px; height: 72px; border-radius: 999px; background: #000A27; color: #FFD84D">{ico('I.check', 34)}</span>
<h3 style="margin: 0; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 28px; letter-spacing: -0.025em">Сообщение отправлено</h3>
<p style="margin: 0; max-width: 460px; color: #4A5670">Ответим на&nbsp;почту или телефон, которые вы указали. Если срочно, напишите в&nbsp;Telegram.</p>
<div style="display: flex; flex-wrap: wrap; gap: 12px"><a class="btn" href="https://t.me/cinereo" style="display: inline-flex; align-items: center; gap: 10px; min-height: 52px; padding: 0 24px; border-radius: 999px; background: #000A27; color: #fff; font-weight: 700">{ico('I.tg')}<span translate="no">@cinereo</span></a><button type="button" onClick="{{{{ again }}}}" style="min-height: 52px; padding: 0 24px; border: 1.5px solid #000A27; border-radius: 999px; background: transparent; color: #000A27; font: inherit; font-weight: 700; cursor: pointer">Написать ещё</button></div>
</div>
</sc-if>
</div>'''
def build(src, title, wrapkind):
    d = wrapkind == 'd'
    head = src[:src.index('</helmet>')]
    head = head.replace(re.search(r'<title>.*?</title>', head).group(0), '<title>%s</title>' % title)
    i = head.rindex('@media(prefers-reduced-motion:reduce){'); head = head[:i] + CSSX + head[i:]
    wrap = between(src, '</helmet>\n', '\n\n<header')
    header = between(src, '<header', '</header>', True).replace('href="#top"', 'href="%s"' % ('Main.dc.html' if d else 'Mobile.dc.html'), 1)
    footer = between(src, '<footer', '</footer>', True)
    groups = between(src, 'groups: [\n', '\n]\n};\n}\n}')
    if d:
        body = f'''
<main id="top">
<section aria-labelledby="c-title" style="position: relative; background: #000A27; color: #fff">
<div class="craq" aria-hidden="true"></div><div class="glint" aria-hidden="true"></div>
<div class="pad g2" style="position: relative; max-width: 1440px; box-sizing: border-box; margin: 0 auto; padding: 190px 80px 0; display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: 64px; align-items: end">
<div style="padding-bottom: 96px">
<h1 id="c-title" class="h1" style="margin: 0 0 24px; font-family: Unbounded, sans-serif; font-weight: 800; font-size: 112px; line-height: .9; letter-spacing: -0.04em">НА&nbsp;СВЯЗИ</h1>
<p style="margin: 0 0 36px; max-width: 520px; font-size: 22px; line-height: 1.4; color: #E4E9F5">Пишите туда, где вам удобнее. Ответим в&nbsp;том&nbsp;же канале.</p>
<div style="display: flex; flex-wrap: wrap; gap: 12px">
<a class="btn" href="https://t.me/cinereo" style="display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 0 28px; border-radius: 999px; background: #FF5722; color: #fff; {SH}; font-weight: 700">{ico('I.tg', 22)}Telegram <span translate="no">@cinereo</span></a>
<a class="btn" href="#form" style="display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 0 28px; border-radius: 999px; border: 1.5px solid rgba(255,255,255,.7); font-weight: 700">{ico('I.mail', 22)}Форма на&nbsp;сайте</a>
<a class="btn" href="/contacts" aria-label="Instagram" style="display: grid; place-items: center; width: 56px; height: 56px; border-radius: 999px; border: 1.5px solid rgba(255,255,255,.7)">{ico('I.ig', 24)}</a>
</div>
</div>
<div style="position: relative; z-index: 2; height: 520px; margin-bottom: -72px; border-radius: 260px 260px 24px 24px; overflow: hidden; background: #0A1628"><img src="/_blob/86bb3dc0188f5eeba8c56fea2be070f2" alt="Гриша за штурвалом лодки у побережья" width="1500" height="1800" style="width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%"></div>
</div>
</section>

<section id="form" class="pad" aria-labelledby="form-title" style="max-width: 1440px; box-sizing: border-box; margin: 0 auto; padding: 152px 80px 120px; scroll-margin-top: 24px">
<div class="g2" style="display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: 64px; align-items: start">
<div>
<h2 id="form-title" class="h2" style="margin: 0 0 20px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 56px; line-height: 1.05; letter-spacing: -0.03em">Расскажите о&nbsp;поездке</h2>
<p style="margin: 0 0 40px; max-width: 440px; color: #4A5670">Даты, место и&nbsp;пара слов о&nbsp;планах помогут сразу предложить жильё, маршрут или фотосессию.</p>
<dl style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin: 0 0 32px">
<sc-for list="{{{{ facts }}}}" as="f" hint-placeholder-count="4"><div style="padding: 20px 22px; border-radius: 20px; background: #fff"><dt style="font-family: Unbounded, sans-serif; font-weight: 700; font-size: 24px; letter-spacing: -0.02em">{{{{ f.a }}}}</dt><dd style="margin: 6px 0 0; color: #4A5670; font-size: 15px">{{{{ f.b }}}}</dd></div></sc-for>
</dl>
<a class="lnk" href="/experience" style="display: inline-flex; align-items: center; gap: 8px; min-height: 44px; font-weight: 700">Готовые маршруты в&nbsp;разделе «Впечатления»{ico('I.go', 18)}</a>
</div>
{form('repeat(2, minmax(0, 1fr))', '40px', '#F3F5F9')}
</div>
</section>
</main>
'''
        tail = ''
    else:
        dock = between(src, '<nav aria-label="Быстрые действия"', '</nav>', True).replace('href="#m-experiences"', 'href="Mobile.dc.html"').replace('href="#m-apartments"', 'href="ApartmentsMobile.dc.html"')
        body = f'''
<main id="top">
<section aria-labelledby="c-title" style="position: relative; background: #000A27; color: #fff; padding: 112px 20px 0">
<div class="craq" aria-hidden="true"></div><div class="glint" aria-hidden="true"></div>
<div style="position: relative">
<h1 id="c-title" style="margin: 0 0 16px; font-family: Unbounded, sans-serif; font-weight: 800; font-size: 54px; line-height: .92; letter-spacing: -0.04em">НА&nbsp;СВЯЗИ</h1>
<p style="margin: 0 0 24px; font-size: 18px; line-height: 1.4; color: #E4E9F5">Пишите туда, где вам удобнее. Ответим в&nbsp;том&nbsp;же канале.</p>
<div style="display: flex; flex-direction: column; gap: 10px">
<a class="btn" href="https://t.me/cinereo" style="display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 56px; border-radius: 999px; background: #FF5722; color: #fff; {SH}; font-weight: 700">{ico('I.tg', 22)}Telegram <span translate="no">@cinereo</span></a>
<div style="display: flex; gap: 10px"><a class="btn" href="#m-form" style="flex: 1; display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 56px; border-radius: 999px; border: 1.5px solid rgba(255,255,255,.7); font-weight: 700">{ico('I.mail', 22)}Форма</a><a class="btn" href="/contacts" aria-label="Instagram" style="flex: none; display: grid; place-items: center; width: 56px; height: 56px; border-radius: 999px; border: 1.5px solid rgba(255,255,255,.7)">{ico('I.ig', 24)}</a></div>
</div>
<div style="position: relative; z-index: 2; height: 340px; margin: 36px 0 -56px; border-radius: 175px 175px 20px 20px; overflow: hidden; background: #0A1628"><img src="/_blob/86bb3dc0188f5eeba8c56fea2be070f2" alt="Гриша за штурвалом лодки у побережья" width="1500" height="1800" style="width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%"></div>
</div>
</section>

<section id="m-form" aria-labelledby="m-form-title" style="padding: 104px 20px 72px; scroll-margin-top: 12px">
<h2 id="m-form-title" style="margin: 0 0 12px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 32px; line-height: 1.08; letter-spacing: -0.03em">Расскажите о&nbsp;поездке</h2>
<p style="margin: 0 0 24px; color: #4A5670">Даты, место и&nbsp;пара слов о&nbsp;планах помогут сразу предложить жильё, маршрут или фотосессию.</p>
<div style="margin: 0 -8px">{form('minmax(0, 1fr)', '24px 20px', '#F3F5F9')}</div>
<dl style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 32px 0 0">
<sc-for list="{{{{ facts }}}}" as="f" hint-placeholder-count="4"><div style="padding: 16px; border-radius: 16px; background: #fff"><dt style="font-family: Unbounded, sans-serif; font-weight: 700; font-size: 19px">{{{{ f.a }}}}</dt><dd style="margin: 4px 0 0; color: #4A5670; font-size: 14px">{{{{ f.b }}}}</dd></div></sc-for>
</dl>
</section>
</main>
'''
        tail = '\n' + dock
    logic = LOGIC.replace('__ICONS__', ICONS).replace('__GROUPS__', groups).replace('__CHIP__', '#F3F5F9')
    w, hh = (1440, 2687) if d else (390, 3972)
    props = '{"$preview":{"width":%d,"height":%d}}' % (w, hh)
    return (head + '</helmet>\n' + wrap + '\n\n' + header + '\n' + body + '\n' + footer + tail + '\n</div>\n</x-dc>\n'
            + "<script type=\"text/x-dc\" data-dc-script data-props='" + props + "'>" + logic + '</script>\n</body>\n</html>\n')
(P / 'Contacts.dc.html').write_text(build(main, 'Atrani.ru, контакты, десктоп', 'd'))
(P / 'ContactsMobile.dc.html').write_text(build(mob, 'Atrani.ru, контакты, телефон', 'm'))
print('ok')
