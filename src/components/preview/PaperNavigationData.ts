// One source for the header panels, the phone menu and the footer: the same words name a page
// everywhere. Icons are Phosphor Regular, inlined so they take the text colour.
import mapIcon from '@phosphor-icons/core/assets/regular/map-trifold.svg?raw';
import bedIcon from '@phosphor-icons/core/assets/regular/bed.svg?raw';
import listIcon from '@phosphor-icons/core/assets/regular/list.svg?raw';
import boatIcon from '@phosphor-icons/core/assets/regular/sailboat.svg?raw';
import carIcon from '@phosphor-icons/core/assets/regular/car.svg?raw';
import motoIcon from '@phosphor-icons/core/assets/regular/motorcycle.svg?raw';
import diningIcon from '@phosphor-icons/core/assets/regular/fork-knife.svg?raw';
import cameraIcon from '@phosphor-icons/core/assets/regular/camera.svg?raw';
import houseIcon from '@phosphor-icons/core/assets/regular/house.svg?raw';
import sunIcon from '@phosphor-icons/core/assets/regular/sun.svg?raw';
import heartIcon from '@phosphor-icons/core/assets/regular/heart.svg?raw';
import sparkleIcon from '@phosphor-icons/core/assets/regular/sparkle.svg?raw';
import musicIcon from '@phosphor-icons/core/assets/regular/music-notes.svg?raw';
import crownIcon from '@phosphor-icons/core/assets/regular/crown.svg?raw';
import wineIcon from '@phosphor-icons/core/assets/regular/wine.svg?raw';
import doorIcon from '@phosphor-icons/core/assets/regular/door-open.svg?raw';
import orangeIcon from '@phosphor-icons/core/assets/regular/orange.svg?raw';
import userIcon from '@phosphor-icons/core/assets/regular/user.svg?raw';
import lightningIcon from '@phosphor-icons/core/assets/regular/lightning.svg?raw';
import buildingsIcon from '@phosphor-icons/core/assets/regular/buildings.svg?raw';
import telegramIcon from '@phosphor-icons/core/assets/regular/telegram-logo.svg?raw';
import contactIcon from '@phosphor-icons/core/assets/regular/chat-circle.svg?raw';
import bookIcon from '@phosphor-icons/core/assets/regular/book-open.svg?raw';
import channelIcon from '@phosphor-icons/core/assets/regular/megaphone-simple.svg?raw';
import mailIcon from '@phosphor-icons/core/assets/regular/envelope-simple.svg?raw';
import hostIcon from '@phosphor-icons/core/assets/regular/user-circle.svg?raw';
import coastIcon from '@phosphor-icons/core/assets/regular/waves.svg?raw';
import pinIcon from '@phosphor-icons/core/assets/regular/map-pin.svg?raw';
import guideIcon from '@phosphor-icons/core/assets/regular/book-open-text.svg?raw';
import busIcon from '@phosphor-icons/core/assets/regular/bus.svg?raw';
import parkingIcon from '@phosphor-icons/core/assets/regular/letter-circle-p.svg?raw';
import filmIcon from '@phosphor-icons/core/assets/regular/video-camera.svg?raw';
import { apartments } from '../../data/apartments.mjs';
import { WHATSAPP_URL, WHATSAPP_DISPLAY, TELEGRAM_CONTACT_URL, TELEGRAM_CONTACT_HANDLE, TELEGRAM_CHANNEL_URL } from '../../data/site.mjs';

export { default as arrowIcon } from '@phosphor-icons/core/assets/regular/arrow-up-right.svg?raw';
export { default as arrowRightIcon } from '@phosphor-icons/core/assets/regular/arrow-right.svg?raw';
export { default as caretIcon } from '@phosphor-icons/core/assets/regular/caret-down.svg?raw';
export { default as closeIcon } from '@phosphor-icons/core/assets/regular/x.svg?raw';
export { default as usersIcon } from '@phosphor-icons/core/assets/regular/users.svg?raw';
export { default as calendarIcon } from '@phosphor-icons/core/assets/regular/calendar-dots.svg?raw';
export { default as moonIcon } from '@phosphor-icons/core/assets/regular/moon.svg?raw';
export { default as themeSunIcon } from '@phosphor-icons/core/assets/regular/sun.svg?raw';
export { mapIcon, bedIcon, listIcon, boatIcon, pinIcon, mailIcon, channelIcon, telegramIcon };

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
  id: 'experience' | 'apartments' | 'more';
  label: string;
  /** The short tab name in the phone menu. */
  shortLabel: string;
  icon: string;
  href?: string;
  /** "Все впечатления", "Все апартаменты". */
  all?: { href: string; label: string; note?: string };
  groups: { title: string; icon: string; links: MenuLink[] }[];
  /** «Меню» only: the Telegram channel card. */
  channel?: { href: string; label: string; note: string; action: string; image: string };
  /** Adds the site theme switch to the panel. */
  themeSwitch?: boolean;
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
  const place = /Ravello/.test(room.title) ? 'Равелло' : 'Атрани';
  return {
    href: '/apartments#apt-' + room.id,
    // Latin names keep sentence case in Russian copy: «Villa in Ravello».
    label: room.title.replace(/ In /g, ' in '),
    icon: apartmentIcons[room.id] ?? bedIcon,
    note: place + ', ' + guestsLabel(room.guests),
    description: firstSentence(room.description),
    image: room.image,
    latin: true,
    apartment: { id: room.id, kind: apartmentKind(room), guests: room.guests, beds: room.beds, place, inquiryOnly: Boolean(room.inquiryOnly) },
  };
});
const apartmentGroup = (kind: ApartmentKind, title: string, icon: string) =>
  ({ title, icon, links: apartmentLinks.filter(link => link.apartment!.kind === kind) });

