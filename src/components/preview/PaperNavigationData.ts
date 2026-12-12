// One source for the header panels, the phone menu and the footer: the same words name a page
// everywhere. Icons are Phosphor Regular, inlined so they take the text colour.
import mapIcon from '@phosphor-icons/core/assets/fill/map-trifold-fill.svg?raw';
import bedIcon from '@phosphor-icons/core/assets/fill/bed-fill.svg?raw';
import listIcon from '@phosphor-icons/core/assets/bold/list-bold.svg?raw';
import boatIcon from '@phosphor-icons/core/assets/fill/sailboat-fill.svg?raw';
import carIcon from '@phosphor-icons/core/assets/fill/car-fill.svg?raw';
import motoIcon from '@phosphor-icons/core/assets/fill/motorcycle-fill.svg?raw';
import diningIcon from '@phosphor-icons/core/assets/fill/fork-knife-fill.svg?raw';
import cameraIcon from '@phosphor-icons/core/assets/fill/camera-fill.svg?raw';
import houseIcon from '@phosphor-icons/core/assets/fill/house-fill.svg?raw';
import sunIcon from '@phosphor-icons/core/assets/fill/sun-fill.svg?raw';
import heartIcon from '@phosphor-icons/core/assets/fill/heart-fill.svg?raw';
import sparkleIcon from '@phosphor-icons/core/assets/fill/sparkle-fill.svg?raw';
import musicIcon from '@phosphor-icons/core/assets/fill/music-notes-fill.svg?raw';
import crownIcon from '@phosphor-icons/core/assets/fill/crown-fill.svg?raw';
import wineIcon from '@phosphor-icons/core/assets/fill/wine-fill.svg?raw';
import doorIcon from '@phosphor-icons/core/assets/fill/door-open-fill.svg?raw';
import orangeIcon from '@phosphor-icons/core/assets/fill/orange-fill.svg?raw';
import userIcon from '@phosphor-icons/core/assets/fill/user-fill.svg?raw';
import lightningIcon from '@phosphor-icons/core/assets/fill/lightning-fill.svg?raw';
import buildingsIcon from '@phosphor-icons/core/assets/fill/buildings-fill.svg?raw';
import telegramIcon from '@phosphor-icons/core/assets/fill/telegram-logo-fill.svg?raw';
import contactIcon from '@phosphor-icons/core/assets/fill/chat-circle-fill.svg?raw';
import bookIcon from '@phosphor-icons/core/assets/fill/book-open-fill.svg?raw';
import channelIcon from '@phosphor-icons/core/assets/fill/megaphone-simple-fill.svg?raw';
import mailIcon from '@phosphor-icons/core/assets/fill/envelope-simple-fill.svg?raw';
import hostIcon from '@phosphor-icons/core/assets/fill/user-circle-fill.svg?raw';
import coastIcon from '@phosphor-icons/core/assets/fill/waves-fill.svg?raw';
import pinIcon from '@phosphor-icons/core/assets/fill/map-pin-fill.svg?raw';
import guideIcon from '@phosphor-icons/core/assets/fill/book-open-text-fill.svg?raw';
import busIcon from '@phosphor-icons/core/assets/fill/bus-fill.svg?raw';
import parkingIcon from '@phosphor-icons/core/assets/fill/letter-circle-p-fill.svg?raw';
import filmIcon from '@phosphor-icons/core/assets/fill/video-camera-fill.svg?raw';
import trainIcon from '@phosphor-icons/core/assets/fill/train-simple-fill.svg?raw';
import ferryIcon from '@phosphor-icons/core/assets/fill/boat-fill.svg?raw';
import weatherIcon from '@phosphor-icons/core/assets/fill/sun-horizon-fill.svg?raw';
import newsIcon from '@phosphor-icons/core/assets/fill/newspaper-fill.svg?raw';
import { apartments } from '../../data/apartments.mjs';
import { getDirectUnit } from '../../data/direct-units.mjs';
import { WHATSAPP_URL, WHATSAPP_DISPLAY, TELEGRAM_CONTACT_URL, TELEGRAM_CONTACT_HANDLE, TELEGRAM_CHANNEL_URL } from '../../data/site.mjs';

export { default as arrowIcon } from '@phosphor-icons/core/assets/bold/arrow-up-right-bold.svg?raw';
export { default as arrowRightIcon } from '@phosphor-icons/core/assets/bold/arrow-right-bold.svg?raw';
export { default as caretIcon } from '@phosphor-icons/core/assets/bold/caret-down-bold.svg?raw';
export { default as closeIcon } from '@phosphor-icons/core/assets/bold/x-bold.svg?raw';
export { default as usersIcon } from '@phosphor-icons/core/assets/fill/users-fill.svg?raw';
export { default as calendarIcon } from '@phosphor-icons/core/assets/fill/calendar-dots-fill.svg?raw';
export { default as moonIcon } from '@phosphor-icons/core/assets/fill/moon-fill.svg?raw';
export { default as themeSunIcon } from '@phosphor-icons/core/assets/fill/sun-fill.svg?raw';
export { mapIcon, bedIcon, listIcon, boatIcon, pinIcon, newsIcon, mailIcon, channelIcon, telegramIcon };

