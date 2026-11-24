import bookIcon from '@phosphor-icons/core/assets/regular/book-open.svg?url';
import contactIcon from '@phosphor-icons/core/assets/regular/chat-circle.svg?url';
import boatIcon from '@phosphor-icons/core/assets/regular/sailboat.svg?url';
import carIcon from '@phosphor-icons/core/assets/regular/car.svg?url';
import motoIcon from '@phosphor-icons/core/assets/regular/motorcycle.svg?url';
import diningIcon from '@phosphor-icons/core/assets/regular/fork-knife.svg?url';
import cameraIcon from '@phosphor-icons/core/assets/regular/camera.svg?url';
import bedIcon from '@phosphor-icons/core/assets/regular/bed.svg?url';
import telegramIcon from '@phosphor-icons/core/assets/regular/telegram-logo.svg?url';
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

type MenuLink = { href: string; label: string; icon: string };
export type PaperMenuSection = {
  id: string;
  label: string;
  icon: string;
  href?: string;
  image?: { src: string; preview: string };
  groups?: { title?: string; links: MenuLink[] }[];
};

export function getMenuSections(preview: boolean): PaperMenuSection[] {
  return [
    {
      id: 'experience', label: 'Впечатления', href: '/experience', icon: '/icons/coast-map.svg',
      image: { src: '/images/atlante/boat.webp', preview: boatPreview },
      groups: [{ links: [
        { href: '/tours-boat', label: 'По морю', icon: boatIcon },
        { href: '/tours-car', label: 'На машине', icon: carIcon },
        { href: '/tours-moto', label: 'На мото', icon: motoIcon },
        { href: '/tours-gastronomy', label: 'Гастрономия', icon: diningIcon },
        { href: '/photos', label: 'Фотопрогулки', icon: cameraIcon },
      ] }],
    },
    {
      id: 'apartments', label: 'Апартаменты', href: '/apartments', icon: '/icons/coast-houses.svg',
      image: { src: '/images/atlante/casa-carina.webp', preview: roomPreview },
      groups: [{ links: apartments.map(room => ({
        href: '/apartments#apt-' + room.id,
        label: room.title, icon: bedIcon,
      })) }],
    },
    {
      id: 'more', label: 'Меню', icon: '/icons/coast-directory.svg',
      groups: [
        { title: 'Блог и связь', links: [
          { href: '/blog', label: 'Бложенька', icon: bookIcon },
          { href: '/contacts', label: 'Контакты', icon: contactIcon },
          { href: 'https://t.me/amalfinovosti', label: 'Меж двух лимонов', icon: telegramIcon },
          { href: preview ? '/preview#news-title' : '/#newsletter', label: 'Письма из Атрани', icon: mailIcon },
        ] },
        { title: 'Побережье', links: [
          { href: preview ? '/preview/about' : '/about', label: 'О нас', icon: hostIcon },
          { href: preview ? '/preview#coast' : '/#about-coast', label: 'Побережье Атрани', icon: coastIcon },
          { href: 'https://guide.amalfi.day/ru', label: 'Гришин гид', icon: guideIcon },
          { href: '/transport', label: 'Как добраться', icon: busIcon },
          { href: '/parking', label: 'Где припарковаться', icon: parkingIcon },
          { href: '/orel-i-reshka-amalfi', label: '«Орёл и решка» в Амальфи', icon: filmIcon },
        ] },
      ],
    },
  ];
}
