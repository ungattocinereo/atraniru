import bookIcon from '@phosphor-icons/core/assets/regular/book-open.svg?url';
import contactIcon from '@phosphor-icons/core/assets/regular/chat-circle.svg?url';
import boatIcon from '@phosphor-icons/core/assets/regular/sailboat.svg?url';
import carIcon from '@phosphor-icons/core/assets/regular/car.svg?url';
import motoIcon from '@phosphor-icons/core/assets/regular/motorcycle.svg?url';
import diningIcon from '@phosphor-icons/core/assets/regular/fork-knife.svg?url';
import cameraIcon from '@phosphor-icons/core/assets/regular/camera.svg?url';
import bedIcon from '@phosphor-icons/core/assets/regular/bed.svg?url';
import telegramIcon from '@phosphor-icons/core/assets/regular/telegram-logo.svg?url';
import channelIcon from '@phosphor-icons/core/assets/regular/megaphone-simple.svg?url';
import allIcon from '@phosphor-icons/core/assets/regular/arrow-right.svg?url';
import mailIcon from '@phosphor-icons/core/assets/regular/envelope-simple-open.svg?url';
import hostIcon from '@phosphor-icons/core/assets/regular/user-circle.svg?url';
import coastIcon from '@phosphor-icons/core/assets/regular/waves.svg?url';
import guideIcon from '@phosphor-icons/core/assets/regular/book-open-text.svg?url';
import busIcon from '@phosphor-icons/core/assets/regular/bus.svg?url';
import parkingIcon from '@phosphor-icons/core/assets/regular/letter-circle-p.svg?url';
import filmIcon from '@phosphor-icons/core/assets/regular/video-camera.svg?url';
import boatPreview from '../../assets/menu/boat-preview.webp?inline';
import roomPreview from '../../assets/menu/casa-carina-preview.webp?inline';
import { apartments } from '../../data/apartments.mjs';
import { WHATSAPP_URL, WHATSAPP_DISPLAY, TELEGRAM_CONTACT_URL, TELEGRAM_CONTACT_HANDLE, TELEGRAM_CHANNEL_URL } from '../../data/site.mjs';

type MenuLink = { href: string; label: string; icon: string; note?: string; all?: boolean };
export type PaperMenuSection = {
  id: string;
  label: string;
  icon: string;
  href?: string;
  image?: { src: string; preview: string };
  groups?: { title?: string; links: MenuLink[] }[];
  /** Adds the site theme switch after the last group. */
  themeSwitch?: boolean;
};

// The same words name a page in the header panels and in the footer.
export const whatsapp = { href: WHATSAPP_URL, number: WHATSAPP_DISPLAY };
export const telegramChat = { href: TELEGRAM_CONTACT_URL, handle: TELEGRAM_CONTACT_HANDLE };

export function getMenuSections(preview: boolean): PaperMenuSection[] {
  return [
    {
      id: 'experience', label: 'Впечатления', href: '/experience', icon: '/icons/coast-map.svg',
      image: { src: '/images/atlante/boat.webp', preview: boatPreview },
      groups: [{ links: [
        { href: '/tours-boat', label: 'По морю', icon: boatIcon },
        { href: '/tours-car', label: 'На машине', icon: carIcon },
        { href: '/tours-moto', label: 'Мото', icon: motoIcon },
        { href: '/tours-gastronomy', label: 'Гастрономия', icon: diningIcon },
        { href: '/photos', label: 'Фотопрогулки', icon: cameraIcon },
        { href: '/experience', label: 'Все впечатления', icon: allIcon, all: true },
      ] }],
    },
    {
      id: 'apartments', label: 'Апартаменты', href: '/apartments', icon: '/icons/coast-houses.svg',
      image: { src: '/images/atlante/casa-carina.webp', preview: roomPreview },
      groups: [{ links: apartments.map(room => ({
        href: '/apartments#apt-' + room.id,
        // Latin names keep sentence case in Russian copy: «Villa in Ravello».
        label: room.title.replace(/ In /g, ' in '), icon: bedIcon,
      })) }],
    },
    {
      id: 'more', label: 'Меню', icon: '/icons/coast-directory.svg', themeSwitch: true,
      groups: [
        { title: 'Связь и блог', links: [
          { href: telegramChat.href, label: 'Написать в Telegram', note: telegramChat.handle, icon: telegramIcon },
          { href: '/contacts', label: 'Контакты', icon: contactIcon },
          { href: '/blog', label: 'Бложенька', icon: bookIcon },
          { href: TELEGRAM_CHANNEL_URL, label: 'Меж двух лимонов', icon: channelIcon },
          { href: preview ? '/preview#news-title' : '/#newsletter', label: 'Письма из Атрани', icon: mailIcon },
        ] },
        { title: 'Побережье', links: [
          { href: preview ? '/preview/about' : '/about', label: 'О нас', icon: hostIcon },
          { href: preview ? '/preview#coast' : '/#about-coast', label: 'Побережье Атрани', icon: coastIcon },
          { href: 'https://guide.amalfi.day/ru', label: 'Гришин гид', icon: guideIcon },
          { href: '/transport', label: 'Как добраться', icon: busIcon },
          { href: '/parking', label: 'Парковки', icon: parkingIcon },
          { href: '/orel-i-reshka-amalfi', label: '«Орёл и решка»', icon: filmIcon },
        ] },
      ],
    },
  ];
}