export type ApartmentKind = 'apt' | 'room' | 'villa';
export type MenuLink = {
  href: string;
  label: string;
  /** Raw Phosphor SVG. */
  icon: string;
  /** One line under the label. */
  note?: string;
  /** A longer line for the details card. */
  description?: string;
  price?: string;
  image?: string;
  /** Latin brand names are not translated. */
  latin?: boolean;
  /** Apartments only. */
  apartment?: { id: string; kind: ApartmentKind; guests: number; beds: number; place: string; inquiryOnly: boolean };
};
export type PaperMenuSection = {
  id: 'travel' | 'experience' | 'apartments' | 'journal';
  label: string;
  /** The short tab name in the phone menu. */
  shortLabel: string;
  icon: string;
  href?: string;
  /** "Все впечатления", "Все апартаменты". */
  all?: { href: string; label: string; note?: string };
  groups: { title: string; icon: string; links: MenuLink[] }[];
  /** «Журнал» only: the Telegram channel card. */
  channel?: { href: string; label: string; note: string; action: string; image: string };
  /** «Путешественнику» only: the picture card beside the links. */
  feature?: { href: string; label: string; note: string; action: string; image: string };
};

export const whatsapp = { href: WHATSAPP_URL, number: WHATSAPP_DISPLAY };
export const telegramChat = { href: TELEGRAM_CONTACT_URL, handle: TELEGRAM_CONTACT_HANDLE };
export const channel = { href: TELEGRAM_CHANNEL_URL, label: 'Меж двух лимонов' };

/** Icon of each apartment, from the owner's booking manager; the colours live in night-tokens.css (--apt-<id>). */
const apartmentIcons: Record<string, string> = {
  'casa-carina': heartIcon,
  'awesome-view': sparkleIcon,
  'harmony-suite': musicIcon,
  'royal-suite': crownIcon,
  'vintage-room': wineIcon,
  'central-room': doorIcon,
  'orange-room': orangeIcon,
  'solo-room': userIcon,
  'bunkbed-room': lightningIcon,
  'villa-ravello': buildingsIcon,
};
const apartmentKind = (room: { id: string; number: string }): ApartmentKind =>
  room.id.startsWith('villa') ? 'villa' : room.number.startsWith('RM') ? 'room' : 'apt';
export const apartmentKindLabel: Record<ApartmentKind, string> = { apt: 'Апартаменты', room: 'Комната', villa: 'Вилла' };
export const guestsLabel = (n: number) => n === 1 ? '1 гость' : n === 2 ? '2 гостя' : 'до ' + n + ' гостей';
export const bedsLabel = (n: number) => n === 1 ? '1 кровать' : n + ' кровати';
const firstSentence = (text: string) => text.match(/^.*?[.!?](?=\s|$)/)?.[0] ?? text;

const apartmentLinks: MenuLink[] = apartments.map(room => {
  const direct = getDirectUnit(room.id);
  const guests = direct?.maxGuests ?? room.guests; // the booking registry is the source of truth, as on /apartments
  const place = /Ravello/.test(room.title) ? 'Равелло' : 'Атрани';
  return {
    href: '/apartments#apt-' + room.id,
    // Latin names keep sentence case in Russian copy: «Villa in Ravello».
    label: room.title.replace(/ In /g, ' in '),
    icon: apartmentIcons[room.id] ?? bedIcon,
    note: place + ', ' + guestsLabel(guests),
    description: firstSentence(room.description),
    image: room.image,
    latin: true,
    apartment: { id: room.id, kind: apartmentKind(room), guests, beds: room.beds, place, inquiryOnly: Boolean(room.inquiryOnly && !direct) },
  };
});
const apartmentGroup = (kind: ApartmentKind, title: string, icon: string) =>
  ({ title, icon, links: apartmentLinks.filter(link => link.apartment!.kind === kind) });

