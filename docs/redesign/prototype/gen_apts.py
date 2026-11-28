import re, pathlib

P = pathlib.Path('/private/tmp/claude-501/-Users-greg-Documents-Code-Atraniru/706ccd73-6386-4cbb-8430-2b085084c019/scratchpad/canvas/project')
main = (P / 'Main.dc.html').read_text()
mob = (P / 'Mobile.dc.html').read_text()


def between(s, a, b, inc=False):
    i = s.index(a)
    j = s.index(b, i + len(a))
    return s[i:j + len(b)] if inc else s[i + len(a):j]


ICONS = between(main, 'const I = {\n', '\n};\nconst APTS')
ICONS += """,
house: 'M219.31,108.68l-80-80a16,16,0,0,0-22.62,0l-80,80A15.87,15.87,0,0,0,32,120v96a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V160h32v56a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V120A15.87,15.87,0,0,0,219.31,108.68ZM208,208H160V152a8,8,0,0,0-8-8H104a8,8,0,0,0-8,8v56H48V120l80-80,80,80Z',
cal: 'M208,32H184V24a8,8,0,0,0-16,0v8H88V24a8,8,0,0,0-16,0v8H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32ZM72,48v8a8,8,0,0,0,16,0V48h80v8a8,8,0,0,0,16,0V48h24V80H48V48ZM208,208H48V96H208V208Z',
play: 'M232.4,114.49,88.32,26.35a16,16,0,0,0-16.2-.3A15.86,15.86,0,0,0,64,39.87V216.13A15.94,15.94,0,0,0,80,232a16.07,16.07,0,0,0,8.36-2.35L232.4,141.51a15.81,15.81,0,0,0,0-27ZM80,215.94V40l143.83,88Z',
wifi: 'M140,204a12,12,0,1,1-12-12A12,12,0,0,1,140,204ZM237.08,87A172,172,0,0,0,18.92,87,8,8,0,0,0,29.08,99.37a156,156,0,0,1,197.84,0A8,8,0,0,0,237.08,87ZM205,122.77a124,124,0,0,0-153.94,0A8,8,0,0,0,61,135.31a108,108,0,0,1,134.06,0,8,8,0,0,0,11.24-1.3A8,8,0,0,0,205,122.77Zm-32.26,35.76a76.05,76.05,0,0,0-89.42,0,8,8,0,0,0,9.42,12.94,60,60,0,0,1,70.58,0,8,8,0,1,0,9.42-12.94Z',
pot: 'M88,48V16a8,8,0,0,1,16,0V48a8,8,0,0,1-16,0Zm40,8a8,8,0,0,0,8-8V16a8,8,0,0,0-16,0V48A8,8,0,0,0,128,56Zm32,0a8,8,0,0,0,8-8V16a8,8,0,0,0-16,0V48A8,8,0,0,0,160,56Zm92.8,46.4L224,124v60a32,32,0,0,1-32,32H64a32,32,0,0,1-32-32V124L3.2,102.4a8,8,0,0,1,9.6-12.8L32,104V80a8,8,0,0,1,8-8H216a8,8,0,0,1,8,8v24l19.2-14.4a8,8,0,0,1,9.6,12.8ZM208,88H48v96a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16Z',
sparkle: 'M197.58,129.06,146,110l-19-51.62a15.92,15.92,0,0,0-29.88,0L78,110l-51.62,19a15.92,15.92,0,0,0,0,29.88L78,178l19,51.62a15.92,15.92,0,0,0,29.88,0L146,178l51.62-19a15.92,15.92,0,0,0,0-29.88ZM137,164.22a8,8,0,0,0-4.74,4.74L112,223.85,91.78,169A8,8,0,0,0,87,164.22L32.15,144,87,123.78A8,8,0,0,0,91.78,119L112,64.15,132.22,119a8,8,0,0,0,4.74,4.74L191.85,144ZM144,40a8,8,0,0,1,8-8h16V16a8,8,0,0,1,16,0V32h16a8,8,0,0,1,0,16H184V64a8,8,0,0,1-16,0V48H152A8,8,0,0,1,144,40ZM248,88a8,8,0,0,1-8,8h-8v8a8,8,0,0,1-16,0V96h-8a8,8,0,0,1,0-16h8V72a8,8,0,0,1,16,0v8h8A8,8,0,0,1,248,88Z',
orange: 'M165.87,72.58A64.06,64.06,0,0,0,200,16a8,8,0,0,0-8-8h-8a64,64,0,0,0-56,33.06A64,64,0,0,0,72,8H64a8,8,0,0,0,0,16h8a48.08,48.08,0,0,1,47.4,40.42,88,88,0,1,0,46.47,8.16ZM183.33,24a48.09,48.09,0,0,1-46.66,40A48.09,48.09,0,0,1,183.33,24ZM128,224a72,72,0,1,1,72-72A72.08,72.08,0,0,1,128,224Zm55.89-62.68a57.5,57.5,0,0,1-46.57,46.57A8.52,8.52,0,0,1,136,208a8,8,0,0,1-1.31-15.89,41.29,41.29,0,0,0,33.43-33.43,8,8,0,0,1,15.78,2.64Z',
wine: 'M205.33,103.67,183.56,29.74A8,8,0,0,0,175.89,24H80.11a8,8,0,0,0-7.67,5.74L50.67,103.67a63.46,63.46,0,0,0,17.42,64.67A87.39,87.39,0,0,0,120,191.63V232H88a8,8,0,1,0,0,16h80a8,8,0,1,0,0-16H136V191.63a87.41,87.41,0,0,0,51.91-23.29A63.46,63.46,0,0,0,205.33,103.67ZM86.09,40h83.82L190,108.19c.09.3.17.6.25.9-21.42,7.68-45.54-1.6-58.63-8.23C106.43,88.11,86.43,86.49,71.68,88.93ZM177,156.65a71.69,71.69,0,0,1-98,0,47.55,47.55,0,0,1-13-48.46l.45-1.52c12-4.06,31.07-5.14,57.93,8.47,11.15,5.65,29.16,12.85,48.43,12.85a68.64,68.64,0,0,0,19.05-2.6A47.2,47.2,0,0,1,177,156.65Z',
bolt: 'M215.79,118.17a8,8,0,0,0-5-5.66L153.18,90.9l14.66-73.33a8,8,0,0,0-13.69-7l-112,120a8,8,0,0,0,3,13l57.63,21.61L88.16,238.43a8,8,0,0,0,13.69,7l112-120A8,8,0,0,0,215.79,118.17ZM109.37,214l10.47-52.38a8,8,0,0,0-5-9.06L62,132.71l84.62-90.66L136.16,94.43a8,8,0,0,0,5,9.06l52.8,19.8Z',
door: 'M232,216H208V40a16,16,0,0,0-16-16H64A16,16,0,0,0,48,40V216H24a8,8,0,0,0,0,16H232a8,8,0,0,0,0-16Zm-40,0H176V40h16ZM64,40h96V216H64Zm80,92a12,12,0,1,1-12-12A12,12,0,0,1,144,132Z',
heart: 'M178,40c-20.65,0-38.73,8.88-50,23.89C116.73,48.88,98.65,40,78,40a62.07,62.07,0,0,0-62,62c0,70,103.79,126.66,108.21,129a8,8,0,0,0,7.58,0C136.21,228.66,240,172,240,102A62.07,62.07,0,0,0,178,40ZM128,214.8C109.74,204.16,32,155.69,32,102A46.06,46.06,0,0,1,78,56c19.45,0,35.78,10.36,42.6,27a8,8,0,0,0,14.8,0c6.82-16.67,23.15-27,42.6-27a46.06,46.06,0,0,1,46,46C224,155.61,146.24,204.15,128,214.8Z',
crown: 'M248,80a28,28,0,1,0-51.12,15.77l-26.79,33L146,73.4a28,28,0,1,0-36.06,0L85.91,128.74l-26.79-33a28,28,0,1,0-26.6,12L47,194.63A16,16,0,0,0,62.78,208H193.22A16,16,0,0,0,209,194.63l14.47-86.85A28,28,0,0,0,248,80ZM128,40a12,12,0,1,1-12,12A12,12,0,0,1,128,40ZM24,80A12,12,0,1,1,36,92,12,12,0,0,1,24,80ZM193.22,192H62.78L48.86,108.52,81.79,149A8,8,0,0,0,88,152a7.83,7.83,0,0,0,1.08-.07,8,8,0,0,0,6.26-4.74l29.3-67.4a27,27,0,0,0,6.72,0l29.3,67.4a8,8,0,0,0,6.26,4.74A7.83,7.83,0,0,0,168,152a8,8,0,0,0,6.21-3l32.93-40.52ZM220,92a12,12,0,1,1,12-12A12,12,0,0,1,220,92Z',
music: 'M212.92,17.69a8,8,0,0,0-6.86-1.45l-128,32A8,8,0,0,0,72,56V166.08A36,36,0,1,0,88,196V110.25l112-28v51.83A36,36,0,1,0,216,164V24A8,8,0,0,0,212.92,17.69ZM52,216a20,20,0,1,1,20-20A20,20,0,0,1,52,216ZM88,93.75V62.25l112-28v31.5ZM180,184a20,20,0,1,1,20-20A20,20,0,0,1,180,184Z',
buildings: 'M240,208H224V96a16,16,0,0,0-16-16H144V32a16,16,0,0,0-24.88-13.32L39.12,72A16,16,0,0,0,32,85.34V208H16a8,8,0,0,0,0,16H240a8,8,0,0,0,0-16ZM208,96V208H144V96ZM48,85.34,128,32V208H48ZM112,112v16a8,8,0,0,1-16,0V112a8,8,0,1,1,16,0Zm-32,0v16a8,8,0,0,1-16,0V112a8,8,0,1,1,16,0Zm0,56v16a8,8,0,0,1-16,0V168a8,8,0,0,1,16,0Zm32,0v16a8,8,0,0,1-16,0V168a8,8,0,0,1,16,0Z'"""