export function getMenuSections(preview: boolean): PaperMenuSection[] {
  return [
    {
      id: 'experience', label: 'Впечатления', shortLabel: 'Впечатления', href: '/experience', icon: mapIcon,
      all: { href: '/experience', label: 'Все впечатления', note: 'Полный список' },
      groups: [{ title: 'Планы на день', icon: mapIcon, links: [
        { href: '/tours-boat', label: 'По морю', icon: boatIcon, price: 'по запросу', image: '/images/atlante/boat.webp',
          note: 'Гроты, бухты и купание с лодки', description: 'Вдоль берега к гротам и бухтам, где можно бросить якорь и искупаться.' },
        { href: '/tours-car', label: 'На машине', icon: carIcon, price: 'от €400',
          note: 'Горные деревни и панорамы', description: 'Горные деревни и смотровые площадки над побережьем.' },
        { href: '/tours-moto', label: 'Мото', icon: motoIcon, price: 'от €350', image: '/images/photosessions/camelia/111-camelia-photoshooting-moto.webp',
          note: 'Серпантин на двух колёсах', description: 'Серпантин Амальфитанского побережья на двух колёсах.' },
        { href: '/tours-gastronomy', label: 'Гастрономия', icon: diningIcon, price: 'от €450', image: '/images/atlante/wine.webp',
          note: 'Вино, моцарелла, местная кухня', description: 'На машине в горные деревни Трамонти за местным вином и моцареллой.' },
        { href: '/photos', label: 'Фотопрогулки', icon: cameraIcon, price: 'от €200', image: '/images/index/photoshootings.webp',
          note: 'Атрани, Равелло, Позитано', description: 'Улочки Атрани, сады Равелло или террасы Позитано в вашем фотоальбоме.' },
      ] }],
    },
    {
      id: 'apartments', label: 'Апартаменты', shortLabel: 'Жильё', href: '/apartments', icon: bedIcon,
      all: { href: '/apartments', label: 'Все апартаменты' },
      groups: [
        apartmentGroup('apt', 'Апартаменты', houseIcon),
        apartmentGroup('room', 'Комнаты', bedIcon),
        apartmentGroup('villa', 'Вилла', sunIcon),
      ],
    },
    {
      id: 'more', label: 'Меню', shortLabel: 'Ещё', icon: listIcon, themeSwitch: true,
      channel: { href: TELEGRAM_CHANNEL_URL, label: channel.label, note: 'Море, дороги и события глазами местных.', action: 'Читать канал', image: '/images/paper-preview/amalfi-lemons-600.webp' },
      groups: [
        { title: 'Связь и блог', icon: contactIcon, links: [
          { href: telegramChat.href, label: 'Написать в Telegram', note: telegramChat.handle, icon: telegramIcon, latin: true },
          { href: '/contacts', label: 'Контакты', note: 'Форма и адрес', icon: contactIcon },
          { href: '/blog', label: 'Бложенька', note: 'Истории и советы', icon: bookIcon },
          { href: preview ? '/preview#news-title' : '/#newsletter', label: 'Письма из Атрани', icon: mailIcon },
          { href: preview ? '/preview/about' : '/about', label: 'О нас', note: 'Кто вас встречает', icon: hostIcon },
        ] },
        { title: 'Побережье', icon: pinIcon, links: [
          { href: preview ? '/preview#coast' : '/#about-coast', label: 'Побережье Атрани', icon: coastIcon },
          { href: 'https://guide.amalfi.day/ru', label: 'Гришин гид', note: 'Путеводитель по побережью', icon: guideIcon },
          { href: '/transport', label: 'Как добраться', note: 'Автобусы, паромы, трансфер', icon: busIcon },
          { href: '/parking', label: 'Парковки', note: 'Где оставить машину', icon: parkingIcon },
          { href: '/orel-i-reshka-amalfi', label: '«Орёл и решка»', note: 'Как снимали выпуск в Амальфи', icon: filmIcon },
        ] },
      ],
    },
  ];
}

/** Puts width, height and aria-hidden on a raw Phosphor SVG. */
export function svgMarkup(svg: string, size: number, className = '') {
  return svg.replace('<svg', `<svg${className ? ` class="${className}"` : ''} width="${size}" height="${size}" aria-hidden="true" focusable="false"`);
}