export function getMenuSections(preview: boolean): PaperMenuSection[] {
  return [
    {
      id: 'travel', label: 'Путешественнику', shortLabel: 'В путь', href: '/transport', icon: mapIcon,
      feature: { href: '/weather', label: 'Погода и пляжи', note: 'Море, ветер и где купаться сегодня', action: 'Что на море', image: '/images/wc/travel-weather.webp' },
      groups: [
        { title: 'Добраться', icon: busIcon, links: [
          { href: '/transport#buses', label: 'Автобусы', note: 'Расписание SITA и билеты', icon: busIcon },
          { href: '/transport#ferries', label: 'Паромы', note: 'Амальфи, Позитано, Капри', icon: ferryIcon },
          { href: '/transport#transfer', label: 'Из Неаполя', note: 'Поезд, автобус или трансфер', icon: trainIcon },
          { href: '/parking', label: 'Парковки', note: 'Где оставить машину', icon: parkingIcon },
        ] },
        { title: 'На месте', icon: pinIcon, links: [
          { href: '/weather', label: 'Погода и пляжи', note: 'Море и ветер сегодня', icon: weatherIcon },
          { href: 'https://guide.amalfi.day/ru', label: 'Гришин гид', note: 'Путеводитель по побережью', icon: guideIcon },
          { href: preview ? '/preview#coast' : '/#about-coast', label: 'Побережье Атрани', note: 'Всё для первого дня', icon: coastIcon },
        ] },
      ],
    },
    {
      id: 'experience', label: 'Впечатления', shortLabel: 'Впечатления', href: '/experience', icon: boatIcon,
      all: { href: '/experience', label: 'Все впечатления', note: 'Полный список' },
      groups: [{ title: 'Планы на день', icon: mapIcon, links: [
        { href: '/tours-boat', label: 'По морю', icon: boatIcon, price: 'по запросу', image: '/images/atlante/boat.webp',
          note: 'Гроты, бухты и купание с лодки', description: 'Вдоль берега к гротам и бухтам, где можно бросить якорь и искупаться.' },
        { href: '/tours-car', label: 'На машине', icon: carIcon, price: 'от €400',
          note: 'Горные деревни и панорамы', description: 'Горные деревни и смотровые площадки над побережьем.' },
        { href: '/tours-moto', label: 'Мото', icon: motoIcon, price: 'от €350', image: '/images/photosessions/camelia/007-camelia-photoshooting-moto.webp',
          note: 'Серпантин на двух колёсах', description: 'Серпантин Амальфитанского побережья на двух колёсах.' },
        { href: '/tours-gastronomy', label: 'Гастрономия', icon: diningIcon, price: 'от €450', image: '/images/atlante/wine.webp',
          note: 'Вино, моцарелла, местная кухня', description: 'На машине в горные деревни Трамонти за местным вином и моцареллой.' },
        { href: '/photos', label: 'Фотопрогулки', icon: cameraIcon, price: 'от €200', image: '/images/index/photoshootings.webp',
          note: 'Атрани, Равелло, Позитано', description: 'Улочки Атрани, сады Равелло или террасы Позитано в вашем фотоальбоме.' },
      ] }],
    },
    {
      id: 'apartments', label: 'Жильё', shortLabel: 'Жильё', href: '/apartments', icon: bedIcon,
      all: { href: '/apartments', label: 'Все апартаменты' },
      groups: [
        apartmentGroup('apt', 'Апартаменты', houseIcon),
        apartmentGroup('room', 'Комнаты', bedIcon),
        apartmentGroup('villa', 'Вилла', sunIcon),
      ],
    },
    {
      id: 'journal', label: 'Журнал', shortLabel: 'Журнал', href: '/blog', icon: newsIcon,
      channel: { href: TELEGRAM_CHANNEL_URL, label: channel.label, note: 'Море, дороги и события глазами местных.', action: 'Читать канал', image: '/images/wc/lemons-menu.webp' },
      groups: [
        { title: 'Читать', icon: bookIcon, links: [
          { href: '/blog', label: 'Бложенька', note: 'Истории и советы', icon: bookIcon },
          { href: '/orel-i-reshka-amalfi', label: '«Орёл и решка»', note: 'Как снимали выпуск в Амальфи', icon: filmIcon },
          { href: preview ? '/preview#news-title' : '/#newsletter', label: 'Письма из Атрани', note: 'Редко и по делу', icon: mailIcon },
        ] },
        { title: 'Познакомиться', icon: contactIcon, links: [
          { href: '/about', label: 'О нас', note: 'Кто вас встречает', icon: hostIcon },
          { href: '/contacts', label: 'Контакты', note: 'Форма и адрес', icon: contactIcon },
          { href: telegramChat.href, label: 'Написать в Telegram', note: telegramChat.handle, icon: telegramIcon, latin: true },
        ] },
      ],
    },
  ];
}

/** Puts width, height and aria-hidden on a raw Phosphor SVG. */
export function svgMarkup(svg: string, size: number, className = '') {
  return svg.replace('<svg', `<svg${className ? ` class="${className}"` : ''} width="${size}" height="${size}" aria-hidden="true" focusable="false"`);
}