GROUPS_D = between(main, 'groups: [\n', '\n]\n};\n}\n}')
GROUPS_M = between(mob, 'groups: [\n', '\n]\n};\n}\n}')

LOGIC = r"""
class Component extends DCLogic {
lib() {
if (this._lib) return this._lib;
const I = {
__ICONS__
};
const APTS = [
{ id: 'casa-carina', key: 'heart', color: '#e11d48', tint: '#fff1f2', more: ['/_blob/bb562558bb8b295cf28d099d62fb8750', '/_blob/e3fba5da4ae6d34865a0647e3a6c0f56'], kind: 'apt', name: 'Casa Carina', place: 'Атрани', guests: 'до 4 гостей', beds: '2 кровати', img: '/_blob/ba85e4f390ac299981da3925294078fb', desc: 'Светлые апартаменты в самом центре с панорамным видом на море. Просторная гостиная, полностью оборудованная кухня и терраса.' },
{ id: 'awesome-view', key: 'sparkle', color: '#8b5cf6', tint: '#f5f3ff', more: ['/_blob/818d82c46adf87923a0218c84777655d', '/_blob/a67ff65d6b59f8dca3436bbe3394e56d'], kind: 'apt', name: 'Apartments with an awesome view', place: 'Атрани', guests: 'до 4 гостей', beds: '2 кровати', img: '/_blob/26accf610b09475889ef32f7fd456f29', desc: 'Панорамный вид на побережье из каждого окна. Современный интерьер и уют средиземноморского дома.' },
{ id: 'harmony-suite', key: 'music', color: '#059669', tint: '#ecfdf5', more: ['/_blob/e3fba5da4ae6d34865a0647e3a6c0f56', '/_blob/818d82c46adf87923a0218c84777655d'], kind: 'apt', name: 'Harmony Suite', place: 'Атрани', guests: '2 гостя', beds: '1 кровать', img: '/_blob/1244b77d506d376b7d1b6eeaef370371', desc: 'Элегантный люкс для пар. Продуманный дизайн, удобная кровать и романтичная атмосфера в сердце Атрани.' },
{ id: 'royal-suite', key: 'crown', color: '#ca8a04', tint: '#fefce8', more: ['/_blob/818d82c46adf87923a0218c84777655d', '/_blob/e3fba5da4ae6d34865a0647e3a6c0f56'], kind: 'apt', name: 'Royal Suite', place: 'Атрани', guests: 'до 4 гостей', beds: '2 кровати', img: '/_blob/41a9d79eda3fc4916aa46ab80536548a', desc: 'Премиальные апартаменты с захватывающим видом. Просторная планировка, стильный интерьер и полное оснащение.' },
{ id: 'vintage-room', key: 'wine', color: '#be185d', tint: '#fdf2f8', more: ['/_blob/711a9ce2052158535e5044510129fadf', '/_blob/55f470bd3381942c334c2cbcde49c65c'], kind: 'room', name: 'Vintage Room', place: 'Атрани', guests: '2 гостя', beds: '1 кровать', img: '/_blob/040b23651ee3988d933b15a5877bbdb4', desc: 'Комната в историческом стиле с подлинными деталями интерьера. Для тех, кто ценит аутентичность.' },
{ id: 'central-room', key: 'door', color: '#2563eb', tint: '#eff6ff', more: ['/_blob/a67ff65d6b59f8dca3436bbe3394e56d', '/_blob/818d82c46adf87923a0218c84777655d'], kind: 'room', inquiry: true, name: 'Central Room', place: 'Атрани', guests: '2 гостя', beds: '1 кровать', img: '/_blob/65f56e83575c6ff6360da18dc9f87aa2', desc: 'Удобная комната в самом центре, рядом с мишленовским рестораном и пляжем.' },
{ id: 'orange-room', key: 'orange', color: '#ea580c', tint: '#fff7ed', more: ['/_blob/5040185c13b87a702d696a7d7549c300', '/_blob/a67ff65d6b59f8dca3436bbe3394e56d'], kind: 'room', name: 'Orange Room', place: 'Атрани', guests: '2 гостя', beds: '1 кровать', img: '/_blob/b3cf32e09008a3270457024919e1c819', desc: 'Яркая комната с солнечным настроением. Продуманный минимализм и всё необходимое.' },
{ id: 'solo-room', key: 'user', color: '#4f46e5', tint: '#eef2ff', more: ['/_blob/a67ff65d6b59f8dca3436bbe3394e56d', '/_blob/e3fba5da4ae6d34865a0647e3a6c0f56'], kind: 'room', name: 'Solo Room', place: 'Атрани', guests: '1 гость', beds: '1 кровать', img: '/_blob/8c9e51060b3db64c8ecbd2f54536ea15', desc: 'Для тех, кто путешествует в одиночку: продуманный минимализм и уютная атмосфера.' },
{ id: 'bunkbed-room', key: 'bolt', color: '#0891b2', tint: '#ecfeff', more: ['/_blob/a67ff65d6b59f8dca3436bbe3394e56d', '/_blob/818d82c46adf87923a0218c84777655d'], kind: 'room', name: 'Bunkbed Room', place: 'Атрани', guests: '2 гостя', beds: 'двухъярусная кровать', img: '/_blob/f1b4c48a4a144bd28cec3e1185fafcc8', desc: 'Двухъярусная кровать и компактное пространство. Вариант для друзей или бюджетной поездки.' },
{ id: 'villa-ravello', key: 'buildings', color: '#0f766e', tint: '#f0fdfa', more: ['/_blob/92f46a14344924723ff929d50733a7d2', 'ZOOM'], kind: 'villa', name: 'Villa in Ravello', place: 'Равелло', guests: 'до 6 гостей', beds: '3 кровати', img: '/_blob/cd1dd6d03b5ebcebe14f52101b3253e0', desc: 'Вилла в Равелло с видом на горы и море. Уединение для особого отдыха.' }
];
const SLIDES = [
{ img: '/_blob/92f46a14344924723ff929d50733a7d2', title: 'Терраса над морем', place: 'Равелло', alt: 'Терраса с кованой решёткой над морем, вдали горы побережья', pos: '50% 60%' },
{ img: '/_blob/26accf610b09475889ef32f7fd456f29', title: 'Вид на побережье', place: 'Атрани', alt: 'Вид на побережье из апартаментов в Атрани', pos: '50% 50%' },
{ img: '/_blob/1244b77d506d376b7d1b6eeaef370371', title: 'Место для двоих', place: 'Harmony Suite, Атрани', alt: 'Светлая спальня Harmony Suite', pos: '50% 55%' }
];
const KINDS = { apt: 'Апартаменты', room: 'Комната', villa: 'Вилла' };
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
return (this._lib = { I, APTS, SLIDES, KINDS, MONTHS });
}
componentDidMount() {
const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
if (still) { this.setState({ paused: true }); return; }
this._timer = setInterval(() => {
const s = this.state || {};
if (s.paused) return;
this.setState({ slide: ((s.slide ?? 0) + 1) % 3 });
}, 6000);
}
componentWillUnmount() {
clearInterval(this._timer);
Object.values(this._deal || {}).forEach(clearInterval);
}
shuffle(id) {
const deck = { ...((this.state || {}).deck || {}) };
deck[id] = (deck[id] ?? 0) + 1;
this.setState({ deck });
}
month(i, off) {
const { MONTHS } = this.lib();
const now = new Date();
const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
const left = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate();
const first = new Date(now.getFullYear(), now.getMonth() + off + (left < 7 ? 1 : 0), 1);
const y = first.getFullYear(), m = first.getMonth();
const lead = (first.getDay() + 6) % 7;
const n = new Date(y, m + 1, 0).getDate();
const days = [];
for (let k = 0; k < 42; k++) {
const d = k - lead + 1;
if (d < 1 || d > n) { days.push({ t: '', bg: 'transparent', ink: 'transparent', deco: 'none', w: 400, ring: 'none' }); continue; }
const t = new Date(y, m, d).getTime();
const dn = Math.round(t / 864e5);
const past = t < t0;
const busy = !past && ((dn + i * 5) % 17) < 4 + (i % 4);
days.push({
t: String(d),
bg: busy ? '#E6EAF2' : 'transparent',
ink: past ? '#8A94AB' : busy ? '#4A5670' : '#000A27',
deco: busy ? 'line-through' : 'none',
w: past || busy ? 500 : 700,
ring: t === t0 ? 'inset 0 0 0 2px #FF5722' : 'none'
});
}
return { title: MONTHS[m] + ' ' + y, days };
}
renderVals() {
const { I, APTS, SLIDES, KINDS } = this.lib();
const s = this.state || {};
const night = s.night ?? this.props.night ?? false;
const accent = this.props.accent ?? '#FF5722';
const kind = s.kind ?? 'all';
const mo = s.mo || {};
const open = s.open || { 'casa-carina': true };
const slide = s.slide ?? 0;
const deck = s.deck || {};
this._deal = this._deal || {};
const paused = s.paused ?? false;
const apts = APTS.map((a, i) => ({ ...a, i })).filter((a) => kind === 'all' || a.kind === kind).map((a) => {
const off = mo[a.id] ?? 0;
const dk = deck[a.id] ?? 0;
const isOpen = !!open[a.id];
return {
...a,
anchor: 'apt-' + a.id,
nameId: 'n-' + a.id,
kindLabel: KINDS[a.kind],
kindIcon: I[a.key],
hasCal: !a.inquiry,
noCal: !!a.inquiry,
hasKitchen: a.kind !== 'room',
cal: a.inquiry ? { title: '', days: [] } : this.month(a.i, off),
prev: () => off > 0 && this.setState({ mo: { ...mo, [a.id]: off - 1 } }),
next: () => off < 5 && this.setState({ mo: { ...mo, [a.id]: off + 1 } }),
prevOff: off === 0,
nextOff: off === 5,
prevOp: off === 0 ? 0.35 : 1,
nextOp: off === 5 ? 0.35 : 1,
isOpen,
showCal: !a.inquiry && isOpen,
toggle: () => this.setState({ open: { ...open, [a.id]: !isOpen } }),
shots: [a.img, ...a.more].map((src, j) => {
const slot = (((j - dk) % 3) + 3) % 3;
return {
img: src === 'ZOOM' ? a.img : src,
pos: src === 'ZOOM' ? '80% 70%' : '50% 50%',
zoom: src === 'ZOOM' ? 'scale(1.9)' : 'none',
tf: ['rotate(-2deg)', 'translate(30px,6px) rotate(5deg) scale(.96)', 'translate(-22px,14px) rotate(-8deg) scale(.93)'][slot],
z: 3 - slot,
anim: dk > 0 && slot === 2 ? 'toBack .75s cubic-bezier(.3,.7,.2,1) both' : 'none'
};
}),
shotCount: ((dk % 3) + 1) + ' / 3',
stackLabel: 'Следующее фото, ' + a.name,
deal: () => { this.shuffle(a.id); clearInterval(this._deal[a.id]); this._deal[a.id] = setInterval(() => this.shuffle(a.id), 1700); },
rest: () => clearInterval(this._deal[a.id]),
flip: () => this.shuffle(a.id),
toggleLabel: isOpen ? 'Скрыть календарь' : 'Показать свободные даты',
toggleRot: isOpen ? 'rotate(180deg)' : 'none',
request: '/contacts?service=apartments&apartment=' + encodeURIComponent(a.name) + '#contact-form'
};
});
const keyHover = s.keyHover || '';
const keys = APTS.map((a) => ({ name: a.name, href: '#apt-' + a.id, d: I[a.key], color: a.color, tint: a.tint,
over: () => this.setState({ keyHover: a.name }), out: () => this.setState({ keyHover: '' }), go: () => this.setState({ kind: 'all' }) }));
const count = (k) => (k === 'all' ? APTS.length : APTS.filter((a) => a.kind === k).length);
const filters = [['all', 'Все', I.list], ['apt', 'Апартаменты', I.house], ['room', 'Комнаты', I.bed], ['villa', 'Вилла', I.sun]].map(([k, label, d]) => ({
label, d, n: count(k), on: kind === k,
bg: kind === k ? '__ON_BG__' : '__OFF_BG__',
ink: kind === k ? '__ON_INK__' : '__OFF_INK__',
line: kind === k ? '__ON_BG__' : '__OFF_LINE__',
pick: () => this.setState({ kind: k })
}));
const cs = SLIDES[slide];
return {
I, accent, apts, filters, keys, keyName: keyHover || 'Наведите на значок',
total: APTS.length,
slides: SLIDES.map((x, i) => ({ ...x, op: i === slide ? 1 : 0 })),
slideCount: (slide + 1) + ' / ' + SLIDES.length,
slideTitle: cs.title,
slidePlace: cs.place,
prevSlide: () => this.setState({ slide: (slide + SLIDES.length - 1) % SLIDES.length }),
nextSlide: () => this.setState({ slide: (slide + 1) % SLIDES.length }),
togglePause: () => this.setState({ paused: !paused }),
pauseIcon: paused ? I.play : I.pause,
pauseLabel: paused ? 'Запустить смену фото' : 'Остановить смену фото',
toggleNight: () => this.setState({ night: !night }),
themeIcon: night ? I.sun : I.moon,
themeLabel: night ? 'Светлая тема' : 'Тёмная тема',
groups: [
__GROUPS__
]
};
}
}
"""

WD = ''.join('<span>%s</span>' % d for d in ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'])


def ico(name, size=20, extra=''):
    return '<svg aria-hidden="true" width="%d" height="%d" viewBox="0 0 256 256" fill="currentColor"%s><path d="{{ %s }}"></path></svg>' % (size, size, extra, name)


# ---------- desktop ----------
head_d = main[:main.index('</helmet>')]
head_d = head_d.replace('<title>Atrani.ru, главная, десктоп</title>', '<title>Atrani.ru, апартаменты, десктоп</title>')
head_d = head_d.replace('@media(prefers-reduced-motion:reduce){', '''.day{display:grid;place-items:center;height:36px;border-radius:10px;font-size:15px;font-variant-numeric:tabular-nums}
.nb{transition:background-color .15s}
.nb:hover{background-color:#E6EAF2}
.key{transition:transform .18s ease-out}
.key:hover,.key:focus-visible{transform:translateY(-5px) rotate(-6deg)}
.shot{position:absolute;overflow:hidden;background:#D9DFEA;border:6px solid #fff;box-shadow:0 10px 28px rgba(0,10,39,.18);transition:transform .55s cubic-bezier(.3,.7,.2,1)}
.shot img{display:block;width:100%;height:100%;object-fit:cover}
@keyframes toBack{0%{transform:rotate(-2deg);z-index:4}45%{transform:translate(-34%,-3%) rotate(-11deg);z-index:4}55%{transform:translate(-34%,-3%) rotate(-11deg) scale(.95);z-index:0}100%{transform:translate(-22px,14px) rotate(-8deg) scale(.93);z-index:1}}
@media(prefers-reduced-motion:reduce){.key{transition:none}.key:hover{transform:none}.nb,.shot{transition:none}.shot{animation:none!important}''', 1)
wrap_d = between(main, '</helmet>\n', '\n\n<header', False)
header_d = between(main, '<header', '</header>', True).replace('href="#top"', 'href="Main.dc.html"', 1)
footer_d = between(main, '<footer', '</footer>', True)

H2 = 'margin: 0; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 56px; line-height: 1.05; letter-spacing: -0.03em'
GLASS = 'background: rgba(0,10,39,.72); backdrop-filter: blur(14px)'
CB = 'display: grid; place-items: center; width: 48px; height: 48px; border: 0; border-radius: 999px; background: transparent; color: #fff; cursor: pointer'
META = 'display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; border-radius: 999px; background: #fff; border: 1px solid #D5DBE8'

body_d = f'''
<main id="top">
<section aria-labelledby="hero-title" style="position: relative; min-height: 760px; box-sizing: border-box; background: #000A27; color: #fff; overflow: hidden">
<sc-for list="{{{{ slides }}}}" as="sl" hint-placeholder-count="3">
<img class="fade" src="{{{{ sl.img }}}}" alt="{{{{ sl.alt }}}}" width="1500" height="770" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: {{{{ sl.pos }}}}; opacity: {{{{ sl.op }}}}">
</sc-for>
<div aria-hidden="true" style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,10,39,.28) 0%, rgba(0,10,39,0) 30%, rgba(0,10,39,0) 50%, rgba(0,10,39,.82) 100%)"></div>
<div class="pad" style="position: absolute; z-index: 1; left: 0; right: 0; bottom: 44px; padding: 0 80px; display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 24px">
<div style="min-width: 0">
<p aria-live="polite" style="display: inline-flex; align-items: center; gap: 12px; min-height: 44px; margin: 0 0 20px; padding: 0 18px; border-radius: 999px; {GLASS}; font-weight: 600; font-size: 15px"><span style="font-weight: 700; font-variant-numeric: tabular-nums; color: #FF8A50">{{{{ slideCount }}}}</span><span>{{{{ slideTitle }}}}</span><span style="display: inline-flex; align-items: center; gap: 6px; color: #E4E9F5">{ico('I.pin', 18)}{{{{ slidePlace }}}}</span></p>
<h1 id="hero-title" class="h1" style="margin: 0; font-family: Unbounded, sans-serif; font-weight: 800; font-size: 104px; line-height: .9; letter-spacing: -0.04em">АПАРТАМЕНТЫ</h1>
</div>
<div role="group" aria-label="Фотографии апартаментов" style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px">
<div style="display: flex; gap: 2px; padding: 4px; border-radius: 999px; {GLASS}">
<button type="button" class="row" onClick="{{{{ prevSlide }}}}" aria-label="Предыдущее фото" style="{CB}">{ico('I.left')}</button>
<button type="button" class="row" onClick="{{{{ nextSlide }}}}" aria-label="Следующее фото" style="{CB}">{ico('I.right')}</button>
</div>
<button type="button" class="btn" onClick="{{{{ togglePause }}}}" aria-label="{{{{ pauseLabel }}}}" style="display: grid; place-items: center; width: 56px; height: 56px; border: 0; border-radius: 999px; background: {{{{accent}}}}; color: #fff; text-shadow: 0 1px 2px rgba(110,28,0,.35); cursor: pointer">{ico('pauseIcon')}</button>
</div>
</div>
</section>

<section class="pad" aria-labelledby="intro-title" style="max-width: 1440px; box-sizing: border-box; margin: 0 auto; padding: 112px 80px 72px">
<div class="g2" style="display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 6fr); gap: 64px; align-items: end">
<div>
<h2 id="intro-title" class="h2" style="{H2}; margin-bottom: 20px">Где остановиться</h2>
<p style="margin: 0; max-width: 520px; font-size: 22px; line-height: 1.4; font-weight: 600">Комнаты и&nbsp;апартаменты в&nbsp;Атрани, вилла с&nbsp;террасой над&nbsp;морем в&nbsp;Равелло. Бронируете напрямую у&nbsp;нас, без&nbsp;посредников.</p>
</div>
<div style="display: grid; gap: 16px">
<nav aria-label="Быстрый выбор жилья" style="box-sizing: border-box; padding: 20px 22px 22px; border-radius: 24px; background: #000A27; color: #fff">
<p style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 0 14px"><strong style="font-family: Unbounded, sans-serif; font-size: 18px; letter-spacing: -0.02em">Десять ключей</strong><span aria-live="polite" translate="no" style="font-size: 14px; font-weight: 600; color: #FF8A50; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{{{ keyName }}}}</span></p>
<ul style="margin: 0; padding: 0; list-style: none; display: flex; gap: 6px">
<sc-for list="{{{{ keys }}}}" as="k" hint-placeholder-count="10">
<li><a class="key" href="{{{{ k.href }}}}" aria-label="{{{{ k.name }}}}" onClick="{{{{ k.go }}}}" onMouseEnter="{{{{ k.over }}}}" onMouseLeave="{{{{ k.out }}}}" onFocus="{{{{ k.over }}}}" style="display: grid; place-items: center; width: 49px; height: 52px; border-radius: 16px; background: {{{{ k.tint }}}}; color: {{{{ k.color }}}}">{ico('k.d', 26)}</a></li>
</sc-for>
</ul>
</nav>
<dl style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin: 0">
<div style="padding: 22px 24px; border-radius: 20px; background: #fff"><dt style="font-family: Unbounded, sans-serif; font-weight: 700; font-size: 34px; letter-spacing: -0.02em">2&nbsp;000+</dt><dd style="margin: 4px 0 0; color: #4A5670; font-size: 15px">гостей у&nbsp;нас побывали</dd></div>
<div style="padding: 22px 24px; border-radius: 20px; background: #fff"><dt style="font-family: Unbounded, sans-serif; font-weight: 700; font-size: 34px; letter-spacing: -0.02em">С&nbsp;2006</dt><dd style="margin: 4px 0 0; color: #4A5670; font-size: 15px">года на&nbsp;побережье</dd></div>
</dl>
</div>
</div>
<div role="group" aria-label="Тип жилья" style="display: flex; flex-wrap: wrap; gap: 10px; margin-top: 56px; font-weight: 600; font-size: 15px">
<sc-for list="{{{{ filters }}}}" as="f" hint-placeholder-count="4">
<button type="button" class="btn" onClick="{{{{ f.pick }}}}" aria-pressed="{{{{ f.on }}}}" style="display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 8px 0 20px; border-radius: 999px; border: 1px solid {{{{ f.line }}}}; background: {{{{ f.bg }}}}; color: {{{{ f.ink }}}}; font: inherit; cursor: pointer">{ico('f.d')}{{{{ f.label }}}}<span style="display: grid; place-items: center; min-width: 32px; height: 32px; border-radius: 999px; background: rgba(120,135,165,.22); font-size: 14px; font-variant-numeric: tabular-nums">{{{{ f.n }}}}</span></button>
</sc-for>
</div>
</section>

<section id="list" class="pad" aria-label="Список жилья" style="max-width: 1440px; box-sizing: border-box; margin: 0 auto; padding: 0 80px 96px">
<sc-for list="{{{{ apts }}}}" as="a" hint-placeholder-count="10">
<article id="{{{{ a.anchor }}}}" class="entry g3" aria-labelledby="{{{{ a.nameId }}}}" style="display: grid; grid-template-columns: 380px minmax(0, 1fr) 452px; gap: 48px; align-items: center; padding: 56px 0; border-top: 1px solid #D5DBE8; scroll-margin-top: 24px">
<button type="button" onMouseEnter="{{{{ a.deal }}}}" onMouseLeave="{{{{ a.rest }}}}" onClick="{{{{ a.flip }}}}" aria-label="{{{{ a.stackLabel }}}}" style="position: relative; display: block; width: 100%; height: 400px; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer">
<sc-for list="{{{{ a.shots }}}}" as="p" hint-placeholder-count="3">
<span class="shot" style="left: 18px; right: 30px; top: 8px; bottom: 30px; border-radius: 22px; transform: {{{{ p.tf }}}}; z-index: {{{{ p.z }}}}; animation: {{{{ p.anim }}}}"><img src="{{{{ p.img }}}}" alt="" width="1400" height="933" loading="lazy" style="object-position: {{{{ p.pos }}}}; transform: {{{{ p.zoom }}}}"></span>
</sc-for>
<span style="position: absolute; z-index: 5; left: 6px; bottom: 2px; display: grid; place-items: center; width: 60px; height: 60px; border-radius: 999px; background: #000A27; color: #fff; border: 5px solid #F3F5F9">{ico('a.kindIcon', 26)}</span>
<span style="position: absolute; z-index: 5; right: 14px; bottom: 6px; display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 14px; border-radius: 999px; background: #000A27; color: #fff; font-weight: 700; font-size: 14px; font-variant-numeric: tabular-nums">{ico('I.camera', 18)}{{{{ a.shotCount }}}}</span>
</button>
<div style="min-width: 0">
<p style="margin: 0 0 8px; font-size: 14px; font-weight: 700; color: #B8380F">{{{{ a.kindLabel }}}}</p>
<h3 id="{{{{ a.nameId }}}}" translate="no" style="margin: 0 0 14px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 30px; line-height: 1.12; letter-spacing: -0.025em">{{{{ a.name }}}}</h3>
<p style="margin: 0 0 22px; color: #4A5670">{{{{ a.desc }}}}</p>
<p style="display: flex; flex-wrap: wrap; gap: 8px; margin: 0; font-size: 14px; font-weight: 600">
<span style="{META}">{ico('I.pin', 18)}{{{{ a.place }}}}</span>
<span style="{META}">{ico('I.users', 18)}{{{{ a.guests }}}}</span>
<span style="{META}">{ico('I.bed', 18)}{{{{ a.beds }}}}</span>
<span style="{META}">{ico('I.wifi', 18)}Wi-Fi</span>
<sc-if value="{{{{ a.hasKitchen }}}}" hint-placeholder-val="{{{{ true }}}}"><span style="{META}">{ico('I.pot', 18)}Кухня</span></sc-if>
</p>
</div>
<div style="box-sizing: border-box; padding: 24px 28px; border-radius: 24px; background: #fff">
<sc-if value="{{{{ a.hasCal }}}}" hint-placeholder-val="{{{{ true }}}}">
<div role="group" aria-label="Свободные даты">
<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 12px">
{ico('I.cal', 22, ' style="color: #FF5722"')}
<p aria-live="polite" style="margin: 0; flex: 1; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 17px; letter-spacing: -0.02em">{{{{ a.cal.title }}}}</p>
<button type="button" class="nb" onClick="{{{{ a.prev }}}}" aria-label="Предыдущий месяц" aria-disabled="{{{{ a.prevOff }}}}" style="display: grid; place-items: center; width: 44px; height: 44px; border: 1px solid #D5DBE8; border-radius: 999px; background: transparent; color: #000A27; cursor: pointer; opacity: {{{{ a.prevOp }}}}">{ico('I.left', 18)}</button>
<button type="button" class="nb" onClick="{{{{ a.next }}}}" aria-label="Следующий месяц" aria-disabled="{{{{ a.nextOff }}}}" style="display: grid; place-items: center; width: 44px; height: 44px; border: 1px solid #D5DBE8; border-radius: 999px; background: transparent; color: #000A27; cursor: pointer; opacity: {{{{ a.nextOp }}}}">{ico('I.right', 18)}</button>
</div>
<div aria-hidden="true" style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; margin-bottom: 4px; text-align: center; font-size: 13px; font-weight: 600; color: #4A5670">{WD}</div>
<div style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px">
<sc-for list="{{{{ a.cal.days }}}}" as="d" hint-placeholder-count="42"><span class="day" style="background: {{{{ d.bg }}}}; color: {{{{ d.ink }}}}; text-decoration: {{{{ d.deco }}}}; font-weight: {{{{ d.w }}}}; box-shadow: {{{{ d.ring }}}}">{{{{ d.t }}}}</span></sc-for>
</div>
<p style="display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 12px 0 0; font-size: 13px; color: #4A5670"><span style="display: inline-flex; align-items: center; gap: 6px"><b style="display: grid; place-items: center; width: 28px; height: 24px; border-radius: 8px; border: 1px solid #D5DBE8; color: #000A27; font-size: 12px">12</b>Свободно</span><span style="display: inline-flex; align-items: center; gap: 6px"><b style="display: grid; place-items: center; width: 28px; height: 24px; border-radius: 8px; background: #E6EAF2; font-size: 12px; font-weight: 500; text-decoration: line-through">12</b>Занято</span><span style="display: inline-flex; align-items: center; gap: 6px"><b style="display: grid; place-items: center; width: 28px; height: 24px; border-radius: 8px; box-shadow: inset 0 0 0 2px #FF5722; color: #000A27; font-size: 12px">12</b>Сегодня</span></p>
</div>
</sc-if>
<sc-if value="{{{{ a.noCal }}}}" hint-placeholder-val="{{{{ false }}}}">
<div>
<span style="display: grid; place-items: center; width: 56px; height: 56px; margin-bottom: 16px; border-radius: 999px; background: #FFD84D; color: #000A27">{ico('I.chat', 26)}</span>
<h4 style="margin: 0 0 8px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 20px; letter-spacing: -0.02em">Даты по&nbsp;запросу</h4>
<p style="margin: 0; color: #4A5670">Уточним свободные даты и&nbsp;условия в&nbsp;переписке.</p>
</div>
</sc-if>
<div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; margin-top: 20px">
<a class="btn" href="{{{{ a.request }}}}" style="display: inline-flex; align-items: center; gap: 10px; min-height: 52px; padding: 0 24px; border-radius: 999px; background: {{{{accent}}}}; color: #fff; text-shadow: 0 1px 2px rgba(110,28,0,.35); font-weight: 700">{ico('I.mail')}Запросить даты</a>
<a class="lnk" href="https://t.me/cinereo" style="display: inline-flex; align-items: center; gap: 8px; min-height: 44px; font-weight: 700">{ico('I.tg')}Спросить в&nbsp;Telegram</a>
</div>
</div>
</article>
</sc-for>
</section>
</main>
'''

logic_d = (LOGIC.replace('__ICONS__', ICONS).replace('__GROUPS__', GROUPS_D)
           .replace('__ON_BG__', '#000A27').replace('__ON_INK__', '#fff')
           .replace('__OFF_BG__', '#fff').replace('__OFF_INK__', '#000A27').replace('__OFF_LINE__', '#D5DBE8'))
PROPS = '{"night":{"editor":"boolean","default":false},"accent":{"editor":"color","default":"#FF5722","options":["#FF5722","#FFD84D","#FF8040"]},"$preview":{"width":%d,"height":%d}}'
out_d = (head_d + '</helmet>\n' + wrap_d + '\n\n' + header_d + '\n' + body_d + '\n' + footer_d + '\n</div>\n</x-dc>\n'
         + "<script type=\"text/x-dc\" data-dc-script data-props='" + PROPS % (1440, 8658) + "'>" + logic_d + '</script>\n</body>\n</html>\n')
(P / 'Apartments.dc.html').write_text(out_d)

# ---------- mobile ----------
head_m = mob[:mob.index('</helmet>')]
head_m = head_m.replace(re.search(r'<title>.*?</title>', head_m).group(0), '<title>Atrani.ru, апартаменты, телефон</title>')
head_m = head_m.replace('@media(prefers-reduced-motion:reduce){', '.day{display:grid;place-items:center;height:38px;border-radius:10px;font-size:15px;font-variant-numeric:tabular-nums}\n.key{transition:transform .18s ease-out}\n.key:hover,.key:focus-visible{transform:translateY(-5px) rotate(-6deg)}\n.shot{position:absolute;overflow:hidden;background:#D9DFEA;border:6px solid #fff;box-shadow:0 10px 28px rgba(0,10,39,.18);transition:transform .55s cubic-bezier(.3,.7,.2,1)}\n.shot img{display:block;width:100%;height:100%;object-fit:cover}\n@keyframes toBack{0%{transform:rotate(-2deg);z-index:4}45%{transform:translate(-34%,-3%) rotate(-11deg);z-index:4}55%{transform:translate(-34%,-3%) rotate(-11deg) scale(.95);z-index:0}100%{transform:translate(-22px,14px) rotate(-8deg) scale(.93);z-index:1}}\n@media(prefers-reduced-motion:reduce){.shot{transition:none;animation:none!important}', 1)
wrap_m = between(mob, '</helmet>\n', '\n\n<header', False)
header_m = between(mob, '<header', '</header>', True).replace('href="#top"', 'href="Mobile.dc.html"', 1)
footer_m = between(mob, '<footer', '</footer>', True)
dock_m = between(mob, '<nav aria-label="Быстрые действия"', '</nav>', True)
dock_m = dock_m.replace('href="#m-experiences"', 'href="Mobile.dc.html"').replace('href="#m-apartments"', 'href="#m-list" aria-current="page"')

MB = 'display: grid; place-items: center; width: 44px; height: 44px; border: 0; border-radius: 999px; background: transparent; color: #fff'
MMETA = 'display: inline-flex; align-items: center; gap: 6px; min-height: 34px; padding: 0 12px; border-radius: 999px; background: #fff; border: 1px solid #D5DBE8'

body_m = f'''
<main id="top">
<section aria-labelledby="m-hero-title" style="position: relative; min-height: 640px; box-sizing: border-box; background: #000A27; color: #fff; overflow: hidden">
<sc-for list="{{{{ slides }}}}" as="sl" hint-placeholder-count="3">
<img class="fade" src="{{{{ sl.img }}}}" alt="{{{{ sl.alt }}}}" width="1500" height="770" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: {{{{ sl.pos }}}}; opacity: {{{{ sl.op }}}}">
</sc-for>
<div aria-hidden="true" style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,10,39,.3) 0%, rgba(0,10,39,0) 28%, rgba(0,10,39,0) 45%, rgba(0,10,39,.88) 92%)"></div>
<div style="position: absolute; z-index: 1; left: 20px; right: 20px; bottom: 28px">
<div role="group" aria-label="Фотографии апартаментов" style="display: flex; align-items: center; gap: 8px; margin-bottom: 14px">
<div style="display: flex; gap: 2px; padding: 4px; border-radius: 999px; {GLASS}">
<button type="button" onClick="{{{{ prevSlide }}}}" aria-label="Предыдущее фото" style="{MB}">{ico('I.left')}</button>
<button type="button" onClick="{{{{ nextSlide }}}}" aria-label="Следующее фото" style="{MB}">{ico('I.right')}</button>
</div>
<button type="button" class="btn" onClick="{{{{ togglePause }}}}" aria-label="{{{{ pauseLabel }}}}" style="display: grid; place-items: center; width: 52px; height: 52px; border: 0; border-radius: 999px; background: {{{{accent}}}}; color: #fff; text-shadow: 0 1px 2px rgba(110,28,0,.35)">{ico('pauseIcon')}</button>
<span style="margin-left: auto; display: grid; place-items: center; min-height: 40px; padding: 0 14px; border-radius: 999px; {GLASS}; font-weight: 700; font-size: 14px; font-variant-numeric: tabular-nums; color: #FF8A50">{{{{ slideCount }}}}</span>
</div>
<p aria-live="polite" style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; margin: 0 0 12px; font-weight: 600; font-size: 15px"><span>{{{{ slideTitle }}}}</span><span style="display: inline-flex; align-items: center; gap: 6px; color: #E4E9F5">{ico('I.pin', 18)}{{{{ slidePlace }}}}</span></p>
<h1 id="m-hero-title" style="margin: 0; font-family: Unbounded, sans-serif; font-weight: 800; font-size: 33px; line-height: 1; letter-spacing: -0.04em">АПАРТАМЕНТЫ</h1>
</div>
</section>

<section aria-labelledby="m-intro-title" style="padding: 64px 20px 32px">
<h2 id="m-intro-title" style="margin: 0 0 14px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 32px; line-height: 1.08; letter-spacing: -0.03em">Где остановиться</h2>
<p style="margin: 0 0 28px; font-size: 18px; line-height: 1.4; font-weight: 600">Комнаты и&nbsp;апартаменты в&nbsp;Атрани, вилла с&nbsp;террасой над&nbsp;морем в&nbsp;Равелло. Бронируете напрямую у&nbsp;нас, без&nbsp;посредников.</p>
<nav aria-label="Быстрый выбор жилья" style="box-sizing: border-box; padding: 20px 22px 22px; border-radius: 24px; background: #000A27; color: #fff">
<p style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 0 14px"><strong style="font-family: Unbounded, sans-serif; font-size: 17px; letter-spacing: -0.02em">Десять ключей</strong><span style="font-size: 13px; font-weight: 600; color: #FF8A50">нажмите на&nbsp;значок</span></p>
<ul style="margin: 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px">
<sc-for list="{{{{ keys }}}}" as="k" hint-placeholder-count="10">
<li><a class="key" href="{{{{ k.href }}}}" aria-label="{{{{ k.name }}}}" onClick="{{{{ k.go }}}}" onMouseEnter="{{{{ k.over }}}}" onMouseLeave="{{{{ k.out }}}}" onFocus="{{{{ k.over }}}}" style="display: grid; place-items: center; height: 54px; border-radius: 16px; background: {{{{ k.tint }}}}; color: {{{{ k.color }}}}">{ico('k.d', 26)}</a></li>
</sc-for>
</ul>
</nav>
<dl style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 10px 0 0">
<div style="padding: 16px; border-radius: 16px; background: #fff"><dt style="font-family: Unbounded, sans-serif; font-weight: 700; font-size: 20px">2&nbsp;000+</dt><dd style="margin: 2px 0 0; color: #4A5670; font-size: 14px">гостей у&nbsp;нас побывали</dd></div>
<div style="padding: 16px; border-radius: 16px; background: #fff"><dt style="font-family: Unbounded, sans-serif; font-weight: 700; font-size: 20px">С&nbsp;2006</dt><dd style="margin: 2px 0 0; color: #4A5670; font-size: 14px">года на&nbsp;побережье</dd></div>
</dl>
</section>

<section id="m-list" aria-label="Список жилья" style="padding: 0 0 72px; scroll-margin-top: 12px">
<div role="group" aria-label="Тип жилья" class="rail" style="position: sticky; top: 10px; z-index: 3; display: flex; gap: 4px; overflow-x: auto; margin: 0 12px 28px; padding: 6px; border-radius: 999px; background: rgba(10,22,40,.92); backdrop-filter: blur(16px); font-weight: 700; font-size: 14px">
<sc-for list="{{{{ filters }}}}" as="f" hint-placeholder-count="4">
<button type="button" onClick="{{{{ f.pick }}}}" aria-pressed="{{{{ f.on }}}}" style="flex: none; display: flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 14px; border: 0; border-radius: 999px; background: {{{{ f.bg }}}}; color: {{{{ f.ink }}}}; font: inherit">{{{{ f.label }}}}<span style="font-variant-numeric: tabular-nums; opacity: .75">{{{{ f.n }}}}</span></button>
</sc-for>
</div>
<sc-for list="{{{{ apts }}}}" as="a" hint-placeholder-count="10">
<article id="{{{{ a.anchor }}}}" aria-labelledby="{{{{ a.nameId }}}}" style="padding: 0 20px 56px; overflow-x: clip; scroll-margin-top: 76px">
<button type="button" onMouseEnter="{{{{ a.deal }}}}" onMouseLeave="{{{{ a.rest }}}}" onClick="{{{{ a.flip }}}}" aria-label="{{{{ a.stackLabel }}}}" style="position: relative; display: block; width: 100%; height: 300px; padding: 0; border: 0; background: transparent; color: inherit; font: inherit; cursor: pointer">
<sc-for list="{{{{ a.shots }}}}" as="p" hint-placeholder-count="3">
<span class="shot" style="left: 22px; right: 34px; top: 8px; bottom: 26px; border-radius: 18px; transform: {{{{ p.tf }}}}; z-index: {{{{ p.z }}}}; animation: {{{{ p.anim }}}}"><img src="{{{{ p.img }}}}" alt="" width="1400" height="933" loading="lazy" style="object-position: {{{{ p.pos }}}}; transform: {{{{ p.zoom }}}}"></span>
</sc-for>
<span style="position: absolute; z-index: 5; left: 4px; bottom: 0; display: grid; place-items: center; width: 52px; height: 52px; border-radius: 999px; background: #000A27; color: #fff; border: 4px solid #F3F5F9">{ico('a.kindIcon', 24)}</span>
<span style="position: absolute; z-index: 5; right: 8px; bottom: 4px; display: flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 14px; border-radius: 999px; background: #000A27; color: #fff; font-weight: 700; font-size: 14px; font-variant-numeric: tabular-nums">{ico('I.camera', 18)}{{{{ a.shotCount }}}}</span>
</button>
<p style="margin: 24px 0 6px; font-size: 14px; font-weight: 700; color: #B8380F">{{{{ a.kindLabel }}}}</p>
<h3 id="{{{{ a.nameId }}}}" translate="no" style="margin: 0 0 10px; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 24px; line-height: 1.15; letter-spacing: -0.025em">{{{{ a.name }}}}</h3>
<p style="margin: 0 0 16px; color: #4A5670">{{{{ a.desc }}}}</p>
<p style="display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 20px; font-size: 14px; font-weight: 600">
<span style="{MMETA}">{ico('I.pin', 18)}{{{{ a.place }}}}</span>
<span style="{MMETA}">{ico('I.users', 18)}{{{{ a.guests }}}}</span>
<span style="{MMETA}">{ico('I.bed', 18)}{{{{ a.beds }}}}</span>
<span style="{MMETA}">{ico('I.wifi', 18)}Wi-Fi</span>
<sc-if value="{{{{ a.hasKitchen }}}}" hint-placeholder-val="{{{{ true }}}}"><span style="{MMETA}">{ico('I.pot', 18)}Кухня</span></sc-if>
</p>
<div style="padding: 8px 16px 16px; border-radius: 20px; background: #fff">
<sc-if value="{{{{ a.hasCal }}}}" hint-placeholder-val="{{{{ true }}}}">
<button type="button" onClick="{{{{ a.toggle }}}}" aria-expanded="{{{{ a.isOpen }}}}" style="display: flex; align-items: center; gap: 10px; width: 100%; min-height: 52px; padding: 0; border: 0; background: transparent; color: #000A27; font: inherit; font-weight: 700; text-align: left">{ico('I.cal', 22, ' style="color: #FF5722; flex: none"')}<span style="flex: 1">{{{{ a.toggleLabel }}}}</span>{ico('I.caret', 18, ' style="flex: none; transform: {{ a.toggleRot }}"')}</button>
</sc-if>
<sc-if value="{{{{ a.showCal }}}}" hint-placeholder-val="{{{{ false }}}}">
<div role="group" aria-label="Свободные даты" style="padding: 4px 0 12px">
<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px">
<p aria-live="polite" style="margin: 0; flex: 1; font-family: Unbounded, sans-serif; font-weight: 700; font-size: 16px; letter-spacing: -0.02em">{{{{ a.cal.title }}}}</p>
<button type="button" onClick="{{{{ a.prev }}}}" aria-label="Предыдущий месяц" aria-disabled="{{{{ a.prevOff }}}}" style="display: grid; place-items: center; width: 44px; height: 44px; border: 1px solid #D5DBE8; border-radius: 999px; background: transparent; color: #000A27; opacity: {{{{ a.prevOp }}}}">{ico('I.left', 18)}</button>
<button type="button" onClick="{{{{ a.next }}}}" aria-label="Следующий месяц" aria-disabled="{{{{ a.nextOff }}}}" style="display: grid; place-items: center; width: 44px; height: 44px; border: 1px solid #D5DBE8; border-radius: 999px; background: transparent; color: #000A27; opacity: {{{{ a.nextOp }}}}">{ico('I.right', 18)}</button>
</div>
<div aria-hidden="true" style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; margin-bottom: 4px; text-align: center; font-size: 13px; font-weight: 600; color: #4A5670">{WD}</div>
<div style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px">
<sc-for list="{{{{ a.cal.days }}}}" as="d" hint-placeholder-count="42"><span class="day" style="background: {{{{ d.bg }}}}; color: {{{{ d.ink }}}}; text-decoration: {{{{ d.deco }}}}; font-weight: {{{{ d.w }}}}; box-shadow: {{{{ d.ring }}}}">{{{{ d.t }}}}</span></sc-for>
</div>
<p style="display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 10px 0 0; font-size: 13px; color: #4A5670"><span style="display: inline-flex; align-items: center; gap: 6px"><b style="display: grid; place-items: center; width: 28px; height: 24px; border-radius: 8px; border: 1px solid #D5DBE8; color: #000A27; font-size: 12px">12</b>Свободно</span><span style="display: inline-flex; align-items: center; gap: 6px"><b style="display: grid; place-items: center; width: 28px; height: 24px; border-radius: 8px; background: #E6EAF2; font-size: 12px; font-weight: 500; text-decoration: line-through">12</b>Занято</span><span style="display: inline-flex; align-items: center; gap: 6px"><b style="display: grid; place-items: center; width: 28px; height: 24px; border-radius: 8px; box-shadow: inset 0 0 0 2px #FF5722; color: #000A27; font-size: 12px">12</b>Сегодня</span></p>
</div>
</sc-if>
<sc-if value="{{{{ a.noCal }}}}" hint-placeholder-val="{{{{ false }}}}">
<div style="padding: 10px 0 14px">
<h4 style="display: flex; align-items: center; gap: 10px; margin: 0 0 6px; font-size: 16px; font-weight: 700">{ico('I.chat', 22, ' style="color: #FF5722"')}Даты по&nbsp;запросу</h4>
<p style="margin: 0; color: #4A5670; font-size: 15px">Уточним свободные даты и&nbsp;условия в&nbsp;переписке.</p>
</div>
</sc-if>
<a class="btn" href="{{{{ a.request }}}}" style="display: flex; align-items: center; justify-content: center; gap: 10px; min-height: 52px; border-radius: 999px; background: {{{{accent}}}}; color: #fff; text-shadow: 0 1px 2px rgba(110,28,0,.35); font-weight: 700">{ico('I.mail')}Запросить даты</a>
<a href="https://t.me/cinereo" style="display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; margin-top: 4px; font-weight: 700">{ico('I.tg')}Спросить в&nbsp;Telegram</a>
</div>
</article>
</sc-for>
</section>
</main>
'''

logic_m = (LOGIC.replace('__ICONS__', ICONS).replace('__GROUPS__', GROUPS_M)
           .replace('__ON_BG__', 'linear-gradient(120deg, #FF8A3D, #FF5722 55%, #E63E0C)').replace('__ON_INK__', '#fff')
           .replace('__OFF_BG__', 'transparent').replace('__OFF_INK__', '#fff').replace('__OFF_LINE__', 'transparent'))
out_m = (head_m + '</helmet>\n' + wrap_m + '\n\n' + header_m + '\n' + body_m + '\n' + footer_m + '\n\n' + dock_m + '\n</div>\n</x-dc>\n'
         + "<script type=\"text/x-dc\" data-dc-script data-props='" + PROPS % (390, 11639) + "'>" + logic_m + '</script>\n</body>\n</html>\n')
(P / 'ApartmentsMobile.dc.html').write_text(out_m)

# ---------- cross-links from existing boards ----------
for name, target in [('Main.dc.html', 'Apartments.dc.html'), ('Menu.dc.html', 'Apartments.dc.html'), ('Mobile.dc.html', 'ApartmentsMobile.dc.html'), ('MenuMobile.dc.html', 'ApartmentsMobile.dc.html')]:
    f = P / name
    t = f.read_text()
    t2 = t.replace("'/apartments#", "'" + target + "#").replace('"/apartments#', '"' + target + '#').replace('"/apartments"', '"' + target + '"').replace("'/apartments'", "'" + target + "'")
    if t2 != t:
        f.write_text(t2)
    print(name, t.count('/apartments'), '->', t2.count('/apartments'))
print(len(out_d), len(out_m))
